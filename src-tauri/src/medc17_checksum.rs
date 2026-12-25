//! Report-only MEDC17 (MED17 / EDC17) checksum patterns.
//! Public community patterns: CRC32 (poly 0xEDB88320), ADD32, ADD16, and CRC16-CCITT.
//! No correction or re-signing. Confirm regions on a personal dump before relying on numbers.
//! Write paths remain refused.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Region {
    pub name: String,
    pub start: usize,
    pub end: usize,
    pub crc32: u32,
    pub add32: u32,
    pub add16: u16,
    pub crc16: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Report {
    pub regions: Vec<Medc17Region>,
    pub note: String,
    pub total_size: usize,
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

/// CRC16-CCITT (poly 0x1021, init 0xFFFF).
pub fn crc16_ccitt(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &b in data {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            if crc & 0x8000 != 0 {
                crc = (crc << 1) ^ 0x1021;
            } else {
                crc <<= 1;
            }
        }
    }
    crc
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
/// Expanded with finer calibration windows commonly seen in community dumps.
pub fn report_medc17(bin: &[u8]) -> Medc17Report {
    let size = bin.len();
    if size < 1_048_576 {
        return Medc17Report {
            regions: vec![],
            note: "Image smaller than 1 MB; not a typical MED17/EDC17 full flash.".into(),
            total_size: size,
        };
    }
    let regions = vec![
        ("Boot / early", 0x00000, 0x1FFFF),
        ("OS / program low", 0x20000, 0x3FFFF),
        ("OS / program high", 0x40000, 0x7FFFF),
        ("Cal primary A", 0x80000, 0xBFFFF),
        ("Cal primary B", 0xC0000, 0xFFFFF),
        ("Cal secondary", 0x100000, 0x17FFFF),
        ("Extended / end", 0x180000, 0x1FFFFF.min(size.saturating_sub(1))),
    ];
    let mut out = Vec::new();
    for (name, start, end) in regions {
        if start < size && end < size && start <= end {
            let slice = &bin[start..=end];
            out.push(Medc17Region {
                name: name.into(),
                start,
                end,
                crc32: crc32(slice),
                add32: add32(slice),
                add16: add16(slice),
                crc16: crc16_ccitt(slice),
            });
        }
    }
    Medc17Report {
        regions: out,
        note: "Report-only CRC32 / CRC16-CCITT / ADD32 / ADD16 (public MEDC17 patterns). No correction applied. Confirm regions and polynomials on your personal dump. Write remains refused.".into(),
        total_size: size,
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
    fn crc16_empty() {
        assert_eq!(crc16_ccitt(&[]), 0xFFFF);
    }

    #[test]
    fn report_small() {
        let r = report_medc17(&[0u8; 100]);
        assert!(r.regions.is_empty());
    }

    #[test]
    fn report_2mb_has_regions() {
        let r = report_medc17(&[0u8; 2 * 1024 * 1024]);
        assert!(!r.regions.is_empty());
        assert!(r.total_size == 2 * 1024 * 1024);
    }
}
