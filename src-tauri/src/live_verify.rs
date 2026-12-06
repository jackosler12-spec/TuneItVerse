//! Windowed live readback. No import of flash.rs (avoids a module cycle).
use serialport::SerialPort;
use crate::vpw::{request_response, build_mode3c_read_block, parse_mode3c_response};

#[derive(Debug, Clone)]
pub struct LiveWindow { pub label: String, pub offset: usize, pub data: Vec<u8>, pub method: String }

#[derive(Debug, Clone)]
pub struct WindowBackup {
    pub failed: bool,
    pub path: String,
    pub bytes: u32,
    pub crc32: Option<u32>,
    pub notes: String,
}

fn crc32_ieee(data: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &byte in data {
        crc ^= byte as u32;
        for _ in 0..8 { if crc & 1 != 0 { crc = (crc >> 1) ^ 0xEDB8_8320; } else { crc >>= 1; } }
    }
    !crc
}

/// File offset for a live window. `None` when the address is outside the image —
/// never fall back to offset 0 (that compares unrelated bytes).
fn window_offset(addr: u32, written_len: usize) -> Option<usize> {
    if (addr as usize) < written_len { Some(addr as usize) } else { None }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LiveProto { GmVpw, BoschUdsKwp }

/// Calibration address + protocol for a known family. Unknown families are an
/// explicit error: no GM/P01 default.
pub fn live_address_plan(ecu_family: &str) -> Result<(u32, LiveProto), String> {
    let fam = ecu_family.trim().to_ascii_uppercase();
    if fam.is_empty() || fam == "UNKNOWN" {
        return Err("ECU family unknown. Identify the ECU/OS first; live verify/compare refused.".into());
    }
    let proto = if fam.contains("EDC") || fam.contains("MED") || fam.contains("ME7") || fam.contains("BOSCH") || fam.contains("DELPHI") || fam.contains("DCM") {
        Some(LiveProto::BoschUdsKwp)
    } else if fam.contains("P01") || fam.contains("P59") || fam.starts_with("GM") {
        Some(LiveProto::GmVpw)
    } else { None };
    if let Some(proto) = proto {
        let addr = crate::ecu_database::flash_cal_address(ecu_family)?;
        return Ok((addr, proto));
    }
    Err(format!("No live-read address plan for family {}. Refusing.", ecu_family))
}

pub fn probe_live_windows(port: &mut Box<dyn SerialPort + Send>, ecu_family: &str, written_len: usize, logs: &mut Vec<String>) -> Result<Vec<LiveWindow>, String> {
    let (cal_addr, proto) = live_address_plan(ecu_family)?;
    let mut out = Vec::new();
    let starts = [(cal_addr, "cal_start"), (cal_addr.saturating_add(0x1000), "cal_plus_4k")];
    let use_elm = true;

    if proto == LiveProto::GmVpw {
        for (addr, label) in &starts {
            match request_response(port, &build_mode3c_read_block(*addr, 64)) {
                Ok(resp) => match parse_mode3c_response(&resp) {
                    Ok(data) if !data.is_empty() => {
                        logs.push(format!("Mode 3C answered at 0x{:06X} ({} bytes)", addr, data.len()));
                        match window_offset(*addr, written_len) { Some(offset) => out.push(LiveWindow { label: label.to_string(), offset, data, method: "VPW Mode 3C".into() }), None => logs.push(format!("Window 0x{:06X} outside {}-byte image; skipped", addr, written_len)) }
                    }
                    Ok(_) => logs.push(format!("Mode 3C empty at 0x{:06X}", addr)),
                    Err(e) => logs.push(format!("Mode 3C parse at 0x{:06X}: {}", addr, e)),
                },
                Err(e) => logs.push(format!("Mode 3C no answer at 0x{:06X}: {}", addr, e)),
            }
        }
    }

    if proto == LiveProto::BoschUdsKwp {
        for (addr, label) in &starts {
            match crate::uds::read_memory_by_address(port, crate::uds::Alfi::ADDR4_SIZE2, *addr, 64, use_elm) {
                Ok(data) if !data.is_empty() => {
                    logs.push(format!("UDS 0x23 ISO-TP answered at 0x{:06X} ({} bytes)", addr, data.len()));
                    match window_offset(*addr, written_len) { Some(offset) => out.push(LiveWindow { label: label.to_string(), offset, data, method: "UDS 0x23 ISO-TP".into() }), None => logs.push(format!("Window 0x{:06X} outside {}-byte image; skipped", addr, written_len)) }
                }
                Ok(_) => logs.push(format!("UDS 0x23 empty at 0x{:06X}", addr)),
                Err(e) => logs.push(format!("UDS 0x23 at 0x{:06X}: {}", addr, e)),
            }
        }
        for (addr, label) in &starts {
            match crate::kwp::kwp_read_memory(port, *addr, 64) {
                Ok(data) if data.len() > 4 => {
                    logs.push(format!("KWP 0x23 answered at 0x{:06X} ({} bytes)", addr, data.len()));
                    match window_offset(*addr, written_len) { Some(offset) => out.push(LiveWindow { label: format!("{}_kwp", label), offset, data, method: "KWP 0x23".into() }), None => logs.push(format!("Window 0x{:06X} outside {}-byte image; skipped", addr, written_len)) }
                }
                Ok(_) => logs.push(format!("KWP 0x23 short at 0x{:06X}", addr)),
                Err(e) => logs.push(format!("KWP 0x23 at 0x{:06X}: {}", addr, e)),
            }
        }
    }
    Ok(out)
}

pub fn compare_windows(written: &[u8], windows: &[LiveWindow], logs: &mut Vec<String>) -> Result<(u32, bool), String> {
    let expected = crc32_ieee(written);
    if windows.is_empty() { return Err("No Mode 23 / Mode 3C / KWP 0x23 windows. Kernel or UDS session required.".into()); }
    let mut matched = 0usize; let mut compared = 0usize;
    for w in windows {
        let end = (w.offset + w.data.len()).min(written.len());
        if w.offset >= written.len() || end <= w.offset { continue; }
        let slice = &written[w.offset..end];
        let n = slice.len().min(w.data.len());
        compared += n;
        matched += slice.iter().zip(w.data.iter()).take(n).filter(|(a,b)| a==b).count();
        logs.push(format!("Live window {} @0x{:06X} {} bytes via {}", w.label, w.offset, w.data.len(), w.method));
    }
    if compared == 0 { return Err("Windows returned but none overlapped the written image.".into()); }
    let ok = matched == compared && compared >= 16;
    logs.push(format!("Live compare {} / {} bytes (verified_live={}) expected_crc=0x{:08X}", matched, compared, ok, expected));
    Ok((expected, ok))
}

pub fn attempt_live_backup(port: &mut Box<dyn SerialPort + Send>, ecu_family: &str, expected_len: usize, logs: &mut Vec<String>) -> WindowBackup {
    // Try bulk Mode 23 first for UDS families. Result is PartialDidOnly in flash.rs regardless of length.
    if let Ok(full) = bulk_mode23_dump(port, ecu_family, expected_len, logs) {
        if full.len() == expected_len {
            let crc = crc32_ieee(&full);
            logs.push("Bulk Mode 23 dump returned full length — PartialDidOnly (no OS ID / checksum verification; never FullImage). Hardware unverified.".into());
            return WindowBackup {
                failed: false,
                path: "bulk-mode23-full".into(),
                bytes: full.len() as u32,
                crc32: Some(crc),
                notes: format!("{} bytes via repeated Mode 23. PartialDidOnly: not a verified full-image backup; write gate refuses it. Not hardware-tested.", full.len()),
            };
        }
    }
    let windows = match probe_live_windows(port, ecu_family, expected_len.max(1), logs) {
        Ok(w) => w,
        Err(e) => return WindowBackup { failed: true, path: String::new(), bytes: 0, crc32: None, notes: e },
    };
    if windows.is_empty() {
        return WindowBackup { failed: true, path: String::new(), bytes: 0, crc32: None, notes: "No Mode 23 / 3C windows. Not a full-image backup.".into() };
    }
    let mut crc_src = Vec::new();
    for w in &windows { crc_src.extend_from_slice(&w.data); }
    WindowBackup {
        failed: false,
        path: format!("live-windows:{}", windows.len()),
        bytes: crc_src.len() as u32,
        crc32: Some(crc32_ieee(&crc_src)),
        notes: format!("Collected {} bytes across {} live windows. PartialDidOnly — not a full flash dump.", crc_src.len(), windows.len()),
    }
}

#[cfg(test)]
mod family_plan_tests {
    use super::*;
    #[test]
    fn unknown_family_refused_no_p01_default() {
        for f in ["", "UNKNOWN", "unknown", "HONDA_KEIHIN", "TRANSTRON_4HK1", "SOMETHING"] {
            assert!(live_address_plan(f).is_err(), "{f} must not default");
        }
    }
    #[test]
    fn known_families_plan() {
        assert_eq!(live_address_plan("P01_0411").unwrap(), (0x8000, LiveProto::GmVpw));
        // No authoritative EDC16C41 segment in the repo → refused.
        assert!(live_address_plan("EDC16C41").is_err());
        // No DB address entry → refused (was hardcoded 0x18000).
        assert!(live_address_plan("ME7_COMMON").is_err());
    }
    #[test]
    fn window_offset_never_falls_back_to_zero() {
        assert_eq!(window_offset(0x80000, 0x1000), None);
        assert_eq!(window_offset(0x100, 0x1000), Some(0x100));
    }
}

/// Chunked read loop behind `bulk_mode23_dump`. Each chunk gets up to 3 attempts;
/// after the 2nd failure the chunk size halves (256 -> 128 -> 64) and the 3rd
/// attempt re-requests the *same offset* at the smaller size, so the fallback
/// actually applies to the chunk that failed. Any chunk that still fails aborts.
pub(crate) fn adaptive_chunked_read<F>(
    base_addr: u32,
    expected_len: usize,
    logs: &mut Vec<String>,
    mut read: F,
) -> Result<(Vec<u8>, usize), String>
where
    F: FnMut(u32, u32) -> Result<Vec<u8>, String>,
{
    let mut chunk = 256u32;
    let mut image = vec![0u8; expected_len];
    let mut collected = 0usize;
    let mut off = 0usize;
    let mut next_progress = 32 * 1024;
    while off < expected_len {
        let addr = base_addr.saturating_add(off as u32);
        let mut got: Option<usize> = None;
        for attempt in 1..=3 {
            let this_len = ((expected_len - off) as u32).min(chunk);
            match read(addr, this_len) {
                Ok(data) if data.len() as u32 == this_len => {
                    let end = off + data.len();
                    if end <= expected_len {
                        image[off..end].copy_from_slice(&data);
                        collected += data.len();
                        got = Some(data.len());
                        break;
                    }
                }
                Ok(data) => {
                    logs.push(format!("Short response at 0x{:X} attempt {}: got {} expected {}", addr, attempt, data.len(), this_len));
                }
                Err(e) => {
                    logs.push(format!("Mode 23 failed at 0x{:X} attempt {}: {}", addr, attempt, e));
                }
            }
            if attempt == 2 && chunk > 64 {
                chunk /= 2;
                logs.push(format!("Reducing chunk size to {} after failures", chunk));
            }
        }
        let Some(n) = got else {
            return Err(format!("Bulk dump aborted at offset 0x{:X} after retries", off));
        };
        off += n;
        if off >= next_progress || off == expected_len {
            logs.push(format!("Progress: {} / {} bytes (chunk {})", collected, expected_len, chunk));
            next_progress = off + 32 * 1024;
        }
    }
    Ok((image, collected))
}

#[cfg(test)]
mod adaptive_chunk_tests {
    use super::adaptive_chunked_read;

    #[test]
    fn falls_back_to_smaller_chunk_on_the_failing_offset() {
        // ECU that refuses anything over 128 bytes.
        let mut sizes = Vec::new();
        let mut logs = Vec::new();
        let (img, n) = adaptive_chunked_read(0x1000, 1024, &mut logs, |addr, len| {
            sizes.push(len);
            if len > 128 { return Err("NRC 0x31".into()); }
            Ok((0..len).map(|i| ((addr - 0x1000 + i) & 0xFF) as u8).collect())
        }).expect("fallback to 128 must let the dump complete");
        assert_eq!(n, 1024);
        assert_eq!(&sizes[..3], &[256, 256, 128]);
        assert!(img.iter().enumerate().all(|(i, b)| *b == (i & 0xFF) as u8));
    }

    #[test]
    fn aborts_when_even_smallest_chunk_fails() {
        let mut logs = Vec::new();
        let r = adaptive_chunked_read(0, 512, &mut logs, |_, len| {
            if len > 32 { Err("NRC 0x31".into()) } else { Ok(vec![0; len as usize]) }
        });
        assert!(r.is_err());
    }

    #[test]
    fn short_reply_is_never_counted() {
        let mut logs = Vec::new();
        let r = adaptive_chunked_read(0, 256, &mut logs, |_, len| Ok(vec![0; (len - 1) as usize]));
        assert!(r.is_err());
    }
}

/// Attempt a full-image bulk dump via repeated UDS Mode 23 (ReadMemoryByAddress).
/// Adaptive chunk size (starts at 256, falls back to 128/64 on failure). Retries each chunk up to 3 times.
/// Returns Ok(full_image) only if every chunk succeeds and total == expected_len.
/// Otherwise Err with reason. Honest: many ECUs refuse large ranges or require programming session + unlock.
pub fn bulk_mode23_dump(
    port: &mut Box<dyn SerialPort + Send>,
    ecu_family: &str,
    expected_len: usize,
    logs: &mut Vec<String>,
) -> Result<Vec<u8>, String> {
    if expected_len == 0 || expected_len > 4 * 1024 * 1024 {
        return Err("Refusing bulk dump: invalid expected length".into());
    }
    let (base_addr, proto) = live_address_plan(ecu_family)?;
    if proto != LiveProto::BoschUdsKwp {
        return Err("Bulk Mode 23 dump only for Bosch/UDS families in this pass".into());
    }
    logs.push(format!("Starting adaptive bulk Mode 23 dump for {} ({} bytes, base 0x{:X})", ecu_family, expected_len, base_addr));
    let (image, collected) = adaptive_chunked_read(base_addr, expected_len, logs, |addr, len| {
        crate::uds::read_memory_by_address(port, crate::uds::Alfi::ADDR4_SIZE2, addr, len, true)
    })?;
    if collected == expected_len {
        logs.push(format!("Bulk Mode 23 dump complete: {} bytes collected", collected));
        Ok(image)
    } else {
        Err(format!("Bulk dump incomplete: collected {} of {} bytes", collected, expected_len))
    }
}
