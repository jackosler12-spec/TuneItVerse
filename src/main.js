// TuneItVerse v3.10.1 — sidebar buttons + dual-case Tauri IPC.

function parseMaybe(raw) {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch (_) { return raw; }
  }
  return raw;
}

function dualCaseArgs(args) {
  const out = Object.assign({}, args);
  Object.keys(args || {}).forEach((k) => {
    if (k.indexOf('_') !== -1) {
      const camel = k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
      if (out[camel] === undefined) out[camel] = args[k];
    }
  });
  return out;
}

async function invokeCmd(cmd, args = {}) {
  const payload = dualCaseArgs(args || {});
  const t = window.__TAURI__;
  if (t && t.core && typeof t.core.invoke === 'function') {
    return await t.core.invoke(cmd, payload);
  }
  if (t && typeof t.invoke === 'function') {
    return await t.invoke(cmd, payload);
  }
  throw new Error('TuneItVerse must run as the desktop app (Tauri). Browser file-open has no ECU backend.');
}
window.invokeCmd = invokeCmd;

function binBytes(bin) {
  if (!bin) return [];
  return Array.from(bin);
}

function setTablesStatus(msg) {
  const st = document.getElementById('tables-status');
  if (st) st.textContent = msg;
  setStatus(msg);
}

function enableSave(on) {
  const save = document.getElementById('btn-save-patched');
  if (save) save.disabled = !on;
}

async function openNativeFile(kind) {
  const raw = await invokeCmd('dialog_open_file', { kind: kind || 'bin' });
  const res = parseMaybe(raw);
  if (!res) throw new Error('File dialog returned nothing');
  return res;
}

async function saveNativeBytes(data, defaultName) {
  const bytes = typeof data === 'string' ? Array.from(new TextEncoder().encode(data)) : binBytes(data);
  const raw = await invokeCmd('dialog_save_bytes', { data: bytes, default_name: defaultName || 'tuned.bin' });
  return parseMaybe(raw);
}

async function saveNativeText(text, defaultName) {
  const raw = await invokeCmd('dialog_save_text', { text: String(text), default_name: defaultName || 'export.txt' });
  return parseMaybe(raw);
}

async function requireConnected(what) {
  if (isConnected) return true;
  try {
    const h = String(await invokeCmd('get_connection_health') || '');
    if (/connected/i.test(h) && !/disconnected/i.test(h)) return true;
  } catch (_) {}
  const msg = 'Not connected — ' + (what || 'this needs an adapter') + '. Use Tables to load a BIN offline.';
  setStatus(msg);
  alert(msg);
  return false;
}

const PAGE_TITLES = {
  dashboard: ['Dashboard', 'Connect, log, edit maps, then flash — in that order.'],
  connect: ['Connect', 'Serial, ELM, or J2534. Fail-closed if nothing answers.'],
  live: ['Data Logging', 'Mode 01 samples or imported CSV only.'],
  livedash: ['Live Dashboard', 'Gauges, charts and log-vs-map-cell scatter. Read-only, never writes.'],
  diagnostics: ['Diagnostics', 'Read, inspect, or clear DTCs from the adapter.'],
  tables: ['Maps', 'Load a BIN, pick a parameter, edit, save. No ECU required.'],
  flash: ['Flash', 'Identify → voltage → backup → write → verify.'],
  scripts: ['Scripts', 'Bench CLI helpers. Not an embedded interpreter.'],
  inspect: ['Inspect', 'Hex window, entropy, and a tune report. Does not enable write.'],
  compare: ['Compare', 'Changed ranges between the working BIN and a second dump.'],
  capabilities: ['Capabilities', 'Per-family status and source. Verified means a real dump or log, never a bench test.']
};

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function tableKind(t) {
  const r = t.rows || 1, c = t.cols || 1;
  if (r === 1 && c === 1) return ['1D', 't1d'];
  if (r === 1 || c === 1) return ['2D', 't2d'];
  return ['3D', 't3d'];
}

