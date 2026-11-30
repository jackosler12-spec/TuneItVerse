//! edc16_sig.rs — EDC16C41 block-signature VERIFIER (report-only).
//!
//! Measured on reference/NissanPatrol_2010_EDC16C41_392203.bin (SW 1037392203P493V642):
//! * Each flash block starts with a header carrying the magic `FADECAFE CAFEAFFE` at
//!   block+0x3C, the block start/end words just before it (+0x34/+0x38) and a pointer P
//!   at block+0x48. A 128-byte signature sits at P+8.
//! * Public keys are stored after the words `00000400 00000003` (1024 bits, e = 3).
//!   On SW 1037392203 the verifying key is at 0x3DA00 (identical copy at 0x3F598).
//! * `s^3 mod n` = `00 01 FF×8 00` ‖ MD5(block start .. P+8) ‖ build info.
//!   Program block 0x40000–0x19FF7B (sig @ 0x19FF7C), calibration block
//!   0x1C0000–0x1FDF7B (sig @ 0x1FDF7C).
//!
//! This only checks that relation. It never writes, corrects, re-signs or bypasses anything.
//! An edited calibration (correctly) FAILs. EDC16 checksum correction and write stay refused.

use serde::Serialize;

const MAGIC: [u8; 8] = [0xFA, 0xDE, 0xCA, 0xFE, 0xCA, 0xFE, 0xAF, 0xFE];
const KEY_TAG: [u8; 8] = [0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x00, 0x03];
const SIG_LEN: usize = 128;
const PAD: [u8; 11] = [0x00, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x00];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BlockSig {
    pub block: String,
    pub start: u32,
    pub end: u32,
    pub signature_at: Option<u32>,
    /// "PASS", "FAIL" or "UNKNOWN".
    pub status: String,
    pub detail: String,
    pub key_at: Option<u32>,
    pub md5_in_signature: Option<String>,
    pub md5_computed: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SigReport {
    /// "PASS" only when every signed block verifies. "FAIL" when any block's
    /// signature decodes under an embedded key but the digest differs. Otherwise "UNKNOWN".
    pub overall: String,
    pub blocks: Vec<BlockSig>,
    pub keys_found: Vec<u32>,
    pub note: String,
}

fn be32(d: &[u8], o: usize) -> Option<u32> {
    d.get(o..o + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]))
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{:02x}", x)).collect()
}

fn find_all(hay: &[u8], needle: &[u8]) -> Vec<usize> {
    if hay.len() < needle.len() { return vec![]; }
    (0..=hay.len() - needle.len()).filter(|&i| &hay[i..i + needle.len()] == needle).collect()
}

/// Verify every EDC16 block signature found in `data`. Report-only.
pub fn check(data: &[u8]) -> SigReport {
    // Embedded RSA keys: odd 1024-bit moduli after the (bits=1024, e=3) words.
    let mut keys: Vec<(u32, Big)> = Vec::new();
    for o in find_all(data, &KEY_TAG) {
        let m = o + KEY_TAG.len();
        let Some(raw) = data.get(m..m + SIG_LEN) else { continue };
        if raw[0] & 0x80 == 0 || raw[SIG_LEN - 1] & 1 == 0 { continue; }
        let n = Big::from_be(raw);
        if !keys.iter().any(|(_, k)| *k == n) { keys.push((m as u32, n)); }
    }
    let mut blocks = Vec::new();
    for o in find_all(data, &MAGIC) {
        if o < 0x3C { continue; }
        let (Some(st), Some(en)) = (be32(data, o - 8), be32(data, o - 4)) else { continue };
        if o - 0x3C != st as usize || !(st < en && (en as usize) < data.len()) { continue; }
        let name = format!("0x{:06X}-0x{:06X}", st, en);
        let mut b = BlockSig { block: name, start: st, end: en, signature_at: None, status: "UNKNOWN".into(),
            detail: String::new(), key_at: None, md5_in_signature: None, md5_computed: None };
        let Some(p) = be32(data, o + 12) else { continue };
        let so = p as usize + 8;
        if !(so > st as usize && so + SIG_LEN <= en as usize + 1) {
            b.detail = "no signature pointer inside this block (unsigned or empty block)".into();
            blocks.push(b);
            continue;
        }
        let sig = &data[so..so + SIG_LEN];
        if sig.iter().all(|&x| x == 0xFF) {
            b.detail = "signature area is erased (0xFF): unsigned or empty block, not counted".into();
            blocks.push(b);
            continue;
        }
        b.signature_at = Some(so as u32);
        let digest = md5(&data[st as usize..so]);
        b.md5_computed = Some(hex(&digest));
        let s = Big::from_be(sig);
        let mut decoded = false;
        for (ko, n) in &keys {
            if s.cmp_big(n) != std::cmp::Ordering::Less { continue; }
            let em = s.mul(&s).modulo(n).mul(&s).modulo(n).to_be(SIG_LEN);
            if em[..PAD.len()] != PAD { continue; }
            decoded = true;
            b.key_at = Some(*ko);
            b.md5_in_signature = Some(hex(&em[11..27]));
            if em[11..27] == digest {
                b.status = "PASS".into();
                b.detail = format!("RSA-1024 e=3 signature verifies: MD5(0x{:06X}..0x{:06X}) matches", st, so - 1);
            } else {
                b.status = "FAIL".into();
                b.detail = "signature decodes under an embedded key but the MD5 digest differs: the block was modified".into();
            }
            break;
        }
        if !decoded {
            b.detail = if keys.is_empty() {
                "no embedded RSA key (00000400 00000003 record) found; cannot check".into()
            } else {
                "no embedded key decodes this signature (format not recognised or signature area altered)".into()
            };
        }
        blocks.push(b);
    }
    let signed: Vec<&BlockSig> = blocks.iter().filter(|b| b.signature_at.is_some()).collect();
    let overall = if signed.iter().any(|b| b.status == "FAIL") {
        "FAIL"
    } else if !signed.is_empty() && signed.iter().all(|b| b.status == "PASS") {
        "PASS"
    } else {
        "UNKNOWN"
    };
    SigReport {
        overall: overall.into(),
        blocks,
        keys_found: keys.iter().map(|(o, _)| *o).collect(),
        note: "Report-only integrity check. No correction, re-signing or bypass exists; EDC16 checksum correction and write stay refused.".into(),
    }
}

