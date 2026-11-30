# Reference files

This folder holds files the TuneItVerse build, tests, or docs still use.

## First-party (compiled in or shipped as docs)

- `ecu_database/` — family JSON packs and `index.json`, compiled into `src-tauri/src/ecu_database.rs`. See `ecu_database/README.md`.
- `adapters/supported_adapters.json` — compiled in; also read by `python/ecu_scripting.py`.
- `ecu_database/xdf/EDC16C41_1037392203P493V642.xdf` — first-party TunerPro XDF (306 tables) for Bosch EDC16C41 SW 1037392203P493V642, scanned from `NissanPatrol_2010_EDC16C41_392203.bin`. Every address and value comes from that image; names follow free public EDC16/ZD30 guides cited in each table description (no paid packs, A2L/DAMOS, WinOLS projects or GPL sources). Compiled in; MIT like the rest of the repo.
- `fixtures/` — redacted ELM/OBDLink replay logs and a Car Scanner CSV sample, compiled into tests and the replay commands.
- `Security Access Code.md` and `Code for Device.md` — project notes for the EDC16C41 UDS 0x27 path already implemented in `security.rs`. Not loaded at runtime.

## Test and runtime images

- `LS1 PCM P01 12225074.bin` — stock 512 KB P01 OS 12225074 dump used by unit tests. Leave this file untouched.
- `NissanPatrol_2010_EDC16C41_392203.bin` — 2 MB EDC16C41 image (SW 1037392203P493V642) used by unit tests, the EDC16 XDF checks and the RSA signature tests.
- `OS-12225074-512Kb-2001-2004.xdf` — encrypted TunerPro XDF; used by one test that checks the parser's error on encrypted files.
- `PcmHammer_debugLog_20260504@180810.txt` — P01 backup protocol log used by a unit test. VIN, PCM serial, Windows username, and a personal save path were replaced with same-length placeholders in v3.65.0.

## Third-party files still required at build or test time

These remain because they are compiled in or read by tests. Removing them would break the build or tests. Their licence status is not clean for this MIT repo:

- `Kernel-P01.bin` — P01 VPW RAM kernel (`include_bytes!` in `p01_backup.rs`). PCM Hammer's licence does not allow redistributing PCM-resident code outside official PCM Hammer releases.
- `tableseek-p01-p59.xml` — Universal Patcher TableSeek pack (GPL-3.0), compiled in.
- `stockcvn.xml` — Universal Patcher stock CVN table (GPL-3.0), compiled in.
- `2byte-keys.txt` — public Universal Patcher / PCM Hammer style 2-byte seed/key tables (GPL-derived), compiled in. This is not the licensed GM 5-byte library.

## What was removed (v3.65.0)

Unused Universal Patcher and PCM Hammer C#/XML, TunerPro MDBs and plugins, vendor DLLs (including the licensed GM 5-byte library that was never to be shipped), unused P10/P12 kernels, personal EDC16 “working” images, and a tuner-modified WinOLS 392203 bin were deleted from the tree. They were unused and/or had licence or “no commercial bins” problems. **Those blobs still exist in git history**; this cleanup was a normal delete, not a history rewrite.

Do not commit files that contain a VIN, serial, or other personal data. Do not add commercial or tuner-modified bins. Personal dumps only, and only when a test or tool actually needs them.