function humanTitle(t) {
  if (!t) return 'Table';
  const extra = (t.extra_name || '').trim();
  if (extra) return extra;
  let s = String(t.name || t.id || 'Table');
  s = s.replace(/\*+[0-9A-Za-z-]*$/g, '');
  s = s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const keep = { rpm: 'RPM', map: 'MAP', maf: 'MAF', ve: 'VE', ect: 'ECT', iat: 'IAT', tps: 'TPS', egr: 'EGR', vgt: 'VGT', dtc: 'DTC', stft: 'STFT', ltft: 'LTFT', ho: 'HO' };
  return s.split(' ').filter(Boolean).map((w) => {
    const k = w.toLowerCase();
    if (keep[k]) return keep[k];
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');
}

function tableBlurb(t) {
  if (!t) return '';
  const extra = (t.extra_description || '').replace(/\s+/g, ' ').trim();
  let d = (t.description || '').replace(/,\s*Units:\s*$/i, '').replace(/\s+/g, ' ').trim();
  if (extra && d && extra !== d) return extra + '\n\n' + d;
  return extra || d;
}

function setBinChip(label, ready) {
  const el = document.getElementById('bin-chip');
  if (!el) return;
  el.textContent = label || 'No BIN loaded';
  el.classList.toggle('ready', !!ready);
}

function setIdentChip(text) {
  const el = document.getElementById('bin-ident-chip');
  if (el) el.textContent = text || 'Family unresolved';
}

function setEditorHeading(title, sub) {
  const h = document.getElementById('editor-title');
  const p = document.getElementById('editor-sub');
  if (h) h.textContent = title || 'Select a parameter';
  if (p) p.textContent = sub || '';
}

const CAT_ORDER = ['Fuel', 'Spark', 'Ignition', 'Airflow', 'Idle', 'Limiters', 'Torque', 'Boost', 'EGR', 'Transmission', 'Eng_Constants', 'CIC', 'Timing', 'VE'];
let openCats = new Set();
let forceCats = null;
let selCells = new Set();
let selAnchor = null;
let undoStack = [];
let redoStack = [];
let binUndo = [];
let binRedo = [];
let referenceBin = null;
let clipGrid = null;
let originalValues = null;

function catKey(t) {
  return ((t && t.category) || 'Uncategorised').trim() || 'Uncategorised';
}

function sortCatNames(names) {
  return names.slice().sort((a, b) => {
    const ia = CAT_ORDER.findIndex((c) => a.toLowerCase().indexOf(c.toLowerCase()) >= 0);
    const ib = CAT_ORDER.findIndex((c) => b.toLowerCase().indexOf(c.toLowerCase()) >= 0);
    const ra = ia < 0 ? 1000 : ia;
    const rb = ib < 0 ? 1000 : ib;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
}

function allCellKeys() {
  const out = [];
  if (!currentValues) return out;
  for (let r = 0; r < currentValues.length; r++) {
    for (let c = 0; c < currentValues[r].length; c++) out.push(r + ',' + c);
  }
  return out;
}

function targetCells() {
  if (selCells.size) return Array.from(selCells);
  return allCellKeys();
}

function pushUndo() {
  if (!currentValues) return;
  undoStack.push(JSON.parse(JSON.stringify(currentValues)));
  if (undoStack.length > 40) undoStack.shift();
  redoStack = [];
}

function stepSize() {
  const d = (currentTable && currentTable.decimals != null) ? currentTable.decimals : 1;
  return Math.pow(10, -Math.min(4, Math.max(0, d)));
}

function applyToSelection(fn, msg) {
  if (!currentValues) { alert('Select a table first'); return; }
  pushUndo();
  const keys = targetCells();
  let n = 0;
  keys.forEach((k) => {
    const p = k.split(',');
    const r = +p[0], c = +p[1];
    if (!currentValues[r] || currentValues[r][c] == null) return;
    const next = fn(currentValues[r][c], r, c);
    if (typeof next === 'number' && isFinite(next) && next !== currentValues[r][c]) {
      currentValues[r][c] = next;
      n += 1;
    }
  });
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus((msg || 'Edited') + ' — ' + n + ' cells. Apply Patch to write BIN.');
}

function bboxOf(keys) {
  let minR = 1e9, maxR = -1, minC = 1e9, maxC = -1;
  keys.forEach((k) => {
    const p = k.split(',');
    const r = +p[0], c = +p[1];
    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    minC = Math.min(minC, c); maxC = Math.max(maxC, c);
  });
  return { minR, maxR, minC, maxC };
}

function interpSelection(mode) {
  if (!currentValues) { alert('Select a table first'); return; }
  const keys = targetCells();
  if (keys.length < 2) { alert('Select at least two cells (or the whole table).'); return; }
  pushUndo();
  const { minR, maxR, minC, maxC } = bboxOf(keys);
  const inSel = (r, c) => selCells.size === 0 || selCells.has(r + ',' + c);
  let n = 0;
  if (mode === 'h' || mode === 'plane') {
    for (let r = minR; r <= maxR; r++) {
      if (!currentValues[r]) continue;
      const cols = [];
      for (let c = minC; c <= maxC; c++) if (inSel(r, c)) cols.push(c);
      if (cols.length < 2) continue;
      const c0 = cols[0], c1 = cols[cols.length - 1];
      const v0 = currentValues[r][c0], v1 = currentValues[r][c1];
      const span = c1 - c0;
      cols.forEach((c) => {
        const next = v0 + (v1 - v0) * (c - c0) / span;
        if (next !== currentValues[r][c]) n += 1;
        currentValues[r][c] = next;
      });
    }
  }
  if (mode === 'v' || mode === 'plane') {
    for (let c = minC; c <= maxC; c++) {
      const rows = [];
      for (let r = minR; r <= maxR; r++) if (currentValues[r] && inSel(r, c)) rows.push(r);
      if (rows.length < 2) continue;
      const r0 = rows[0], r1 = rows[rows.length - 1];
      const v0 = currentValues[r0][c], v1 = currentValues[r1][c];
      const span = r1 - r0;
      rows.forEach((r) => {
        const next = v0 + (v1 - v0) * (r - r0) / span;
        if (next !== currentValues[r][c]) n += 1;
        currentValues[r][c] = next;
      });
    }
  }
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Interpolate ' + mode + ' — ' + n + ' cells. Apply Patch to write BIN.');
}

function smoothSelection(mode) {
  if (!currentValues) { alert('Select a table first'); return; }
  pushUndo();
  const keys = targetCells();
  const src = JSON.parse(JSON.stringify(currentValues));
  let n = 0;
  keys.forEach((k) => {
    const p = k.split(',');
    const r = +p[0], c = +p[1];
    let sum = 0, count = 0;
    const drs = (mode === 'h') ? [0] : [-1, 0, 1];
    const dcs = (mode === 'v') ? [0] : [-1, 0, 1];
    drs.forEach((dr) => dcs.forEach((dc) => {
      if (mode !== 'all' && dr === 0 && dc === 0) return;
      const rr = r + dr, cc = c + dc;
      if (src[rr] && src[rr][cc] != null) { sum += src[rr][cc]; count += 1; }
    }));
    if (mode !== 'all' && src[r] && src[r][c] != null) { sum += src[r][c]; count += 1; }
    if (!count) return;
    const next = Math.round((sum / count) * 1000) / 1000;
    if (next !== currentValues[r][c]) n += 1;
    currentValues[r][c] = next;
  });
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Smooth ' + mode + ' — ' + n + ' cells. Apply Patch to write BIN.');
}

function copySelection() {
  if (!currentValues) return;
  const keys = targetCells();
  const { minR, maxR, minC, maxC } = bboxOf(keys);
  clipGrid = [];
  for (let r = minR; r <= maxR; r++) {
    const row = [];
    for (let c = minC; c <= maxC; c++) row.push(currentValues[r] && currentValues[r][c] != null ? currentValues[r][c] : 0);
    clipGrid.push(row);
  }
  const tsv = clipGrid.map((row) => row.join('\t')).join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tsv).catch(() => {});
  setTablesStatus('Copied ' + clipGrid.length + '×' + (clipGrid[0] || []).length);
}

function pasteSelection() {
  if (!currentValues || !clipGrid || !clipGrid.length) { alert('Clipboard is empty — copy cells first'); return; }
  pushUndo();
  let startR = 0, startC = 0;
  if (selCells.size) {
    const b = bboxOf(Array.from(selCells));
    startR = b.minR; startC = b.minC;
  }
  let n = 0;
  for (let r = 0; r < clipGrid.length; r++) {
    for (let c = 0; c < clipGrid[r].length; c++) {
      const rr = startR + r, cc = startC + c;
      if (!currentValues[rr] || currentValues[rr][cc] == null) continue;
      currentValues[rr][cc] = clipGrid[r][c];
      n += 1;
    }
  }
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Pasted ' + n + ' cells. Apply Patch to write BIN.');
}

function undoEdit() {
  if (!undoStack.length) { setTablesStatus('Nothing to undo'); return; }
  redoStack.push(JSON.parse(JSON.stringify(currentValues)));
  currentValues = undoStack.pop();
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Undo table cells. Apply Patch to write the BIN.');
}

function redoEdit() {
  if (!redoStack.length) { setTablesStatus('Nothing to redo'); return; }
  undoStack.push(JSON.parse(JSON.stringify(currentValues)));
  currentValues = redoStack.pop();
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Redo table cells. Apply Patch to write the BIN.');
}

function snapshotBin(reason) {
  if (!currentBin) return;
  binUndo.push(currentBin.slice());
  if (binUndo.length > 8) binUndo.shift();
  binRedo = [];
  if (reason) setTablesStatus(reason);
}

function undoBin() {
  if (!binUndo.length || !currentBin) { setTablesStatus('No BIN snapshot to undo'); return; }
  binRedo.push(currentBin.slice());
  currentBin = binUndo.pop();
  syncGlobals();
  setTablesStatus('BIN undo — image restored.');
  setBinDirty(true);
  validateCurrentBinChecksums();
  if (currentTable) refreshCurrentTableValues();
}

function redoBin() {
  if (!binRedo.length) { setTablesStatus('No BIN redo'); return; }
  binUndo.push(currentBin.slice());
  currentBin = binRedo.pop();
  syncGlobals();
  setTablesStatus('BIN redo');
  setBinDirty(true);
  validateCurrentBinChecksums();
  if (currentTable) refreshCurrentTableValues();
}

function readToolValue() {
  const el = document.getElementById('tbl-value') || document.getElementById('tbl-scale') || document.getElementById('tbl-offset');
  const v = parseFloat(el && el.value);
  return v;
}

function markCellRange(r0, c0, r1, c1, additive) {
  if (!additive) selCells = new Set();
  const ra = Math.min(r0, r1), rb = Math.max(r0, r1);
  const ca = Math.min(c0, c1), cb = Math.max(c0, c1);
  for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) selCells.add(r + ',' + c);
}

let orbitCam = { yaw: 0.85, pitch: 0.52, zoom: 1 };

function bindOrbitSurface(canvas, host, values, min, max) {
  if (!canvas || !values || !values.length) return;
  const rows = values.length, cols = values[0].length;
  const dec = (currentTable && currentTable.decimals != null) ? currentTable.decimals : 1;
  function size() {
    const w = Math.max(320, host.clientWidth - 8);
    const h = Math.max(260, Math.min(480, host.clientHeight - 40) || 360);
    canvas.width = w;
    canvas.height = h;
  }
  function project(xn, yn, zn, w, h) {
    const cy = Math.cos(orbitCam.yaw), sy = Math.sin(orbitCam.yaw);
    const cp = Math.cos(orbitCam.pitch), sp = Math.sin(orbitCam.pitch);
    let x = xn * cy - zn * sy;
    let z = xn * sy + zn * cy;
    let y = yn * cp - z * sp;
    z = yn * sp + z * cp;
    const persp = 2.4 / (3.4 + z);
    const s = Math.min(w, h) * 0.38 * orbitCam.zoom * persp;
    return { x: w * 0.5 + x * s, y: h * 0.58 - y * s, z: z };
  }
  function draw() {
    size();
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = '#0c1212';
    ctx.fillRect(0, 0, w, h);
    const span = (max - min) || 1;
    const faces = [];
    const nr = Math.max(1, rows - 1), nc = Math.max(1, cols - 1);
    function pt(r, c) {
      const xn = cols <= 1 ? 0 : (c / (cols - 1)) * 2 - 1;
      const zn = rows <= 1 ? 0 : (r / (rows - 1)) * 2 - 1;
      const yn = ((values[r][c] - min) / span) * 1.4;
      return project(xn, yn, zn, w, h);
    }
    if (rows === 1 || cols === 1) {
      ctx.beginPath();
      ctx.strokeStyle = '#00c4b4';
      ctx.lineWidth = 2;
      const n = rows * cols;
      for (let i = 0; i < n; i++) {
        const r = rows === 1 ? 0 : i, c = cols === 1 ? 0 : i;
        const p = pt(r, c);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      return;
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const p00 = pt(r, c), p10 = pt(r, c + 1), p01 = pt(r + 1, c), p11 = pt(r + 1, c + 1);
        const avg = (values[r][c] + values[r][c + 1] + values[r + 1][c] + values[r + 1][c + 1]) / 4;
        faces.push({ z: (p00.z + p10.z + p01.z + p11.z) / 4, pts: [p00, p10, p11, p01], color: heatColor(avg, min, max) });
      }
    }
    faces.sort((a, b) => a.z - b.z);
    faces.forEach((f) => {
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    });
    ctx.fillStyle = '#7a9090';
    ctx.font = '11px Segoe UI, sans-serif';
    ctx.fillText('drag to rotate · wheel zoom', 10, h - 10);
  }
  draw();
  let drag = null;
  canvas.onmousedown = (e) => { drag = { x: e.clientX, y: e.clientY, yaw: orbitCam.yaw, pitch: orbitCam.pitch }; };
  canvas.onmouseup = () => { drag = null; };
  canvas.onmouseleave = () => { drag = null; };
  canvas.onmousemove = (e) => {
    const hover = document.getElementById('heat-hover');
    if (drag) {
      orbitCam.yaw = drag.yaw - (e.clientX - drag.x) * 0.01;
      orbitCam.pitch = Math.max(0.12, Math.min(1.35, drag.pitch + (e.clientY - drag.y) * 0.01));
      draw();
      if (hover) hover.textContent = 'orbit';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const c = Math.min(cols - 1, Math.max(0, Math.floor((e.clientX - rect.left) / rect.width * cols)));
    const r = Math.min(rows - 1, Math.max(0, Math.floor((e.clientY - rect.top) / rect.height * rows)));
    const v = values[r] && values[r][c];
    if (hover) hover.textContent = 'r' + r + ' c' + c + ' = ' + (typeof v === 'number' ? v.toFixed(dec) : v);
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    orbitCam.zoom = Math.max(0.45, Math.min(2.8, orbitCam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    draw();
  };
}

function paintSelection() {
  document.querySelectorAll('.map-table td[data-r]').forEach((td) => {
    td.classList.toggle('selected', selCells.has(td.dataset.r + ',' + td.dataset.c));
    if (originalValues && originalValues[td.dataset.r] && currentValues) {
      const r = +td.dataset.r, c = +td.dataset.c;
      const o = originalValues[r] && originalValues[r][c];
      td.classList.toggle('modified', typeof o === 'number' && typeof currentValues[r][c] === 'number' && Math.abs(o - currentValues[r][c]) > 1e-9);
    }
  });
}

let currentBin = null;
let currentTables = [];
let currentTable = null;
let currentEditorTab = 'grid';
let currentValues = null;
let lastIdentify = null;
let lastMapFromLog = null;
let stftPreviewReq = null;
let isConnected = false;
let logPollTimer = null;
let logRunning = false;
let healthTimer = null;
let sparkHistory = [];

window.currentBin = null;
window.referenceBin = null;
window.currentTables = [];
window.currentTable = null;
window.currentValues = null;
window.lastMapFromLog = null;

function syncGlobals() {
  window.currentBin = currentBin;
  window.referenceBin = referenceBin;
  window.currentTables = currentTables;
  window.currentTable = currentTable;
  window.currentValues = currentValues;
  window.lastMapFromLog = lastMapFromLog;
}

// ---------- Working BIN state (dirty flag shared with the native close guard) ----------
let binDirty = false;
let binLabel = '';
let refValues = null;

function emitBinState() {
  try {
    document.dispatchEvent(new CustomEvent('tiv:bin-state', {
      detail: { dirty: binDirty, label: binLabel, size: currentBin ? currentBin.length : 0 }
    }));
  } catch (_) {}
}

function setBinDirty(on) {
  binDirty = !!on;
  window.__binDirty = binDirty;
  const chip = document.getElementById('bin-dirty-chip');
  if (chip) chip.hidden = !binDirty;
  try { Promise.resolve(invokeCmd('set_unsaved_changes', { dirty: binDirty })).catch(() => {}); } catch (_) {}
  emitBinState();
}
window.isBinDirty = () => binDirty;

// Ask before an action would discard unsaved BIN edits.
function confirmDiscard(what) {
  if (!binDirty) return true;
  return confirm('The working BIN has unsaved edits. ' + (what || 'Continue') + ' and discard them?');
}
window.confirmDiscard = confirmDiscard;

// Overlays (Correct CS, scripts) must replace the BIN through here so Save BIN
// writes what the user sees, undo works, and the dirty flag is set.
function setWorkingBin(bytes, reason) {
  if (!bytes || !bytes.length) return;
  snapshotBin();
  currentBin = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  syncGlobals();
  enableSave(true);
  setBinDirty(true);
  if (reason) setTablesStatus(reason);
  validateCurrentBinChecksums();
  if (currentTable) refreshCurrentTableValues();
}
window.setWorkingBin = setWorkingBin;

async function refreshCurrentTableValues() {
  if (!currentBin || !currentTable) return;
  try {
    const extracted = await invokeCmd('extract_table_from_bin', { bin_bytes: binBytes(currentBin), table: currentTable });
    const vals = extracted.values || extracted;
    if (Array.isArray(vals)) { currentValues = vals; syncGlobals(); renderCurrentEditor(); }
  } catch (_) {}
}

// Reference values for the selected table (cells that differ get outlined).
async function refreshRefValues() {
  refValues = null;
  if (!referenceBin || !currentBin || !currentTable || referenceBin.length !== currentBin.length) return;
  try {
    const extracted = await invokeCmd('extract_table_from_bin', { bin_bytes: binBytes(referenceBin), table: currentTable });
    const vals = extracted.values || extracted;
    refValues = Array.isArray(vals) ? vals : null;
  } catch (_) { refValues = null; }
}

window.addEventListener('beforeunload', (e) => {
  if (binDirty) { e.preventDefault(); e.returnValue = ''; }
});

function setStatus(msg) {
  const el = document.getElementById('status-center');
  if (el) el.textContent = msg;
}

function banner(id, text) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'banner-warn';
    const host = document.getElementById('tables-status') || document.getElementById('dash-identify');
    if (host && host.parentNode) host.parentNode.insertBefore(el, host.nextSibling);
    else document.body.appendChild(el);
  }
  el.textContent = text;
}

function showView(name) {
  if (!name) return;
  document.querySelectorAll('[data-view-panel], .content').forEach((el) => {
    const isTarget = el.id === 'view-' + name || el.getAttribute('data-view-panel') === name;
    el.classList.toggle('content--hidden', !isTarget);
    if (isTarget) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  });
  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === name);
  });
  const titles = PAGE_TITLES[name] || [name, ''];
  const pt = document.getElementById('page-title');
  const ps = document.getElementById('page-sub');
  if (pt) pt.textContent = titles[0];
  if (ps) ps.textContent = titles[1];
  setStatus('View: ' + titles[0]);
}
window.showView = showView;

function onSidebarClick(e) {
  const nav = e.target.closest('[data-view]');
  if (nav && nav.classList.contains('nav-item')) {
    e.preventDefault();
    e.stopPropagation();
    showView(nav.getAttribute('data-view'));
    return;
  }
  if (e.target.closest('#btn-connect-top')) {
    e.preventDefault();
    e.stopPropagation();
    if (isConnected) doDisconnect();
    else {
      showView('connect');
      refreshPorts();
    }
  }
}

function setupNav() {
  const sidebar = document.getElementById('sidebar');
  if (sidebar && !sidebar.dataset.navBound) {
    sidebar.dataset.navBound = '1';
    sidebar.addEventListener('click', onSidebarClick);
  }
  document.querySelectorAll('.workflow-card[data-go]').forEach((card) => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('click', () => showView(card.getAttribute('data-go')));
  });
}

function updateConnStatus(txt, connected) {
  isConnected = !!connected;
  const el = document.getElementById('connection-status');
  if (el) el.textContent = txt;
  const hint = document.getElementById('dash-conn-hint');
  if (hint) hint.textContent = txt;
  const dot = document.getElementById('conn-dot');
  if (dot) dot.classList.toggle('connected', !!connected);
  const btn = document.getElementById('btn-connect-top');
  if (btn) {
    btn.textContent = connected ? 'Disconnect' : 'Connect ECU';
    btn.classList.toggle('connected', !!connected);
  }
  const right = document.getElementById('status-right');
  if (right) right.textContent = connected ? txt : 'Disconnected';
}

async function pollHealth() {
  try {
    const h = await invokeCmd('get_connection_health');
    const text = typeof h === 'string' ? h : String(h);
    if (/replay/i.test(text)) {
      isConnected = true;
      const el = document.getElementById('connection-status');
      if (el) el.textContent = text;
      const hint = document.getElementById('dash-conn-hint');
      if (hint) hint.textContent = text;
      const dot = document.getElementById('conn-dot');
      if (dot) dot.classList.remove('connected');
      const btn = document.getElementById('btn-connect-top');
      if (btn) {
        btn.textContent = 'Disconnect';
        btn.classList.remove('connected');
      }
      const right = document.getElementById('status-right');
      if (right) right.textContent = text;
      ['kpi-rpm', 'kpi-map', 'kpi-ect', 'kpi-batt'].forEach((id) => setKpi(id, undefined));
      return;
    }
    const on = /connected/i.test(text) && !/disconnected/i.test(text);
    updateConnStatus(text, on);
    if (on) {
      try {
        const raw = await invokeCmd('read_ecu_data');
        const data = parseMaybe(raw) || {};
        setKpi('kpi-rpm', data.rpm);
        setKpi('kpi-map', data.map);
        setKpi('kpi-ect', data.ect);
        setKpi('kpi-batt', data.batt);
      } catch (_) { /* stay at last honest value */ }
    } else {
      ['kpi-rpm', 'kpi-map', 'kpi-ect', 'kpi-batt'].forEach((id) => setKpi(id, undefined));
    }
  } catch (e) {
    updateConnStatus('Desktop backend unavailable', false);
    setStatus(String(e.message || e));
  }
}

