'use strict';

/**
 * Keeping a text selection highlighted while the content under it moves —
 * pure geometry and text, no Electron, so tests/textsel-track.test.js can prove
 * it against hand-built word lists.
 *
 * When the user scrolls the window the selection came from, every selected
 * word moves by the same offset. Re-OCR-ing the window gives a fresh list of
 * words; `locate` finds that offset by matching the selected words' text
 * against the new list and voting on the displacement, and `placeWords` moves
 * the highlight boxes to match.
 *
 * All coordinates are physical screen pixels (the OCR helper's space).
 */

/** Offsets closer than this (px) count as the same displacement. */
const BUCKET_PX = 4;

/** Comparable form of a word: case and punctuation do not matter. */
function normalize(text) {
  return String(text == null ? '' : text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Where the reference words are now.
 *
 * refWords: the selected words as they were when highlighted (`{ text, x, y, w, h }`).
 * foundWords: the words OCR reads now, in the same coordinate space.
 * lastOffset: the offset found last time; ties between equally good matches
 *   (a word that repeats on the page) go to the candidate nearest to it, so
 *   small scrolls stay on the right copy of the word.
 *
 * Returns `{ x, y, matched }` — the displacement and how many reference words
 * agree with it — or null when no reference word appears in `foundWords`.
 */
function locate(refWords, foundWords, lastOffset) {
  const refs = Array.isArray(refWords) ? refWords : [];
  const found = Array.isArray(foundWords) ? foundWords : [];
  const last = lastOffset || { x: 0, y: 0 };

  const byText = new Map();
  for (const f of found) {
    const key = normalize(f && f.text);
    if (!key) continue;
    if (!byText.has(key)) byText.set(key, []);
    byText.get(key).push(f);
  }

  /* bucket → { refs: Set of reference indices, sx, sy } */
  const votes = new Map();
  refs.forEach((r, i) => {
    const cands = byText.get(normalize(r && r.text));
    if (!cands) return;
    for (const c of cands) {
      const dx = (Number(c.x) || 0) - (Number(r.x) || 0);
      const dy = (Number(c.y) || 0) - (Number(r.y) || 0);
      const key = Math.round(dx / BUCKET_PX) + ',' + Math.round(dy / BUCKET_PX);
      let v = votes.get(key);
      if (!v) { v = { refs: new Set(), sx: 0, sy: 0 }; votes.set(key, v); }
      if (v.refs.has(i)) continue; // one vote per reference word per bucket
      v.refs.add(i);
      v.sx += dx;
      v.sy += dy;
    }
  });

  let best = null;
  for (const v of votes.values()) {
    const n = v.refs.size;
    const x = v.sx / n;
    const y = v.sy / n;
    const dist = Math.abs(x - last.x) + Math.abs(y - last.y);
    if (!best || n > best.matched || (n === best.matched && dist < best.dist)) {
      best = { x, y, matched: n, dist };
    }
  }
  if (!best) return null;
  return { x: Math.round(best.x), y: Math.round(best.y), matched: best.matched };
}

/**
 * Highlight rectangles for the reference words moved by `offset`, keeping
 * only the ones whose centre lies inside `bounds` (the visible window). Word
 * rectangles come back as `{ x, y, width, height }`, screen pixels.
 */
function placeWords(refWords, offset, bounds) {
  const dx = Number(offset && offset.x) || 0;
  const dy = Number(offset && offset.y) || 0;
  const out = [];
  for (const r of Array.isArray(refWords) ? refWords : []) {
    const rect = {
      x: Math.round((Number(r.x) || 0) + dx),
      y: Math.round((Number(r.y) || 0) + dy),
      width: Math.max(1, Math.round(Number(r.w) || 0)),
      height: Math.max(1, Math.round(Number(r.h) || 0))
    };
    if (!bounds) { out.push(rect); continue; }
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    if (cx >= bounds.x && cx <= bounds.x + bounds.width && cy >= bounds.y && cy <= bounds.y + bounds.height) {
      out.push(rect);
    }
  }
  return out;
}

/** Overlap of two rects, or null when they do not touch. */
function intersect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * The part of the screen worth re-reading while a selection is tracked: the
 * selection's own band, `marginY` px taller on both sides (so a scroll of that
 * size keeps the words in view), clipped to `limit` (the source window and its
 * display). Null when nothing is left.
 */
function trackRegion(region, limit, marginY) {
  const m = Math.max(0, Number(marginY) || 0);
  const band = { x: region.x, y: region.y - m, width: region.width, height: region.height + 2 * m };
  return intersect(band, limit);
}

/**
 * Rising edge of Ctrl+C: `prev` and `cur` are `{ ctrl, c }` key states from
 * one poll to the next. True only on the poll where C goes down with Ctrl held
 * — holding the keys does not repeat the copy.
 */
function copyChord(prev, cur) {
  return !!(cur && cur.ctrl && cur.c && !(prev && prev.c));
}

module.exports = {
  normalize,
  locate,
  placeWords,
  intersect,
  trackRegion,
  copyChord
};
