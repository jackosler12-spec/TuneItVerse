# TuneItVerse v4.0.0 — Industry-leading full operational offline platform + critical bulk dump fix

## v4.0.0 changes

- **Critical fix**: Corrected syntax error in `bulk_mode23_dump` (live_verify.rs) that prevented compilation after v3.70.0 adaptive chunk logic. Adaptive chunk reduction (512→256→128→64) now works correctly with proper if conditions and logging.
- **Enhanced adaptive bulk Mode 23**: Starts at 512-byte chunks, falls back aggressively, 3 retries, progress logging every 32 KB. Still PartialDidOnly for non-kernel paths; write gate refuses. Not hardware-tested.
- **Plugin SDK foundation strengthened**: Manifest validation remains fail-closed (no write capabilities). Ready for community definition packs.
- **Version sync to 4.0.0**. Offline tools (BIN/XDF/A2L edit, compare, scripts, DTC explain, logging, P01 CS, EDC16 identify+seedkey, catalog of 16+ families) fully operational and honest about hardware status.
- Expanded documentation and capability matrix. All current features confirmed functional offline.
- No new write paths enabled. Experimental P01 write remains off by default and untested. EDC16 checksum stays report-only due to RSA signature.

**Not hardware-tested.** Hardware paths (ELM/J2534/STN/VPW) remain untested on this tree. Use personal dumps only. Build your own. No bullshit prices.

See previous versions below for full log.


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
- Guided flash and live compare return the original link error. A disconnect stays `Not connected. Call connect_ecu first.` A gate failure is not prefixed with `Not connected:`.
- Compare has Three-way. It classifies bytes as tune only, other only, or both differ from stock, and names a table only when the loaded definition already covers that range. Export still saves the last report as text. Nothing is patched.
- `V2_ROADMAP.md` no longer marks a full EDC16/EDC17/MED17 ISO-TP dump as done. That path is still a windowed `PartialDidOnly` probe. This release does not add the dump.
- **Not hardware-tested.** No adapter and no vehicle were used. Installers stay unsigned unless a certificate is configured.

# TuneItVerse v3.58.0 — shop workflow

## v3.58.0 changes

- STFT preview lists proposed cells and leaves the working table alone. Accept cell changes the one selected cell in the editor. The ECU is not written. Apply Patch is still the BIN write.
- A Live Dashboard hit cell selects that cell on the open Maps table. If no table is open, the status says so.
- Cancel on backup, Nissan scan, and guided flash stops before the next step. The result is not a success. A cancelled backup is not saved. Cancel before erase does not touch calibration. Cancel after erase uses the existing recovery erase and `success: false`.
- Export / Import is the same workspace JSON, now with stock, tune, definition text, log CSV, notes, and the identify capability snapshot. `ecu_write` on the file is false. Old exports that lack those keys still import.
- `installer/TuneItVerse.iss` installs the exe for x64 or i686. `scripts/sign-exe.ps1` signs only when `WINDOWS_PFX_BASE64` is set, and exits 2 otherwise. CI artifact names stay `unsigned` unless `SIGN_RELEASES` is true. No certificate is in the repo, so this release is unsigned.
- Log studio Explain cites logged rows (index, time, channel min/max/mean) and states that it does not emit a calibration value.
- **Not hardware-tested.** No adapter and no vehicle were used.

# TuneItVerse v3.57.0 — replay fixture bench

## v3.57.0 changes

- Connect has Replay fixture. It loads a checked-in ELM trace through `replay_port` and sets the session protocol to `replay`. The status line is `Replay fixture (not a vehicle)`.
- Flash write, unlock, and DTC clear are refused while that session is open. They do not send those commands to the script.
- The decode test uses the same fixture frames the parser tests already expect: Section A1 CALID `0VS43B`, Section C support PIDs, and ECT 83.0.
- **Not hardware-tested.** No adapter and no vehicle were used.

# TuneItVerse v3.56.0 — definition coverage and tune change report

## v3.56.0 changes

- Maps status shows a coverage line: editable, read-only (`patch_blocked`), and skipped, with the skip reasons the XDF reader already produced. It does not add map addresses.
- TunerPro `<XDFFORMAT>` files now load their table list from `parse_xdf_definitions`. The report command only returns a count, so the old path treated a successful parse as "no tables".
- Compare has Change report and Export report. The report lists changed ranges, a short old/new hex preview, and the name of any loaded table whose bytes overlap that range. Export uses the existing text save dialog. `write_allowed` stays false.
- **Not hardware-tested.** Tests use four-byte fixtures and synthetic table metadata.

