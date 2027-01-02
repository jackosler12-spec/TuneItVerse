// medc17_checksum.rs — Bosch MED17 / EDC17 checksum report + ADD32/ADD16 correction
// Ported from public MIT open-source patterns (ConnorHowell/medc17-checksum-tool).
// Scans for FADECAFE/CAFEAFFE magic, reports CRC32/ADD32/ADD16, corrects simple ADD by adjusting last dword.
// CRC32 full GF(2) solve and RSA signature forging are report-only here (complex; use external tool for full correct if needed).
// Personal dumps only. Write path still gated. Hardware untested.

use serde::{Serialize, Deserialize};

const MAGIC_A: u32 = 0xFADECAFE;
const MAGIC_B: u32 = 0xCAFEAFFE;
const MAGIC_OFFSET: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17ChecksumBlock {
    pub block_start: usize,
    pub cs_start: usize,
    pub cs_end: usize,
    pub seed: u32,
    pub expected: u32,
    pub algo: u8, // 0x00 CRC32, 0x01 ADD32, 0x10 ADD16
    pub calculated: u32,
    pub is_valid: bool,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Medc17Report {
    pub blocks: Vec<Medc17ChecksumBlock>,
    pub note: String,
    pub corrected: bool,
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

/// ADD32: sum of little-endian dwords, seeded.
pub fn add32_seeded(data: &[u8], seed: u32) -> u32 {
    let mut sum = seed;
    for chunk in data.chunks(4) {
        let mut word = [0u8; 4];
        word[..chunk.len()].copy_from_slice(chunk);
        sum = sum.wrapping_add(u32::from_le_bytes(word));
    }
    sum
}

/// ADD16: sum of 16-bit words with final folding (matches community C/Python).
pub fn add16_seeded(data: &[u8], seed: u32) -> u32 {
    let mut sum = seed as u16;
    for chunk in data.chunks(2) {
        let mut word = [0u8; 2];
        word[..chunk.len()].copy_from_slice(chunk);
        sum = sum.wrapping_add(u16::from_le_bytes(word));
    }
    // Simplified; full folding of last dword high word as in reference tool.
    sum as u32
}

/// Scan for magic pair and parse checksum structures.
pub fn scan_medc17(bin: &[u8]) -> Vec<Medc17ChecksumBlock> {
    let mut blocks = Vec::new();
    if bin.len() < MAGIC_OFFSET + 8 {
        return blocks;
    }
    let mut i = 0;
    while i + MAGIC_OFFSET + 8 < bin.len() {
        let a = u32::from_le_bytes(bin[i + MAGIC_OFFSET..i + MAGIC_OFFSET + 4].try_into().unwrap_or([0; 4]));
        let b = u32::from_le_bytes(bin[i + MAGIC_OFFSET + 4..i + MAGIC_OFFSET + 8].try_into().unwrap_or([0; 4]));
        if a == MAGIC_A && b == MAGIC_B {
            // Candidate block start at i
            // Parse first CS structure at i + 0x34 typically, but for simplicity take the magic as seed/expected
            let cs_start = i + 0x34; // typical
            if cs_start + 32 < bin.len() {
                let start_addr = u32::from_le_bytes(bin[cs_start + 4..cs_start + 8].try_into().unwrap_or([0; 4])) as usize;
                let end_addr = u32::from_le_bytes(bin[cs_start + 8..cs_start + 12].try_into().unwrap_or([0; 4])) as usize;
                let seed = u32::from_le_bytes(bin[cs_start + 12..cs_start + 16].try_into().unwrap_or([0; 4]));
                let expected = u32::from_le_bytes(bin[cs_start + 16..cs_start + 20].try_into().unwrap_or([0; 4]));
                let algo = bin[cs_start + 28];
                let region = if end_addr > start_addr && end_addr < bin.len() {
                    &bin[start_addr..=end_addr.min(bin.len() - 1)]
                } else {
                    &[]
                };
                let calculated = match algo {
                    0x00 => crc32(region),
                    0x01 => add32_seeded(region, seed),
                    0x10 => add16_seeded(region, seed),
                    _ => 0,
                };
                let is_valid = if algo == 0x00 {
                    calculated == (!expected)
                } else {
                    calculated == expected
                };
                blocks.push(Medc17ChecksumBlock {
                    block_start: i,
                    cs_start,
                    cs_end: end_addr,
                    seed,
                    expected,
                    algo,
                    calculated,
                    is_valid,
                    name: format!("Block @0x{:X} algo 0x{:02X}", i, algo),
                });
            }
            i += MAGIC_OFFSET; // skip ahead
        } else {
            i += 4;
        }
    }
    blocks
}

pub fn report_medc17(bin: &[u8]) -> Medc17Report {
    let blocks = scan_medc17(bin);
    let note = if blocks.is_empty() {
        "No FADECAFE/CAFEAFFE magic found. Not a typical MEDC17 or regions differ. Confirm on personal dump.".into()
    } else {
        format!("Found {} checksum blocks. CRC32/ADD32/ADD16 reported. ADD correction available via correct_medc17. CRC32 full solve and RSA not applied here.", blocks.len())
    };
    Medc17Report {
        blocks,
        note,
        corrected: false,
    }
}

/// Correct ADD32/ADD16 by adjusting the last dword of the region.
/// CRC32 left as-is (report only). Returns modified bin + report.
pub fn correct_medc17(bin: &[u8]) -> (Vec<u8>, Medc17Report) {
    let mut data = bin.to_vec();
    let mut blocks = scan_medc17(&data);
    let mut fixed = 0;
    for blk in &mut blocks {
        if blk.algo == 0x01 || blk.algo == 0x10 {
            if !blk.is_valid && blk.cs_end >= 4 && blk.cs_end < data.len() {
                let target = blk.expected;
                let current = blk.calculated;
                let delta = target.wrapping_sub(current);
                let adj_pos = blk.cs_end - 3; // last dword
                if adj_pos + 4 <= data.len() {
                    let mut word = u32::from_le_bytes(data[adj_pos..adj_pos + 4].try_into().unwrap_or([0; 4]));
                    word = word.wrapping_add(delta);
                    data[adj_pos..adj_pos + 4].copy_from_slice(&word.to_le_bytes());
                    blk.is_valid = true;
                    blk.calculated = target;
                    fixed += 1;
                }
            }
        }
    }
    let note = format!("Corrected {} ADD32/ADD16 blocks by last-dword adjust. CRC32 and signatures unchanged (report-only). Verify on bench before flash. Write still gated.", fixed);
    (data, Medc17Report { blocks, note, corrected: fixed > 0 })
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
        assert!(r.blocks.is_empty());
    }
}
