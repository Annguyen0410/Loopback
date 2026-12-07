'use strict';

/**
 * Turning OCR words into a selection — pure geometry and text, no Electron.
 *
 * The OCR helper gives back `{ text, x, y, w, h }` in screen pixels. Everything
 * that decides WHICH of those words a gesture selected, what the selection says
 * (line breaks included) and which piece of the screen is worth OCR-ing in the
 * first place lives here, so tests/textsel-select.test.js can prove it against
 * hand-built word lists instead of a real desktop.
 *
 * All coordinates are physical screen pixels, the same space GetCursorPos and
 * the OCR helper speak.
 */

/** Word rectangle in the `{ x, y, width, height }` shape used everywhere else. */
function wordRect(word) {
  return {
    x: Number(word && word.x) || 0,
    y: Number(word && word.y) || 0,
    width: Number(word && word.w) || 0,
    height: Number(word && word.h) || 0
  };
}

/** A rect grows by `pad` px on every side (never negative-sized). */
function inflate(rect, padX, padY) {
  const px = Number.isFinite(padX) ? padX : 0;
  const py = Number.isFinite(padY) ? padY : px;
  return {
    x: rect.x - px,
    y: rect.y - py,
    width: rect.width + px * 2,
    height: rect.height + py * 2
  };
}

/** Do a point and a rectangle touch? */
function contains(rect, x, y, pad) {
  const p = Number.isFinite(pad) ? pad : 0;
  return x >= rect.x - p && x <= rect.x + rect.width + p &&
    y >= rect.y - p && y <= rect.y + rect.height + p;
}

/** Shortest distance from a point to a rectangle (0 when inside). */
function distanceTo(rect, x, y) {
  const dx = x < rect.x ? rect.x - x : x > rect.x + rect.width ? x - (rect.x + rect.width) : 0;
  const dy = y < rect.y ? rect.y - y : y > rect.y + rect.height ? y - (rect.y + rect.height) : 0;
  return Math.hypot(dx, dy);
}

/**
 * The word under the cursor (double-click): the one whose box contains the
 * point, else the nearest one within `tolerance` px — OCR boxes wobble a few
 * pixels off the visible glyphs and a click must still find the word.
 */
function pickWord(words, x, y, tolerance) {
  const tol = Number.isFinite(tolerance) ? tolerance : 20;
  const list = Array.isArray(words) ? words.filter(w => w && w.text) : [];
  let best = null;
  let bestDist = Infinity;
  for (const word of list) {
    const r = inflate(wordRect(word), 3, 3);
    if (contains(r, x, y, 0)) {
      /* An enclosing box wins outright; among overlapping boxes the tighter one
         (closest centre) is the word actually under the cursor. */
      const d = distanceTo(wordRect(word), x, y);
      if (d < bestDist) { best = word; bestDist = d; }
      continue;
    }
    const d = distanceTo(r, x, y);
    if (d < bestDist) { best = word; bestDist = d; }
  }
  return best && bestDist <= tol ? best : null;
}

/**
 * The words inside a dragged rectangle (span selection). The rectangle is the
 * pointer's path, so it is padded before matching: a drag cuts through the
 * middle of a line but the words on that line still belong to the selection.
 */
function pickInRect(words, rect, padX, padY) {
  const list = Array.isArray(words) ? words : [];
  const box = inflate(rect, Number.isFinite(padX) ? padX : 10, Number.isFinite(padY) ? padY : 12);
  return list
    .filter(w => w && w.text && contains(box, Number(w.x) + Number(w.w) / 2, Number(w.y) + Number(w.h) / 2, 0))
    .sort((a, b) => (Number(a.y) - Number(b.y)) || (Number(a.x) - Number(b.x)));
}

/**
 * Words → the text they spell: words on the same visual line stay space-joined,
 * a new line starts when a word sits clearly below the current one. OCR returns
 * reading order per line but not the line breaks, and a paragraph pasted as one
 * endless row would be useless.
 */
function composeText(words) {
  const sorted = (Array.isArray(words) ? words.slice() : [])
    .filter(w => w && w.text && String(w.text).trim())
    .sort((a, b) => (Number(a.y) - Number(b.y)) || (Number(a.x) - Number(b.x)));
  const lines = [];
  let current = null;
  for (const word of sorted) {
    const r = wordRect(word);
    const centre = r.y + r.height / 2;
    const sameLine = current && Math.abs(centre - current.centre) <= Math.max(10, Math.min(current.height, r.height) * 0.75);
    if (sameLine) {
      current.words.push(word);
      current.height = Math.max(current.height, r.height);
    } else {
      current = { centre: centre, height: r.height || 10, words: [word] };
      lines.push(current);
    }
  }
  return lines
    .map(line => line.words
      .sort((a, b) => Number(a.x) - Number(b.x))
      .map(w => String(w.text).trim())
      .join(' '))
    .join('\n');
}

/** Union of rectangles, or null for an empty list. */
function unionRect(rects) {
  const list = (rects || []).filter(Boolean);
  if (!list.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of list) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Keep a rectangle inside a screen rect (a display's physical bounds). */
function clampToScreen(rect, screen) {
  if (!screen || !Number.isFinite(screen.width) || screen.width <= 0) return rect;
  const x = Math.max(screen.x, Math.min(rect.x, screen.x + screen.width - rect.width));
  const y = Math.max(screen.y, Math.min(rect.y, screen.y + screen.height - rect.height));
  return {
    x: Math.round(Math.max(screen.x, x)),
    y: Math.round(Math.max(screen.y, y)),
    width: Math.round(Math.min(rect.width, screen.width)),
    height: Math.round(Math.min(rect.height, screen.height))
  };
}

/**
 * The band of screen worth OCR-ing for a double-click: a strip around the
 * click tall enough for the line the word sits on and wide enough that a long
 * line is covered too. Clamped to the display.
 */
function bandAround(x, y, screen, halfW, halfH) {
  const w = (Number.isFinite(halfW) ? halfW : 560) * 2;
  const h = (Number.isFinite(halfH) ? halfH : 60) * 2;
  return clampToScreen({ x: Math.round(x - w / 2), y: Math.round(y - h / 2), width: w, height: h }, screen);
}

/**
 * The OCR region for a drag: the dragged rectangle padded so whole line
 * heights are inside it (the pointer path cuts through the middle of a line),
 * clamped to the display.
 */
function regionForSpan(rect, screen, padX, padY) {
  return clampToScreen(inflate(rect, Number.isFinite(padX) ? padX : 14, Number.isFinite(padY) ? padY : 18), screen);
}

/**
 * OCR hallucinates tiny symbol tokens on background noise and UI chrome —
 * "&", "+", "-", "e." — and they pollute the copied text. A token of 2 chars
 * or fewer with NO letter and NO digit is never a real word. Symbol RUNS of 3+
 * ("---", "***") can be real content and are kept.
 */
function isJunkToken(text) {
  const t = String(text == null ? '' : text).trim();
  if (t.length > 2) return false;
  return !/[\p{L}\p{N}]/u.test(t);
}

/** The recognised words minus the junk tokens above. */
function dropJunk(words) {
  return (Array.isArray(words) ? words : []).filter(w => w && !isJunkToken(w.text));
}

module.exports = {
  wordRect,
  inflate,
  contains,
  distanceTo,
  pickWord,
  pickInRect,
  composeText,
  unionRect,
  clampToScreen,
  bandAround,
  regionForSpan,
  isJunkToken,
  dropJunk
};
