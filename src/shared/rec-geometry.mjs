/**
 * Pure recording-frame geometry shared by the recorder and the unit tests.
 *
 * The region chooser reports the selected area as fractions (0..1) of the
 * display, so it does not depend on DPI scaling or window clamp quirks. The
 * recorder maps those fractions onto the real getDisplayMedia video pixels,
 * crops there, and then scales the cropped picture down to the quality preset.
 */

export const FULL_REGION = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

const clamp01 = v => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Normalize a picked region to { x, y, w, h } inside 0..1. Null/empty = full. */
export function normalizeRegion(region) {
  if (!region || typeof region !== "object") return { ...FULL_REGION };
  const x = clamp01(Number(region.x));
  const y = clamp01(Number(region.y));
  const w = Math.min(1 - x, clamp01(Number(region.w)));
  const h = Math.min(1 - y, clamp01(Number(region.h)));
  if (w <= 0.001 || h <= 0.001) return { ...FULL_REGION };
  return { x, y, w, h };
}

/** True when the region covers essentially the whole display. */
export function isFullRegion(region) {
  const r = normalizeRegion(region);
  return r.x <= 0.002 && r.y <= 0.002 && r.w >= 0.996 && r.h >= 0.996;
}

/** Even dimension (codecs prefer multiples of two) with a sane floor. */
function even(v, min) {
  const n = Math.max(min, Math.round(Number(v) || 0));
  return n % 2 === 0 ? n : n + 1;
}

/**
 * Plan one recording frame.
 *
 * @param {object} input
 * @param {number} input.videoW  source screen stream width in pixels
 * @param {number} input.videoH  source screen stream height in pixels
 * @param {{x:number,y:number,w:number,h:number}} [input.region] normalized area
 * @param {number} input.maxHeight tallest output frame the preset allows
 * @returns {{sx:number,sy:number,sw:number,sh:number,width:number,height:number,cropped:boolean}}
 */
export function planRecordingFrame(input) {
  const srcW = Math.max(1, Math.round(Number(input && input.videoW) || 1));
  const srcH = Math.max(1, Math.round(Number(input && input.videoH) || 1));
  const region = normalizeRegion(input && input.region);
  const sx = Math.max(0, Math.min(srcW - 1, Math.round(region.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 1, Math.round(region.y * srcH)));
  const sw = Math.max(1, Math.min(srcW - sx, Math.round(region.w * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round(region.h * srcH)));
  const maxH = Math.max(2, Number(input && input.maxHeight) || 720);
  const scale = Math.min(1, maxH / Math.max(1, sh));
  const width = even(sw * scale, 2);
  const height = even(sh * scale, 2);
  return {
    sx, sy, sw, sh, width, height,
    cropped: sx !== 0 || sy !== 0 || sw !== srcW || sh !== srcH
  };
}
