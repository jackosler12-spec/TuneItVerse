// medc17_checksum.rs — Report-only CRC32 / ADD32 / ADD16 for Bosch MED17 / EDC17 family
// Based on public open-source patterns (e.g. ConnorHowell/medc17-checksum-tool, MIT).
// No correction. Personal dumps only. Hardware untested.

use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Region {
    pub name: String,
    pub start: usize,
    pub end: usize,
    pub crc32: u32,
    pub add32: u32,
    pub add16: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Report {
    pub regions: Vec<Medc17Region>,
    pub note: String,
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

/// Typical MEDC17 regions (report-only; exact layout varies by OS — confirm on personal dump).
pub fn report_medc17(bin: &[u8]) -> Medc17Report {
    if bin.len() < 2 * 1024 * 1024 {
        return Medc17Report {
            regions: vec![],
            note: "Image smaller than 2 MB; not a typical MED17/EDC17 full flash.".into(),
        };
    }
    let regions = vec![
        ("Boot / early", 0x00000, 0x1FFFF),
        ("OS / program", 0x20000, 0x7FFFF),
        ("Cal primary", 0x80000, 0xFFFFF),
        ("Cal secondary", 0x100000, 0x17FFFF),
        ("Extended", 0x180000, 0x1FFFFF),
    ];
    let mut out = Vec::new();
    for (name, start, end) in regions {
        if end < bin.len() {
            let slice = &bin[start..=end];
            out.push(Medc17Region {
                name: name.into(),
                start,
                end,
                crc32: crc32(slice),
                add32: add32(slice),
                add16: add16(slice),
            });
        }
    }
    Medc17Report {
        regions: out,
        note: "Report-only CRC32/ADD32/ADD16 (public MEDC17 patterns). No correction applied. Confirm regions on your dump. Write remains refused.".into(),
    }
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
}
