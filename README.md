# TuneItVerse

TuneItVerse (JRTuners) — Open ECU tuning platform. Free alternative to expensive commercial tools.

TuneItVerse is a desktop ECU tuning and diagnostics application: a Tauri (Rust) backend with a vanilla HTML/JavaScript front-end that talks to vehicle ECUs (CAN, VPW, ISO-TP, serial/ELM327, J2534) to log live data, read/clear DTCs, inspect/patch BIN/XDF files, and run a guided flash pipeline with fail-closed safety gates.

## Stack
- Rust 2021 (Tauri backend) + vanilla JS/HTML/CSS
- serialport, serde, quick-xml, libloading (J2534), sha2
- Reference files in `reference/`: first-party ECU database and fixtures, plus the test images and a few compiled-in third-party files documented in `reference/README.md`

## Run
```bash
npm install
npm run dev      # Tauri dev
npm run build    # release desktop binary + copy TuneItVerse.exe to this folder
```

After every release build, `TuneItVerse.exe` is copied to the repository root (this folder). Double-click that file to run the current version.

**v3.74.0**: Added `bin_strings_cmd` — extracts printable ASCII strings (min 4 chars by default) from a loaded BIN with offsets. Aids OS/part-number identification. Offline only. Hardware untested.

**v3.73.0**: Plugin SDK polish. Added `list_plugin_capabilities_cmd` (safe capabilities only). Index 1.32. Hardware untested.

[... rest of previous README content remains; see full file in repo]

This is the honest summary. [COMPLETION.md](COMPLETION.md) has the full log, and the in-app **Capabilities** page shows the per-family matrix with a source for every status.

**Operational offline:**
- BIN, text TunerPro XDF and A2L load and edit. The XDF reader supports BASEOFFSET, categories, signed / LSB-first / column-major cells and linear scaling math. 32-bit float cells are read and edited; embedded X/Y axes are read from the BIN; strided tables are read-only (layout interpretation unverified). Non-linear math, 64-bit floats and minor strides are refused or skipped and listed.
- Table grid with 3D orbit view, undo/redo, copy/paste, interpolate/smooth, and diff highlight against the loaded and reference BIN. **New: Export current table to CSV.**
- BIN compare.
- Recent files and an unsaved-changes guard.
- Offline DTC explain.
- CSV log import/export/replay.
- Bench scripts.
- P01 CS1/CS2 + CVN.
- GM 2-byte seed/key (algorithm tables).
- Binary or encrypted TunerPro XDFs get a clear error.

**P01_0411 (OS 12225074):**
- The FullImage backup protocol is implemented from the PcmHammer read log + Kernel-P01.bin. Scripted fake-PCM tests pass; the STN link and hardware are untested.
- The experimental kernel calibration write (erase+write+CRC) is off by default. It sits behind a Flash checkbox and the typed phrase `WRITE CALIBRATION TO PCM`, and is limited to OS 12225074 / Intel 28F400B.
- The protocol comes from public PcmHammer host source, used as a spec only. **Not bench-tested.**

**GM P59 / P10 / P12:** identify only, from PcmHammer `PcmInfo.cs`: size, key-algorithm index, and a 2618-entry OS ID → PCM type map. The P01 checksum corrector refuses these images.

**EDC16C41:** Identify + measured 4-byte seed/key. Checksum is **report-only**: each flash block carries an RSA-1024 (e=3) signature over MD5; the app shows PASS/FAIL/UNKNOWN and never corrects or re-signs. SW 1037392203 gets a bundled first-party XDF (306 tables: 9 corroborated and editable in memory/export, 297 read-only). No flash segment, no write.

**Everything else in the catalog:** identify / report-only / unverified map hints. No write. Hardware paths (ELM/J2534/STN) are not bench-tested on this tree.

Tests: `cargo test --lib` from `src-tauri/`, and `npm test` (frontend consistency check). Set `TIV_P01_BIN=/path/to/your/p01.bin` to also run the private-dump checksum tests; the dump is never committed.

Build your own. No bullshit prices.

MIT — see [LICENSE](LICENSE).