function setKpi(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  if (value == null || value === '' || Number.isNaN(value)) el.textContent = '—';
  else el.textContent = typeof value === 'number' ? (Number.isInteger(value) ? String(value) : value.toFixed(1)) : String(value);
}

function applyIdentify(info) {
  lastIdentify = info;
  window.lastIdentify = info;
  const dash = document.getElementById('dash-identify');
  const chip = document.getElementById('vehicle-chip');
  if (dash && info) {
    dash.textContent = JSON.stringify({
      size: info.bin_size_bytes,
      family: info.family,
      collision: info.size_collision,
      honda_os: info.honda_os,
      gm_p01_os: info.gm_p01_os,
      correction_safe: info.correction_safe,
      notes: info.notes
    }, null, 2);
  }
  if (chip) {
    const fam = (info && (info.family || info.family_by_os)) || 'UNREAD';
    chip.textContent = 'OS: ' + fam;
  }
  const identBits = [];
  if (info && (info.family || info.family_by_os)) identBits.push(info.family || info.family_by_os);
  if (info && info.bin_size_bytes) identBits.push(info.bin_size_bytes + ' bytes');
  if (info && info.gm_p01_os) identBits.push('P01');
  setIdentChip(identBits.length ? identBits.join(' · ') : 'Family unresolved');
  if (info && info.size_collision && !info.family) {
    banner('tiv-collision', 'Size collides across catalog families. Confirm OS string before any corrector.');
  }
  if (info && info.honda_os && !info.gm_p01_os) {
    banner('tiv-honda-guard', 'Honda OS string. P01 additive correction is blocked.');
  }
}

function identifiedFamily() {
  if (lastIdentify && lastIdentify.family) return lastIdentify.family;
  return null;
}

// ECU family for seed/key, unlock, compare and verify. Explicit choice first,
// then the identified BIN. Never a default family: unknown is an error.
const FAMILY_UNKNOWN_MSG = 'ECU family unknown. Identify the BIN (Tables) or pick a family first.';
function requireEcuFamily(explicit) {
  const f = (explicit || '').trim() || identifiedFamily();
  if (!f) throw new Error(FAMILY_UNKNOWN_MSG);
  return f;
}
window.requireEcuFamily = requireEcuFamily;

// ---------- Connect ----------
async function refreshPorts() {
  const sel = document.getElementById('port-select');
  if (!sel) return;
  sel.innerHTML = '';
  try {
    const ports = await invokeCmd('list_serial_ports');
    const list = Array.isArray(ports) ? ports : [];
    if (!list.length) {
      const o = document.createElement('option');
      o.textContent = 'No ports found';
      o.value = '';
      sel.appendChild(o);
      return;
    }
    list.forEach((p) => {
      const o = document.createElement('option');
      o.value = p;
      o.textContent = p;
      sel.appendChild(o);
    });
  } catch (e) {
    const o = document.createElement('option');
    o.textContent = 'Port list failed';
    o.value = '';
    sel.appendChild(o);
    const log = document.getElementById('connect-log');
    if (log) log.textContent = String(e);
  }
}

async function doConnect() {
  const hw = document.querySelector('input[name="hw"]:checked')?.value || 'elm';
  const log = document.getElementById('connect-log');
  if (hw === 'j2534') {
    const dll = document.getElementById('j2534-path')?.value || '';
    if (log) log.textContent = 'Opening J2534…\n';
    try {
      const msg = await invokeCmd('j2534_connect', dll ? { dll_path: dll } : {});
      if (log) log.textContent += (typeof msg === 'string' ? msg : JSON.stringify(msg)) + '\n';
      await pollHealth();
    } catch (e) {
      if (log) log.textContent += 'ERROR: ' + e + '\n';
    }
    return;
  }
  const port = document.getElementById('port-select')?.value;
  if (!port) {
    if (log) log.textContent = 'Select a serial port first.\n';
    return;
  }
  const baud = parseInt(document.getElementById('baud-select')?.value || '115200', 10);
  const proto = document.querySelector('input[name="proto"]:checked')?.value || 'auto';
  if (log) log.textContent = 'Connecting to ' + port + ' @ ' + baud + ' (' + proto + ')…\n';
  try {
    const msg = await invokeCmd('connect_ecu', { port_name: port, baud, protocol: proto });
    if (log) log.textContent += msg + '\n';
    try {
      const props = await invokeCmd('read_properties');
      const obj = parseMaybe(props);
      if (log) log.textContent += 'Properties: ' + JSON.stringify(obj, null, 2) + '\n';
      if (obj && obj.os_id && obj.os_id !== 'UNREAD') {
        document.getElementById('vehicle-chip').textContent = 'OS: ' + obj.os_id;
      }
    } catch (_) {}
    await pollHealth();
  } catch (e) {
    if (log) log.textContent += 'ERROR: ' + e + '\n';
    updateConnStatus('Error', false);
  }
}

async function doDisconnect() {
  try {
    await invokeCmd('disconnect_ecu');
  } catch (_) {}
  updateConnStatus('Disconnected', false);
  const log = document.getElementById('connect-log');
  if (log) log.textContent += 'Disconnected.\n';
}

async function doReplayFixture() {
  const raw = document.getElementById('replay-fixture')?.value || 'elm_patrol_zd30_obdlink.txt|## Section A1';
  const bar = raw.indexOf('|');
  const fixture = bar === -1 ? raw : raw.slice(0, bar);
  const section = bar === -1 ? '' : raw.slice(bar + 1);
  const log = document.getElementById('connect-log');
  if (log) log.textContent = 'Opening replay fixture ' + fixture + ' (' + (section || 'whole file') + '). Not a vehicle.\n';
  try {
    const msg = await invokeCmd('connect_replay_fixture', { fixture, section });
    if (log) log.textContent += (typeof msg === 'string' ? msg : JSON.stringify(msg)) + '\n';
    await pollHealth();
  } catch (e) {
    if (log) log.textContent += 'ERROR: ' + e + '\n';
    updateConnStatus('Disconnected', false);
  }
}

async function doAutoDetect() {
  const port = document.getElementById('port-select')?.value;
  const log = document.getElementById('connect-log');
  if (!port) {
    if (log) log.textContent = 'Select a serial port first.\n';
    return;
  }
  if (log) log.textContent = 'Auto-detecting on ' + port + '…\n';
  try {
    const res = await invokeCmd('auto_detect_protocol', { port_name: port });
    if (log) log.textContent += res + '\n';
    await pollHealth();
  } catch (e) {
    if (log) log.textContent += 'Detect error: ' + e + '\n';
    updateConnStatus('Disconnected', false);
  }
}

async function computeSeedKeyUi() {
  const seed = document.getElementById('seed-hex')?.value || '';
  const level = document.getElementById('seed-level')?.value || '1';
  const out = document.getElementById('seed-result');
  try {
    const family = requireEcuFamily(document.getElementById('seed-family')?.value);
    const raw = await invokeCmd('compute_seed_key', { seed_hex: seed, family, level });
    const obj = parseMaybe(raw);
    if (out) out.textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
  } catch (e) {
    if (out) out.textContent = 'Error: ' + e;
  }
}

async function refreshJ2534Devices() {
  const box = document.getElementById('j2534-list');
  const log = document.getElementById('connect-log');
  try {
    let items = [];
    try {
      const det = parseMaybe(await invokeCmd('j2534_list_devices_detailed')) || {};
      const devs = Array.isArray(det.devices) ? det.devices : [];
      items = devs.map((d) => `${d.name || 'J2534 device'} | ${d.vendor || '?'} | ${d.function_library || '?'} | ${(d.protocols || []).join(',') || 'no protocol flags'} | ${d.dll_arch}${d.loadable ? '' : ' — ' + d.note}`);
      const pick = devs.find((d) => d.loadable);
      const inp = document.getElementById('j2534-path');
      if (pick && inp && !inp.value) inp.value = pick.function_library;
      if (!devs.length) items = await invokeCmd('j2534_list_devices');
    } catch (_) {
      const list = await invokeCmd('j2534_list_devices');
      items = Array.isArray(list) ? list : parseMaybe(list) || [];
    }
    if (box) box.textContent = items.length ? items.join('\n') : 'No J2534 FunctionLibrary in the registry.';
    if (log) log.textContent = (log.textContent || '') + 'J2534 devices:\n' + (items.join ? items.join('\n') : String(items)) + '\n';
  } catch (e) {
    if (log) log.textContent += 'J2534 list error: ' + e + '\n';
  }
}

function setupConnect() {
  document.querySelectorAll('input[name="hw"]').forEach((r) => {
    r.onchange = () => {
      const g = document.getElementById('j2534-group');
      if (g) g.hidden = r.value !== 'j2534';
    };
  });
  refreshPorts();
}

// ---------- Logging ----------
async function refreshLogStatus() {
  try {
    const raw = await invokeCmd('log_get_status');
    const st = parseMaybe(raw);
    logRunning = !!st.running;
    const el = document.getElementById('log-status');
    if (el) el.textContent = st.running
      ? `LOGGING @ ${st.rate_hz} Hz — ${st.sample_count} samples`
      : `Idle — ${st.sample_count || 0} samples buffered`;
    const meta = document.getElementById('log-session-meta');
    if (meta) meta.textContent = `Session: ${st.session_name || '—'} | Rate: ${st.rate_hz} Hz | Enabled: ${(st.channels || []).filter((c) => c.enabled).length}`;
    renderChannelList(st.channels || []);
    renderDemoBadge(!!st.demo);
    renderDemoToggle(!!st.demo, !!st.running);
    if (st.last_sample) updateLogKpis(st.last_sample);
    return st;
  } catch (e) {
    const el = document.getElementById('log-status');
    if (el) el.textContent = String(e.message || e);
  }
}

function renderChannelList(channels) {
  const box = document.getElementById('log-channels');
  if (!box) return;
  box.innerHTML = channels.map((c) => `
    <label class="row" style="padding:4px 0;border-bottom:1px solid var(--border-subtle);">
      <input type="checkbox" data-ch="${c.id}" ${c.enabled ? 'checked' : ''}>
      <span style="flex:1;">${c.name}</span>
      <span class="muted">${c.unit || ''}</span>
    </label>`).join('');
}

function updateLogKpis(sample) {
  const box = document.getElementById('log-kpis');
  if (!box || !sample || !sample.values) return;
  const entries = Object.entries(sample.values);
  if (!entries.length) {
    box.innerHTML = '<span class="muted">No live PIDs in this sample.</span>';
    return;
  }
  box.innerHTML = entries.map(([k, v]) =>
    `<div class="kpi-chip"><span class="k">${k}</span><span class="v">${typeof v === 'number' ? v.toFixed(1) : v}</span></div>`
  ).join('');
}

