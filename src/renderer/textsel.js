/**
 * Text selection mode — the floating bar's 7th button.
 *
 * Toggling it is one click: the main process starts watching the mouse for the
 * ordinary selection gestures (double-click = word, click + drag = passage) and
 * the bar shows a small "text selection mode active" line; the button pressed
 * again switches it off and only that line disappears — the bar stays as it was.
 *
 * Inside Loopback's own windows the mode forces real selection back on instead
 * of OCR: `selectstart` / `copy` / `contextmenu` handlers that block selection
 * are cut off at capture phase while the mode is on, everything is selectable
 * (the CSS is inserted by src/main/textsel.js), Ctrl+C copies natively and a
 * right-click on a selection offers Copy.
 *
 * Text picked OUTSIDE the app (blocked web pages, other programs, text in
 * images) is handled by the main process: it highlights the words on screen and
 * puts them on the clipboard, and `textsel:event` reports what happened here.
 */

import { $, placePopup } from "./dom.js";
import { toast } from "./toast.js";

const BUTTON_IDS = ["btnBubbleTextSel", "btnPipTextSel"];

function on() {
  return !!(document.body && document.body.classList.contains("textsel-on"));
}

/* ---------- the small Copy menu for a forced selection ---------- */

let menuText = "";

function hideCopyMenu() {
  const menu = $("textselMenu");
  if (menu) menu.hidden = true;
  menuText = "";
}

function showCopyMenu(x, y, text) {
  const menu = $("textselMenu");
  if (!menu) return;
  menuText = text;
  menu.hidden = false;
  placePopup(menu, { x, y });
}

function copySelection(text) {
  const t = String(text || "");
  if (!t) return;
  const done = () => toast(`Copied ${t.length} characters`, "Copied");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(done).catch(() => fallbackCopy(t, done));
  } else {
    fallbackCopy(t, done);
  }
}

function fallbackCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    done();
  } catch {
    toast("Copy failed");
  }
}

/* ---------- forced selection guards (capture phase) ---------- */

function initGuards() {
  /* A capture-phase stopPropagation runs BEFORE the element handlers that call
     preventDefault to "protect" their text — so while the mode is on they never
     see the event and the native selection simply happens. */
  document.addEventListener("selectstart", e => {
    if (on()) e.stopPropagation();
  }, true);

  document.addEventListener("copy", e => {
    if (on()) e.stopPropagation();
  }, true);

  /* Right-click on a selection → the small Copy menu. Right-click without a
     selection is left completely alone, so the app's own menus keep working. */
  document.addEventListener("contextmenu", e => {
    if (!on()) return;
    const sel = window.getSelection();
    const text = sel && !sel.isCollapsed ? String(sel) : "";
    if (!text.trim()) return;
    e.preventDefault();
    e.stopPropagation();
    showCopyMenu(e.clientX, e.clientY, text);
  }, true);

  const menu = $("textselMenu");
  if (menu) {
    menu.addEventListener("click", e => {
      const item = e.target && e.target.closest ? e.target.closest("li") : null;
      if (!item || item.dataset.action !== "copy") return;
      e.stopPropagation();
      const text = menuText;
      hideCopyMenu();
      copySelection(text);
    });
  }
  document.addEventListener("mousedown", e => {
    const menuEl = $("textselMenu");
    if (menuEl && !menuEl.hidden && !(e.target && e.target.closest && e.target.closest("#textselMenu"))) hideCopyMenu();
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") hideCopyMenu();
  }, true);
}

/* ---------- wiring ---------- */

function applyState(s) {
  const active = !!(s && s.enabled);
  document.body.classList.toggle("textsel-on", active);
  const status = $("pipTextSelStatus");
  if (status) status.hidden = !active;
  BUTTON_IDS.forEach(id => {
    const b = $(id);
    if (!b) return;
    b.classList.toggle("on", active);
    try { b.setAttribute("aria-pressed", active ? "true" : "false"); } catch {}
  });
  if (!active) hideCopyMenu();
}

export function initTextSel() {
  const bridge = window.api && window.api.textsel;
  if (!bridge) return;

  BUTTON_IDS.forEach(id => {
    const b = $(id);
    if (!b) return;
    b.addEventListener("click", e => {
      e.stopPropagation();
      Promise.resolve(bridge.toggle ? bridge.toggle() : null)
        .then(state => {
          applyState(state);
          if (state && state.enabled && state.external === false) {
            toast("Text selection mode active", "Selection on");
          } else if (state && state.enabled) {
            toast("Text selection mode active — double-click or drag over any text", "Selection on");
          } else {
            toast("Text selection mode off", "Selection off");
          }
        })
        .catch(() => {});
    });
  });

  if (bridge.getState) Promise.resolve(bridge.getState()).then(applyState).catch(() => {});
  if (bridge.onState) bridge.onState(applyState);

  if (bridge.onEvent) bridge.onEvent(d => {
    if (!d) return;
    if (d.kind === "copied") {
      const t = String(d.text || "").replace(/\s+/g, " ").trim();
      toast(`Copied: ${t.length > 40 ? t.slice(0, 40) + "…" : t}`, "Copied");
    } else if (d.kind === "empty") {
      toast("No text found there", "No text");
    }
  });

  initGuards();
}