/// Short human summary for the checksum side panel.
pub fn summary_lines(r: &SigReport) -> String {
    let mut s = format!("EDC16 RSA block signature: {}\n", r.overall);
    for b in r.blocks.iter().filter(|b| b.signature_at.is_some()) {
        s += &format!("  {} block {} (sig @0x{:06X}): {}\n", b.status, b.block, b.signature_at.unwrap_or(0), b.detail);
    }
    s += &format!("  {}\n", r.note);
    s
}

#[tauri::command]
pub fn edc16_signature_report_cmd(data: Vec<u8>) -> Result<String, String> {
    Ok(serde_json::to_string(&check(&data)).unwrap_or_else(|_| "{}".into()))
}

// ---- minimal unsigned big integer (little-endian u32 limbs), enough for s^3 mod n ----

#[derive(Debug, Clone, PartialEq)]
struct Big(Vec<u32>);

impl Big {
    fn from_be(b: &[u8]) -> Big {
        let mut v = Vec::with_capacity(b.len() / 4 + 1);
        let mut i = b.len();
        while i > 0 {
            let lo = i.saturating_sub(4);
            let mut w = 0u32;
            for &x in &b[lo..i] { w = (w << 8) | x as u32; }
            v.push(w);
            i = lo;
        }
        let mut r = Big(v);
        r.trim();
        r
    }
    fn to_be(&self, len: usize) -> Vec<u8> {
        let mut out = vec![0u8; len];
        for (i, w) in self.0.iter().enumerate() {
            for k in 0..4 {
                let pos = i * 4 + k;
                if pos < len { out[len - 1 - pos] = (w >> (8 * k)) as u8; }
            }
        }
        out
    }
    fn trim(&mut self) { while self.0.last() == Some(&0) { self.0.pop(); } }
    fn bits(&self) -> usize {
        match self.0.last() { None => 0, Some(&w) => (self.0.len() - 1) * 32 + (32 - w.leading_zeros() as usize) }
    }
    fn bit(&self, i: usize) -> bool { self.0.get(i / 32).map(|w| (w >> (i % 32)) & 1 == 1).unwrap_or(false) }
    fn cmp_big(&self, o: &Big) -> std::cmp::Ordering {
        use std::cmp::Ordering::*;
        if self.0.len() != o.0.len() { return self.0.len().cmp(&o.0.len()); }
        for i in (0..self.0.len()).rev() {
            match self.0[i].cmp(&o.0[i]) { Equal => continue, x => return x }
        }
        Equal
    }
    fn mul(&self, o: &Big) -> Big {
        let mut r = vec![0u32; self.0.len() + o.0.len() + 1];
        for (i, &a) in self.0.iter().enumerate() {
            let mut carry = 0u64;
            for (j, &b) in o.0.iter().enumerate() {
                let t = r[i + j] as u64 + a as u64 * b as u64 + carry;
                r[i + j] = t as u32;
                carry = t >> 32;
            }
            let mut k = i + o.0.len();
            while carry > 0 {
                let t = r[k] as u64 + carry;
                r[k] = t as u32;
                carry = t >> 32;
                k += 1;
            }
        }
        let mut b = Big(r);
        b.trim();
        b
    }
    fn shl1_or(&mut self, bit: bool) {
        let mut carry = bit as u32;
        for w in self.0.iter_mut() {
            let nc = *w >> 31;
            *w = (*w << 1) | carry;
            carry = nc;
        }
        if carry != 0 { self.0.push(carry); }
    }
    fn sub_assign(&mut self, o: &Big) {
        let mut borrow = 0i64;
        for i in 0..self.0.len() {
            let t = self.0[i] as i64 - o.0.get(i).copied().unwrap_or(0) as i64 - borrow;
            if t < 0 { self.0[i] = (t + (1i64 << 32)) as u32; borrow = 1; } else { self.0[i] = t as u32; borrow = 0; }
        }
        self.trim();
    }
    /// Binary long division remainder. `m` must be non-zero.
    fn modulo(&self, m: &Big) -> Big {
        let mut r = Big(Vec::new());
        for i in (0..self.bits()).rev() {
            r.shl1_or(self.bit(i));
            r.trim();
            if r.cmp_big(m) != std::cmp::Ordering::Less { r.sub_assign(m); }
        }
        r
    }
}

