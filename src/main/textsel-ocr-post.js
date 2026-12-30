'use strict';

/**
 * Post-processing for OCR responses.
 *
 * The native recognizer (RapidOCR/PaddleOCR NCNN) returns one text string and
 * one quadrilateral per visual line — unlike Windows OCR it has no per-word
 * boxes. This module turns those line boxes into word boxes using proportional
 * glyph widths (accurate enough to pick and highlight the clicked word), and
 * cleans up the few systematic confusions the recogniser makes on UI fonts
 * (capital I vs lowercase l in names like DeepAI, mostly).
 *
 * Pure data in / data out, no Electron or native modules: covered by
 * tests/textsel-ocr-post.test.js.
 */

/* Width of a glyph in em-ish units. Only ratios matter: each line is scaled to
   the recognised line box. Segoe UI / Arial proportions are close enough for
   hit-testing and highlighting. */
function charWeight(ch) {
  if (!ch) return 0;
  if (ch === ' ' || ch === '\u00a0' || ch === '\t') return 0.30;
  switch (ch) {
    case 'i': case 'l': case 'I': case '!': case '|': case '.': case ',':
    case ':': case ';': case '\'': case '`':
      return 0.28;
    case 'j': case 'f': case 't': case 'r': case '(': case ')': case '[':
    case ']': case '{': case '}': case '-': case '/': case '\\':
      return 0.37;
    case 'm': return 0.82;
    case 'M': return 0.78;
    case 'w': return 0.70;
    case 'W': return 0.88;
    case 'J': return 0.44;
    case '~': case '*': case '+': case '=': case '<': case '>': case '%':
    case '&': case '@': case '#': case '$': case '?':
      return 0.52;
    default: break;
  }
  if (ch >= '0' && ch <= '9') return 0.55;
  if (ch >= 'A' && ch <= 'Z') return 0.63;
  if (ch >= 'a' && ch <= 'z') return 0.50;
  if (/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\u3000-\u303f]/.test(ch)) return 1.0;
  return 0.50;
}

function tokenWeight(token) {
  let w = 0;
  for (const ch of String(token)) w += charWeight(ch);
  return Math.max(0.1, w);
}

/**
 * Split one OCR line `{ text, x, y, w, h }` into word boxes inside that line's
 * box. Tokens are whitespace-separated; their widths use proportional glyph
 * estimates scaled so the line fills the detected box exactly.
 */
function splitLine(line) {
  if (!line) return [];
  const text = String(line.text == null ? '' : line.text).trim();
  if (!text) return [];
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const lw = Math.max(1, Number(line.w) || 0);
  const lh = Math.max(1, Number(line.h) || 0);
  const lx = Number(line.x) || 0;
  const ly = Number(line.y) || 0;

  const weights = tokens.map(tokenWeight);
  const space = charWeight(' ');
  const total = weights.reduce((a, b) => a + b, 0) + space * (tokens.length - 1);
  const scale = total > 0 ? lw / total : lw / tokens.length;

  const words = [];
  let cursor = lx;
  for (let i = 0; i < tokens.length; i++) {
    if (i > 0) cursor += space * scale;
    const w = Math.max(1, weights[i] * scale);
    words.push({
      text: tokens[i],
      x: Math.round(cursor),
      y: Math.round(ly),
      w: Math.max(1, Math.round(w)),
      h: Math.max(1, Math.round(lh))
    });
    cursor += w;
  }
  return words;
}

/** Flatten native OCR `lines` into `words`. */
function linesToWords(lines) {
  const out = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    for (const word of splitLine(line)) out.push(word);
  }
  return out;
}

/* A tiny brand-aware fix for the classic sans-serif I/l collision. In Segoe UI
   the capital I and lowercase l are nearly the same stem, so the recogniser
   often returns "DeepAl" / "Deepal" / "Deep4l" / "DeepaAl" for "DeepAI". */
const BRAND_AI = /^(deep|open)[a4A]{0,2}[l1i]$/i;

function singleTokenFix(token) {
  const text = String(token == null ? '' : token);
  const brand = BRAND_AI.exec(text);
  if (brand) {
    const prefix = brand[1][0].toUpperCase() + brand[1].slice(1).toLowerCase();
    return prefix + 'AI';
  }
  /* A stray capital A before a final lowercase l is not ordinary English
     orthography: "DeepAl", "DeepaAl", "NepAl" -> ...AI. */
  const m = /^([A-Z][a-z]{2,})a?Al$/.exec(text);
  if (m) return m[1] + 'AI';
  return text;
}

/* Words whose only difference is an ambiguous trailing a+l / a+i / a+1 can be
   compared as the same token; a repeated word in the same region is then
   resolved by majority, so inconsistent readings of the same UI label collapse
   to the best spelling instead of alternating. */
function ambiguityKey(token) {
  const m = /^(.+?)a+[l1i]$/i.exec(String(token || ''));
  if (!m) return null;
  const key = m[1].toLowerCase();
  return key.length >= 3 ? key : null;
}

/**
 * Correct systematic OCR confusions in a word list. Boxes are preserved; the
 * input array is not mutated. Repeated ambiguous tokens are unified by majority
 * (ties favour the ordinary lowercase-l spelling, never inventing "AI").
 */
function fixWords(words) {
  const list = (Array.isArray(words) ? words : [])
    .filter(w => w && w.text != null)
    .map(w => ({
      text: singleTokenFix(String(w.text)),
      x: w.x,
      y: w.y,
      w: w.w,
      h: w.h
    }));

  const groups = new Map();
  for (const word of list) {
    const key = ambiguityKey(word.text);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(word);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const counts = new Map();
    for (const word of group) counts.set(word.text, (counts.get(word.text) || 0) + 1);
    if (counts.size < 2) continue;
    let best = '';
    let bestCount = -1;
    let bestLowerL = false;
    for (const [text, count] of counts) {
      const lowerL = /[a-z]l$/.test(text);
      if (count > bestCount || (count === bestCount && lowerL && !bestLowerL)) {
        best = text;
        bestCount = count;
        bestLowerL = lowerL;
      }
    }
    if (!best) continue;
    for (const word of group) word.text = best;
  }
  return list;
}

module.exports = {
  charWeight,
  splitLine,
  linesToWords,
  fixWords
};
