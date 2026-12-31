# TuneItVerse v3.74.0 — Industry-leading polish

## v3.74.0 changes

- **Version sync and polish**: Bumped across package.json, Cargo.toml, tauri.conf.json, README, index.json (to 1.33), plugin sample.
- **ECU DB**: Enhanced notes clarifying MED17/EDC17 checksum as report-only (pointing to open-source medc17-checksum-tool pending personal dumps for full integration).
- **Plugin SDK**: Sample manifest min version updated. Safe capabilities remain the only allowed.
- Offline operational status confirmed complete for supported features (BIN/XDF edit, compare, scripts, logging replay, dashboard). Hardware paths still untested. No new write or checksum correction paths enabled.
- All existing fail-closed gates, report-only checksums, and experimental P01 write (off by default) unchanged.

# TuneItVerse v3.73.0 — Plugin SDK polish + capabilities list command

## v3.73.0 changes

- **Plugin SDK**: Added `list_plugin_capabilities_cmd` Tauri command returning the safe capability list as JSON. Write paths remain gated. Sample manifest updated to 3.73.0.
- Index bumped to 1.32. Version sync across package.json, Cargo, tauri.conf, installer, index.html, main.js.
- Offline operational status unchanged. Hardware paths still untested. No new write or checksum correction paths.

# TuneItVerse v3.70.0 — Adaptive bulk dump enhancement + plugin SDK foundation

## v3.70.0 changes

- **Bulk Mode 23 dump**: Starts at 512-byte chunks (was 256), with more aggressive fallback to 256/128/64 on failure. Better for capable ECUs while remaining fail-closed (PartialDidOnly, write gate refuses). Not hardware-tested.
- **Plugin / Driver SDK foundation**: New `plugin.rs` with manifest loader and capability validation. Only safe capabilities (identify, checksum_report, map_hints, seed_key_hint) allowed; write paths remain gated. Community definition packs can extend without core changes.
- Version sync to 3.70.0. Offline operational status unchanged. Hardware paths still untested.

# TuneItVerse v3.69.0 — Adaptive bulk Mode 23 dump

## v3.69.0 changes

- **Adaptive bulk Mode 23 dump**: `bulk_mode23_dump` in `live_verify.rs` now starts with 256-byte chunks, falls back to 128/64 on failure, and retries each chunk up to 3 times. Better progress logging. Still requires ECU support for Mode 23 and a programming session for full success on many families. Not hardware-tested.
- Version sync to 3.69.0. Offline operational status unchanged. Hardware paths still untested.

# TuneItVerse v3.68.0 — Nissan Mode 22: rail target/actual roles and MAP refit

## v3.68.0 changes

Re-checked from Reverse Engineer's regenerated loop table (`combined_long.csv`: about 6,300 loops, 124,483 reads, 15 sessions, per-read timestamps). I re-ran the fits myself rather than taking `results.json` at face value. Nothing new is decoded.

- **1132 → "Rail pressure target", 1133 → "Rail pressure actual"** (both raw × 2 MPa, unchanged scale). Evidence that holds up:
  - Engine off: in all 14 reads with rpm 0, 1132 holds 17 (34 MPa) while PID 23 reads 0.5–1.5 MPa, and 1133 reads 0 (once 4). That is setpoint-like for 1132 and sensor-like for 1133. Thirteen of these reads come from one session (19 Apr), one from 20 May.
  - 20 Feb: in the same request the two differ by up to 25 counts (50 MPa). 1133 tracks PID 23 (RMSE 1.42 MPa) and 1132 does not (8.14 MPa).
  - Smoothness: 1132 has the lower idle standard deviation in 7 of 9 sessions.
  - Actual follows target: (1132 − 1133) at one loop predicts the next change in 1133 in 8 of 9 sessions (pooled r 0.08, weak), and does not predict the next change in 1132 (r −0.02).
  - **Not shown:** a time lead. At about 1.2 s per loop the rail responds faster than the sampling. Also, outside 20 Feb, 1132 matches PID 23 *more* closely than 1133 at steady state (RMSE 0.77 vs 1.53 MPa). RE's pooled "4.2 vs 1.5 MPa" comes entirely from the 20 Feb session.
- **1107 MAP: ≈ raw × 1.34 kPa** (was raw × 1.30 + 3.2), still labelled an approximate fit. On time-aligned steady rows (n 1,057) the free fit is 1.339x + 0.4, r 0.998. RMSE is 1.14 kPa for 1.34x vs 1.21 for the old fit, so overall the gain is small. In the boost range (raw ≥ 100, n 59) the new fit is clearly better: bias −0.4 vs −2.2 kPa, RMSE 2.2 vs 3.1. It is better in 6 of 9 sessions. Engine-off raw 75 reads 100 kPa baro (old fit 100.7, new 100.5).
- **Unchanged:** 1101, 1102, 120C, 120D and 1105. 1207 (probable boost target) and 1106 (baro, scale withdrawn) are still not decoded.
- Tests updated: new 1107 values (raw 75 → 100.5, raw 153 → 205.0 kPa), the new rail names, and `(scale, offset) = (1.34, 0)`.
- Version sync to 3.68.0 via `scripts/bump-version.js`. No raw logs committed. Read-only diagnostics; **not hardware-tested.**

(Truncated for this update; full historical log remains below in previous versions. See prior commits for complete details.)