// ---- MD5 (RFC 1321) ----

pub fn md5(input: &[u8]) -> [u8; 16] {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    let k: Vec<u32> = (0..64).map(|i| ((i as f64 + 1.0).sin().abs() * 4294967296.0) as u32).collect();
    let (mut a0, mut b0, mut c0, mut d0) = (0x67452301u32, 0xefcdab89u32, 0x98badcfeu32, 0x10325476u32);
    let mut msg = input.to_vec();
    let bit_len = (input.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 { msg.push(0); }
    msg.extend_from_slice(&bit_len.to_le_bytes());
    for chunk in msg.chunks(64) {
        let m: Vec<u32> = (0..16).map(|i| u32::from_le_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]])).collect();
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i / 16 {
                0 => ((b & c) | (!b & d), i),
                1 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                2 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | !d), (7 * i) % 16),
            };
            let f2 = f.wrapping_add(a).wrapping_add(k[i]).wrapping_add(m[g]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(f2.rotate_left(S[i]));
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }
    let mut out = [0u8; 16];
    out[..4].copy_from_slice(&a0.to_le_bytes());
    out[4..8].copy_from_slice(&b0.to_le_bytes());
    out[8..12].copy_from_slice(&c0.to_le_bytes());
    out[12..].copy_from_slice(&d0.to_le_bytes());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stock() -> Vec<u8> {
        std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../reference/NissanPatrol_2010_EDC16C41_392203.bin")).unwrap()
    }

    #[test]
    fn md5_rfc1321_vectors() {
        assert_eq!(hex(&md5(b"")), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(hex(&md5(b"abc")), "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(hex(&md5(b"12345678901234567890123456789012345678901234567890123456789012345678901234567890")), "57edf4a22be3c955ac49da2e2107b67a");
    }

    #[test]
    fn bigint_small_modexp() {
        let n = Big::from_be(&[0x0B, 0xB5]); // 2997
        let s = Big::from_be(&[0x04, 0xD2]); // 1234
        let r = s.mul(&s).modulo(&n).mul(&s).modulo(&n);
        assert_eq!(r.to_be(2), (1234u64.pow(3) % 2997).to_be_bytes()[6..].to_vec());
    }

    #[test]
    fn stock_392203_signatures_pass() {
        let r = check(&stock());
        assert_eq!(r.overall, "PASS", "{:?}", r);
        assert!(r.keys_found.contains(&0x3DA00));
        let cal = r.blocks.iter().find(|b| b.start == 0x1C0000).unwrap();
        assert_eq!((cal.end, cal.signature_at, cal.key_at), (0x1FDFFF, Some(0x1FDF7C), Some(0x3DA00)));
        assert_eq!(cal.status, "PASS");
        let prog = r.blocks.iter().find(|b| b.start == 0x40000).unwrap();
        assert_eq!((prog.signature_at, prog.status.as_str()), (Some(0x19FF7C), "PASS"));
    }

    #[test]
    fn one_cal_byte_flip_fails() {
        let mut d = stock();
        d[0x1F7572] ^= 0x01; // rail pressure setpoint, first cell
        let r = check(&d);
        assert_eq!(r.overall, "FAIL");
        let cal = r.blocks.iter().find(|b| b.start == 0x1C0000).unwrap();
        assert_eq!(cal.status, "FAIL");
        let prog = r.blocks.iter().find(|b| b.start == 0x40000).unwrap();
        assert_eq!(prog.status, "PASS");
    }

    #[test]
    fn non_edc16_is_unknown() {
        let r = check(&vec![0u8; 2 * 1024 * 1024]);
        assert_eq!(r.overall, "UNKNOWN");
        assert!(r.blocks.is_empty());
    }
}