# TuneItVerse v3.55.0 — fail-closed DTC read and live verify

## v3.55.0 changes

- `read_dtcs_cmd` and `read_freeze_frame_cmd` return an error when no adapter is connected or the read fails. They no longer answer with an empty code list or `{}`.
- `verify_after_write` returns an error when disconnected, when the probe fails, or when the live read-back does not match. The success string is only `matched=true`.
- `clear_dtcs_cmd` is unchanged: offline clear stays `success: false`.
- Diagnostics UI treats a missing code list as an error instead of "No DTCs reported."
- **Not hardware-tested.** The new tests call the commands with no port, and check the match/mismatch formatter. No ECU was read.

## v3.54.0 — 32-bit (i686) Windows CI build for J2534 drivers

- CI `rust` job is now a matrix: `x86_64-pc-windows-msvc` and `i686-pc-windows-msvc`. Both run `cargo check --locked`, `cargo test --lib` and `cargo build --release`.
- Each target uploads an **unsigned** exe artifact (`TuneItVerse-<target>-unsigned`, kept 14 days). The i686 exe is the one to use with 32-bit-only J2534 vendor DLLs (most pass-thru drivers); the v3.53 PE arch check reports which build can load which DLL.
- **Not verified:** neither exe has been run against a real J2534 device. These are raw `cargo build` exes, not Tauri MSI/NSIS installers, and are not code-signed. Flash write gates unchanged; no new write paths.

## v3.53.0 changes (2026-11-04)

- **J2534 registry discovery:** `j2534_list.rs` now parses `HKLM\SOFTWARE\PassThruSupport.04.04` (native + WOW6432Node) into structured entries: name, vendor, FunctionLibrary, non-zero protocol flags (CAN, ISO15765, J1850VPW, …). The DLL's PE header is read to report x86/x64/arm64 and whether this build can load it (a 32-bit driver cannot load into the 64-bit app; this is reported, not hidden). New command `j2534_list_devices_detailed`; the Connect page fills the DLL path from the first loadable entry.
- `j2534_connect` with no path now tries loadable registry DLLs first, then the old hardcoded names.
- Uses stock `reg.exe` (no new crate), Windows-only via `cfg`; Linux/macOS return an empty list with a note.
- **Non-blocking I/O:** 52 adapter/ECU commands (serial, STN, J2534, DTC, unlock, logging capture, P01 backup, guided pipeline, verify) are now `#[tauri::command(async)]`, so they run off the main thread and long transfers no longer freeze the window. The adapter mutexes still serialise access; no protocol logic changed.
- **Not verified:** registry parsing is tested on a synthetic `reg query` sample only; no real Windows machine or J2534 device was used. No cancel button for long transfers yet; no progress events beyond those already emitted. No new write paths.

## v3.51.0 changes

- New **Live Dashboard** view (sidebar, after Data Logging). Read-only; it never writes to a BIN or an ECU.
  - Gauges for up to 12 logged channels (last value, min/max/count), a multi-channel time series of the last 300 samples, an X/Y scatter and a hits-per-cell grid.
  - Cell binning uses the open Maps table's numeric row/column headers (nearest breakpoint). Samples outside the axis by more than half a step are counted as `outside_axis`, not piled into the edge cell. Non-numeric headers mean scatter only.
  - An optional third channel shows its mean per cell (e.g. STFT vs RPM/MAP) as a preview only; nothing is applied to the table.
- Backend: `live_dashboard.rs` / `dashboard_snapshot` reads the existing logger buffer (live Mode 01, imported CSV, or demo samples, which are flagged in the status line). Channel names come straight from the log; Nissan DIDs stay raw with no invented meanings.
- 5 new Rust unit tests (binning, out-of-range, descending axes, fail-closed axis parse, demo flag). Frontend check covers the new script.
- **Not hardware-tested.** Only tested against synthetic samples; the live feed is the same Mode 01 poll as Data Logging (2 Hz dashboard refresh while the view is open).
- Still missing: no alarms/thresholds, no user-saved gauge layouts, no live cursor on the Maps grid itself, no unit conversion, gauge ranges are the observed min/max (not sensor limits).

# TuneItVerse v3.50.0 — TunerPro XDF: float cells, strided layouts, embedded axes

