# TuneItVerse v3.74.0 — Enhanced MEDC17 report-only checksum + plugin SDK expansion

## v3.74.0 changes

- **MEDC17 checksum**: Expanded report-only CRC32/ADD32/ADD16 regions in `medc17_checksum.rs` with more community-documented ranges (boot, OS low/high, multiple cal blocks). Still report-only; no correction. Tests added. Personal dumps only.
- **Plugin SDK**: Added `DefinitionPack` struct, `load_definition_pack`, and `validate_definition_pack` in `plugin.rs`. Stricter checks ensure hints only; write remains gated. Sample updated to 3.74.0. Additional tests.
- Index bumped to 1.33. Version sync across package.json, Cargo.toml, README. Offline operational status unchanged. Hardware paths still untested. No new write or checksum correction paths.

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

# TuneItVerse v3.67.0 — Nissan Patrol Mode 22: 8 confirmed DID decodes

## v3.67.0 changes

- **Decodes for 8 DIDs only** (`consult.rs` `PATROL_CONFIRMED_DECODES`, value = raw × scale + offset, raw unsigned big-endian). Each was fitted against the standard Mode 01 PID (or the adapter's ATRV) sampled in the same Car Scanner polling loop on the reference Patrol GU ZD30CRD (cal ID 0VS43B): 3,236 loops over 7 sessions. Fits re-checked on the derived loop table, and a few raw frames from the debug log were spot-checked by hand.
  - 1101 coolant temperature = raw − 40 °C (vs PID 05: r 0.9999, RMSE 0.24 °C, n 2,944). The raw − 50 in public lists reads 10 °C low.
  - 1102 vehicle speed = raw × 2 km/h (vs PID 0D: r 0.9994, RMSE 1.1 km/h).
  - 120D engine speed = raw × 0.78125 rpm and 120C engine speed (fine) = raw × 0.390625 rpm (vs PID 0C on steady rows: r 0.999, RMSE ≈ 31 rpm).
  - 1132 "Rail pressure A" and 1133 "Rail pressure B" = raw × 2 MPa (vs PID 23 on steady rows: r 0.998). One is probably target and one actual; which is which is **not known**, so neither is labelled that way.
  - 1107 "Manifold pressure (approximate fit)" ≈ raw × 1.30 + 3.2 kPa (empirical fit vs PID 0B on steady rows: r 0.992, RMSE 1.8 kPa). The top of the boost range is unchecked.
  - 1105 "Battery voltage (scale provisional)" = raw × 0.08 V (vs ATRV: r 0.92 over only 13.2–14.3 V; ATRV reads about 0.1 V higher).
- **Everything else stays raw.** The 7 probable DIDs (1207, 1208, 1104, 111E, 1106, 111C, 130E) and 17 unknown DIDs get no decode and are still labelled "meaning unknown".
- `NissanIdRead` gains `value` and `units` (set only for the 8). `meaning` is the channel name for those 8 and "supported, meaning unknown" otherwise. The Nissan CAN scan log shows the decoded value next to the raw hex. The `nissan_XXXX` logging channels for the 8 now carry physical units and names; the other 24 are unchanged (raw, off by default).
- `edc16c41_nissan_patrol.json` `nissan_did_observations` marks the 8 as confirmed with formula and units. No raw logs, timestamps or GPS were committed.
- **Scope:** observed on one vehicle and calibration (0VS43B). Not checked on any other Patrol or SW. Read-only diagnostics; no write path changed.
- Tests: one scaling test per DID, replay reads decode 1101/1102 and leave 1104/1147/1207/1208 raw, the scan labels exactly 8 IDs, logging channels carry units for exactly 8.
- Version sync to 3.67.0 via `scripts/bump-version.js`.
- **Not hardware-tested** by the app itself (fits come from Car Scanner logs).

# TuneItVerse v3.66.0 — EDC16C41 392203 maps + report-only RSA signature check

## v3.66.0 changes

- **Bad EDC16C41 map hints removed.** The nine `refined_map_addrs` in `edc16c41_nissan_patrol.json` (0x80000, 0x82000, 0xC0000, 0xC2000, 0xC4000, 0xC6000, 0xC8000, 0xCA000, 0xCC000) and the hardcoded 2 MB size-catalog fallback (0x80000, 0x82000) were deleted. Checked on `reference/NissanPatrol_2010_EDC16C41_392203.bin`: the image's own block headers (magic `FADECAFE CAFEAFFE` at block+0x3C) give program 0x040000–0x19FFFF, an empty block 0x1A0000–0x1BFFFF and calibration 0x1C0000–0x1FDFFF, so all nine addresses are in the program block. Every 4-byte word in the first 512 bytes at each address disassembles as a valid PowerPC instruction in coherent sequences (e.g. 0x80000 `extsh r3,r3; bl 0x6993C; cmpwi r3,0`, 0xC6000 `blr`). Editing them would have corrupted firmware.
- **Bundled XDF for SW 1037392203P493V642.** `reference/ecu_database/xdf/EDC16C41_1037392203P493V642.xdf` (first-party, generated from the in-repo image; names from free public guides cited per table) is compiled in and applied automatically when the cal-block SW id at 0x1C0010 matches. TuneItVerse's own XDF parser loads all 306 tables with nothing skipped. Every axis and data address is inside the signed calibration range 0x1C0000–0x1FDF7B. Every table's inline Bosch header (counts, strictly increasing axes) matches its XDF dims, and no two Z ranges overlap.
  - **Editable (9):** six injector energising-time maps (Z 0x1E6E86, 0x1E7152, 0x1E741E, 0x1E76EA, 0x1E79B6, 0x1E7C82), two main start-of-injection base maps (0x1D2298, 0x1D24DC) and the rail pressure setpoint (0x1F7572). "Editable" means in memory and in an exported file only. Corroboration: injector maps rise with quantity in 304/304 steps and fall with rail pressure; SOI values sit on a 0.5° grid at 0.0234375°/bit (−4…+25°); rail setpoint reads 320…1600 bar and rises with load. The two SOI maps and the rail map are square, so their X-major storage order is inferred from the rest of the block (47 of 50 non-square, non-constant maps are smoother X-major; the 3 exceptions are tiny unknown maps). The injector Z unit is raw (probably µs) and the driver-wish/torque units are unproven.
  - **Read-only (297):** 24 probable tables (named `PROBABLE: …`) and 273 unknown tables. Each carries a `patch_blocked` reason, so the patch command refuses them.
  - Other EDC16C41 SW ids get no tables and a note saying no addresses are guessed.
- **Report-only RSA signature check (`edc16_sig.rs`).** Pure-Rust MD5 and a small big-integer `s^3 mod n`, no new crates. Each block's 128-byte signature at P+8 (P from block+0x48) must decode as `00 01 FF×8 00 ‖ MD5(block start … P+7)` under an embedded RSA-1024 e=3 key (stored after `00000400 00000003`). On the stock reference image both the program block (sig @0x19FF7C) and the calibration block (sig @0x1FDF7C) **PASS** with the key at 0x3DA00 (identical copy at 0x3F598). Flipping one bit at 0x1F7572 makes the calibration block **FAIL** while the program still passes. The checksum side panel and a banner show PASS / FAIL / UNKNOWN. There is no corrector, no re-signing, no bypass, and no new write path. `correct_checksums` still refuses EDC16 and EDC16 write is still `not_supported`.
- **EDC16C41 JSON** now describes the block layout and signature, drops references to files deleted in v3.65.0, and sets `map_hints` to `verified_dump` (addresses checked on the reference image; only 9 tables corroborated).
- **Not checked:** Jack's own ECU (cal ID 0VS43B) runs a different SW, so none of these names or addresses are claimed for it. The two 32-bit words in each block header (e.g. `CD970A7C`) are still unidentified.
- Tests: `edc16_sig` (MD5 vectors, PASS on stock, FAIL after a 1-byte cal flip, UNKNOWN on a blank image); `ecu_database` (306 tables, 9 editable, all others read-only, every address in the cal block, other SW gets nothing, plausible rail/injector values); checksum summary shows the signature result.
- Version sync to 3.66.0 via `scripts/bump-version.js`.
- **Not hardware-tested.**

# TuneItVerse v3.65.0 — reference/ cleanup and debug-log scrub

## v3.65.0 changes

- **Reference cleanup.** Deleted 161 unused or licence-problematic files from `reference/` (Universal Patcher and PCM Hammer C#/XML, TunerPro MDBs and plugins, vendor DLLs including `gmkeylib.dll`, unused P10/P12 kernels, personal EDC16 “working” flash/cal/eeprom images, and a tuner-modified WinOLS 392203 bin). None of those files were loaded at compile, runtime, or test time. `LS1 PCM P01 12225074.bin` was left untouched.
- **Debug log scrub.** `reference/PcmHammer_debugLog_20260504@180810.txt` (still used by a `p01_backup.rs` unit test) had its VIN, PCM serial, Windows username, and personal save path replaced with same-length ASCII placeholders. The same 17-byte VIN and 12-byte serial also appeared as space-separated hex inside one VPW Mode 36 read reply; those bytes were replaced and that frame’s 16-bit block sum was recomputed so all 512 logged read replies still parse. The test was not changed. The file length is unchanged.
- **Car Scanner fixture.** `reference/fixtures/carscanner_long_sample.csv` latitude cells were already zero; left unchanged.
- **Docs.** `reference/README.md` now describes only what remains. Repo `README.md`, `AUDIT.md` and `PRODUCT.md` no longer point at deleted files as if they were still present. Comment-only Rust citations of removed sources now say “(not vendored)” where it was easy to do so.
- **Still vendored (used).** These five files stay because the build or tests load them, and they still have licence or redistribution issues: `tableseek-p01-p59.xml` (GPL-3.0, compiled in), `stockcvn.xml` (GPL-3.0, compiled in), `2byte-keys.txt` (GPL-derived 2-byte key tables, compiled in), `Kernel-P01.bin` (PCM-resident kernel; PCM Hammer licence forbids redistribution outside official PCM Hammer releases), and the scrubbed PcmHammer debug log. Replacing them would need a later, explicit code change.
- **History.** This is a normal delete, not a history rewrite. The removed blobs still exist in git history (almost all added in `21e4535` on 2026-10-12).
- **Honesty leftover.** First-party `ecu_database` JSON for P10/P12 and EDC16C41 still mentions some of the deleted files (unused kernels, “working” EDC16 images, the WinOLS bin) as if they were present. Those packs were left unchanged because they are compiled in; a later pass can correct the wording.
- Version sync to 3.65.0 via `scripts/bump-version.js`. No flash path, write gate, or checksum algorithm change except the user-visible EDC16 report-only message, which no longer claims a WinOLS-corrected 392203 image is still in `reference/`.
- **Not hardware-tested.** No adapter and no vehicle were used. Installers stay unsigned unless a certificate is configured.

# TuneItVerse v3.63.0 (fix) — UI restored, Cargo.lock synced

## v3.63.0 fix

- **UI restored.** Commit `39afbd8` ("bump index.html version strings to 3.63.0") replaced 456 lines of `src/index.html` with a placeholder comment. That removed the Connect, Logging, DTC, Tables, Flash and other views, and left `main.js` bound to about 73 element IDs that no longer existed. `src/index.html` is restored from `39afbd8^`, which matches v3.62.1 (`522a635`). The only change is the three version strings, now 3.63.0. No later commit touched `index.html`.
- **ID binding check (scripted).** Of the 82 IDs `main.js` looks up, 69 exist in `index.html`. Seven of the other 13 are created by `main.js` at runtime. The remaining six (`log-section`, `side-meta`, `side-advice`, `side-checksum`, `flash-bar`, `flash-progress`) were also missing in v3.62.1, and every use is null-guarded. They are optional, not broken.
- **Version sync.** `Cargo.lock` was still at 3.62.1 while `Cargo.toml` was at 3.63.0, so CI's `cargo --locked` failed. `scripts/bump-version.js 3.63.0` was re-run, and only the package's own lock entry changed. `main.js`, the banner in `lib.rs`, the installer, `tauri.conf.json`, `package.json` and `index.html` now all read 3.63.0.
- No Rust logic, write gate or flash path changed.

**Not hardware-tested.**

# TuneItVerse v3.62.1 — build fix + backup gate restored to fail-closed

## v3.62.1 changes

- **Build fixed.** main (v3.62.0) did not compile and failed CI:
  - `bulk_dump_mode23`, `validate_me7_checksums_cmd` and `correct_me7_checksums_cmd` were declared `pub fn` inside the `include!`d `commands_p3.rs`. The `#[tauri::command]` macro then defined its helper macros twice (E0255, "defined multiple times"). They are now private like every other root command.
  - Borrow-after-move in `validate_me7_checksums` (`regions.len()` after `regions` was moved into the report). Fixed.
- **Commands registered.** The three commands above are now in `generate_handler!`. A script check found no other unregistered `#[tauri::command]` and no registered name without a definition.
- **Version sync.** Everything is at 3.62.1 via `scripts/bump-version.js`: package.json, Cargo.toml, Cargo.lock, tauri.conf.json, installer, index.html, main.js. CI's `cargo --locked` and the frontend version check had both been failing on the mismatch.
- **Safety regression reverted (v3.61.0 / PR #144).** The guided-flash gate had labelled a bulk Mode 23 dump `FullImage` on length alone. That is reverted. A bulk Mode 23, DID or windowed live capture is now always `PartialDidOnly` (or `Failed`), and the write gate refuses it (`flash::live_backup_quality`). `FullImage` comes only from the P01 Mode 3C read-back path: every byte read back, OS ID match, all 8 checksums pass. The v3.62.0 notes below about bulk Mode 23 being a "FullImage candidate" are superseded.
- New tests: `full_length_bulk_mode23_dump_is_partial_and_refused` and `live_windows_and_failed_backups_never_full_image` (flash.rs).
- Honest caveat: the ME7 additive regions (0x10000–0x1FFFF and 0x20000–0x2FFFF, sum stored at the region end) are an unverified community-knowledge scaffold. They have not been checked against a real ME7 dump in this tree, so treat `correct_me7_checksums_cmd` output as experimental. No write path uses it.

**Not hardware-tested.** No adapter and no vehicle were used.

# TuneItVerse v3.62.0 — ME7 checksum scaffold

## v3.62.0 changes

- Added ME7-style 16-bit additive checksum validate/correct scaffold in checksum.rs (known community regions).
- New Tauri commands `validate_me7_checksums_cmd` and `correct_me7_checksums_cmd`.
- Layout is public-knowledge scaffold; correct only on matching images. Not verified against private dumps in this tree.
- Prior bulk dump path and all fail-closed gates unchanged.

**Not hardware-tested.**

# TuneItVerse v3.62.0 — bulk Mode 23 dump path

## v3.62.0 changes

- Added `bulk_mode23_dump` in live_verify.rs: repeated UDS ReadMemoryByAddress (0x23) in 128-byte chunks for Bosch/UDS families. Succeeds only on full expected length.
- `attempt_live_backup` tries the bulk path first. Matching full image is labeled FullImage candidate (still hardware-unverified).
- Flash pipeline quality logic accepts FullImage from successful bulk dump.
- New Tauri command `bulk_dump_mode23` for manual invocation.
- Honest notes: many ECUs require extended/programming session + security unlock before large memory reads. Not bench-tested.
- Offline tools, P01 paths, and all prior fail-closed gates unchanged.

**Not hardware-tested.** No adapter and no vehicle were used. Installers stay unsigned unless a certificate is configured.

# TuneItVerse v3.62.0 — value sheet

## v3.62.0 changes

- Compare has Value sheet. It lists extracted cell changes for every loaded table: row, column, stock, tuned, and delta. Identical tables are one summary line. An address that does not resolve is `not compared` and no number is invented for it.
- Cell delta now returns an error for that same unread address instead of comparing a zero placeholder grid.
- A read-only table whose cells still extract is compared, and the sheet quotes the read-only note. Comparing it does not enable patch. `write_allowed` stays false.
- Export report saves the sheet with the existing text dialog. Nothing is patched.
- **Not hardware-tested.** No adapter and no vehicle were used. Installers stay unsigned unless a certificate is configured.

# TuneItVerse v3.59.0 — honest logs and three-way compare

## v3.59.0 changes

- Trim report keeps hits and the logged trim percent. It no longer emits a multiplier or tells the user to apply one.
- Map-from-log names the mean RPM/MAP occupancy bin `mean_cell`. The old `suggested_ve_cell` key is gone. No VE number is added.
- Guided flash and live compare return the original link error. A [rest of file continues from previous version...]
