'use strict';

/**
 * OCR word selection for text selection mode: which words a double-click or a
 * drag picks, how the copied text is laid out, and where the OCR region goes.
 *
 * Run: npm test
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const sel = require('../src/main/textsel-select.js');

const word = (text, x, y, w, h) => ({ text, x, y, w, h });
const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 };

const line1 = [
  word('Hello', 100, 100, 60, 20),
  word('brave', 170, 101, 60, 20),
  word('world', 240, 100, 60, 20)
];
const line2 = [
  word('second', 100, 140, 80, 20),
  word('line', 190, 141, 50, 20)
];

test('pickWord returns the word whose box contains the point', () => {
  assert.equal(sel.pickWord(line1, 200, 110).text, 'brave');
});

test('pickWord falls back to the nearest word within tolerance', () => {
  // 6px right of "world", just outside its box
  assert.equal(sel.pickWord(line1, 306, 110).text, 'world');
});

test('pickWord returns null when nothing is near the click', () => {
  assert.equal(sel.pickWord(line1, 900, 900), null);
});

test('pickWord ignores entries without text and tolerates bad input', () => {
  assert.equal(sel.pickWord([word('', 0, 0, 10, 10), null], 5, 5), null);
  assert.equal(sel.pickWord(null, 5, 5), null);
});

test('pickInRect selects words whose centres fall in the dragged rectangle', () => {
  const picked = sel.pickInRect(line1.concat(line2), { x: 160, y: 95, width: 200, height: 30 }, 0, 0);
  assert.deepEqual(picked.map(w => w.text).sort(), ['brave', 'world']);
});

test('pickInRect pads the rectangle so a drag through a line middle still gets it', () => {
  const picked = sel.pickInRect(line2, { x: 90, y: 150, width: 200, height: 2 }, 10, 12);
  assert.deepEqual(picked.map(w => w.text), ['second', 'line']);
});

test('pickInRect returns words in reading order', () => {
  const picked = sel.pickInRect([line2[1], line1[0], line2[0]], { x: 0, y: 0, width: 1000, height: 1000 }, 0, 0);
  assert.deepEqual(picked.map(w => w.text), ['Hello', 'second', 'line']);
});

test('composeText joins one line with spaces and breaks lines between rows', () => {
  assert.equal(sel.composeText(line1.concat(line2)), 'Hello brave world\nsecond line');
});

test('composeText orders scrambled words by position', () => {
  assert.equal(sel.composeText([line1[2], line1[0], line1[1]]), 'Hello brave world');
});

test('composeText returns an empty string for no words', () => {
  assert.equal(sel.composeText([]), '');
  assert.equal(sel.composeText(null), '');
});

test('unionRect covers all rectangles and is null for an empty list', () => {
  assert.deepEqual(
    sel.unionRect([{ x: 10, y: 10, width: 5, height: 5 }, { x: 0, y: 20, width: 4, height: 4 }]),
    { x: 0, y: 10, width: 15, height: 14 }
  );
  assert.equal(sel.unionRect([]), null);
});

test('clampToScreen keeps a rectangle on the display', () => {
  const r = sel.clampToScreen({ x: -50, y: 1060, width: 200, height: 100 }, SCREEN);
  assert.equal(r.x, 0);
  assert.equal(r.y, 980);
  assert.equal(r.width, 200);
  assert.equal(r.height, 100);
});

test('bandAround centres a strip on the click and stays on screen', () => {
  const r = sel.bandAround(960, 540, SCREEN, 560, 60);
  assert.deepEqual(r, { x: 400, y: 480, width: 1120, height: 120 });

  const edge = sel.bandAround(10, 10, SCREEN, 560, 60);
  assert.equal(edge.x, 0);
  assert.equal(edge.y, 0);
});

test('regionForSpan pads the dragged rectangle by whole-line margins, clamped', () => {
  const r = sel.regionForSpan({ x: 100, y: 200, width: 300, height: 40 }, SCREEN, 14, 18);
  assert.deepEqual(r, { x: 86, y: 182, width: 328, height: 76 });

  const clipped = sel.regionForSpan({ x: 0, y: 0, width: 50, height: 10 }, SCREEN);
  assert.equal(clipped.x, 0);
  assert.equal(clipped.y, 0);
});

test('isJunkToken flags only short symbol tokens, never real words', () => {
  assert.equal(sel.isJunkToken('&'), true);
  assert.equal(sel.isJunkToken('+'), true);
  assert.equal(sel.isJunkToken('-'), true);
  assert.equal(sel.isJunkToken('e.'), false, 'a letter makes it a real token');
  assert.equal(sel.isJunkToken('..'), true);
  assert.equal(sel.isJunkToken('---'), false, 'symbol runs of 3+ can be real content');
  assert.equal(sel.isJunkToken('***'), false);
  assert.equal(sel.isJunkToken('a'), false, 'single letters can be real words');
  assert.equal(sel.isJunkToken('10'), false);
  assert.equal(sel.isJunkToken('request'), false);
  assert.equal(sel.isJunkToken('K3.1'), false);
  assert.equal(sel.isJunkToken(''), true);
  assert.equal(sel.isJunkToken(null), true);
});

test('dropJunk removes hallucinated symbol tokens and keeps everything else', () => {
  const words = [
    { text: 'Claude', x: 0, y: 0, w: 40, h: 12 },
    { text: '&', x: 50, y: 0, w: 6, h: 12 },
    { text: 'Haiku', x: 60, y: 0, w: 30, h: 12 },
    { text: '5.5', x: 95, y: 0, w: 18, h: 12 },
    { text: '+', x: 120, y: 0, w: 6, h: 12 },
    { text: 'a', x: 130, y: 0, w: 6, h: 12 }
  ];
  assert.deepEqual(sel.dropJunk(words).map(w => w.text), ['Claude', 'Haiku', '5.5', 'a']);
  assert.deepEqual(sel.dropJunk([]), []);
  assert.deepEqual(sel.dropJunk(null), []);
  assert.deepEqual(sel.dropJunk([{ text: '---' }]).map(w => w.text), ['---']);
});
