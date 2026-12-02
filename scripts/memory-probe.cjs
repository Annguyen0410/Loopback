/* Memory probe: boots the real app against a throwaway profile, lets it settle,
 * then prints per-process working set (MB) grouped by Electron process type.
 * This is the before/after instrument for the resource work — not a test.
 *
 * Run (close the app first — it owns the single-instance lock):
 *   MEASURE_USERDATA=<dir> npx electron scripts/memory-probe.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');

const UD = process.env.MEASURE_USERDATA || path.join(require('node:os').tmpdir(), 'loopback-measure-profile');
fs.mkdirSync(UD, { recursive: true });
app.setPath('userData', UD);

require('../main.js');

const wait = ms => new Promise(r => setTimeout(r, ms));

async function ready(win) {
  for (let i = 0; i < 60; i++) {
    if (win.isDestroyed()) return false;
    const ok = await win.webContents.executeJavaScript("document.body.classList.contains('app-ready')").catch(() => false);
    if (ok) return true;
    await wait(250);
  }
  return false;
}

(async () => {
  const t0 = Date.now();
  await app.whenReady();
  /* main.js skips startupExtras() when a test boots it (require.main !== its own
     file), which would leave the floating bar out of every measurement. Emit
     the same event startupExtras uses so the probe sees the real window set. */
  ipcMain.emit('pip:openbar', {}, 'right');
  const wantChat = !process.argv.includes('--autostart');
  let chat = null, pip = null;
  for (let i = 0; i < 80 && (!pip || (wantChat && !chat)); i++) {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      const u = w.webContents.getURL();
      if (u.includes('index.html') && !u.includes('pip=1')) chat = w;
      if (u.includes('pip=1')) pip = w;
    }
    await wait(250);
  }
  await Promise.all([chat ? ready(chat) : true, pip ? ready(pip) : true]);
  const bootMs = Date.now() - t0;
  await wait(8000); // settle: caches warm, init done

  const byType = {};
  let total = 0;
  for (const m of app.getAppMetrics()) {
    const kb = (m.memory && m.memory.workingSetSize) || 0;
    byType[m.type] = (byType[m.type] || 0) + kb;
    total += kb;
  }
  const metrics2 = app.getAppMetrics();
  const rssByPid = Object.fromEntries(metrics2.map(m => [m.pid, Math.round(((m.memory && m.memory.workingSetSize) || 0) / 1024)]));
  const wins = [];
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try {
      const dom = await w.webContents.executeJavaScript(
        "({ nodes: document.querySelectorAll('*').length, bubbles: (document.getElementById('messages')||{children:[]}).children.length })"
      ).catch(() => ({ nodes: -1, bubbles: -1 }));
      wins.push({
        url: (w.webContents.getURL().split('/').pop() || '').slice(0, 30),
        rssMB: rssByPid[w.webContents.getOSProcessId()] ?? -1,
        domNodes: dom.nodes,
        bubbles: dom.bubbles,
      });
    } catch (err) {
      wins.push({ url: 'ERR', rssMB: -1, note: String(err).slice(0, 60) });
    }
  }
  console.log('MEASURE ' + JSON.stringify({
    bootMs,
    scenario: wantChat ? 'desktop' : 'autostart',
    totalMB: Math.round(total / 1024),
    byTypeMB: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, Math.round(v / 1024)])),
    windowsMB: wins,
  }));
  app.exit(0);
})().catch(err => { console.error('MEASURE_FAIL', err); app.exit(1); });
