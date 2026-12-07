'use strict';

/**
 * Text selection mode — "cưỡng chế highlight và copy".
 *
 * The floating bar's 7th button turns this on. While it is on, the small
 * "text selection mode active" line is shown on the bar and text that normally
 * cannot be selected — a web page that blocks selection, an app that hides its
 * text behind images — can be grabbed with the ordinary gestures:
 *
 *   double-click   → the word under the cursor is highlighted and copied
 *   click and drag → everything inside the dragged rectangle is highlighted
 *                    and copied (line breaks preserved)
 *
 * How, without touching other apps: the mouse is WATCHED (GetAsyncKeyState +
 * GetCursorPos polling — no hook, nothing consumed, so every app keeps working
 * exactly as before), the gesture's screen region is read back with Windows
 * OCR (src/main/textsel-ocr.ps1, one long-lived PowerShell process), and the
 * recognised words are highlighted by a click-through overlay window and put
 * on the clipboard. Inside Loopback's own windows the ordinary native
 * selection is forced back on instead (src/renderer/textsel.js), which is
 * exact where OCR would only guess.
 *
 * The gesture rules live in ./textsel-gestures.js and the "which words did the
 * gesture select" rules in ./textsel-select.js — both pure and unit-tested.
 */

const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, clipboard, ipcMain, screen } = require('electron');
const { createGestures } = require('./textsel-gestures.js');
const select = require('./textsel-select.js');

/** Poll interval of the passive mouse watcher. */
const POLL_MS = 30;
/** How long the highlight stays on screen after a selection. */
const HIGHLIGHT_MS = 3200;
/** OCR requests take this long at most before the gesture is given up on. */
const OCR_TIMEOUT_MS = 6000;
/** "No text here" is a quiet, rate-limited complaint — not one toast per click. */
const EMPTY_TOAST_MS = 1500;

/**
 * Forced selection for the app's own windows. Inserted as page CSS while the
 * mode is on, so EVERY window (chat, floating popup, world monitor, notes)
 * gets it — including ones that are created later.
 */
const FORCE_SELECT_CSS = [
  '*, *::before, *::after { user-select: text !important; -webkit-user-select: text !important; }',
  '::selection { background: #ffd54d !important; color: #101010 !important; }'
].join('\n');

let enabled = false;
let supported = null;      // null = not probed yet
let user32 = null;
let user32Failed = false;
let pollTimer = null;
let gestures = null;
let buttonWasDown = false;
let skipGesture = false;   // the press started on one of Loopback's own windows
let ocrProc = null;
let ocrReady = false;
let ocrSeq = 0;
const ocrPending = new Map();
let overlayWin = null;
let overlayTimer = null;
let lastEmptyToast = 0;
const forcedCss = new Map();  // webContents → inserted CSS key

/* ───────────────────────────────── Windows mouse, via koffi ── */

function loadMouse() {
  if (user32 || user32Failed || process.platform !== 'win32') return user32;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
    const getCursorPosFn = lib.func('bool __stdcall GetCursorPos(POINT *pt)');
    const getAsyncKeyState = lib.func('int16_t __stdcall GetAsyncKeyState(int vKey)');
    const windowFromPointFn = lib.func('void* __stdcall WindowFromPoint(POINT pt)');
    const getAncestorFn = lib.func('void* __stdcall GetAncestor(void *h, uint32_t gaFlags)');
    const bufOf = () => {
      const buf = koffi.alloc(POINT, 1);
      getCursorPosFn(buf);
      return koffi.decode(buf, 0, POINT);
    };
    user32 = {
      getCursorPos: bufOf,
      leftDown: () => (getAsyncKeyState(0x01) & 0x8000) !== 0,
      rootWindowAt: p => {
        const h = windowFromPointFn({ x: Math.trunc(p.x), y: Math.trunc(p.y) });
        if (!h || h === 0n) return null;
        const root = getAncestorFn(h, 2 /* GA_ROOT */);
        return root && root !== 0n ? root : null;
      }
    };
  } catch (err) {
    user32Failed = true;
    console.warn('[TextSel] mouse polling unavailable:', (err && err.message) || err);
  }
  return user32;
}

/** True when the point is over one of Loopback's own windows (they select natively). */
function overOwnWindow(point) {
  try {
    const root = loadMouse() && user32.rootWindowAt(point);
    if (!root) return false;
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      try {
        if (w.getNativeWindowHandle().readBigUInt64LE(0) === BigInt(root)) return true;
      } catch {}
    }
  } catch {}
  return false;
}

/* ───────────────────────────────────────── OCR helper ── */

function ensureOcr() {
  if (ocrProc || !app.isReady()) return ocrProc;
  const script = path.join(__dirname, 'textsel-ocr.ps1');
  try {
    ocrProc = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script
    ], { windowsHide: true });
  } catch (err) {
    console.warn('[TextSel] OCR helper failed to start:', (err && err.message) || err);
    return null;
  }
  ocrReady = false;
  let buf = '';
  ocrProc.stdout.on('data', d => {
    buf += d.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, '').trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      if (line.startsWith('{"ready"')) { ocrReady = true; continue; }
      let msg = null;
      try { msg = JSON.parse(line); } catch {}
      if (!msg || msg.id == null) continue;
      const pending = ocrPending.get(msg.id);
      if (!pending) continue;
      ocrPending.delete(msg.id);
      clearTimeout(pending.timer);
      pending.resolve(msg);
    }
  });
  ocrProc.on('exit', () => {
    ocrProc = null;
    ocrReady = false;
    for (const [, pending] of ocrPending) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: 'ocr helper exited' });
    }
    ocrPending.clear();
  });
  return ocrProc;
}

