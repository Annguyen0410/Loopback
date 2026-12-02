import test from "node:test";
import assert from "node:assert/strict";
import { extractOval, ovalLabel, DEFAULT_THRESHOLD } from "../src/monitor/aurora-model.mjs";

/** Synthetic OVATION band: lng 0..9 have intensity above threshold at lat 60..65 (north). */
function band(lngs, lo, hi, intensity = 20, hemisphere = 1) {
  const out = [];
  for (const lng of lngs) {
    for (let lat = lo; lat <= hi; lat++) out.push([lng, lat * hemisphere, intensity]);
    out.push([lng, (lo - 5) * hemisphere, 0]); // below-threshold noise
  }
  return out;
}

test('a full band becomes one closed ring: equatorward out, poleward back', () => {
  const { north, south } = extractOval(band([0, 1, 2], 60, 65));
  assert.equal(south.length, 0);
  assert.equal(north.length, 1);
  const ring = north[0];
  // 3 longitudes × 2 edges = 6 points
  assert.equal(ring.length, 6);
  assert.deepEqual(ring[0], [60, 0]);
  assert.deepEqual(ring[2], [60, 2]);
  assert.deepEqual(ring[3], [65, 2]); // poleward edge, walked backwards
  assert.deepEqual(ring[5], [65, 0]);
});

test('a longitude gap splits the oval into two rings, never one long line', () => {
  const grid = [...band([0, 1], 60, 65), ...band([10, 11], 60, 65)];
  const { north } = extractOval(grid);
  assert.equal(north.length, 2);
});

test('southern-hemisphere bands land in south', () => {
  const { south, north } = extractOval(band([5, 6], 60, 65, 20, -1));
  assert.equal(north.length, 0);
  assert.equal(south.length, 1);
  assert.deepEqual(south[0][0], [-60, 5]);
});

test('intensity at or below the threshold is ignored', () => {
  assert.equal(extractOval(band([0, 1], 60, 65, DEFAULT_THRESHOLD)).north.length, 0);
  assert.equal(extractOval(band([0, 1], 60, 65, DEFAULT_THRESHOLD + 1)).north.length, 1);
});

test('broken input degrades to empty, never throws', () => {
  assert.deepEqual(extractOval(null), { north: [], south: [] });
  assert.deepEqual(extractOval([]), { north: [], south: [] });
  assert.deepEqual(extractOval([[1, 2], "x"]), { north: [], south: [] });
});

test('ovalLabel states which pole is active and how fresh the observation is', () => {
  const oval = extractOval(band([0, 1], 60, 65));
  assert.equal(ovalLabel(oval, ""), "Aurora oval: north");
  assert.equal(ovalLabel(oval, "2026-12-01 18:00"), "Aurora oval: north · observed 2026-12-01 18:00 UTC");
  assert.equal(ovalLabel({ north: [], south: [] }), "Aurora oval: none above threshold");
});