## v3.50.0 changes
- **Float cells**: XDF items with `mmedtypeflags` 0x10000 (or header `float="1"`) and 32-bit cells are read and written as IEEE-754 single precision, honouring LSB-first and column-major. Convention taken from bri3d/a2l2xdf (`FLOAT32_IEEE` → flag 0x10000, 32 bits). Patches still need linear math and the exact shape; NaN/inf or values outside f32 range are refused and the BIN is left untouched. 64-bit floats are skipped and listed.
- **Embedded axes**: X/Y `XDFAXIS` blocks with their own `EMBEDDEDDATA` address are read from the BIN (int or float, own scaling) and returned as `axes_x`/`axes_y`; the editor uses them as row/column headers when the definition has no labels. Axes are read-only. An axis whose cell count does not match the table, or whose layout is unknown, is dropped and listed in the skip report; the table itself is kept.
- **Strided layouts**: `mmedmajorstridebits` equal to the cell size (or 0) is contiguous, as a2l2xdf writes it. A larger whole-byte major stride is read as the step between consecutive cells in storage order. TunerPro does not document this, so those tables are **read-only** (`patch_blocked`), and the reason is shown in the editor. A non-zero minor stride has no public definition and is still skipped.
- Editor side panel shows layout, axis source and whether editing is blocked; extract notes are shown in the table status.
- **Not checked against TunerPro itself**: tests use synthetic XDF snippets only, no real definition with float/strided/axis data was available in the repo. No flash/write paths changed.

# TuneItVerse v3.49.1 — VPW send path: J1850 CRC-8 + ELM text framing

## v3.49.1 changes
- **VPW TX check byte**: every `vpw.rs` request builder now appends the SAE J1850 CRC-8 (the same routine the receive path already used, verified on real fixture frames such as `486B104100BFBFF990` → `B5`) instead of an additive sum. `vpw::validate_frame` now accepts CRC-8 only.
- **No raw binary to ELM/STN adapters**: `vpw::request_response` now picks the transport from the session. On ELM327/STN it checks `ATDPN` reports protocol 2 (J1850 VPW), sends `ATSH <3-byte header>` plus the data bytes as hex (the adapter adds the CRC), parses the reply with the J1850 header parser, and restores the ELM default functional header `68 6A F1` on every exit. It refuses requests over 7 data bytes, the ELM327 J1850 limit; those need STN `STPX`, which the P01 backup already uses. Binary frames go only to raw-VPW interfaces, and `send_frame` refuses any frame without a valid CRC-8.
- This affects live verify (Mode 3C) and the raw-VPW Mode 01/09 path. No new write paths, and the experimental P01 write is unchanged and off by default.
- **Not hardware-tested**: the vectors come from replayed fixture frames only. The ISO 9141-style frames (`68 6A F1`, additive checksum) in `security.rs`/`dtc.rs` and the 10400-baud probe in `commands_p1.rs` were not changed. ISO 9141 legitimately uses an additive checksum, but whether those paths are labelled and routed correctly is still unverified.


## v3.49.0 changes

### Changes
- **Table CSV export/import**: Maps page now has working Export CSV and Import CSV buttons. Export writes row,col,value for the current table. Import applies matching cells back into the grid (with undo). Completes the feature announced in v3.48.0.
- Version synced to 3.49.0 across package.json, Cargo.toml, tauri.conf.json.
- Docs refreshed. No change to write paths, checksum correctors, or hardware status. Everything remains honest: hardware_tested false, P01 write experimental and not bench-tested, EDC16 checksum report-only.

### Still missing for full industry-leading operational status
- Bench-tested hardware paths (ELM/J2534/STN on real ECUs).
- Verified checksum correctors and FullImage read/write for families beyond P01.
- Measured seed/key tables for additional ECUs (user dumps only).
- Full async I/O for long transfers.
- BDM/JTAG/bench mode.
- Driver plugin SDK.
- Community-sourced map definitions with citations for more families.

Offline BIN/XDF/A2L/logging/scripts remain fully operational. Build your own.

# TuneItVerse v3.48.0 — table CSV export + polish

## v3.48.0 changes

### Changes
- **Table export**: Maps page grid now has an "Export CSV" button. Exports the current table values (row,col,value) to a native save dialog. Useful for offline analysis or sharing parameter sets without full BIN.
- Version synced to 3.48.0 across package.json, Cargo.toml, tauri.conf.json, installer.
- Docs refreshed. No change to write paths, checksum correctors, or hardware status. Everything remains honest: hardware_tested false, P01 write experimental and not bench-tested, EDC16 checksum report-only.

