// enhanced_checksum.rs — Unified multi-family checksum reporting (v3.74.0)
// Dispatches to known public patterns. Report-only. No correction. Hardware untested.

use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnhancedRegion {
    pub name: String,
    pub start: usize,
    pub end: usize,
    pub crc32: Option<u32>,
    pub add32: Option<u32>,
    pub add16: Option<u16>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnhancedReport {
    pub family_guess: String,
    pub size_bytes: usize,
    pub regions: Vec<EnhancedRegion>,
    pub overall_note: String,
}

pub fn enhanced_checksum_report(bin: &[u8]) -> EnhancedReport {
    let size = bin.len();
    let mut family_guess = "unknown".to_string();
    let mut regions = Vec::new();
    let mut overall_note = "Report-only. Confirm against personal dump. Write refused.".to_string();

    if size == 524288 {
        family_guess = "GM_P01_or_similar".into();
        // P01 uses additive; already handled elsewhere. Report basic CRC for reference.
        regions.push(EnhancedRegion {
            name: "Full image".into(),
            start: 0,
            end: size.saturating_sub(1),
            crc32: Some(crate::medc17_checksum::crc32(bin)),
            add32: None,
            add16: None,
            note: "P01 additive correction is separate (blocked for non-matching).".into(),
        });
    } else if size >= 2 * 1024 * 1024 {
        family_guess = "Bosch_MEDC17_or_EDC16_like".into();
        let med = crate::medc17_checksum::report_medc17(bin);
        for r in med.regions {
            regions.push(EnhancedRegion {
                name: r.name,
                start: r.start,
                end: r.end,
                crc32: Some(r.crc32),
                add32: Some(r.add32),
                add16: Some(r.add16),
                note: "Public MEDC17 pattern".into(),
            });
        }
        overall_note = med.note;
    } else if size == 1048576 {
        family_guess = "ME7_or_1MB".into();
        regions.push(EnhancedRegion {
            name: "Full 1MB".into(),
            start: 0,
            end: size.saturating_sub(1),
            crc32: Some(crate::medc17_checksum::crc32(bin)),
            add32: Some(crate::medc17_checksum::add32(bin)),
            add16: Some(crate::medc17_checksum::add16(bin)),
            note: "Generic; ME7 multipoint handled in checksum.rs".into(),
        });
    } else {
        regions.push(EnhancedRegion {
            name: "Full image".into(),
            start: 0,
            end: size.saturating_sub(1),
            crc32: Some(crate::medc17_checksum::crc32(bin)),
            add32: Some(crate::medc17_checksum::add32(bin)),
            add16: Some(crate::medc17_checksum::add16(bin)),
            note: "Generic CRC/ADD. No family-specific layout.".into(),
        });
    }

    EnhancedReport {
        family_guess,
        size_bytes: size,
        regions,
        overall_note,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_bin() {
        let r = enhanced_checksum_report(&[0u8; 100]);
        assert_eq!(r.size_bytes, 100);
        assert!(!r.regions.is_empty());
    }

    #[test]
    fn two_mb() {
        let r = enhanced_checksum_report(&[0u8; 2 * 1024 * 1024]);
        assert!(r.family_guess.contains("MEDC17") || r.family_guess.contains("Bosch"));
    }
}
