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
 * selection is forced back on instead (src/renderer/textsel.js + the injected
 * guard script), which is exact where OCR would only guess — and when even
 * that finds nothing (text baked into an image, a canvas) the OCR path takes
 * over as the fallback.
 *
 * The gesture rules live in ./textsel-gestures.js and the "which words did the
 * gesture select" rules in ./textsel-select.js — both pure and unit-tested.
 */

const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, clipboard, ipcMain, screen } = require('electron');
const { createGestures } = require('./textsel-gestures.js');
const select = require('./textsel-select.js');
const track = require('./textsel-track.js');
const ocrPost = require('./textsel-ocr-post.js');

/** Poll interval of the passive mouse watcher. */
const POLL_MS = 30;
/** While a highlight is up, its text is re-read this often to follow scrolling. */
const TRACK_MS = 350;
/** How far above/below the last known highlight the re-read looks, in physical px. */
const TRACK_MARGIN_Y = 240;
/** Horizontal context on each side of a tracked word: a tight crop clips the
    glyph / line detector and misreads short words ("MiMo" -> "MiMd"). */
const TRACK_PAD_X = 32;
/** Gesture recognition gets the full multi-scale/contrast OCR quality. */
const GESTURE_PASSES = 4;
/** Tracking re-reads start lean (plain) and upgrade to the full merge if that misses. */
const TRACK_FAST_PASSES = 1;
const TRACK_DEEP_PASSES = 3;
/** Keep the warm PowerShell/WinRT OCR helper alive briefly after turning off. */
const OCR_IDLE_KEEP_MS = 30000;
/** Virtual-key codes for the Ctrl+C that clears the highlight. */
const VK_CONTROL = 0x11;
const VK_C = 0x43;
/** OCR requests take this long at most before the gesture is given up on. */
const OCR_TIMEOUT_MS = 12000;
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

/**
 * Forced selection for windows whose markup Loopback does not control. The CSS
 * re-enables selection, but a page can still cancel it in JavaScript —
 * `preventDefault()` on selectstart, copy or Ctrl+C keydown. This script cuts
 * those handlers off at capture phase while the mode is on (so they can never
 * see the event and the native selection/copy simply happens) and adds the
 * small right-click Copy menu that such pages would never offer. It runs in
 * every webContents EXCEPT Loopback's own index.html windows, which install
 * the same guards from src/renderer/textsel.js — with toasts. `active` is
 * flipped from the main process when the mode turns off, so a page gets its
 * own handlers back the moment the mode is off.
 */
const FORCE_SELECT_JS = `(function () {
  if (window.__loopbackTextSelGuard) { window.__loopbackTextSelGuard.active = true; return; }
  var state = { active: true };
  window.__loopbackTextSelGuard = state;

  document.addEventListener('selectstart', function (e) {
    if (state.active) e.stopPropagation();
  }, true);

  document.addEventListener('copy', function (e) {
    if (state.active) e.stopPropagation();
  }, true);

  document.addEventListener('keydown', function (e) {
    if (!state.active) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C' || e.key === 'Insert')) e.stopPropagation();
  }, true);

  var menu = null;
  function hideMenu() {
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
    menu = null;
  }

  function writeClipboard(text) {
    /* execCommand first: synchronous, honors the user activation of the
       click and works in insecure contexts (a data: URL exposes no
       navigator.clipboard). The async Clipboard API is only a top-up and
       its rejection must never strand us without a copy. */
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      if (ok) return;
    } catch (err) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(text);
        if (p && p.catch) p.catch(function () {});
      }
    } catch (err2) {}
  }

  /* Right-click on a selection → Copy. Right-click without a selection is left
     completely alone, so the page's own menus keep working. */
  var lastX = 0, lastY = 0;
  document.addEventListener('mousemove', function (e) {
    lastX = e.clientX;
    lastY = e.clientY;
  }, true);
  document.addEventListener('contextmenu', function (e) {
    if (!state.active) return;
    var sel = window.getSelection();
    var text = sel && !sel.isCollapsed ? String(sel) : '';
    if (!text.trim()) return;
    e.preventDefault();
    e.stopPropagation();
    hideMenu();
    /* the Menu key reports (0,0) - fall back to the tracked pointer */
    var cx = (e.clientX || e.clientY) ? e.clientX : lastX;
    var cy = (e.clientX || e.clientY) ? e.clientY : lastY;
    menu = document.createElement('div');
    var item = document.createElement('div');
    item.textContent = 'Copy';
    menu.style.cssText = 'position:fixed;z-index:2147483647;background:#fff;color:#111;border:1px solid #c8c8c8;border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.25);padding:4px;min-width:88px;font:13px sans-serif';
    item.style.cssText = 'padding:6px 14px;cursor:pointer;border-radius:4px';
    item.addEventListener('mouseenter', function () { item.style.background = '#4c9aff'; item.style.color = '#fff'; });
    item.addEventListener('mouseleave', function () { item.style.background = 'transparent'; item.style.color = '#111'; });
    item.addEventListener('click', function () {
      var t = text;
      hideMenu();
      writeClipboard(t);
    });
    menu.appendChild(item);
    document.body.appendChild(menu);
    var r = menu.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(cx, window.innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(4, Math.min(cy, window.innerHeight - r.height - 8)) + 'px';
  }, true);

  document.addEventListener('mousedown', function (e) {
    if (menu && !(e.target && menu.contains && menu.contains(e.target))) hideMenu();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hideMenu();
  }, true);
})();`;

