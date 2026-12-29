/**
 * Renderer helpers.
 *
 * Pure formatting lives in `../shared/text.mjs` so it can be tested by Node
 * without a DOM. This file keeps the two browser-specific helpers and
 * re-exports the shared names, so every existing `./utils.js` import keeps
 * working.
 */

import {
  avClass,
  bytes,
  fmtDate,
  fmtTime,
  fold,
  foldMap,
  plainText
} from "../shared/text.mjs";

export { avClass, bytes, fmtDate, fmtTime, fold, foldMap, plainText };

export function uid() {
  try { return crypto.randomUUID(); } catch { return Date.now() + "-" + Math.random(); }
}

export function esc(t) {
  /* Escapes quotes too, so the same helper is safe in attributes as well as in
     text. Entities decode back to the original character in both positions. */
  return String(t == null ? "" : t)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
