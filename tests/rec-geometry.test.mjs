import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FULL_REGION,
  normalizeRegion,
  isFullRegion,
  planRecordingFrame
} from '../src/shared/rec-geometry.mjs';

test('normalizeRegion defaults to full screen for missing or empty input', () => {
  assert.deepEqual(normalizeRegion(null), { ...FULL_REGION });
  assert.deepEqual(normalizeRegion(undefined), { ...FULL_REGION });
  assert.deepEqual(normalizeRegion({}), { ...FULL_REGION });
  assert.deepEqual(normalizeRegion({ x: 0.2, y: 0.2, w: 0, h: 0 }), { ...FULL_REGION });
});

test('normalizeRegion clamps to 0..1 and keeps the rectangle inside the display', () => {
  assert.deepEqual(normalizeRegion({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }), { x: 0.25, y: 0.5, w: 0.5, h: 0.25 });
  assert.deepEqual(normalizeRegion({ x: -1, y: -2, w: 0.5, h: 0.5 }), { x: 0, y: 0, w: 0.5, h: 0.5 });
  const edge = normalizeRegion({ x: 0.8, y: 0.8, w: 0.9, h: 0.9 });
  assert.equal(edge.x, 0.8);
  assert.equal(edge.y, 0.8);
  assert.ok(Math.abs(edge.w - 0.2) < 1e-9 && Math.abs(edge.h - 0.2) < 1e-9, edge);
  assert.equal(edge.x + edge.w <= 1, true);
  assert.deepEqual(normalizeRegion({ x: 'junk', y: NaN, w: 0.5, h: 0.5 }), { x: 0, y: 0, w: 0.5, h: 0.5 });
});

test('isFullRegion is true only for an essentially complete display area', () => {
  assert.equal(isFullRegion(FULL_REGION), true);
  assert.equal(isFullRegion({ x: 0, y: 0, w: 0.999, h: 0.999 }), true);
  assert.equal(isFullRegion({ x: 0.01, y: 0, w: 0.99, h: 1 }), false);
  assert.equal(isFullRegion({ x: 0, y: 0.01, w: 1, h: 0.99 }), false);
  assert.equal(isFullRegion({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }), false);
});

test('planRecordingFrame keeps the old full-screen frame sizes at each preset', () => {
  const hd = planRecordingFrame({ videoW: 1920, videoH: 1080, region: FULL_REGION, maxHeight: 720 });
  assert.deepEqual(hd, { sx: 0, sy: 0, sw: 1920, sh: 1080, width: 1280, height: 720, cropped: false });
  const sd = planRecordingFrame({ videoW: 1280, videoH: 720, region: FULL_REGION, maxHeight: 480 });
  assert.deepEqual(sd, { sx: 0, sy: 0, sw: 1280, sh: 720, width: 854, height: 480, cropped: false });
  const fhd = planRecordingFrame({ videoW: 1280, videoH: 720, region: FULL_REGION, maxHeight: 1080 });
  assert.equal(fhd.height, 720, 'never upscales past the source');
  assert.equal(fhd.cropped, false);
});

test('planRecordingFrame crops the chosen region before scaling', () => {
  const mid = planRecordingFrame({
    videoW: 1280, videoH: 720,
    region: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
    maxHeight: 1080
  });
  assert.deepEqual(mid, { sx: 320, sy: 180, sw: 640, sh: 360, width: 640, height: 360, cropped: true });

  const scaled = planRecordingFrame({
    videoW: 1920, videoH: 1080,
    region: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    maxHeight: 270
  });
  assert.equal(scaled.sx, 960);
  assert.equal(scaled.sy, 540);
  assert.equal(scaled.sw, 960);
  assert.equal(scaled.sh, 540);
  assert.equal(scaled.height, 270);
  assert.equal(scaled.width, 480);
  assert.equal(scaled.cropped, true);
});

test('planRecordingFrame returns even dimensions and tolerates junk input', () => {
  const odd = planRecordingFrame({ videoW: 1001, videoH: 753, region: { x: 0, y: 0, w: 0.333, h: 0.333 }, maxHeight: 999 });
  assert.equal(odd.width % 2, 0);
  assert.equal(odd.height % 2, 0);
  assert.ok(odd.width >= 2 && odd.height >= 2);

  const junk = planRecordingFrame({});
  assert.deepEqual(junk, { sx: 0, sy: 0, sw: 1, sh: 1, width: 2, height: 2, cropped: false });
  const tiny = planRecordingFrame({ videoW: 1, videoH: 1, region: { x: 0, y: 0, w: 1, h: 1 }, maxHeight: 720 });
  assert.equal(tiny.width, 2);
  assert.equal(tiny.height, 2);
  assert.equal(tiny.cropped, false);
});
