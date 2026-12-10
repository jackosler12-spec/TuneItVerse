# TuneItVerse v3.71.0 — Fix bulk Mode 23 dump + EDC16C41 cal segment

## v3.71.0 changes

- **Critical fix**: bulk_mode23_dump in live_verify.rs had invalid Rust syntax from a previous adaptive edit (broken if statements). Fixed the adaptive chunk reduction logic. Code now compiles.
- **Bulk dump starts at address 0** for full-image UDS Mode 23 dumps (cal segment is only for windowed probes). Still PartialDidOnly; write gate refuses. Not hardware-tested.
- **EDC16C41**: added flash_write_segment for the known calibration region (0x1C0000, length 0x3E000) from the reference image block headers. Enables live window probes and live_address_plan. Write remains not_supported (RSA signature). Bulk dump can now be attempted for the family.
- Version sync to 3.71.0. Offline tools, P01 experimental write, EDC16 report-only checksum unchanged. Hardware paths still untested.

# TuneItVerse v3.70.0 — Adaptive bulk dump enhancement + plugin SDK foundation

## v3.70.0 changes

- **Bulk Mode 23 dump**: Starts at 512-byte chunks (was 256), with more aggressive fallback to 256/128/64 on failure. Better for capable ECUs while remaining fail-closed (PartialDidOnly, write gate refuses). Not hardware-tested.
- **Plugin / Driver SDK foundation**: New `plugin.rs` with manifest loader and capability validation. Only safe capabilities (identify, checksum_report, map_hints, seed_key_hint) allowed; write paths remain gated. Community definition packs can extend without core changes.
- Version sync to 3.70.0. Offline operational status unchanged. Hardware paths still untested.

# TuneItVerse v3.69.0 — Adaptive bulk Mode 23 dump

## v3.69.0 changes

- **Adaptive bulk Mode 23 dump**: `bulk_mode23_dump` in `live_verify.rs` now starts with 256-byte chunks, falls back to 128/64 on failure, and retries each chunk up to 3 times. Better progress logging. Still requires ECU support for Mode 23 and a programming session for full success on many families. Not hardware-tested.
- Version sync to 3.69.0. Offline operational status unchanged. Hardware paths still untested.