function appendLogRow(sample) {
  const thead = document.getElementById('log-thead');
  const tbody = document.getElementById('log-tbody');
  if (!thead || !tbody || !sample) return;
  const keys = Object.keys(sample.values || {});
  if (!thead.innerHTML) {
    thead.innerHTML = '<tr><th>t(ms)</th>' + keys.map((k) => `<th>${k}</th>`).join('') + '</tr>';
  }
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${sample.timestamp_ms}</td>` +
    keys.map((k) => `<td>${typeof sample.values[k] === 'number' ? sample.values[k].toFixed(1) : (sample.values[k] ?? '')}</td>`).join('');
  tbody.insertBefore(tr, tbody.firstChild);
  while (tbody.children.length > 40) tbody.removeChild(tbody.lastChild);
  if (sample.values && sample.values.rpm != null) sparkHistory.push(sample.values.rpm);
  else if (keys[0] && sample.values[keys[0]] != null) sparkHistory.push(sample.values[keys[0]]);
  if (sparkHistory.length > 240) sparkHistory.shift();
  drawSpark();
}

function drawSpark() {
  const canvas = document.getElementById('log-spark');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const hint = document.getElementById('log-spark-hint');
  if (sparkHistory.length < 2) {
    if (hint) hint.textContent = 'Chart stays empty until a live or imported sample exists.';
    return;
  }
  if (hint) hint.textContent = sparkHistory.length + ' points (first enabled numeric channel).';
  const min = Math.min(...sparkHistory);
  const max = Math.max(...sparkHistory);
  const span = max - min || 1;
  ctx.strokeStyle = '#00c4b4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  sparkHistory.forEach((v, i) => {
    const x = (i / (sparkHistory.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 8) - 4;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

async function logPollTick() {
  if (!logRunning) return;
  try {
    const raw = await invokeCmd('log_capture_sample');
    const sample = parseMaybe(raw);
    if (sample && sample.demo) renderDemoBadge(true);
    updateLogKpis(sample);
    appendLogRow(sample);
    await refreshLogStatus();
  } catch (e) {
    const msg = String(e.message || e);
    // The backend stops the session itself (e.g. repeated NO DATA: ignition off?),
    // so re-read status to stop polling, then show the reason.
    try { await refreshLogStatus(); } catch (_) { /* keep message */ }
    const el = document.getElementById('log-status');
    if (el) el.textContent = msg;
  }
}

// Demo mode: simulated samples only. Always shows a visible DEMO badge.
let logDemoMode = false;
function renderDemoBadge(on) {
  logDemoMode = on;
  let badge = document.getElementById('log-demo-badge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'log-demo-badge';
    badge.textContent = 'DEMO MODE: simulated data, not from an ECU';
    // Inline in the page header (after the subtitle) so it never covers header controls.
    badge.style.cssText = 'display:inline-block;margin-left:12px;background:#c62828;color:#fff;font-weight:700;font-size:12px;padding:3px 8px;border-radius:4px;white-space:nowrap;vertical-align:middle;';
    const sub = document.getElementById('page-sub');
    if (sub && sub.parentNode) sub.parentNode.insertBefore(badge, sub.nextSibling);
    else document.body.insertBefore(badge, document.body.firstChild);
  }
  badge.style.display = on ? 'block' : 'none';
}
async function setLogDemoMode(enabled) {
  try {
    const st = parseMaybe(await invokeCmd('log_set_demo_mode', { enabled: !!enabled }));
    renderDemoBadge(!!st.demo);
    await refreshLogStatus();
  } catch (e) {
    alert('Demo mode: ' + e);
  }
}
window.setLogDemoMode = setLogDemoMode;

// Visible Demo toggle on the logging screen. Disabled while a session runs
// (the backend refuses mid-session changes too).
function renderDemoToggle(on, running) {
  let wrap = document.getElementById('log-demo-toggle-wrap');
  if (!wrap) {
    wrap = document.createElement('label');
    wrap.id = 'log-demo-toggle-wrap';
    wrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin:6px 0;font-weight:600;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'log-demo-toggle';
    cb.addEventListener('change', () => setLogDemoMode(cb.checked));
    const txt = document.createElement('span');
    txt.id = 'log-demo-toggle-text';
    wrap.appendChild(cb);
    wrap.appendChild(txt);
    const anchor = document.getElementById('log-status');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(wrap, anchor.nextSibling);
    else (document.getElementById('log-section') || document.body).appendChild(wrap);
  }
  const cb = document.getElementById('log-demo-toggle');
  const txt = document.getElementById('log-demo-toggle-text');
  cb.checked = on;
  cb.disabled = running;
  txt.textContent = running ? 'Demo mode (stop logging to change)' : 'Demo mode (simulated data)';
}
window.renderDemoToggle = renderDemoToggle;

async function startLogging() {
  if (!logDemoMode && !(await requireConnected('live logging'))) return;
  const rate = parseFloat(document.getElementById('log-rate')?.value || '10');
  try {
    await invokeCmd('log_start', { rate_hz: rate, session_name: 'session_' + Date.now() });
    logRunning = true;
    sparkHistory = [];
    drawSpark();
    const interval = Math.max(40, Math.floor(1000 / rate));
    if (logPollTimer) clearInterval(logPollTimer);
    logPollTimer = setInterval(logPollTick, interval);
    document.getElementById('log-thead').innerHTML = '';
    document.getElementById('log-tbody').innerHTML = '';
    await refreshLogStatus();
  } catch (e) {
    alert('Start failed: ' + e);
  }
}

async function stopLogging() {
  try {
    if (logPollTimer) { clearInterval(logPollTimer); logPollTimer = null; }
    await invokeCmd('log_stop');
    logRunning = false;
    await refreshLogStatus();
  } catch (e) {
    alert('Stop failed: ' + e);
  }
}

async function applyChannels() {
  const ids = Array.from(document.querySelectorAll('#log-channels input[type=checkbox]:checked')).map((cb) => cb.dataset.ch);
  try {
    await invokeCmd('log_set_channels', { enabled_ids: ids });
    await refreshLogStatus();
  } catch (e) { alert(e); }
}

async function applyTemplate() {
  const id = document.getElementById('log-template')?.value;
  if (!id) return;
  try {
    await invokeCmd('log_apply_template', { template_id: id });
    await refreshLogStatus();
  } catch (e) { alert(e); }
}

async function clearLog() {
  try {
    await invokeCmd('log_clear');
    sparkHistory = [];
    drawSpark();
    document.getElementById('log-thead').innerHTML = '';
    document.getElementById('log-tbody').innerHTML = '';
    document.getElementById('log-kpis').innerHTML = '';
    await refreshLogStatus();
  } catch (e) { alert(e); }
}

async function exportCsv() {
  try {
    const csv = await invokeCmd('log_export_csv');
    const res = await saveNativeText(csv, 'tuneitverse_log.csv');
    if (res && res.cancelled) { setStatus('Save cancelled.'); return; }
    setStatus('CSV saved' + (res && res.path ? ': ' + res.path : ''));
  } catch (e) {
    alert('Export failed: ' + e);
  }
}

async function importCsv() {
  try {
    const file = await openNativeFile('csv');
    if (file.cancelled) { setStatus('Open cancelled.'); return; }
    const raw = await invokeCmd('log_import_csv', { csv: file.text || '' });
    await refreshLogStatus();
    const samples = parseMaybe(await invokeCmd('log_get_samples', { limit: 200 }));
    const list = Array.isArray(samples) ? samples : [];
    sparkHistory = list.map((s) => s.values && (s.values.rpm ?? Object.values(s.values)[0])).filter((v) => typeof v === 'number');
    drawSpark();
    const st = document.getElementById('log-status');
    if (st) st.textContent = 'Imported CSV: ' + (typeof raw === 'string' ? raw : JSON.stringify(raw));
  } catch (e) { alert('CSV import failed: ' + e); }
}

async function loadTemplates() {
  try {
    const raw = await invokeCmd('get_logging_templates');
    const list = parseMaybe(raw) || [];
    const sel = document.getElementById('log-template');
    if (!sel) return;
    sel.innerHTML = list.map((t) => `<option value="${t.id}">${t.name} (${t.rate_hz} Hz)</option>`).join('');
  } catch (e) {
    const sel = document.getElementById('log-template');
    if (sel) sel.innerHTML = '';
    setStatus(String(e.message || e));
  }
}

function setupLive() {
  loadTemplates();
  refreshLogStatus();
}

// ---------- Diagnostics ----------
function dtcTypeLabel(rec) {
  if (rec.is_permanent) return 'Permanent';
  if (rec.is_pending) return 'Pending';
  return 'Stored';
}

function renderDtcRows(result) {
  const tbody = document.getElementById('dtc-tbody');
  const summary = document.getElementById('dtc-summary');
  if (!tbody) return;
  const rows = [];
  (result.stored || []).forEach((r) => rows.push(r));
  (result.pending || []).forEach((r) => rows.push(r));
  (result.permanent || []).forEach((r) => rows.push(r));
  if (summary) {
    summary.textContent = `Total ${result.total ?? rows.length} — stored ${result.stored?.length ?? 0}, pending ${result.pending?.length ?? 0}, permanent ${result.permanent?.length ?? 0}`;
  }
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="3" class="muted">No DTCs reported.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map((rec) => {
    const code = rec.code || '????';
    const desc = String(rec.description || '').replace(/</g, '&lt;');
    return `<tr><td class="dtc-code">${code}</td><td>${dtcTypeLabel(rec)}</td><td>${desc}</td></tr>`;
  }).join('');
}

async function readDtcs() {
  if (!(await requireConnected('DTC read'))) return;
  const st = document.getElementById('dtc-status');
  if (st) st.textContent = 'Reading DTCs…';
  try {
    const result = parseMaybe(await invokeCmd('read_dtcs_cmd'));
    if (!result || typeof result !== 'object' || !Array.isArray(result.stored)) {
      throw new Error(typeof result === 'string' ? result : 'DTC read did not return a code list');
    }
    renderDtcRows(result);
    if (st) st.textContent = 'Read complete';
  } catch (e) {
    if (st) st.textContent = 'Error: ' + e;
  }
}

async function readFreezeFrame() {
  if (!(await requireConnected('freeze frame'))) return;
  const st = document.getElementById('dtc-status');
  const pre = document.getElementById('freeze-frame');
  if (st) st.textContent = 'Reading freeze frame…';
  try {
    const result = parseMaybe(await invokeCmd('read_freeze_frame_cmd'));
    if (result == null || result === '') throw new Error('Freeze frame read returned nothing');
    if (pre) pre.textContent = JSON.stringify(result, null, 2);
    if (st) st.textContent = 'Freeze frame OK';
  } catch (e) {
    if (pre) pre.textContent = String(e);
    if (st) st.textContent = 'Freeze frame error: ' + e;
  }
}

async function clearDtcs() {
  if (!(await requireConnected('DTC clear'))) return;
  if (!confirm('Clear all DTCs and reset readiness monitors? This cannot be undone.')) return;
  const st = document.getElementById('dtc-status');
  if (st) st.textContent = 'Clearing DTCs…';
  try {
    const result = parseMaybe(await invokeCmd('clear_dtcs_cmd'));
    if (st) st.textContent = result.message || (result.success ? 'Cleared' : 'Clear failed');
    await readDtcs();
  } catch (e) {
    if (st) st.textContent = 'Clear error: ' + e;
  }
}

async function explainDtcUi() {
  const input = document.getElementById('dtc-lookup');
  const raw = (input && input.value || '').trim();
  if (!raw) { setStatus('Type a code like P0301 or P0087'); return; }
  const codes = raw.split(/[\s,]+/).filter(Boolean);
  const st = document.getElementById('dtc-status');
  try {
    const rows = parseMaybe(await invokeCmd('explain_dtcs_cmd', { codes })) || [];
    const tbody = document.getElementById('dtc-tbody');
    const summary = document.getElementById('dtc-summary');
    if (summary) summary.textContent = 'Offline explain — not a live read. Does not enable write.';
    if (tbody) {
      tbody.innerHTML = rows.map((rec) => {
        const desc = String(rec.description || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const code = String(rec.code || '????').replace(/</g, '&lt;');
        const known = rec.known ? 'known' : 'unknown';
        return `<tr><td class="dtc-code">${code}</td><td>${known}</td><td>${desc}</td></tr>`;
      }).join('');
    }
    if (st) st.textContent = 'Explained ' + rows.length + ' code(s) offline';
  } catch (e) {
    if (st) st.textContent = 'Explain error: ' + e;
  }
}

function setupDiagnostics() {}

async function loadReferenceBin() {
  setTablesStatus('Opening reference BIN…');
  try {
    const res = await openNativeFile('bin');
    if (res.cancelled) { setTablesStatus('Reference open cancelled.'); return; }
    referenceBin = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
    syncGlobals();
    const same = currentBin && currentBin.length === referenceBin.length;
    setTablesStatus('Reference loaded (' + referenceBin.length + ' bytes). ' +
      (same ? 'Cells that differ from it are outlined.' : 'Size differs from the working BIN; no cell outline.'));
    await refreshRefValues();
    renderCurrentEditor();
  } catch (e) {
    setTablesStatus('Reference error: ' + e);
  }
}

async function cellDelta() {
  if (!currentBin || !referenceBin) { alert('Load a working BIN and a reference BIN first'); return; }
  if (!currentTable) { alert('Select a table first'); return; }
  if (currentBin.length !== referenceBin.length) {
    setTablesStatus('Reference size ' + referenceBin.length + ' != working ' + currentBin.length);
    return;
  }
  try {
    const report = parseMaybe(await invokeCmd('table_delta_cmd', {
      stock: binBytes(referenceBin),
      tuned: binBytes(currentBin),
      table: currentTable
    }));
    const meta = document.getElementById('side-meta');
    if (meta) meta.innerHTML = '<pre class="mono-block">' + JSON.stringify(report, null, 2) + '</pre>';
    setTablesStatus((report.name || 'table') + ': ' + report.changed + '/' + report.cells + ' cells differ, max |d| ' + report.max_abs);
  } catch (e) {
    setTablesStatus('Cell delta error: ' + e);
  }
}

function clampSelection() {
  if (!currentValues) { alert('Select a table first'); return; }
  const raw = (document.getElementById('tbl-value') || {}).value || '';
  const parts = String(raw).split(',').map((s) => parseFloat(s.trim()));
  if (parts.length < 2 || parts.some((n) => Number.isNaN(n))) {
    alert('Clamp needs min,max in the value box, e.g. 0,40');
    return;
  }
  pushUndo();
  redoStack = [];
  const keys = targetCells();
  let n = 0;
  keys.forEach((k) => {
    const [r, c] = k.split(',').map(Number);
    if (!currentValues[r] || currentValues[r][c] == null) return;
    const next = Math.min(parts[1], Math.max(parts[0], currentValues[r][c]));
    if (next !== currentValues[r][c]) n += 1;
    currentValues[r][c] = next;
  });
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Clamped ' + n + ' cells to [' + parts[0] + ', ' + parts[1] + ']. Apply Patch to write BIN.');
}

function percentSelection() {
  if (!currentValues) { alert('Select a table first'); return; }
  const pct = readToolValue();
  if (Number.isNaN(pct)) { alert('Enter a percent, e.g. 5 or -3'); return; }
  pushUndo();
  redoStack = [];
  const factor = 1 + pct / 100;
  const keys = targetCells();
  let n = 0;
  keys.forEach((k) => {
    const [r, c] = k.split(',').map(Number);
    if (!currentValues[r] || currentValues[r][c] == null) return;
    const next = Math.round(currentValues[r][c] * factor * 1000) / 1000;
    if (next !== currentValues[r][c]) n += 1;
    currentValues[r][c] = next;
  });
  syncGlobals();
  renderCurrentEditor();
  setTablesStatus('Percent ' + pct + '% on ' + n + ' cells. Apply Patch to write BIN.');
}

// ---------- Tables ----------
async function identifyCurrentBin() {
  if (!currentBin) { alert('Load a .BIN first'); return; }
  const st = document.getElementById('tables-status');
  try {
    const info = parseMaybe(await invokeCmd('identify_bin_cmd', { data: binBytes(currentBin) }));
    applyIdentify(info);
    if (st) st.textContent = 'Identified: ' + (info.family || info.family_by_size || 'unknown') + ' (' + info.bin_size_bytes + ' bytes)';
    const meta = document.getElementById('side-meta');
    if (meta) meta.innerHTML = '<pre class="mono-block">' + JSON.stringify(info, null, 2) + '</pre>';
  } catch (e) {
    if (st) st.textContent = 'Identify error: ' + e;
  }
}
window.identifyCurrentBin = identifyCurrentBin;

async function ingestBinBytes(bytes, label) {
  currentBin = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  syncGlobals();
  enableSave(true);
  binUndo = [];
  binRedo = [];
  refValues = null;
  binLabel = label || 'BIN';
  setBinDirty(false);
  const short = (label || 'BIN').replace(/^.*[\\/]/, '');
  setBinChip(short + ' · ' + currentBin.length.toLocaleString() + ' bytes', true);
  try {
    const raw = await invokeCmd('auto_load_tables_for_bin', { bin_bytes: binBytes(currentBin) });
    const parsed = parseMaybe(raw);
    if (Array.isArray(parsed)) {
      currentTables = parsed;
      setTablesStatus('Loaded ' + (label || 'BIN') + ' (' + currentBin.length + ' bytes). Tables: ' + currentTables.length);
    } else {
      currentTables = (parsed && parsed.tables) || [];
      const note = (parsed && parsed.note) ? parsed.note : '';
      setTablesStatus('Loaded ' + (label || 'BIN') + ' (' + currentBin.length + ' bytes). ' + note);
    }
    rebuildCategoryChips();
    renderTableList();
    const cov = await coverageNote(currentTables, []);
    if (cov) setTablesStatus((document.getElementById('tables-status')?.textContent || '') + cov);
  } catch (e) {
    currentTables = [];
    renderTableList();
    setTablesStatus('BIN loaded (' + currentBin.length + ' bytes). Catalog tables unavailable: ' + e);
  }
  await identifyCurrentBin();
  await validateCurrentBinChecksums();
}

async function loadBinFile() {
  setTablesStatus('Opening BIN…');
  try {
    if (!confirmDiscard('Open another BIN')) { setTablesStatus('Open cancelled (unsaved edits kept).'); return; }
    const res = await openNativeFile('bin');
    if (res.cancelled) { setTablesStatus('Open cancelled.'); return; }
    if (!res.bytes || !res.bytes.length) throw new Error('File was empty');
    await ingestBinBytes(res.bytes, res.path || 'BIN');
    if (res.path) document.dispatchEvent(new CustomEvent('tiv:file-opened', { detail: { path: res.path, kind: 'bin' } }));
  } catch (e) {
    setTablesStatus('Load BIN failed: ' + e);
  }
}

async function coverageNote(tables, skipped) {
  try {
    const cov = parseMaybe(await invokeCmd('definition_coverage_cmd', {
      tables: tables || [],
      skipped: skipped || []
    }));
    if (!cov || typeof cov !== 'object') return '';
    const reasons = Array.isArray(cov.skip_reasons) ? cov.skip_reasons : [];
    const why = reasons.length ? ' ' + reasons.slice(0, 3).join('; ') + (reasons.length > 3 ? '…' : '') : '';
    return ' Coverage: ' + cov.editable + ' editable, ' + cov.read_only + ' read-only, ' + cov.skipped + ' skipped.' + why;
  } catch (e) {
    return ' Coverage unavailable: ' + e;
  }
}

async function applyDefinitionText(text, source) {
  window.__tivDefinitionText = text || '';
  let defs, list, skipped = [];
  try {
    if (/BEGIN CHARACTERISTIC/i.test(text)) defs = await invokeCmd('parse_a2l_definitions', { text });
    else if (/<XDFFORMAT/i.test(text)) {
      defs = await invokeCmd('parse_xdf_definitions', { xml: text });
      try {
        const rep = parseMaybe(await invokeCmd('parse_xdf_report', { xml: text })) || {};
        skipped = Array.isArray(rep.skipped) ? rep.skipped : [];
      } catch (_) { skipped = []; }
    }
    else defs = await invokeCmd('parse_xdf_definitions', { xml: text });
  } catch (e) {
    setTablesStatus((source || 'Definition') + ': ' + e);
    return;
  }
  list = Array.isArray(defs) ? defs : parseMaybe(defs);
  if (!list || !list.length) {
    setTablesStatus((source || 'Definition') + ' parsed but no tables found.');
    return;
  }
  currentTables = list;
  window.__tivSkipped = skipped;
  syncGlobals();
  rebuildCategoryChips();
  renderTableList();
  const cov = await coverageNote(list, skipped);
  setTablesStatus((source || 'Definitions') + ' loaded: ' + list.length + ' tables. Select one to extract from the BIN.' + cov);
}

async function loadXdfFile() {
  setTablesStatus('Opening XDF / XML…');
  try {
    const res = await openNativeFile('xdf');
    if (res.cancelled) { setTablesStatus('Open cancelled.'); return; }
    await applyDefinitionText(res.text || '', res.path || 'XDF');
    if (res.path) document.dispatchEvent(new CustomEvent('tiv:file-opened', { detail: { path: res.path, kind: 'xdf' } }));
  } catch (e) {
    setTablesStatus('Load XDF failed: ' + e);
  }
}

async function loadA2l() {
  setTablesStatus('Opening A2L…');
  try {
    const res = await openNativeFile('a2l');
    if (res.cancelled) { setTablesStatus('Open cancelled.'); return; }
    const defs = await invokeCmd('parse_a2l_definitions', { text: res.text || '' });
    const list = Array.isArray(defs) ? defs : parseMaybe(defs);
    if (!list || !list.length) {
      setTablesStatus('A2L parsed but no CHARACTERISTIC found');
      return;
    }
    currentTables = list;
    window.__tivSkipped = [];
    syncGlobals();
    renderTableList();
    const cov = await coverageNote(list, []);
    setTablesStatus('A2L loaded: ' + list.length + ' characteristics. Confirm addresses on your dump.' + cov);
    if (res.path) document.dispatchEvent(new CustomEvent('tiv:file-opened', { detail: { path: res.path, kind: 'a2l' } }));
  } catch (e) {
    setTablesStatus('A2L parse error: ' + e);
  }
}

let tableFilter = 'all';
let tableCat = 'all';
let tableSearch = '';

function rebuildCategoryChips() {
  const cats = [];
  currentTables.forEach((t) => {
    const c = (t.category || '').trim();
    if (c && cats.indexOf(c) < 0) cats.push(c);
  });
  cats.sort();
  const sel = document.getElementById('table-cat-select');
  if (sel) {
    const keep = tableCat;
    sel.innerHTML = '<option value="all">All categories (' + cats.length + ')</option>' +
      cats.map((c) => '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>').join('');
    sel.value = keep && (keep === 'all' || cats.indexOf(keep) >= 0) ? keep : 'all';
    tableCat = sel.value;
    if (!sel.dataset.bound) {
      sel.dataset.bound = '1';
      sel.addEventListener('change', () => {
        tableCat = sel.value || 'all';
        renderTableList();
      });
    }
  }
  const host = document.getElementById('table-cats');
  if (host) host.innerHTML = '';
}

function tablePassesFilter(t) {
  const q = tableSearch.trim().toLowerCase();
  const blob = ((t.name || '') + ' ' + (t.id || '') + ' ' + (t.category || '') + ' ' + humanTitle(t) + ' ' + (t.description || '') + ' ' + (t.extra_name || '')).toLowerCase();
  if (q && blob.indexOf(q) < 0) return false;
  if (tableCat !== 'all' && (t.category || '') !== tableCat) return false;
  const r = t.rows || 1, c = t.cols || 1;
  const is1d = r === 1 || c === 1;
  const is3d = r > 1 && c > 1 && r * c > 64;
  if (tableFilter === '1d') return is1d;
  if (tableFilter === '2d') return !is1d && !is3d;
  if (tableFilter === '3d') return is3d;
  return true;
}

function renderTableList() {
  const list = document.getElementById('tables-list');
  const countEl = document.getElementById('table-count');
  if (!list) return;
  list.innerHTML = '';
  if (!currentTables.length) {
    list.innerHTML = '<div class="empty-state"><div class="empty-mark">BIN</div><h3>No maps yet</h3><p>Load a Holden/GM P01 BIN, or an XDF/A2L definition file.</p></div>';
    if (countEl) countEl.textContent = '0';
    return;
  }
  const groups = {};
  let shown = 0;
  currentTables.forEach((t, idx) => {
    if (!tablePassesFilter(t)) return;
    shown += 1;
    const k = catKey(t);
    if (!groups[k]) groups[k] = [];
    groups[k].push({ t, idx });
  });
  if (countEl) {
    countEl.textContent = shown === currentTables.length ? String(shown) : shown + '/' + currentTables.length;
  }
  if (!shown) {
    list.innerHTML = '<div class="empty-state"><h3>No match</h3><p>Clear the search or pick another category.</p></div>';
    return;
  }
  const names = sortCatNames(Object.keys(groups));
  const searching = !!(tableSearch && tableSearch.trim());
  names.forEach((name) => {
    const wrap = document.createElement('div');
    const isOpen = forceCats === 'all' ? true
      : forceCats === 'none' ? false
      : searching ? true
      : (openCats.size ? openCats.has(name) : names.indexOf(name) < 4);
    wrap.className = 'map-group' + (isOpen ? ' open' : '');
    wrap.innerHTML = '<button type="button" class="map-group-title"><span class="chev">▶</span>' +
      escapeHtml(name) + '<span class="count-pill">' + groups[name].length + '</span></button><div class="map-group-body"></div>';
    const title = wrap.querySelector('.map-group-title');
    const body = wrap.querySelector('.map-group-body');
    title.onclick = () => {
      wrap.classList.toggle('open');
      if (wrap.classList.contains('open')) openCats.add(name);
      else openCats.delete(name);
      forceCats = null;
    };
    groups[name].forEach(({ t, idx }) => {
      const kind = tableKind(t);
      const div = document.createElement('div');
      div.className = 'table-item';
      div.setAttribute('data-idx', String(idx));
      div.title = humanTitle(t) + ' @ ' + (t.addr || '?');
      div.innerHTML = '<span class="tbl-type ' + kind[1] + '">' + kind[0] + '</span>' +
        '<span class="tbl-name">' + escapeHtml(humanTitle(t)) + '</span>' +
        '<span class="tbl-meta">' + (t.rows || 1) + '×' + (t.cols || 1) + '</span>';
      div.onclick = () => selectTable(idx);
      body.appendChild(div);
    });
    list.appendChild(wrap);
  });
}

async function selectTable(idx) {
  currentTable = currentTables[idx];
  selCells = new Set();
  selAnchor = null;
  undoStack = [];
  originalValues = null;
  syncGlobals();
  document.querySelectorAll('.table-item').forEach((el) => el.classList.toggle('active', +el.getAttribute('data-idx') === idx));
  const st = document.getElementById('tables-status');
  if (!currentTable || !currentBin) {
    if (st) st.textContent = 'Load a BIN before extracting a table.';
    setEditorHeading('Select a parameter', 'Load a BIN, then choose a table from the list.');
    currentValues = null;
    renderCurrentEditor();
    return;
  }
  const kind = tableKind(currentTable);
  setEditorHeading(
    humanTitle(currentTable),
    (currentTable.category ? currentTable.category + ' · ' : '') + kind[0] + ' · ' +
      (currentTable.rows || 1) + '×' + (currentTable.cols || 1) +
      (currentTable.units ? ' · ' + currentTable.units : '') + ' @ ' + (currentTable.addr || '?')
  );
  const descEl = document.getElementById('table-desc');
  if (descEl) descEl.textContent = tableBlurb(currentTable) || 'No description in the definition pack for this parameter.';
  try {
    const extracted = await invokeCmd('extract_table_from_bin', { bin_bytes: binBytes(currentBin), table: currentTable });
    currentValues = extracted.values || extracted;
    if (!Array.isArray(currentValues)) currentValues = null;
    // Prefer definition headers; else numeric axes from the extract (XDF/A2L).
    if (currentTable && currentValues) {
      if (!(currentTable.col_headers || '').trim() && Array.isArray(extracted.axes_x) && extracted.axes_x.length)
        currentTable.col_headers = extracted.axes_x.map((v) => (typeof v === 'number' ? String(v) : v)).join(',');
      if (!(currentTable.row_headers || '').trim() && Array.isArray(extracted.axes_y) && extracted.axes_y.length)
        currentTable.row_headers = extracted.axes_y.map((v) => (typeof v === 'number' ? String(v) : v)).join(',');
    }
    originalValues = currentValues ? JSON.parse(JSON.stringify(currentValues)) : null;
    await refreshRefValues();
    renderCurrentEditor();
    updateSidePanel();
    if (st) st.textContent = 'Selected: ' + currentTable.name + (extracted.note ? ' — ' + extracted.note : '');
  } catch (e) {
    currentValues = null;
    renderCurrentEditor();
    if (st) st.textContent = 'Extract error: ' + e;
  }
}

function tableMinMax(values) {
  let min = Infinity, max = -Infinity;
  values.forEach((row) => row.forEach((v) => {
    if (typeof v === 'number') { if (v < min) min = v; if (v > max) max = v; }
  }));
  if (!Number.isFinite(min)) { min = 0; max = 1; }
  return { min, max };
}

function heatColor(v, min, max) {
  const t = max > min ? (v - min) / (max - min) : 0.5;
  return 'hsl(' + (120 - t * 120) + ',70%,28%)';
}

function renderCurrentEditor() {
  const el = document.getElementById('editor-content');
  if (!el) return;
  if (!currentValues) {
    el.innerHTML = '<div class="empty-state"><div class="empty-mark">MAP</div><h3>Nothing to edit</h3><p>Load a BIN and select a parameter whose address lands in the image.</p></div>';
    return;
  }
  if (currentEditorTab === 'grid') {
    const { min, max } = tableMinMax(currentValues);
    const dec = (currentTable && currentTable.decimals != null) ? currentTable.decimals : 1;
    const fmt = (v) => (typeof v === 'number' ? v.toFixed(dec) : v);
    const colH = ((currentTable && currentTable.col_headers) || '').split(',').map((s) => s.trim()).filter(Boolean);
    const rowH = ((currentTable && currentTable.row_headers) || '').split(',').map((s) => s.trim()).filter(Boolean);
    const r0 = currentValues.length, c0 = (currentValues[0] || []).length;
    if (r0 === 1 && c0 === 1) {
      const v = currentValues[0][0];
      el.innerHTML = '<div class="one-d-row"><div class="one-d-cell"><label>' + (currentTable && currentTable.units ? currentTable.units : 'value') + '</label>' +
        '<input data-r="0" data-c="0" value="' + fmt(v) + '"></div></div>' +
        '<div class="table-editor-footer"><button id="btn-apply-patch" class="btn btn-primary" type="button">Apply Patch + Auto Checksum</button></div>';
    } else {
      let html = '<table class="map-table"><tbody>';
      if (colH.length) {
        html += '<tr><th class="axis"></th>' + colH.map((h) => '<th class="axis">' + h + '</th>').join('') + '</tr>';
      }
      currentValues.forEach((row, ri) => {
        html += '<tr>';
        if (rowH.length) html += '<th class="axis">' + (rowH[ri] || '') + '</th>';
        row.forEach((v, ci) => {
          const num = typeof v === 'number' ? v : parseFloat(v);
          const bg = Number.isFinite(num) ? heatColor(num, min, max) : 'transparent';
          const cls = [];
          let tip = '';
          const o = originalValues && originalValues[ri] ? originalValues[ri][ci] : undefined;
          if (typeof o === 'number' && Number.isFinite(num) && Math.abs(o - num) > 1e-9) { cls.push('modified'); tip += 'was ' + fmt(o) + ' '; }
          const rv = refValues && refValues[ri] ? refValues[ri][ci] : undefined;
          if (typeof rv === 'number' && Number.isFinite(num) && Math.abs(rv - num) > 1e-9) { cls.push('cell-refdiff'); tip += 'ref ' + fmt(rv); }
          html += '<td contenteditable="true" data-r="' + ri + '" data-c="' + ci + '"' +
            (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (tip ? ' title="' + escapeHtml(tip.trim()) + '"' : '') +
            ' style="background:' + bg + '">' + fmt(v) + '</td>';
        });
        html += '</tr>';
      });
      html += '</tbody></table><div class="table-editor-footer"><button id="btn-apply-patch" class="btn btn-primary" type="button">Apply Patch + Auto Checksum</button><span class="muted">min ' + min.toFixed(dec) + ' → max ' + max.toFixed(dec) + ' · drag to select · +/− · Ctrl+C/V/Z · <span class="legend-edited">edited</span> <span class="legend-refdiff">≠ reference</span></span></div>';
      el.innerHTML = html;
    }
    document.getElementById('btn-apply-patch')?.addEventListener('click', applyCurrentPatch);
    el.querySelectorAll('td[contenteditable], input[data-r]').forEach((td) => {
      td.onblur = () => {
        const r = +td.dataset.r, c = +td.dataset.c;
        const num = parseFloat(td.tagName === 'INPUT' ? td.value : td.textContent);
        if (!isNaN(num) && currentValues[r]) {
          if (originalValues && currentValues[r][c] !== num) pushUndo();
          currentValues[r][c] = num;
          paintSelection();
        }
      };
    });
    bindGridSelection(el);
    paintSelection();
  } else if (currentEditorTab === '3d') {
    const { min, max } = tableMinMax(currentValues);
    el.innerHTML = '<canvas id="viz3d"></canvas><div class="heatmap-legend"><span>' + min.toFixed(1) + '</span><div class="heatmap-scale"></div><span>' + max.toFixed(1) + '</span><span id="heat-hover" class="muted">drag to orbit · wheel zoom</span></div>';
    const canvas = document.getElementById('viz3d');
    bindOrbitSurface(canvas, el, currentValues, min, max);
  } else if (currentEditorTab === 'hex') {
    if (!currentBin) {
      el.innerHTML = '<div class="empty-state"><div class="empty-mark">HEX</div><h3>No BIN loaded</h3><p>Load a binary first to inspect bytes at the table address.</p></div>';
      return;
    }
    let start = 0;
    const parsed = parseInt(String(currentTable && currentTable.addr || '0'), 16);
    if (!isNaN(parsed) && parsed >= 0 && parsed < currentBin.length) start = parsed;
    const len = Math.min(512, Math.max(0, currentBin.length - start));
    let html = '<pre class="mono-block">';
    for (let i = 0; i < len; i += 16) {
      const addr = (start + i).toString(16).padStart(6, '0');
      let hex = '', ascii = '';
      for (let j = 0; j < 16; j++) {
        if (start + i + j < currentBin.length) {
          const b = currentBin[start + i + j];
          hex += b.toString(16).padStart(2, '0') + ' ';
          ascii += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
        }
      }
      html += '<span class="hex-row">' + addr + ': ' + hex + ' | ' + ascii + '</span>\n';
    }
    html += '</pre>';
    el.innerHTML = html;
  }
}
window.renderCurrentEditor = renderCurrentEditor;

function updateSidePanel() {
  if (!currentTable) return;
  const meta = document.getElementById('side-meta');
  if (meta) {
    const rows = [
      ['Title', humanTitle(currentTable)],
      ['Pack name', currentTable.name || currentTable.id],
      ['Category', currentTable.category || '—'],
      ['Size', (currentTable.rows || '?') + ' × ' + (currentTable.cols || '?')],
      ['Address', currentTable.addr || '?'],
      ['Type', currentTable.data_type || '?'],
      ['Math', currentTable.math || 'X'],
      ['Units', currentTable.units || '—'],
      ['Layout', currentTable.stride_bytes ? ('strided, ' + currentTable.stride_bytes + ' B/step') : 'contiguous'],
      ['Axes', (currentTable.x_axis || currentTable.y_axis) ? 'read from BIN (read-only)' : 'labels / none'],
      ['Editing', currentTable.patch_blocked ? ('blocked: ' + currentTable.patch_blocked) : 'allowed if math is linear']
    ];
    meta.innerHTML = rows.map((r) =>
      '<div class="detail-row"><div class="detail-k">' + escapeHtml(r[0]) + '</div><div class="detail-v">' + escapeHtml(r[1]) + '</div></div>'
    ).join('');
  }
  const a = document.getElementById('side-advice');
  if (a) {
    const blurb = tableBlurb(currentTable);
    a.textContent = blurb || 'No description in the TableSeek pack for this parameter. Do not guess a tune from the name alone.';
  }
}

async function applyCurrentPatch() {
  if (!currentBin || !currentTable || !currentValues) { alert('Load BIN and select table'); return; }
  if (/^UNVERIFIED/.test(String(currentTable.description || '')) &&
      !confirm('This table address is an UNVERIFIED catalog hint with no cited source. Writing it may corrupt the image. Patch anyway?')) {
    setTablesStatus('Patch cancelled: unverified table address.');
    return;
  }
  snapshotBin();
  try {
    const res = await invokeCmd('patch_table_into_bin', {
      req: { bin_bytes: Array.from(currentBin), table: currentTable, new_values: currentValues }
    });
    if (res && res.patched_bytes) {
      currentBin = new Uint8Array(res.patched_bytes);
      syncGlobals();
      setBinDirty(true);
      const st = document.getElementById('tables-status');
      if (st) st.textContent = (res.message || 'Patched') + ' — auto-correcting checksums…';
      try {
        const corrected = await invokeCmd('correct_bin_checksums', { data: Array.from(currentBin) });
        if (corrected && corrected.length) {
          currentBin = new Uint8Array(corrected);
          syncGlobals();
          if (st) st.textContent += ' checksums rewritten';
        }
      } catch (cs) {
        if (st) st.textContent += ' (CS note: ' + cs + ')';
      }
      renderCurrentEditor();
    }
  } catch (e) { alert('Patch error: ' + e); }
}

async function validateCurrentBinChecksums() {
  if (!currentBin || !currentBin.length) return;
  const st = document.getElementById('tables-status');
  const cs = document.getElementById('side-checksum');
  try {
    const summary = await invokeCmd('validate_bin_checksums_summary_cmd', { data: Array.from(currentBin) });
    const text = typeof summary === 'string' ? summary : JSON.stringify(summary, null, 2);
    if (st) st.textContent = (st.textContent || '') + ' | checksum report ready';
    if (cs) cs.textContent = text;
  } catch (e) {
    if (cs) cs.textContent = 'CS error: ' + e;
  }
  await showEdc16Signature();
}

// Report-only EDC16 RSA block signature: PASS / FAIL / UNKNOWN. Nothing is corrected or re-signed.
async function showEdc16Signature() {
  const old = document.getElementById('tiv-edc16-sig');
  if (!currentBin || currentBin.length !== 2097152) { if (old) old.remove(); return; }
  try {
    const r = parseMaybe(await invokeCmd('edc16_signature_report_cmd', { data: Array.from(currentBin) }));
    const signed = (r && Array.isArray(r.blocks) ? r.blocks : []).filter((b) => b.signature_at != null);
    if (!signed.length) { if (old) old.remove(); return; }
    const parts = signed.map((b) => b.block + ' ' + b.status);
    banner('tiv-edc16-sig', 'EDC16 signature: ' + r.overall + ' (' + parts.join(', ') + '). Report-only: no correction, EDC16 write stays off.');
  } catch (e) {
    banner('tiv-edc16-sig', 'EDC16 signature: UNKNOWN (' + e + ')');
  }
}

async function savePatchedBin() {
  if (!currentBin || !currentBin.length) {
    setTablesStatus('Load a .BIN first.');
    return;
  }
  setTablesStatus('Saving BIN…');
  try {
    const res = await saveNativeBytes(currentBin, 'tuned.bin');
    if (res && res.cancelled) { setTablesStatus('Save cancelled.'); return; }
    setTablesStatus('Saved ' + currentBin.length + ' bytes' + (res && res.path ? ' to ' + res.path : ''));
    if (res && res.path) binLabel = res.path;
    setBinDirty(false);
    if (res && res.path) document.dispatchEvent(new CustomEvent('tiv:file-opened', { detail: { path: res.path, kind: 'bin' } }));
  } catch (e) {
    setTablesStatus('Save failed: ' + e);
  }
}

function filterTableList(filter) {
  const list = document.getElementById('tables-list');
  if (!list) return;
  Array.from(list.children).forEach((div, i) => {
    const t = currentTables[i];
    if (!t) return;
    const is1d = (t.rows || 1) === 1 || (t.cols || 1) === 1;
    const is3d = (t.rows || 1) > 1 && (t.cols || 1) > 1 && (t.rows * t.cols > 64);
    let show = true;
    if (filter === '1d') show = is1d;
    else if (filter === '2d') show = !is1d && !is3d;
    else if (filter === '3d') show = is3d;
    div.style.display = show ? '' : 'none';
  });
}

async function compareAnotherBin() {
  if (!currentBin) { setTablesStatus('Load the first .BIN first'); return; }
  setTablesStatus('Opening second BIN…');
  try {
    const res = await openNativeFile('bin');
    if (res.cancelled) { setTablesStatus('Open cancelled.'); return; }
    const info = parseMaybe(await invokeCmd('compare_bins_cmd', { a: binBytes(currentBin), b: res.bytes || [] }));
    setTablesStatus(info.message || 'Compare done');
    const cs = document.getElementById('side-checksum');
    if (cs) cs.textContent = JSON.stringify(info, null, 2);
  } catch (e) {
    setTablesStatus('Compare error: ' + e);
  }
}

function renderHeatmap(info) {
  const adv = document.getElementById('side-advice');
  if (!adv || !info || !info.occupancy_16x16) {
    if (adv && info && info.advice) adv.textContent = info.advice;
    return;
  }
  const grid = info.occupancy_16x16;
  let max = 1;
  for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) max = Math.max(max, grid[r][c]);
  let html = '<div class="muted">' + (info.advice || '') + '</div>';
  html += '<div style="display:grid;grid-template-columns:repeat(16,12px);gap:1px;margin-top:8px;">';
  for (let r = 15; r >= 0; r--) {
    for (let c = 0; c < 16; c++) {
      const v = grid[r][c];
      const t = v / max;
      html += '<div title="r' + r + ' c' + c + ' hits=' + v + '" style="width:12px;height:12px;background:rgba(0,196,180,' + (0.08 + t * 0.92) + ');"></div>';
    }
  }
  html += '</div><div class="muted">rows RPM↑  cols MAP→</div>';
  adv.innerHTML = html;
}

async function mapFromLog() {
  const st = document.getElementById('tables-status');
  try {
    const info = parseMaybe(await invokeCmd('map_from_log_cmd'));
    lastMapFromLog = info;
    window.lastMapFromLog = info;
    if (st) st.textContent = info.advice || 'Map-from-log ready';
    renderHeatmap(info);
  } catch (e) {
    if (st) st.textContent = 'Map-from-log: ' + e;
  }
}

async function exportWorkspace() {
  try {
    let logCsv = null;
    try { logCsv = await invokeCmd('log_export_csv'); } catch (_) { logCsv = null; }
    const notes = document.getElementById('project-notes');
    const raw = await invokeCmd('export_workspace_cmd', {
      data: currentBin ? binBytes(currentBin) : null,
      stock: referenceBin ? binBytes(referenceBin) : null,
      xdf_text: window.__tivDefinitionText || null,
      log_csv: logCsv,
      notes: notes ? notes.value : null
    });
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
    const res = await saveNativeText(text, 'tuneitverse-workspace.json');
    if (res && res.cancelled) { setTablesStatus('Save cancelled.'); return; }
    setTablesStatus('Workspace saved' + (res && res.path ? ': ' + res.path : '') + '. The file does not write an ECU.');
  } catch (e) { setTablesStatus('Workspace export failed: ' + e); }
}

async function importWorkspace() {
  setTablesStatus('Opening workspace JSON…');
  try {
    const file = await openNativeFile('json');
    if (file.cancelled) { setTablesStatus('Open cancelled.'); return; }
    const res = parseMaybe(await invokeCmd('import_workspace_cmd', { jsonText: file.text || '', json_text: file.text || '' }));
    if (!res || !res.accepted) throw new Error('workspace was not accepted');
    if (res.tune && res.tune.length && !confirmDiscard('Import workspace')) {
      setTablesStatus('Import cancelled (unsaved edits kept).');
      return;
    }
    if (res.tune && res.tune.length) await ingestBinBytes(res.tune, 'workspace tune');
    if (res.stock && res.stock.length) {
      referenceBin = new Uint8Array(res.stock);
      syncGlobals();
      if (currentTable) await refreshRefValues();
    }
    if (res.xdf_text) await applyDefinitionText(res.xdf_text, 'Workspace definition');
    if (res.log_csv) {
      try { await invokeCmd('log_import_csv', { csv: res.log_csv }); } catch (e) { setStatus('Log restore: ' + e); }
    }
    const notes = document.getElementById('project-notes');
    if (notes && typeof res.notes === 'string') notes.value = res.notes;
    if (res.identify) applyIdentify(res.identify);
    if (res.map_from_log && !res.map_from_log.error) {
      lastMapFromLog = res.map_from_log;
      renderHeatmap(res.map_from_log);
    }
    const parts = ['Workspace imported.'];
    if (res.tune && res.tune.length) parts.push('Tune ' + res.tune.length + ' bytes is in the editor.');
    if (res.stock && res.stock.length) parts.push('Stock ' + res.stock.length + ' bytes is the reference.');
    if (res.xdf_text) parts.push('Definition restored.');
    if (res.log_csv) parts.push('Log restored.');
    if (res.notes) parts.push('Notes restored.');
    parts.push('Nothing was written to an ECU.');
    setTablesStatus(parts.join(' '));
  } catch (e) {
    setTablesStatus('Workspace import failed: ' + e);
  }
}

async function scanCs() {
  if (!currentBin) { alert('Load a BIN first'); return; }
  const st = document.getElementById('tables-status');
  try {
    const res = parseMaybe(await invokeCmd('scan_checksum_candidates_cmd', { data: Array.from(currentBin) }));
    const cs = document.getElementById('side-checksum');
    if (cs) cs.textContent = JSON.stringify(res, null, 2);
    if (st) st.textContent = 'CS scan: ' + (res && res.note ? res.note : 'done');
    if (res && res.honda_os && !res.gm_p01_os) banner('tiv-honda-guard', 'Honda OS string on this image. P01 additive correction is blocked.');
  } catch (e) {
    if (st) st.textContent = 'CS scan failed: ' + e;
  }
}

async function pokeHex() {
  if (!currentBin) { alert('Load a .BIN first'); return; }
  snapshotBin();
  const off = parseInt((document.getElementById('hex-poke-off')?.value) || '0', 16);
  const hex = ((document.getElementById('hex-poke-val')?.value) || '').replace(/[^0-9a-fA-F]/g, '');
  if (!hex || hex.length % 2) { alert('Value must be even-length hex'); return; }
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
  try {
    const out = await invokeCmd('patch_bin_bytes_cmd', { data: Array.from(currentBin), offset: off >>> 0, bytes });
    currentBin = out instanceof Uint8Array ? out : new Uint8Array(out);
    syncGlobals();
    setBinDirty(true);
    const st = document.getElementById('tables-status');
    if (st) st.textContent = 'Poked ' + bytes.length + ' byte(s) at 0x' + off.toString(16).toUpperCase();
    renderCurrentEditor();
  } catch (e) { alert('Poke failed: ' + e); }
}

function runMath(op) {
  const v = readToolValue();
  if (op === 'set') {
    if (!isFinite(v)) { alert('Enter a value'); return; }
    applyToSelection(() => v, 'Set = ' + v);
    return;
  }
  if (op === 'add') {
    if (!isFinite(v)) { alert('Enter a value to add'); return; }
    applyToSelection((x) => x + v, 'Add ' + v);
    return;
  }
  if (op === 'scale') {
    if (!isFinite(v)) { alert('Enter a multiply factor'); return; }
    applyToSelection((x) => x * v, 'Multiply × ' + v);
    return;
  }
  if (op === 'inc') { applyToSelection((x) => x + stepSize(), 'Increment'); return; }
  if (op === 'dec') { applyToSelection((x) => x - stepSize(), 'Decrement'); return; }
  if (op === 'smooth') { smoothSelection('all'); return; }
  if (op === 'smooth_h') { smoothSelection('h'); return; }
  if (op === 'smooth_v') { smoothSelection('v'); return; }
  if (op === 'interp') { interpSelection('plane'); return; }
  if (op === 'interp_h') { interpSelection('h'); return; }
  if (op === 'interp_v') { interpSelection('v'); return; }
}

function stftRequest() {
  return {
    values: JSON.parse(JSON.stringify(currentValues)),
    occupancy: lastMapFromLog.occupancy_16x16,
    stft_avg: lastMapFromLog.stft_avg_16x16,
    gain: 0.25,
    min_hits: 3
  };
}

function markStftProposals(cells) {
  document.querySelectorAll('#editor-content td.stft-proposed').forEach((td) => td.classList.remove('stft-proposed'));
  (cells || []).forEach((p) => {
    const td = document.querySelector('#editor-content td[data-r="' + p.row + '"][data-c="' + p.col + '"]');
    if (!td) return;
    td.classList.add('stft-proposed');
    td.title = 'Proposal ' + p.old + ' -> ' + p.proposed + '. Not applied. ECU not written.';
  });
}

async function applyStft() {
  if (!currentValues) { alert('Select a table first'); return; }
  if (!lastMapFromLog || !lastMapFromLog.occupancy_16x16) { alert('Run Map from Log first so STFT occupancy exists'); return; }
  try {
    const req = stftRequest();
    const res = parseMaybe(await invokeCmd('stft_proposals_cmd', { req: req }));
    stftPreviewReq = req;
    markStftProposals(res && res.cells);
    const n = res && typeof res.count === 'number' ? res.count : 0;
    const lead = res && res.message ? res.message : (n + ' cells proposed.');
    setTablesStatus(lead + ' Select one cell, then Accept cell. The table was not changed.');
  } catch (e) { alert('STFT preview failed: ' + e); }
}

async function acceptStftCell() {
  if (!stftPreviewReq) { setTablesStatus('Run STFT preview first. Nothing was changed.'); return; }
  if (!selAnchor) { setTablesStatus('Select one cell to accept. Nothing was changed.'); return; }
  const row = selAnchor[0], col = selAnchor[1];
  try {
    const res = parseMaybe(await invokeCmd('accept_stft_cell_cmd', { req: stftPreviewReq, row: row, col: col }));
    if (!res || !res.values) throw new Error('no cell accepted');
    pushUndo();
    currentValues = res.values;
    stftPreviewReq = Object.assign({}, stftPreviewReq, { values: JSON.parse(JSON.stringify(res.values)) });
    syncGlobals();
    renderCurrentEditor();
    try {
      const again = parseMaybe(await invokeCmd('stft_proposals_cmd', { req: stftPreviewReq }));
      markStftProposals(again && again.cells);
    } catch (_) {}
    setTablesStatus((res.message || 'Cell accepted.') + ' Apply Patch to write the BIN. The ECU was not written.');
  } catch (e) {
    setTablesStatus(String(e && e.message ? e.message : e));
  }
}

function selectMapCell(r, c) {
  if (!currentTable || !currentValues) {
    setTablesStatus('Open a Maps table first.');
    return;
  }
  if (!currentValues[r] || c < 0 || c >= currentValues[r].length) {
    setTablesStatus('Dashboard cell r' + r + ' c' + c + ' is outside the open table.');
    return;
  }
  showView('tables');
  if (currentEditorTab !== 'grid') {
    currentEditorTab = 'grid';
    renderCurrentEditor();
  }
  selAnchor = [r, c];
  markCellRange(r, c, r, c, false);
  paintSelection();
  const td = document.querySelector('#editor-content td[data-r="' + r + '"][data-c="' + c + '"]');
  if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  setTablesStatus('Selected map cell r' + r + ' c' + c + '.');
}
window.selectMapCell = selectMapCell;

async function cancelTransfer() {
  const msg = await invokeCmd('cancel_transfer');
  setStatus(typeof msg === 'string' ? msg : 'Cancel requested.');
}

async function explainLog() {
  const box = document.getElementById('log-replay-readout');
  try {
    const text = await invokeCmd('explain_log_cmd');
    if (box) box.textContent = typeof text === 'string' ? text : JSON.stringify(text, null, 2);
    setStatus('Log explainer cites logged rows. It does not emit a calibration value.');
  } catch (e) {
    if (box) box.textContent = String(e && e.message ? e.message : e);
    setStatus('Explain log: ' + (e && e.message ? e.message : e));
  }
}

function bindGridSelection(el) {
  let dragging = false;
  el.onmousedown = (e) => {
    const td = e.target.closest('td[data-r]');
    if (!td) return;
    const r = +td.dataset.r, c = +td.dataset.c;
    dragging = true;
    if (e.shiftKey && selAnchor) markCellRange(selAnchor[0], selAnchor[1], r, c, e.ctrlKey);
    else {
      selAnchor = [r, c];
      markCellRange(r, c, r, c, e.ctrlKey);
    }
    paintSelection();
    e.preventDefault();
  };
  el.onmouseover = (e) => {
    if (!dragging || !selAnchor) return;
    const td = e.target.closest('td[data-r]');
    if (!td) return;
    markCellRange(selAnchor[0], selAnchor[1], +td.dataset.r, +td.dataset.c, false);
    paintSelection();
  };
  window.addEventListener('mouseup', () => { dragging = false; }, { once: true });
}

function setupTablesUI() {
  const search = document.getElementById('table-search');
  if (search && !search.dataset.bound) {
    search.dataset.bound = '1';
    search.addEventListener('input', () => { tableSearch = search.value || ''; renderTableList(); });
  }
  const exp = document.getElementById('btn-cats-expand');
  const col = document.getElementById('btn-cats-collapse');
  if (exp) exp.onclick = () => { forceCats = 'all'; renderTableList(); };
  if (col) col.onclick = () => { forceCats = 'none'; openCats = new Set(); renderTableList(); };
  const editor = document.getElementById('editor-content');
  if (editor && !editor.dataset.keysBound) {
    editor.dataset.keysBound = '1';
    editor.addEventListener('keydown', (e) => {
      if (!currentValues) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); runMath('inc'); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); runMath('dec'); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'c') { e.preventDefault(); copySelection(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteSelection(); }
      else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redoEdit(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undoEdit(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selCells = new Set(allCellKeys());
        paintSelection();
      }
    });
  }
  document.querySelectorAll('.table-filters .chip-filter[data-filter]').forEach((ch) => {
    ch.onclick = () => {
      document.querySelectorAll('.table-filters .chip-filter[data-filter]').forEach((c) => c.classList.remove('active'));
      ch.classList.add('active');
      tableFilter = ch.dataset.filter || 'all';
      renderTableList();
    };
  });
  const tabs = document.getElementById('editor-tabs');
  if (tabs) {
    tabs.onclick = (e) => {
      const b = e.target.closest('.editor-tab');
      if (!b) return;
      document.querySelectorAll('#editor-tabs .editor-tab').forEach((t) => t.classList.remove('active'));
      b.classList.add('active');
      currentEditorTab = b.dataset.tab;
      renderCurrentEditor();
    };
  }
  renderTableList();
  renderCurrentEditor();
}

// ---------- Flash ----------
function setFlashStep(id, state) {
  const el = document.getElementById('st-' + id);
  if (!el) return;
  el.textContent = state;
  el.classList.remove('done', 'active');
  if (state === 'ok' || state === 'done') el.classList.add('done');
  if (state === 'running' || state === 'active') el.classList.add('active');
}

function resetFlashSteps() {
  ['identify', 'voltage', 'backup', 'unlock', 'write', 'verify'].forEach((s) => setFlashStep(s, 'pending'));
  const bar = document.getElementById('flash-bar');
  if (bar) bar.style.width = '0%';
  const prog = document.getElementById('flash-progress');
  if (prog) prog.textContent = '0%';
}

function applyFlashResult(res) {
  const steps = (res.steps_completed || []).join(' ').toLowerCase();
  const logs = (res.logs || []).join('\n').toLowerCase();
  const blob = steps + ' ' + logs;
  if (identifiedFamily() || /identify|family/.test(blob)) setFlashStep('identify', res.error && /identify|family|honda/i.test(res.error) ? 'fail' : 'ok');
  if (/voltage/.test(blob)) setFlashStep('voltage', /voltage gate failed/.test(blob) ? 'fail' : 'ok');
  if (/backup/.test(blob)) setFlashStep('backup', /backup failed/.test(blob) ? 'fail' : 'ok');
  if (/unlock/.test(blob)) setFlashStep('unlock', /unlock failed/.test(blob) ? 'fail' : 'ok');
  if (res.flash_write_result) setFlashStep('write', 'ok');
  if (res.verified_live) setFlashStep('verify', 'ok');
  else if (res.error && /verify/i.test(res.error)) setFlashStep('verify', 'fail');
  const n = (res.steps_completed || []).length;
  const pct = res.success ? 100 : Math.min(90, n * 16);
  const bar = document.getElementById('flash-bar');
  if (bar) bar.style.width = pct + '%';
  const prog = document.getElementById('flash-progress');
  if (prog) prog.textContent = pct + '%';
}

async function compareBinToEcuUi() {
  const pre = document.getElementById('compare-result');
  if (pre) { pre.hidden = false; pre.textContent = 'Comparing…'; }
  if (!currentBin || !currentBin.length) {
    if (pre) pre.textContent = 'Load a .BIN in Tables first (works offline). Live compare needs an adapter.';
    return;
  }
  if (!(await requireConnected('live BIN compare'))) {
    if (pre) pre.textContent = 'Not connected. Offline: use Compare Another BIN on Tables.';
    return;
  }
  try {
    if (!identifiedFamily()) await identifyCurrentBin();
    const family = requireEcuFamily();
    const res = await invokeCmd('compare_bin_to_ecu', { file_bytes: binBytes(currentBin), family });
    if (pre) pre.textContent = typeof res === 'string' ? res : JSON.stringify(res, null, 2);
  } catch (e) {
    if (pre) pre.textContent = 'Compare error: ' + e;
  }
}

async function verifyAfterWriteUi() {
  const pre = document.getElementById('compare-result');
  if (pre) { pre.hidden = false; pre.textContent = 'Verifying…'; }
  if (!(await requireConnected('live verify'))) {
    if (pre) pre.textContent = 'Not connected.';
    return;
  }
  try {
    if (!currentBin || !currentBin.length) throw new Error('Load a .BIN in Tables first.');
    if (!identifiedFamily()) await identifyCurrentBin();
    const family = requireEcuFamily();
    const res = await invokeCmd('verify_after_write', { expected_bytes: binBytes(currentBin), family });
    if (pre) pre.textContent = typeof res === 'string' ? res : JSON.stringify(res, null, 2);
  } catch (e) {
    if (pre) pre.textContent = 'Verify error: ' + e;
  }
}

function showRiskUi() {
  const sec = document.getElementById('risk-section');
  if (sec) sec.hidden = false;
}

async function runGuidedFlashUi() {
  const log = document.getElementById('flash-log');
  if (!(await requireConnected('guided flash'))) {
    if (log) log.textContent = 'Not connected — flash needs an adapter. Load/edit/save a BIN on Tables without an ECU.\n';
    return;
  }
  const risksOk = ['risk-backup', 'risk-power', 'risk-ground', 'risk-understand'].every((i) => document.getElementById(i)?.checked);
  if (!risksOk) {
    if (log) log.textContent = 'Fail-closed: tick every risk checkbox before flashing.\n';
    return;
  }
  if (!currentBin || !currentBin.length) {
    if (log) log.textContent = 'Load a .BIN in Tables first.\n';
    return;
  }
  resetFlashSteps();
  setFlashStep('identify', 'running');
  if (log) log.textContent = 'Starting guided flash pipeline…\n';
  try {
    if (!identifiedFamily()) await identifyCurrentBin();
    const family = identifiedFamily();
    if (!family) {
      if (log) log.textContent += 'Identify did not resolve a family. Refusing write.\n';
      setFlashStep('identify', 'fail');
      return;
    }
    setFlashStep('identify', 'ok');
    const req = {
      ecu_family: family,
      bin_bytes: binBytes(currentBin),
      do_backup: true,
      do_kernel: true,
      do_write: true,
      user_confirmed_risks: true,
      backup_path: window.__p01BackupPath || null,
      accept_unverified_write: !!(document.getElementById('risk-unverified') && document.getElementById('risk-unverified').checked),
      experimental_p01_write: !!(document.getElementById('risk-experimental-p01') && document.getElementById('risk-experimental-p01').checked),
      experimental_confirm: (document.getElementById('p01-confirm-phrase') && document.getElementById('p01-confirm-phrase').value) || null
    };
    const raw = await invokeCmd('guided_flash_pipeline', { request_json: JSON.stringify(req) });
    const res = parseMaybe(raw) || {};
    if (log) log.textContent += (typeof raw === 'string' ? raw : JSON.stringify(res, null, 2)) + '\n';
    applyFlashResult(res);
  } catch (e) {
    if (log) log.textContent += 'ERROR: ' + e + '\n';
  }
}

function setupFlash() {
  ['risk-backup', 'risk-power', 'risk-ground', 'risk-understand'].forEach((id) => {
    const cb = document.getElementById(id);
    if (cb) cb.onchange = () => {
      const all = ['risk-backup', 'risk-power', 'risk-ground', 'risk-understand'].every((i) => document.getElementById(i)?.checked);
      const btn = document.getElementById('btn-run-flash');
      if (btn) btn.disabled = !all;
    };
  });
}

async function refreshScriptsUi() {
  const list = document.getElementById('custom-scripts-list');
  try {
    const raw = await invokeCmd('list_script_helpers');
    const helpers = parseMaybe(raw) || [];
    if (!list) return;
    if (!helpers.length) {
      list.innerHTML = '<div class="empty-state"><div class="empty-mark">CLI</div><h3>No helpers</h3><p>Refresh to list bench commands from the backend.</p></div>';
      return;
    }
    list.innerHTML = helpers.map((h) =>
      `<div class="script-card"><strong>${escapeHtml(h.name || h.id)}</strong><p class="muted">${escapeHtml(h.description || 'Bench helper')}</p><code>${escapeHtml(h.command || '')}</code></div>`
    ).join('');
  } catch (e) {
    if (list) list.innerHTML = '<p class="muted">' + e + '</p>';
  }
}

function setupScripts() {}

function bindAppClicks() {
  if (document.body.dataset.actionsBound) return;
  document.body.dataset.actionsBound = '1';
  const actions = {
    'btn-refresh-ports': refreshPorts,
    'btn-do-connect': doConnect,
    'btn-do-disconnect': doDisconnect,
    'btn-auto-detect': doAutoDetect,
    'btn-replay-fixture': doReplayFixture,
    'btn-compute-key': computeSeedKeyUi,
    'btn-j2534-list': refreshJ2534Devices,
    'btn-log-start': startLogging,
    'btn-log-stop': stopLogging,
    'btn-log-clear': clearLog,
    'btn-log-export': exportCsv,
    'btn-log-import': importCsv,
    'btn-log-apply-ch': applyChannels,
    'btn-log-apply-tmpl': applyTemplate,
    'btn-read-dtcs': readDtcs,
    'btn-explain-dtc': explainDtcUi,
    'btn-read-freeze': readFreezeFrame,
    'btn-clear-dtcs': clearDtcs,
    'btn-load-bin': loadBinFile,
    'btn-load-xdf': loadXdfFile,
    'btn-load-a2l': loadA2l,
    'btn-save-patched': savePatchedBin,
    'btn-identify-bin': identifyCurrentBin,
    'btn-compare-bins': compareAnotherBin,
    'btn-load-reference': loadReferenceBin,
    'btn-cell-delta': cellDelta,
    'btn-bin-undo': undoBin,
    'btn-bin-redo': redoBin,
    'btn-map-from-log': mapFromLog,
    'btn-export-workspace': exportWorkspace,
    'btn-import-workspace': importWorkspace,
    'btn-scan-cs': scanCs,
    'btn-hex-poke': pokeHex,
    'btn-tbl-set': () => runMath('set'),
    'btn-tbl-add': () => runMath('add'),
    'btn-tbl-mul': () => runMath('scale'),
    'btn-tbl-inc': () => runMath('inc'),
    'btn-tbl-dec': () => runMath('dec'),
    'btn-tbl-smooth': () => runMath('smooth'),
    'btn-tbl-smooth-h': () => runMath('smooth_h'),
    'btn-tbl-smooth-v': () => runMath('smooth_v'),
    'btn-tbl-interp': () => runMath('interp'),
    'btn-tbl-interp-h': () => runMath('interp_h'),
    'btn-tbl-interp-v': () => runMath('interp_v'),
    'btn-tbl-copy': copySelection,
    'btn-tbl-paste': pasteSelection,
    'btn-tbl-undo': undoEdit,
    'btn-tbl-redo': redoEdit,
    'btn-tbl-clamp': clampSelection,
    'btn-tbl-pct': percentSelection,
    'btn-tbl-stft': applyStft,
    'btn-stft-accept': acceptStftCell,
    'btn-cancel-backup': cancelTransfer,
    'btn-cancel-flash': cancelTransfer,
    'btn-cancel-scan': cancelTransfer,
    'btn-log-explain': explainLog,
    'btn-compare-bin': compareBinToEcuUi,
    'btn-verify-write': verifyAfterWriteUi,
    'btn-show-risk': showRiskUi,
    'btn-run-flash': runGuidedFlashUi,
    'btn-refresh-scripts': refreshScriptsUi
  };
  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('button[id]');
    if (!btn || !actions[btn.id]) return;
    e.preventDefault();
    Promise.resolve(actions[btn.id]()).catch((err) => {
      console.error(btn.id, err);
      setStatus(btn.id + ': ' + (err && err.message ? err.message : err));
    });
  });
}

function setupAll() {
  setupNav();
  bindAppClicks();
  const steps = [setupConnect, setupLive, setupDiagnostics, setupTablesUI, setupFlash, setupScripts];
  steps.forEach((fn) => {
    try { fn(); } catch (e) { console.error(fn.name, e); setStatus(fn.name + ' failed: ' + e); }
  });
  showView('dashboard');
  pollHealth();
  if (healthTimer) clearInterval(healthTimer);
  healthTimer = setInterval(pollHealth, 2500);
  console.log('TuneItVerse UI v3.68.0');
}

setupNav();
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupAll);
} else {
  setupAll();
}