/** One region → the OCR words in it (physical screen pixels). */
function ocrRegion(rect) {
  return new Promise(resolve => {
    if (!ensureOcr()) return resolve({ ok: false, error: 'no ocr helper' });
    const id = ++ocrSeq;
    const timer = setTimeout(() => {
      ocrPending.delete(id);
      resolve({ ok: false, error: 'ocr timeout' });
    }, OCR_TIMEOUT_MS);
    ocrPending.set(id, { resolve, timer });
    try {
      ocrProc.stdin.write(JSON.stringify({ id, x: rect.x, y: rect.y, w: rect.width, h: rect.height }) + '\n');
    } catch (err) {
      ocrPending.delete(id);
      clearTimeout(timer);
      resolve({ ok: false, error: (err && err.message) || 'ocr write failed' });
    }
  });
}

function stopOcr() {
  if (ocrProc) {
    try { ocrProc.kill(); } catch {}
    ocrProc = null;
    ocrReady = false;
  }
}

/* ─────────────────────────────── the highlight overlay ── */

/** Physical px → Electron DIP px (per-monitor DPI aware). */
function toDipPoint(p) {
  try {
    if (typeof screen.screenToDipPoint === 'function') return screen.screenToDipPoint({ x: Math.round(p.x), y: Math.round(p.y) });
  } catch {}
  const d = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) });
  const s = (d && d.scaleFactor) || 1;
  return { x: Math.round(p.x / s), y: Math.round(p.y / s) };
}

function physicalToDipRect(rect) {
  const a = toDipPoint({ x: rect.x, y: rect.y });
  const b = toDipPoint({ x: rect.x + rect.width, y: rect.y + rect.height });
  return { x: a.x, y: a.y, width: Math.max(2, b.x - a.x), height: Math.max(2, b.y - a.y) };
}

function showHighlight(wordRects) {
  const bounds = select.unionRect(wordRects.map(select.wordRect));
  if (!bounds) return;
  const pad = 6;
  const dipBounds = physicalToDipRect(select.inflate(bounds, pad, pad));
  const boxes = wordRects.map(w => {
    const r = physicalToDipRect(select.wordRect(w));
    return {
      x: r.x - dipBounds.x,
      y: r.y - dipBounds.y,
      width: r.width,
      height: r.height
    };
  });

  if (!overlayWin || overlayWin.isDestroyed()) {
    overlayWin = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.loadFile(path.join(__dirname, '..', '..', 'textsel-highlight.html')).catch(() => {});
    overlayWin.on('closed', () => { overlayWin = null; });
  }

  const paint = () => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    try {
      overlayWin.setBounds(dipBounds);
      overlayWin.webContents.executeJavaScript(
        `window.paintTextSelHighlight && window.paintTextSelHighlight(${JSON.stringify(boxes)});`
      ).catch(() => {});
      overlayWin.showInactive();
      if (overlayTimer) clearTimeout(overlayTimer);
      overlayTimer = setTimeout(() => {
        if (overlayWin && !overlayWin.isDestroyed()) overlayWin.hide();
      }, HIGHLIGHT_MS);
    } catch {}
  };

  if (overlayWin && overlayWin.webContents && !overlayWin.webContents.isLoading()) paint();
  else if (overlayWin) overlayWin.webContents.once('did-finish-load', paint);
}

function destroyHighlight() {
  if (overlayTimer) { clearTimeout(overlayTimer); overlayTimer = null; }
  if (overlayWin && !overlayWin.isDestroyed()) {
    try { overlayWin.destroy(); } catch {}
  }
  overlayWin = null;
}

/* ───────────────────────────── events to the renderer UI ── */

function chatWindows() {
  return BrowserWindow.getAllWindows().filter(w => {
    if (w.isDestroyed()) return false;
    try {
      const u = String(w.webContents.getURL() || '');
      return u.includes('index.html');
    } catch { return false; }
  });
}

function broadcastState() {
  const state = snapshot();
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try { w.webContents.send('textsel:state', state); } catch {}
  }
}

function emit(event) {
  for (const w of chatWindows()) {
    try { w.webContents.send('textsel:event', event); } catch {}
  }
}

/* ───────────────────────────────────── the selection run ── */

