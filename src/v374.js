// v374.js — UI polish for v3.74.0: expose MEDC17 report-only checksum and plugin capabilities.
// Offline, fail-closed. No write paths.

(function () {
  const invoke = window.__TAURI__?.core?.invoke || window.invoke || (async () => { throw new Error('Tauri not available'); });

  function logTo(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  async function onMedc17Report() {
    const bin = window.currentBin || window.loadedBinBytes;
    if (!bin || !bin.length) {
      logTo('medc17-output', 'Load a BIN first (Maps page).');
      return;
    }
    try {
      const report = await invoke('report_medc17_checksums_cmd', { data: Array.from(bin) });
      logTo('medc17-output', typeof report === 'string' ? report : JSON.stringify(report, null, 2));
    } catch (e) {
      logTo('medc17-output', 'Error: ' + (e.message || e));
    }
  }

  async function onListPluginCaps() {
    try {
      const caps = await invoke('list_plugin_capabilities_cmd');
      logTo('plugin-caps-output', typeof caps === 'string' ? caps : JSON.stringify(caps, null, 2));
    } catch (e) {
      logTo('plugin-caps-output', 'Error: ' + (e.message || e));
    }
  }

  function injectButtons() {
    // Inject into Inspect or Scripts view if present; fallback to body.
    const inspect = document.getElementById('view-inspect') || document.body;
    if (document.getElementById('btn-medc17-report')) return;

    const panel = document.createElement('div');
    panel.className = 'panel quiet-panel';
    panel.style.marginTop = '12px';
    panel.innerHTML = `
      <div class="panel-header"><span class="panel-title">MEDC17 / EDC17 report-only checksum (v3.74.0)</span></div>
      <p class="muted">Public-pattern CRC32 / ADD32 / ADD16 over typical 2 MB regions. Report-only. Confirm on personal dump. Write refused.</p>
      <button id="btn-medc17-report" class="btn" type="button">Run MEDC17 report on loaded BIN</button>
      <pre id="medc17-output" class="mono-block log-box">—</pre>
      <div class="panel-header" style="margin-top:12px"><span class="panel-title">Plugin SDK capabilities</span></div>
      <button id="btn-list-plugin-caps" class="btn" type="button">List safe plugin capabilities</button>
      <pre id="plugin-caps-output" class="mono-block log-box">—</pre>
    `;
    inspect.appendChild(panel);

    document.getElementById('btn-medc17-report')?.addEventListener('click', onMedc17Report);
    document.getElementById('btn-list-plugin-caps')?.addEventListener('click', onListPluginCaps);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectButtons);
  } else {
    injectButtons();
  }
})();
