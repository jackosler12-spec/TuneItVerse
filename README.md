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

**v3.71.0**: Fixed adaptive bulk Mode 23 dump (garbled chunk fallback repaired so builds pass). Plugin SDK foundation expanded (safe capabilities only, write gated). Offline tools unchanged. Hardware paths still untested.

**v3.70.0**: Adaptive bulk Mode 23 dump for Bosch/UDS families (starts at 512-byte chunks, falls back on failure, 3 retries per chunk). Improves reliability for live backup/verify on supported ECUs. Offline tools unchanged. Hardware paths still untested.

**v3.68.0**: Nissan Patrol Mode 22 re-check on about 6,300 loops over 15 sessions. 1132 is now labelled "Rail pressure target" and 1133 "Rail pressure actual" (both raw×2 MPa). 1107 MAP refitted to ≈ raw×1.34 kPa (still an approximate fit). No new decodes; 1207 and 1106 stay raw. Not hardware-tested.

Bench helper for personal dumps:
```bash
python3 python/ecu_scripting.py identify path/to/dump.bin
python3 python/ecu_scripting.py checksum path/to/dump.bin
python3 python/ecu_scripting.py seedkey P01_0411 1234 1
python3 python/ecu_scripting.py diff stock.bin tuned.bin
python3 python/ecu_scripting.py adapters
python3 python/ecu_scripting.py profile path/to/dump.bin
python3 python/ecu_scripting.py hex path/to/dump.bin 0 64
python3 python/ecu_scripting.py report path/to/dump.bin
python3 python/ecu_scripting.py logsummary path/to/log.csv
python3 python/ecu_scripting.py dtc P0087
python3 python/ecu_scripting.py strings path/to/dump.bin
```

Scripts page runs the same ideas against the loaded BIN (`identify`, `checksum`, `correct`, `compare`, `seedkey`, `poke`, `tables`, `maplog`, `hex`, `profile`, `report`). No eval, no shell. Scripts → Self-check runs the offline operational check. Maps → Import definition pack loads hint JSON and cannot enable write.

Live data over ELM327/OBDLink reads the ECU's Mode 01 support masks first and polls only the PIDs it lists (incl. SAE 0x23 rail pressure); replies are parsed per line with the CAN/J1850 header stripped. A read-only Nissan CAN scan (ATSH7E0, 10C0, 22xxxx support masks, 1081) lists supported IDs with unknown meanings. These paths are tested against replayed real OBDLink MX+ frames from a 2007 Patrol ZD30CRD (`reference/fixtures/`), not against a live car from this build.

Data Logging can import a CSV (including Car Scanner's long `SECONDS;PID;VALUE` export; GPS columns are dropped), replay it, and cite logged STFT/LTFT percent. That report does not emit a calibration value. Compare lists changed ranges, and a three-way report classifies stock, the working tune, and a third dump. None of these paths writes a calibration.

## Current status (v3.71.0)

Honest summary: offline BIN/XDF/A2L tools, logging, scripts, P01 experimental write (gated), EDC16 report-only checksum, adaptive bulk Mode 23 (PartialDidOnly), plugin foundation are functional. Hardware paths exist but untested. Write gates remain fail-closed. See [COMPLETION.md](COMPLETION.md) and in-app Capabilities page for sourced status.

Build your own. No bullshit prices.

MIT — see [LICENSE](LICENSE).