/** The live text of a page selection, inputs included. */
const NATIVE_SELECTION_JS = `(function () {
  var text = String(window.getSelection() || '');
  var el = document.activeElement;
  if (el && el.selectionStart != null && el.selectionEnd != null && el.selectionEnd > el.selectionStart) {
    try { text += String(el.value || '').slice(el.selectionStart, el.selectionEnd); } catch (err) {}
  }
  return text;
})();`;

let enabled = false;
let supported = null;      // null = not probed yet
let user32 = null;
let user32Failed = false;
let pollTimer = null;
let gestures = null;
let buttonWasDown = false;
let skipGesture = false;   // the press started on a window that draws with the mouse
let ownWin = null;         // Loopback window the press started on (native selection there)
let ocrProc = null;
let ocrReady = false;
let ocrLang = '';
let ocrIdleTimer = null;
let ocrSeq = 0;
const ocrPending = new Map();
let overlayWin = null;
let lastEmptyToast = 0;
const forcedCss = new Map();  // webContents → inserted CSS key

/* ───────────────────────────────── Windows mouse, via koffi ── */

function loadMouse() {
  if (user32 || user32Failed || process.platform !== 'win32') return user32;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    /* Unique type name: koffi's type registry is per-process and other modules
       (tests, extensions) may declare their own POINT too. */
    const POINT = koffi.struct('TextSelPOINT', { x: 'long', y: 'long' });
    const getCursorPosFn = lib.func('bool __stdcall GetCursorPos(TextSelPOINT *pt)');
    const getAsyncKeyState = lib.func('int16_t __stdcall GetAsyncKeyState(int vKey)');
    const windowFromPointFn = lib.func('void* __stdcall WindowFromPoint(TextSelPOINT pt)');
    const getAncestorFn = lib.func('void* __stdcall GetAncestor(void *h, uint32_t gaFlags)');
    const bufOf = () => {
      const buf = koffi.alloc(POINT, 1);
      getCursorPosFn(buf);
      return koffi.decode(buf, 0, POINT);
    };
    user32 = {
      getCursorPos: bufOf,
      leftDown: () => (getAsyncKeyState(0x01) & 0x8000) !== 0,
      keyDown: vk => (getAsyncKeyState(vk) & 0x8000) !== 0,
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

/** True when the point is over one of Loopback's own windows. */
function ownWindowAt(point) {
  try {
    const root = loadMouse() && user32.rootWindowAt(point);
    if (!root) return null;
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      try {
        if (w.getNativeWindowHandle().readBigUInt64LE(0) === BigInt(root)) return w;
      } catch {}
    }
  } catch {}
  return null;
}

/**
 * Windows whose mouse gestures belong to them, not to text selection: the
 * screen-capture overlay draws region rectangles with the mouse and our own
 * highlight overlay is ours already. Everything else (chat, popups, camera,
 * review, other programs) follows the ordinary selection gestures.
 */
function gestureOwnedBy(win) {
  try {
    const url = String(win.webContents.getURL() || '');
    return url.includes('shot-overlay.html') || url.includes('textsel-highlight.html') || url.includes('rec-overlay.html');
  } catch { return false; }
}

/* ───────────────────────────────────────── OCR helper ── */

function ensureOcr() {
  if (ocrProc || !app.isReady()) return ocrProc;
  // powershell.exe cannot read inside app.asar; the packaged copy lives in app.asar.unpacked.
  const script = path.join(__dirname, 'textsel-ocr.ps1').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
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
      if (line.startsWith('{"ready"')) {
        try {
          const ready = JSON.parse(line);
          if (ready && ready.lang) ocrLang = String(ready.lang);
        } catch {}
        ocrReady = true;
        continue;
      }
      let msg = null;
      try { msg = JSON.parse(line); } catch {}
      if (!msg || msg.id == null) continue;
      const pending = ocrPending.get(msg.id);
      if (!pending) continue;
      ocrPending.delete(msg.id);
      clearTimeout(pending.timer);
      pending.resolve(normalizeOcrResponse(msg));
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

/**
 * Native OCR returns line boxes (with text); WinRT returns word boxes directly.
 * Normalize both to `words` and run the OCR confusion fixes so selection,
 * clipboard text and tracking all see the same cleaned tokens.
 */
function normalizeOcrResponse(msg) {
  if (!msg || !msg.ok) return msg;
  let words = Array.isArray(msg.words) ? msg.words : null;
  if (!words && Array.isArray(msg.lines)) words = ocrPost.linesToWords(msg.lines);
  if (!words) return msg;
  const out = { ok: true, words: ocrPost.fixWords(words) };
  if (msg.engine) out.engine = msg.engine;
  return out;
}

/** One region → the OCR words in it (physical screen pixels). */
function ocrRegion(rect, passes) {
  return new Promise(resolve => {
    if (!ensureOcr()) return resolve({ ok: false, error: 'no ocr helper' });
    const id = ++ocrSeq;
    const timer = setTimeout(() => {
      ocrPending.delete(id);
      resolve({ ok: false, error: 'ocr timeout' });
    }, OCR_TIMEOUT_MS);
    ocrPending.set(id, { resolve, timer });
    try {
      const payload = { id, x: rect.x, y: rect.y, w: rect.width, h: rect.height };
      if (passes > 1) payload.passes = passes; // up to 4 passes: plain + multi-scale/contrast luminance merged
      ocrProc.stdin.write(JSON.stringify(payload) + '\n');
    } catch (err) {
      ocrPending.delete(id);
      clearTimeout(timer);
      resolve({ ok: false, error: (err && err.message) || 'ocr write failed' });
    }
  });
}

function stopOcr() {
  if (ocrIdleTimer) { clearTimeout(ocrIdleTimer); ocrIdleTimer = null; }
  if (ocrProc) {
    try { ocrProc.kill(); } catch {}
    ocrProc = null;
    ocrReady = false;
    ocrLang = '';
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

/** A display's bounds in physical px — the space OCR and the cursor live in. */
function physicalBounds(display) {
  try {
    const r = screen.dipToScreenRect(null, display.bounds);
    if (r && r.width > 0 && r.height > 0) return r;
  } catch {}
  const s = display.scaleFactor || 1;
  return {
    x: Math.round(display.bounds.x * s),
    y: Math.round(display.bounds.y * s),
    width: Math.round(display.bounds.width * s),
    height: Math.round(display.bounds.height * s)
  };
}

/* Bumped on every show/hide: a paint queued while the overlay was still loading
   must not appear after a newer call has hidden it. */
let highlightToken = 0;
let overlayReady = false;
let pendingPaint = null;

/**
 * Paints the highlight over these word rects (physical px) and shows it; an
 * empty list hides it. The overlay window is created once and reused.
 */
function showHighlight(rects) {
  const bounds = select.unionRect(rects);
  if (!bounds) { hideHighlight(); return; }
  const token = ++highlightToken;
  const pad = 6;
  const dipBounds = physicalToDipRect(select.inflate(bounds, pad, pad));
  const boxes = rects.map(w => {
    const r = physicalToDipRect(w);
    return { x: r.x - dipBounds.x, y: r.y - dipBounds.y, width: r.width, height: r.height };
  });

  if (!overlayWin || overlayWin.isDestroyed()) {
    overlayReady = false;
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
    /* The re-scan reads the screen. Keep our own boxes out of that capture so
       the text under them is read rather than the highlight. */
    overlayWin.setContentProtection(true);
    overlayWin.webContents.once('did-finish-load', () => {
      overlayReady = true;
      const run = pendingPaint;
      pendingPaint = null;
      if (run) run();
    });
    overlayWin.loadFile(path.join(__dirname, '..', '..', 'textsel-highlight.html')).catch(() => {});
    overlayWin.on('closed', () => { overlayWin = null; overlayReady = false; pendingPaint = null; });
  }

  const paint = () => {
    if (token !== highlightToken || !overlayWin || overlayWin.isDestroyed()) return;
    try {
      overlayWin.setBounds(dipBounds);
      overlayWin.webContents.executeJavaScript(
        `window.paintTextSelHighlight && window.paintTextSelHighlight(${JSON.stringify(boxes)});`
      ).catch(() => {});
      overlayWin.showInactive();
    } catch {}
  };
  if (overlayReady) paint();
  else pendingPaint = paint;
}

function hideHighlight() {
  highlightToken++;
  pendingPaint = null;
  if (overlayWin && !overlayWin.isDestroyed()) {
    try { overlayWin.hide(); } catch {}
  }
}

/* ── tracking: the highlight follows its text while the window scrolls ── */

/* `refWords` are the selected OCR words as first highlighted; `anchor` is where
   they were last seen (physical px); `limit` is the display they live on;
   `offset` is how far the text has moved since it was first highlighted. */
let tracked = null;
let trackTimer = null;
let trackBusy = false;
let keysPrev = null;

function startTracking(refWords, anchor, limit, text) {
  tracked = { refWords, anchor, limit, text: String(text || ''), offset: { x: 0, y: 0 }, margin: TRACK_MARGIN_Y, deep: false, lastKey: '' };
  if (!trackTimer) trackTimer = setInterval(() => { void trackTick(); }, TRACK_MS);
}

function stopTracking() {
  tracked = null;
  if (trackTimer) { clearInterval(trackTimer); trackTimer = null; }
}

/**
 * Re-read the highlight's source pixels and move the boxes to follow the text.
 *
 * The highlight NEVER disappears while its words are still on screen: the user
 * asked for it to survive scrolling (up OR down) until Ctrl+C. Fast scrolls
 * can move the text out of the snug re-read band in one tick, and dark/coloured
 * text can be missed by the plain OCR pass — in both cases the next tick reads
 * the whole display height with the stronger multi-pass OCR. When the words
 * are temporarily not found the boxes stay exactly where they were. Only
 * `clearHighlight` (Ctrl+C) removes the highlight.
 */
async function trackTick() {
  const t = tracked;
  if (!t || trackBusy) return;
  const region = track.trackRegion(t.anchor, t.limit, t.margin, TRACK_PAD_X);
  if (!region) return;
  trackBusy = true;
  try {
    const result = await ocrRegion(region, t.deep ? TRACK_DEEP_PASSES : TRACK_FAST_PASSES);
    if (tracked !== t) return;
    if (!result.ok) {
      t.deep = true;
      t.margin = t.limit && t.limit.height > 0 ? Math.max(t.margin, t.limit.height) : track.widenMargin(t.margin, t.limit);
      return;
    }
    const words = Array.isArray(result.words) ? result.words : [];
    const found = track.locate(t.refWords, words, t.offset);
    if (!found) {
      t.deep = true;
      t.margin = t.limit && t.limit.height > 0 ? Math.max(t.margin, t.limit.height) : track.widenMargin(t.margin, t.limit);
      return;
    }
    t.deep = false;
    t.margin = TRACK_MARGIN_Y; // words found again: back to the snug band
    t.offset = { x: found.x, y: found.y };
    const rects = track.placeWords(t.refWords, t.offset, t.limit);
    if (!rects.length) {
      // The selected text scrolled completely off the display: hide the boxes
      // but keep tracking, so they reappear as soon as it scrolls back in.
      hideHighlight();
      t.lastKey = '';
      return;
    }
    t.anchor = select.unionRect(rects);
    const key = rects.map(r => `${r.x},${r.y},${r.width},${r.height}`).join(';');
    if (key === t.lastKey) return;
    t.lastKey = key;
    showHighlight(rects);
  } catch (err) {
    console.warn('[TextSel] tracking failed:', (err && err.message) || err);
  } finally {
    trackBusy = false;
  }
}

/** Ctrl+C, or leaving the mode: the highlight goes away and tracking stops. */
function clearHighlight() {
  stopTracking();
  hideHighlight();
}

function destroyHighlight() {
  stopTracking();
  highlightToken++;
  pendingPaint = null;
  overlayReady = false;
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

/**
 * A gesture over one of Loopback's own windows: native selection is exact
 * there, so it wins whenever it produced text (Ctrl+C or the right-click menu
 * copies it). When it produced NOTHING — text baked into an image, a canvas,
 * a page that blocks selection in ways CSS cannot undo — the OCR path takes
 * over, so the gesture still highlights and copies.
 */
async function runGesture(ownWinArg, action) {
  if (ownWinArg && !ownWinArg.isDestroyed()) {
    try {
      if (await hasNativeSelection(ownWinArg)) return;
    } catch {}
  }
  await runSelection(action);
}

/** True when the window holds a live, non-empty selection in any frame. */
async function hasNativeSelection(win) {
  try {
    const frames = win.webContents.mainFrame ? win.webContents.mainFrame.framesInSubtree : [];
    for (const frame of frames) {
      try {
        const text = await frame.executeJavaScript(NATIVE_SELECTION_JS);
        if (text && String(text).trim()) return true;
      } catch {}
    }
  } catch {}
  return false;
}

async function runSelection(action) {
  /* The gesture is in physical px: find its display from a DIP point and
     measure that display in the same physical space. */
  const at = action.x != null ? { x: action.x, y: action.y } : { x: action.rect.x, y: action.rect.y };
  const display = screen.getDisplayNearestPoint(toDipPoint(at));
  const bounds = display ? physicalBounds(display) : { x: 0, y: 0, width: 4096, height: 4096 };

  let region = null;
  if (action.type === 'word') region = select.bandAround(action.x, action.y, bounds);
  else region = select.regionForSpan(action.rect, bounds);
  if (!region || region.width <= 0 || region.height <= 0) return;

  /* Four recognition passes merged (multi-scale plain + contrast luminance,
     inverted on dark panels and the opposite for mixed widgets): the gesture
     path is where text is COPIED, so this is where accuracy pays — English,
     digits and special characters included. */
  const result = await ocrRegion(region, GESTURE_PASSES);
  if (!result.ok) {
    console.warn('[TextSel] OCR failed:', result.error);
    return;
  }
  const allWords = Array.isArray(result.words) ? result.words : [];
  /* Isolated noise tokens ("&", "+", "-" hallucinated on background chrome)
     must never reach the clipboard; real punctuation/symbol tokens sitting
     next to words or digits are kept by dropJunk. */
  const words = select.dropJunk(allWords);
  let picked = [];
  if (action.type === 'word') {
    let word = select.pickWord(words, action.x, action.y);
    /* A double-click can land directly on an operator/punctuation token that
       has no letter/digit neighbor (a lone "+" or "=" in a code block): fall
       back to the raw OCR words with a tight tolerance. */
    if (!word) word = select.pickWord(allWords, action.x, action.y, 6);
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
  const rects = picked.map(select.wordRect);
  showHighlight(rects);
  startTracking(picked, select.unionRect(rects), bounds, text);
  emit({ kind: 'copied', text, words: picked.length });
}

/* ─────────────────────────────────────── forced selection ── */

function applyForcedSelection() {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    injectForcedSelection(w.webContents);
  }
}

function injectForcedSelection(wc, freshDocument) {
  if (!enabled || !wc || wc.isDestroyed()) return;
  /* Install the per-document hooks FIRST — a fresh webContents has no URL yet
     (web-contents-created fires before the first load) and the dom-ready hook
     is what brings the CSS and guards to that first document. */
  if (!wc.__textselWatched) {
    wc.__textselWatched = true;
    /* dom-ready fires for every new document (first load and every
       navigation): re-inject with the freshDocument flag so the CSS is
       re-inserted — inserted styles die with the document that got them. */
    wc.on('dom-ready', () => { if (enabled) injectForcedSelection(wc, true); });
    wc.on('destroyed', () => { forcedCss.delete(wc); });
  }

  let url = '';
  try { url = String(wc.getURL() || ''); } catch {}
  /* No document yet — dom-ready above will do the injecting. */
  if (!url) return;
  if (url.includes('textsel-highlight.html')) return;

  if (freshDocument) {
    const stale = forcedCss.get(wc);
    if (stale != null) {
      try { if (!wc.isDestroyed()) wc.removeInsertedCSS(stale); } catch {}
      forcedCss.delete(wc);
    }
  }

  if (!forcedCss.has(wc)) {
    try {
      wc.insertCSS(FORCE_SELECT_CSS).then(key => {
        if (!enabled) { try { wc.removeInsertedCSS(key); } catch {} return; }
        forcedCss.set(wc, key);
      }).catch(() => {});
    } catch {}
  }

  /* Pages that block selection in JavaScript get the capture-phase guards —
     but index.html windows run src/renderer/textsel.js's own guards and Copy
     menu already, and two menus would stack. */
  if (!url.includes('index.html')) {
    try { wc.executeJavaScript(FORCE_SELECT_JS, true).catch(() => {}); } catch {}
  }
}

function removeForcedSelection() {
  for (const [wc, key] of forcedCss) {
    try { if (!wc.isDestroyed()) wc.removeInsertedCSS(key); } catch {}
  }
  forcedCss.clear();
  /* The guard script stays in the page (removing listeners is impossible from
     outside) but flips to passive the moment the mode turns off, so the
     page's own selectstart/copy handlers work again. */
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try {
      w.webContents.executeJavaScript('window.__loopbackTextSelGuard && (window.__loopbackTextSelGuard.active = false);').catch(() => {});
    } catch {}
  }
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
    /* Press: remember which Loopback window (if any) the gesture began on —
       native selection is exact there and the OCR path is only its fallback.
       Windows that draw with the mouse themselves keep their gestures. */
    ownWin = ownWindowAt(pt);
    skipGesture = !!ownWin && gestureOwnedBy(ownWin);
    if (skipGesture) ownWin = null;
    if (!skipGesture) gestures.down(pt.x, pt.y, Date.now());
  } else if (down && !skipGesture) {
    gestures.move(pt.x, pt.y);
  } else if (!down && buttonWasDown) {
    if (!skipGesture) {
      const action = gestures.up(pt.x, pt.y, Date.now());
      const win = ownWin;
      ownWin = null;
      if (action) void runGesture(win, action);
    }
    skipGesture = false;
  }
  if (tracked) {
    /* Ctrl+C copies the highlighted text again (even after scrolling or if
       something else overwrote the clipboard meanwhile) and dismisses the
       highlight: the user never has to re-select to copy it. */
    const keys = { ctrl: mouse.keyDown(VK_CONTROL), c: mouse.keyDown(VK_C) };
    if (track.copyChord(keysPrev, keys)) {
      if (tracked.text) { try { clipboard.writeText(tracked.text); } catch {} }
      clearHighlight();
    }
    keysPrev = keys;
  } else {
    keysPrev = null;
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
    external: supported === true,
    ocrLang: ocrLang || 'en-US'
  };
}

function setEnabled(on) {
  const next = !!on;
  if (next === enabled) return snapshot();
  enabled = next;
  if (onStateChange) { try { onStateChange(enabled); } catch {} }
  if (enabled) {
    if (ocrIdleTimer) { clearTimeout(ocrIdleTimer); ocrIdleTimer = null; }
    startWatcher();
    applyForcedSelection();
    /* Warm the OCR helper up front: the first gesture would otherwise wait
       for PowerShell + WinRT to boot in the middle of the user's double-click. */
    ensureOcr();
  } else {
    stopWatcher();
    removeForcedSelection();
    destroyHighlight();
    /* Keep the warm PowerShell/WinRT helper alive briefly: toggling the mode
       off and straight back on shouldn't pay the multi-second boot again. It
       is still killed promptly when the app quits or the idle window expires. */
    if (ocrProc) {
      if (ocrIdleTimer) clearTimeout(ocrIdleTimer);
      ocrIdleTimer = setTimeout(() => { ocrIdleTimer = null; stopOcr(); }, OCR_IDLE_KEEP_MS);
      if (ocrIdleTimer.unref) ocrIdleTimer.unref();
    }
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
  FORCE_SELECT_JS,
  POLL_MS,
  snapshot,
  setEnabled,
  toggle,
  registerIpc,
  stop,
  /* Probed on demand; exposed for tests and diagnostics. */
  isSupported: () => supported === true
};