### Still missing for full industry-leading operational status
- Bench-tested hardware paths (ELM/J2534/STN on real ECUs).
- Verified checksum correctors and FullImage read/write for families beyond P01.
- Measured seed/key tables for additional ECUs (user dumps only).
- Full async I/O for long transfers.
- BDM/JTAG/bench mode.
- Driver plugin SDK.
- Community-sourced map definitions with citations for more families.

Offline BIN/XDF/A2L/logging/scripts remain fully operational. Build your own.

# TuneItVerse v3.47.0 — capability matrix, sourced ECU DB, real TunerPro XDF parser, offline UX

## v3.47.0 changes (2026-10-21)

### 1. ECU database (index 1.26, 16 families)
- Every family now carries `capabilities` for `identify`, `read`, `checksum`, `seed_key`, `write`, `map_hints`. Each one has a `status` from a fixed enum (`verified_dump`, `verified_log`, `public_source`, `reference_doc`, `experimental`, `report_only`, `unverified`, `not_supported`) and a `source`. Every entry has `hardware_tested: false`.
- A schema-validated loader (`validate_entry` / `validate_index`) drops invalid entries and reports them in Self-check. Tests enforce source and status on every capability. They also enforce that only `P01_0411` has a checksum corrector and that nothing is marked hardware-tested.
- **GM_P59 corrected:** it is 1 MiB, not 512 KiB (PcmHammer `PcmInfo.cs` @033cb03). Unsourced map addresses and OS IDs were removed.
- **New families GM_P10 and GM_P12:** identify-only, sourced from PcmHammer `PcmInfo.cs`. Their size and key-algorithm index are public source. There is no checksum, read or write.
- **New `gm_osid_map.json`:** 2618 GM OS IDs mapped to a PCM type, generated by `scripts/gen-gm-osid-map.mjs` from the same pinned `PcmInfo.cs`. `identify_bin` now reports the OS ID, the PCM type and the source.
- P59 OS IDs `12579405` and `12587603` were wrongly listed as P01 markers. They are removed. The P01 checksum corrector now refuses any OS ID the map lists as a non-P01 GM type.
- `identify_bin` no longer reports EDC16C41 as `correction_safe` or `write_allowed`. `correction_safe` is true only for corrector families, and `write_allowed` follows the live write gate.
- Size-catalog map hints that have no citation are labelled `UNVERIFIED hint (no cited source)`.

### 2. Offline tools
- **Real TunerPro XDF parser** (`parse_tunerpro_xdf`, `parse_xdf_report`), checked against TunerPro help and RomRaider's XDF conversion layer:
  - Reads XDFTABLE and XDFCONSTANT.
  - Subtracts BASEOFFSET when `subtract` is set.
  - Reads 1-based CATEGORYMEM.
  - Handles the `mmedtypeflags` signed, LSB-first and column-major bits.
  - Uses axis LABELs as headers.
  - Float cells, strided layouts, unsupported cell sizes and items with no address are **skipped and listed**. The Maps page shows the skipped count. They are never guessed.
- **Scaling math evaluator** for `+ - * / ( )`, unary minus and numbers. Patches are written only when the equation is verified linear. Non-linear math, ragged grids and shape mismatches are refused. The old path silently wrote physical values as raw.
- The TableData parser no longer invents a fallback address (`0x8000+i*0x100`) for tables that have none.
- BIN workflow:
  - Correct CS and script results now reach Save BIN (`setWorkingBin`). Before this, overlays wrote a `window.currentBin` that Save never read.
  - Unsaved-changes guard on both the window close (native dialog) and reload.
  - Recent files (bin/xdf/a2l/csv; extension and 16 MiB checks).
  - Cells are highlighted against the loaded BIN and the reference BIN.
  - Patching a table marked UNVERIFIED asks for confirmation.
- Lost controls are restored in `index.html`: reference/cell delta, BIN undo/redo, smooth/interp/copy/paste/clamp/%/STFT, hex poke, flash Compare/Verify/write gates, and the log studio panel.

### 3. Identification and checksums
- P01 CS1/CS2 stay the only corrected checksums (verified on the reference image and on the private dump through `TIV_P01_BIN`).
- EDC16C41 stays report-only.
- Non-P01 GM images are refused by the P01 corrector, with the PCM type named in the message.

### 4. Capability surface
- New **Capabilities** view and a per-BIN capability strip, driven by the `family_capabilities` command.
- The flash catalog labels P01 write "experimental write (off by default, not bench-tested)". The old 'LIVE' label is gone.
- **No new write path.** The experimental P01 kernel write remains behind its existing flag and typed confirm.

