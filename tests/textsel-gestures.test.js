'use strict';

/**
 * Gesture state machine for text selection mode: double-click → word,
 * click + drag → span, a plain click → nothing.
 *
 * Run: npm test
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGestures, DRAG_PX, DOUBLE_MS, DOUBLE_PX } = require('../src/main/textsel-gestures.js');

test('a plain click selects nothing', () => {
  const g = createGestures();
  assert.equal(g.down(100, 100, 0), null);
  assert.equal(g.up(100, 100, 50), null);
});

test('two clicks close in time and space make a word gesture at the second point', () => {
  const g = createGestures();
  g.down(100, 100, 0); g.up(100, 100, 40);
  g.down(102, 101, 200);
  const action = g.up(102, 101, 240);
  assert.deepEqual(action, { type: 'word', x: 102, y: 101 });
});

test('a second click after DOUBLE_MS is not a double-click', () => {
  const g = createGestures();
  g.down(100, 100, 0); g.up(100, 100, 40);
  g.down(100, 100, DOUBLE_MS + 100);
  assert.equal(g.up(100, 100, DOUBLE_MS + 140), null);
});

test('a second click farther than DOUBLE_PX is not a double-click', () => {
  const g = createGestures();
  g.down(100, 100, 0); g.up(100, 100, 40);
  g.down(100 + DOUBLE_PX + 5, 100, 150);
  assert.equal(g.up(100 + DOUBLE_PX + 5, 100, 180), null);
});

test('after a word gesture the next click starts over (no triple-click word)', () => {
  const g = createGestures();
  g.down(50, 50, 0); g.up(50, 50, 30);
  g.down(50, 50, 100);
  assert.equal(g.up(50, 50, 130).type, 'word');
  g.down(50, 50, 200);
  assert.equal(g.up(50, 50, 230), null);
});

test('movement below DRAG_PX stays a click, not a drag', () => {
  const g = createGestures();
  g.down(10, 10, 0);
  assert.equal(g.move(10 + DRAG_PX - 1, 10, 20), null);
  assert.equal(g.up(10 + DRAG_PX - 1, 10, 40), null);
});

test('click + drag yields a span rectangle covering every visited point', () => {
  const g = createGestures();
  g.down(100, 200, 0);
  g.move(120, 210, 10);
  g.move(180, 190, 20);
  g.move(150, 260, 30);
  const action = g.up(150, 260, 40);
  assert.equal(action.type, 'span');
  assert.deepEqual(action.rect, { x: 100, y: 190, width: 80, height: 70 });
});

test('a drag that ends back on the start point still selects the swept area', () => {
  const g = createGestures();
  g.down(300, 300, 0);
  g.move(360, 300, 10);
  g.move(300, 300, 20);
  const action = g.up(300, 300, 30);
  assert.equal(action.type, 'span');
  assert.equal(action.rect.width, 60);
});

test('a drag does not count toward a double-click', () => {
  const g = createGestures();
  g.down(100, 100, 0);
  g.move(140, 100, 10);
  g.up(140, 100, 40);
  g.down(140, 100, 120);
  assert.equal(g.up(140, 100, 150), null);
});

test('reset() forgets a pending press and a pending click', () => {
  const g = createGestures();
  g.down(100, 100, 0); g.up(100, 100, 40);
  g.reset();
  g.down(100, 100, 100);
  assert.equal(g.up(100, 100, 130), null);

  g.down(100, 100, 200);
  g.move(160, 100, 210);
  g.reset();
  assert.equal(g.up(160, 100, 240), null);
});

test('custom thresholds are honoured', () => {
  const g = createGestures({ dragPx: 2, doubleMs: 100, doublePx: 2 });
  g.down(10, 10, 0);
  assert.equal(g.move(13, 10), null); // drag starts, no action yet
  assert.equal(g.up(13, 10, 20).type, 'span');

  const h = createGestures({ doubleMs: 100 });
  h.down(10, 10, 0); h.up(10, 10, 10);
  h.down(10, 10, 150);
  assert.equal(h.up(10, 10, 160), null);
});
