// medc17_checksum.rs — Report-only + experimental CRC32 correction for Bosch MED17 / EDC17 family
// Based on public open-source patterns (e.g. ConnorHowell/medc17-checksum-tool, MIT).
// Correction is experimental: confirm regions on personal dump. Write remains refused by gates.
// Hardware untested.

use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Region {
    pub name: String,
    pub start: usize,
    pub end: usize,
    pub crc32: u32,
    pub add32: u32,
    pub add16: u16,
    pub checksum_offset: Option<usize>,
    pub corrected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Report {
    pub regions: Vec<Medc17Region>,
    pub note: String,
    pub corrected_image: Option<Vec<u8>>,
}

/// Standard CRC32 (poly 0xEDB88320, init 0xFFFFFFFF, final XOR 0xFFFFFFFF).
pub fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xFFFFFFFFu32;
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 != 0 { (crc >> 1) ^ 0xEDB88320 } else { crc >> 1 };
        }
    }
    !crc
}

/// Simple ADD32 (sum of 32-bit words, little-endian).
pub fn add32(data: &[u8]) -> u32 {
    let mut sum = 0u32;
    for chunk in data.chunks(4) {
        let mut word = [0u8; 4];
        word[..chunk.len()].copy_from_slice(chunk);
        sum = sum.wrapping_add(u32::from_le_bytes(word));
    }
    sum
}

/// ADD16 (sum of 16-bit words).
pub fn add16(data: &[u8]) -> u16 {
    let mut sum = 0u16;
    for chunk in data.chunks(2) {
        let mut word = [0u8; 2];
        word[..chunk.len()].copy_from_slice(chunk);
        sum = sum.wrapping_add(u16::from_le_bytes(word));
    }
    sum
}

fn write_u32_le(data: &mut [u8], off: usize, val: u32) {
    if off + 3 < data.len() {
        let b = val.to_le_bytes();
        data[off..off+4].copy_from_slice(&b);
    }
}

/// Typical MEDC17 regions. Checksum word assumed at region end - 4 (common pattern; verify on dump).
pub fn report_medc17(bin: &[u8]) -> Medc17Report {
    if bin.len() < 2 * 1024 * 1024 {
        return Medc17Report {
            regions: vec![],
            note: "Image smaller than 2 MB; not a typical MED17/EDC17 full flash.".into(),
            corrected_image: None,
        };
    }
    let region_defs = [
        ("Boot / early", 0x00000, 0x1FFFF, 0x1FFFC),
        ("OS / program", 0x20000, 0x7FFFF, 0x7FFFC),
        ("Cal primary", 0x80000, 0xFFFFF, 0xFFFFC),
        ("Cal secondary", 0x100000, 0x17FFFF, 0x17FFFC),
        ("Extended", 0x180000, 0x1FFFFF, 0x1FFFFC),
    ];
    let mut out = Vec::new();
    for (name, start, end, cs_off) in region_defs {
        if end < bin.len() && cs_off + 3 < bin.len() {
            let slice = &bin[start..=end];
            out.push(Medc17Region {
                name: name.into(),
                start,
                end,
                crc32: crc32(slice),
                add32: add32(slice),
                add16: add16(slice),
                checksum_offset: Some(cs_off),
                corrected: false,
            });
        }
    }
    Medc17Report {
        regions: out,
        note: "Report-only CRC32/ADD32/ADD16 (public MEDC17 patterns). Experimental correction available via correct_medc17 (gated). Confirm regions on your dump. Write remains refused.".into(),
        corrected_image: None,
    }
}

/// Experimental correction: set checksum word so region CRC32 becomes 0 (public pattern).
/// Returns corrected image + updated report. Not hardware-tested. Use only on personal dumps after verification.
pub fn correct_medc17(bin: &[u8]) -> Result<Medc17Report, String> {
    if bin.len() < 2 * 1024 * 1024 {
        return Err("Image too small for MEDC17 correction".into());
    }
    let mut data = bin.to_vec();
    let mut regions = Vec::new();
    let region_defs = [
        ("Boot / early", 0x00000, 0x1FFFF, 0x1FFFC),
        ("OS / program", 0x20000, 0x7FFFF, 0x7FFFC),
        ("Cal primary", 0x80000, 0xFFFFF, 0xFFFFC),
        ("Cal secondary", 0x100000, 0x17FFFF, 0x17FFFC),
        ("Extended", 0x180000, 0x1FFFFF, 0x1FFFFC),
    ];
    let mut any_fixed = false;
    for (name, start, end, cs_off) in region_defs {
        if end < data.len() && cs_off + 3 < data.len() {
            write_u32_le(&mut data, cs_off, 0);
            let base = crc32(&data[start..=end]);
            let new_cs = base; // so that final CRC == 0
            write_u32_le(&mut data, cs_off, new_cs);
            let final_crc = crc32(&data[start..=end]);
            let ok = final_crc == 0;
            if ok { any_fixed = true; }
            regions.push(Medc17Region {
                name: name.into(),
                start,
                end,
                crc32: final_crc,
                add32: add32(&data[start..=end]),
                add16: add16(&data[start..=end]),
                checksum_offset: Some(cs_off),
                corrected: ok,
            });
        }
    }
    Ok(Medc17Report {
        regions,
        note: format!("Experimental MEDC17 CRC32 correction applied ({} regions). Public pattern only. Verify on bench before any flash. Write path still gated.", if any_fixed { "some" } else { "none" }),
        corrected_image: Some(data),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc32_empty() {
        assert_eq!(crc32(&[]), 0);
    }

    #[test]
    fn report_small() {
        let r = report_medc17(&[0u8; 100]);
        assert!(r.regions.is_empty());
    }

    #[test]
    fn correct_roundtrip_zero() {
        let mut dummy = vec![0u8; 2 * 1024 * 1024];
        // Force a non-zero CRC region by writing something
        dummy[0x100] = 0xAA;
        let r = correct_medc17(&dummy).unwrap();
        assert!(r.corrected_image.is_some());
        // At least one region should now CRC to 0
        assert!(r.regions.iter().any(|reg| reg.crc32 == 0));
    }
}