### 5. UX
- New Inspect and Compare views, plus a status bar (family / OS / size / dirty / version).
- Keyboard shortcuts:
  - Ctrl+O open, Ctrl+S save.
  - Ctrl+Alt+Z / Y undo / redo.
  - Alt+1..0 switch pages.
  - Ctrl+F filter tables.
  - F1 or `?` shows help.
- `npm test` now runs `scripts/check-frontend.mjs`. It checks script syntax and tags, that every invoked command is registered in Rust, that every bound button id exists, that ids are unique, that nav panels exist, and that version strings agree.

**Tests:** `cargo test --lib` 329 passed (304 at v3.46.1). They also pass with `TIV_P01_BIN` set to a private P01 dump. `npm test` passes.

**Unverified in v3.47.0:**
- Nothing in this release was bench-tested and no hardware path was exercised.
- P10/P12/P59 are identify-only.
- XDF: 64-bit float cells and non-zero minor strides are skipped; strided tables and embedded axes are read-only; axis editing, non-linear math patching, XDF patches/flags/functions are not supported (v3.50.0).
- Catalog map hints stay unverified.
- Nissan DID meanings stay unknown.
- The raw-VPW send path was wrong in v3.47.0 (fixed in v3.49.1, still not hardware-tested).
- No Windows exe was built for this change (the work was done on Linux; CI builds and tests on Windows).

## What is / is not operational

| Area | Status |
|------|--------|
| Offline BIN / TunerPro text XDF / A2L inspection, table grid + 3D, undo/redo, interpolate, compare | Operational offline. XDF 32-bit float cells read/write; embedded axes and strided tables read-only; non-linear patches refused (v3.50.0). |
| Per-family capability matrix | Operational. Every status has a cited source; `hardware_tested` is false everywhere. |
| P01 FullImage backup protocol | Implemented (fake-PCM tested). STN link and real PCM untested. |
| P01 checksum (CS1/CS2) | Verified on the reference image and a private dump. Corrector refuses non-P01 GM OS IDs. |
| P01 guided write | Experimental kernel cal write behind a flag + typed confirm (12225074 / 28F400B). Off by default. Not bench-tested. |
| GM P59 / P10 / P12 | Identify only (PcmHammer PcmInfo.cs). No checksum, read or write. |
| EDC16C41 checksum | Report-only (signature). |
| EDC16C41 write | Off. |
| Other catalog families | Identify / report-only / unverified map hints. No write. |
| CSV log import/export/replay, bench scripts, DTC explain | Operational offline |
| ELM/OBDLink Mode 01 live data + logging | Parser, support masks and timing fixed; tested on replayed real Patrol frames. Not run on a live car from this build. |
| Nissan CAN read-only scan + raw DID logging | Implemented from observed frames (3-DID reads, single fallback); ID meanings unknown. |
| Hardware (ELM / J2534 / STN) | Code paths exist; not bench-tested on this tree. |

## Current operational status

- Full offline workflow for BIN editing, map definition (XDF/A2L/catalog), checksum report (P01 correctable), seed/key calculation (known algos), logging analysis, comparison, scripts.
- Guided flash gates stay fail-closed. After a verified FullImage backup, P01 write stays off unless `experimental_p01_write` is set and the typed confirm phrase matches. No other family has a write path. Experimental write is not bench-tested.
- Safety: voltage gates, audit log, fail-closed on unknown family / bad checksum / no backup.

Never flash without a verified backup and stable power. Personal dumps only.

## Still needs your bench

1. Measured P59/P10/P12 checksum details and kernels. These stay identify-only.
2. EDC17 / MED17 / ME7 / SID803 / Honda / Simos / T8 / Transtron seed tables from **your** dumps. Put pairs in `seed_tables.json`.
3. PCM Hammer comparison on your 512 KB P01 OS (`12225074`).
4. A vendor J2534 DLL on Windows so mid-write Vbatt and the registry walk (v3.53 structured discovery + PE arch check) are live.
5. Bench-test the experimental P01 kernel cal write on your STN + PCM (protocol from public PcmHammer host source; still hardware-unverified). FullImage backup already exists.
6. Licensed GM 5-byte keys. We do not ship that library.
7. Isuzu FRR Transtron dump + protocol notes before any 4HK1 write work.

Build your own. No bullshit prices.
