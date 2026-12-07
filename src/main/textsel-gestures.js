'use strict';

/**
 * Pointer gestures for "text selection mode", as a pure state machine.
 *
 * While the mode is on, the main process watches the mouse (GetAsyncKeyState +
 * GetCursorPos polling — passive, nothing is consumed, so every other app keeps
 * working normally) and turns what it sees into two selection gestures:
 *
 *   double-click  →  "word"  — pick the single word under the cursor
 *   click + drag  →  "span"  — pick everything inside the dragged rectangle
 *
 * A plain click selects nothing. The machine is deliberately ignorant of what
 * is under the cursor: the caller decides whether the gesture belongs to the
 * app's own windows (native selection handles those) before feeding events in.
 *
 * No Electron, no DOM, no timers — every input carries its own timestamp, so
 * tests/textsel-gestures.test.js can drive real gesture sequences exactly.
 */

/** Movement (px) from the press point that turns a click into a drag. */
const DRAG_PX = 6;
/** Longest gap between two clicks that still counts as a double-click. */
const DOUBLE_MS = 500;
/** The second click must land this close to the first one. */
const DOUBLE_PX = 8;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * A fresh gesture machine. `opts` may tune `dragPx` / `doubleMs` / `doublePx`.
 * Every method returns either null (the gesture is still in progress / means
 * nothing) or one action:
 *
 *   { type: 'word', x, y }                    — the word at (x, y)
 *   { type: 'span', rect: { x, y, width, height } } — the dragged rectangle
 */
function createGestures(opts) {
  const dragPx = (opts && Number.isFinite(opts.dragPx) && opts.dragPx > 0) ? opts.dragPx : DRAG_PX;
  const doubleMs = (opts && Number.isFinite(opts.doubleMs) && opts.doubleMs > 0) ? opts.doubleMs : DOUBLE_MS;
  const doublePx = (opts && Number.isFinite(opts.doublePx) && opts.doublePx > 0) ? opts.doublePx : DOUBLE_PX;

  let downAt = null;     // { x, y, t } of the press being tracked
  let box = null;        // every point the pointer visited while the button was down
  let dragging = false;  // the movement threshold has tripped
  let lastClick = null;  // { x, y, t } of the last plain click, for double-click

  function feedBox(x, y) {
    if (!box) { box = { minX: x, minY: y, maxX: x, maxY: y }; return; }
    if (x < box.minX) box.minX = x;
    if (y < box.minY) box.minY = y;
    if (x > box.maxX) box.maxX = x;
    if (y > box.maxY) box.maxY = y;
  }

  return {
    down(x, y, t) {
      downAt = { x: x, y: y, t: Number.isFinite(t) ? t : Date.now() };
      box = { minX: x, minY: y, maxX: x, maxY: y };
      dragging = false;
      return null;
    },

    move(x, y) {
      if (!downAt) return null;
      feedBox(x, y);
      if (!dragging && dist({ x: x, y: y }, downAt) >= dragPx) dragging = true;
      return null;
    },

    up(x, y, t) {
      if (!downAt) return null;
      const start = downAt;
      const when = Number.isFinite(t) ? t : Date.now();
      feedBox(x, y);
      const spanBox = box;
      downAt = null;
      box = null;

      if (dragging || dist({ x: x, y: y }, start) >= dragPx) {
        dragging = false;
        /* A drag breaks the double-click pair: the next click starts fresh. */
        lastClick = null;
        return {
          type: 'span',
          rect: {
            x: spanBox.minX,
            y: spanBox.minY,
            width: spanBox.maxX - spanBox.minX,
            height: spanBox.maxY - spanBox.minY
          }
        };
      }

      if (lastClick && when - lastClick.t <= doubleMs && dist({ x: x, y: y }, lastClick) <= doublePx) {
        lastClick = null;
        return { type: 'word', x: x, y: y };
      }
      lastClick = { x: x, y: y, t: when };
      return null;
    },

    /** Forget everything — mode toggled, focus lost, a selection failed. */
    reset() {
      downAt = null;
      box = null;
      dragging = false;
      lastClick = null;
    }
  };
}

module.exports = {
  DRAG_PX,
  DOUBLE_MS,
  DOUBLE_PX,
  createGestures
};