async function runSelection(action) {
  const display = screen.getDisplayNearestPoint({ x: Math.round(action.x != null ? action.x : action.rect.x), y: Math.round(action.y != null ? action.y : action.rect.y) });
  const bounds = (display && display.bounds) || { x: 0, y: 0, width: 4096, height: 4096 };

  let region = null;
  if (action.type === 'word') region = select.bandAround(action.x, action.y, bounds);
  else region = select.regionForSpan(action.rect, bounds);
  if (!region || region.width <= 0 || region.height <= 0) return;

  const result = await ocrRegion(region);
  if (!result.ok) {
    console.warn('[TextSel] OCR failed:', result.error);
    return;
  }
  const words = Array.isArray(result.words) ? result.words : [];
  let picked = [];
  if (action.type === 'word') {
    const word = select.pickWord(words, action.x, action.y);
    if (word) picked = [word];
  } else {
    picked = select.pickInRect(words, action.rect);
  }
  const text = select.composeText(picked).trim();

  if (!text) {
    const now = Date.now();
    if (now - lastEmptyToast > EMPTY_TOAST_MS) {
      lastEmptyToast = now;
      emit({ kind: 'empty' });
    }
    return;
  }

  try { clipboard.writeText(text); } catch (err) {
    console.warn('[TextSel] clipboard failed:', (err && err.message) || err);
    return;
  }
  showHighlight(picked);
  emit({ kind: 'copied', text, words: picked.length });
}

/* ─────────────────────────────────────── forced selection ── */

function applyForcedSelection() {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    injectForcedSelection(w.webContents);
  }
}

function injectForcedSelection(wc) {
  if (!enabled || !wc || wc.isDestroyed() || forcedCss.has(wc)) return;
  try {
    const url = String(wc.getURL() || '');
    if (!url.includes('textsel-highlight.html')) {
      wc.insertCSS(FORCE_SELECT_CSS).then(key => {
        if (!enabled) { try { wc.removeInsertedCSS(key); } catch {} return; }
        forcedCss.set(wc, key);
      }).catch(() => {});
    }
  } catch {}
  if (!wc.__textselWatched) {
    wc.__textselWatched = true;
    wc.on('dom-ready', () => { if (enabled) injectForcedSelection(wc); });
    wc.on('destroyed', () => { forcedCss.delete(wc); });
  }
}

function removeForcedSelection() {
  for (const [wc, key] of forcedCss) {
    try { if (!wc.isDestroyed()) wc.removeInsertedCSS(key); } catch {}
  }
  forcedCss.clear();
}

/* ───────────────────────────────────────── the watcher ── */

function tick() {
  const mouse = loadMouse();
  if (!mouse) return;
  let pt = null;
  let down = false;
  try {
    pt = mouse.getCursorPos();
    down = mouse.leftDown();
  } catch { return; }

  if (down && !buttonWasDown) {
    /* Press: decide once whether this gesture belongs to Loopback's own
       windows (native selection handles those) or to the world outside. */
    skipGesture = overOwnWindow(pt);
    if (!skipGesture) gestures.down(pt.x, pt.y, Date.now());
  } else if (down && !skipGesture) {
    gestures.move(pt.x, pt.y);
  } else if (!down && buttonWasDown) {
    if (!skipGesture) {
      const action = gestures.up(pt.x, pt.y, Date.now());
      if (action) void runSelection(action);
    }
    skipGesture = false;
  }
  buttonWasDown = down;
}

function startWatcher() {
  if (pollTimer || !loadMouse()) return;
  gestures = createGestures();
  buttonWasDown = loadMouse().leftDown();
  pollTimer = setInterval(tick, POLL_MS);
}

function stopWatcher() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  if (gestures) gestures.reset();
  skipGesture = false;
}

/* ────────────────────────────────────────────── public ── */

function snapshot() {
  return {
    enabled,
    /* External gestures need Windows + koffi; the in-app forced selection works
       everywhere. The UI may say so instead of silently doing nothing. */
    external: supported === true
  };
}

function setEnabled(on) {
  const next = !!on;
  if (next === enabled) return snapshot();
  enabled = next;
  if (onStateChange) { try { onStateChange(enabled); } catch {} }
  if (enabled) {
    startWatcher();
    applyForcedSelection();
  } else {
    stopWatcher();
    removeForcedSelection();
    destroyHighlight();
    stopOcr();
    lastEmptyToast = 0;
  }
  broadcastState();
  return snapshot();
}

function toggle() {
  return setEnabled(!enabled);
}

/** IPC, registered after src/main/ipc-policy.js's guard is installed. */
let onStateChange = null;

function registerIpc(opts) {
  onStateChange = opts && typeof opts.onStateChange === 'function' ? opts.onStateChange : null;
  ipcMain.handle('textsel:toggle', () => { try { return toggle(); } catch { return snapshot(); } });
  ipcMain.handle('textsel:get', () => snapshot());
  /* New windows created while the mode is on get the forced selection too. */
  app.on('web-contents-created', (_e, wc) => { if (enabled) injectForcedSelection(wc); });
  supported = process.platform === 'win32' && !!loadMouse();
}

function stop() {
  setEnabled(false);
  stopWatcher();
  stopOcr();
  destroyHighlight();
}

module.exports = {
  FORCE_SELECT_CSS,
  POLL_MS,
  snapshot,
  setEnabled,
  toggle,
  registerIpc,
  stop,
  /* Probed on demand; exposed for tests and diagnostics. */
  isSupported: () => supported === true
};
