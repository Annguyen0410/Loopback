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

/**
 * Comparable form of a word: case, punctuation and DIACRITICS do not matter.
 *
 * The diacritic fold is the important part — Windows OCR flips accents between
 * two reads of the same pixels ("trường" becomes "truong" or "trưang"), and for
 * Vietnamese text that would make every re-read look like different words.
 * A token made ONLY of symbols ("+", "=>") keeps its symbols, so a selection
 * of code operators can still be followed while scrolling.
 */
function normalize(text) {
  const folded = String(text == null ? '' : text)
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]+/g, '');
  const alnum = folded.replace(/[^\p{L}\p{N}]+/gu, '');
  if (alnum) return alnum;
  return folded.replace(/\s+/g, '');
}

/** Levenshtein distance, giving up as soon as it passes `max`. */
function editDistance(a, b, max) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = new Array(b.length + 1);
  let cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let best = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

/**
 * Same word for tracking purposes: identical after `normalize`, or ONE OCR
 * misread apart (a 1px glyph flip). Short words must match exactly — "the"
 * and "tie" are not the same word.
 */
function sameWord(a, b) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5) return false;
  return editDistance(a, b, 1) <= 1;
}

/**
 * Adjacent words on the same OCR line that spell one reference token:
 * Windows OCR sometimes splits `API_KEY=v2.5.1` or `snake_case_name` into two
 * or three words on one pass and reads it as one word on the next. Joining
 * consecutive words (same line, close horizontally) gives those re-reads a
 * candidate box with the union position, so the scroll offset can still be
 * computed instead of losing the selection.
 */
function neighborTokens(found) {
  const sorted = found
    .filter(f => f && f.text != null && String(f.text).trim())
    .slice()
    .sort((a, b) => (Number(a.y) - Number(b.y)) || (Number(a.x) - Number(b.x)));
  const groups = [];
  for (const f of sorted) {
    const h = Number(f.h) || 10;
    const c = (Number(f.y) || 0) + h / 2;
    const last = groups[groups.length - 1];
    const lineHeight = Math.max(last ? last.height : 0, h);
    if (last && Math.abs(c - last.centre) <= Math.max(10, lineHeight * 0.75)) {
      last.words.push(f);
      last.height = Math.max(last.height, h);
    } else {
      groups.push({ centre: c, height: h, words: [f] });
    }
  }
  const out = new Map();
  for (const group of groups) {
    const words = group.words.sort((a, b) => Number(a.x) - Number(b.x));
    for (let i = 0; i < words.length; i++) {
      let key = '';
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let j = i; j < words.length && j < i + 4; j++) {
        const w = words[j];
        if (j > i) {
          const prev = words[j - 1];
          const gap = Number(w.x) - (Number(prev.x) + (Number(prev.w) || 0));
          const lineH = Math.max(Number(w.h) || 10, Number(prev.h) || 10);
          if (gap > Math.max(24, lineH * 2)) break;
        }
        key += normalize(w.text);
        if (!key) continue;
        const wx = Number(w.x) || 0, wy = Number(w.y) || 0;
        const ww = Number(w.w) || 0, wh = Number(w.h) || 0;
        minX = Math.min(minX, wx); minY = Math.min(minY, wy);
        maxX = Math.max(maxX, wx + ww); maxY = Math.max(maxY, wy + wh);
        if (j > i && !out.has(key)) {
          out.set(key, [{
            text: words.slice(i, j + 1).map(w => String(w.text)).join(''),
            x: minX,
            y: minY,
            w: maxX - minX,
            h: maxY - minY
          }]);
        }
      }
    }
  }
  return out;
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
  const foundAll = [];
  for (const f of found) {
    const key = normalize(f && f.text);
    if (!key) continue;
    foundAll.push({ key, f });
    if (!byText.has(key)) byText.set(key, []);
    byText.get(key).push(f);
  }
  const joined = neighborTokens(found);

  /* bucket → { refs: Set of reference indices, sx, sy } */
  const votes = new Map();
  refs.forEach((r, i) => {
    const key = normalize(r && r.text);
    if (!key) return;
    /* Exact matches first, then tokens OCR split into adjacent words; only
       when there are none does the fuzzy fallback look — a misread must not
       steal a vote from the real word. */
    let cands = byText.get(key);
    if (!cands || !cands.length) cands = joined.get(key);
    if (!cands || !cands.length) {
      cands = foundAll.filter(e => sameWord(key, e.key)).map(e => e.f);
    }
    if (!cands.length) return;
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
function trackRegion(region, limit, marginY, padX) {
  const m = Math.max(0, Number(marginY) || 0);
  const px = Math.max(0, Number(padX) || 0);
  const band = {
    x: region.x - px,
    y: region.y - m,
    width: region.width + 2 * px,
    height: region.height + 2 * m
  };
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

/**
 * The re-read band GROWS while the words cannot be found — a fast scroll moves
 * them past the band in one tick — up to the whole display height. One success
 * shrinks it back to the snug size, so ordinary tracking stays cheap.
 */
function widenMargin(marginY, limit) {
  const m = Math.max(1, Number(marginY) || 0);
  const max = limit && Number.isFinite(limit.height) && limit.height > 0 ? limit.height : 4096;
  return Math.min(max, m * 2);
}

module.exports = {
  normalize,
  editDistance,
  sameWord,
  locate,
  placeWords,
  intersect,
  trackRegion,
  copyChord,
  widenMargin
};
