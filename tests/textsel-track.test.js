'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, locate, placeWords, intersect, trackRegion, copyChord, editDistance, sameWord, widenMargin } = require('../src/main/textsel-track.js');

const refs = [
  { text: 'Hello', x: 100, y: 200, w: 60, h: 20 },
  { text: 'brave', x: 170, y: 200, w: 50, h: 20 },
  { text: 'world', x: 100, y: 230, w: 55, h: 20 }
];

test('normalize ignores case and punctuation', () => {
  assert.equal(normalize('Hello,'), 'hello');
  assert.equal(normalize('  WORLD!! '), 'world');
  assert.equal(normalize(''), '');
  assert.equal(normalize(null), '');
  assert.equal(normalize('user@example.com'), 'userexamplecom');
  assert.equal(normalize('API_KEY'), 'apikey');
});

test('normalize keeps symbols for symbol-only tokens', () => {
  assert.equal(normalize('+'), '+');
  assert.equal(normalize('=>'), '=>');
  assert.equal(normalize('   '), '');
});

test('normalize folds Vietnamese diacritics so re-reads compare equal', () => {
  // Windows OCR flips accents between two reads of the same pixels; the fold
  // must make "trường" and "truong" the same word.
  assert.equal(normalize('Trường'), 'truong');
  assert.equal(normalize('Đà Nẵng'), 'danang');
  assert.equal(normalize('đã chọn!'), 'dachon');
  assert.equal(normalize('Truong'), normalize('Trường'));
});

test('editDistance and sameWord only forgive ONE misread on long words', () => {
  assert.equal(editDistance('hello', 'hel1o', 1), 1);
  assert.equal(editDistance('hello', 'hel1o', 0), 1);
  assert.equal(editDistance('hello', 'h3ll0', 1), 2, 'gives up past max');
  assert.equal(sameWord('hello', 'hel1o'), true);
  assert.equal(sameWord('settings', 'setting5'), true);
  assert.equal(sameWord('hello', 'h3ll0'), false);
  assert.equal(sameWord('the', 'tie'), false, 'short words must match exactly');
  assert.equal(sameWord('the', 'the'), true);
});

test('widenMargin doubles the band and clamps it to the display', () => {
  const limit = { x: 0, y: 0, width: 1920, height: 1080 };
  assert.equal(widenMargin(240, limit), 480);
  assert.equal(widenMargin(600, limit), 1080);
  assert.equal(widenMargin(1080, limit), 1080, 'clamped to the display');
  assert.equal(widenMargin(240, null), 480);
  assert.equal(widenMargin(0, limit), 2, 'never returns zero');
});

test('locate finds a pure scroll offset', () => {
  const found = refs.map(r => ({ ...r, y: r.y - 120 }));
  const off = locate(refs, found, { x: 0, y: 0 });
  assert.deepEqual(off, { x: 0, y: -120, matched: 3 });
});

test('locate tolerates OCR noise on some words', () => {
  const found = [
    { text: 'Hel1o', x: 100, y: 80, w: 60, h: 20 }, // one glyph flipped: fuzzy match
    { text: 'brave', x: 170, y: 80, w: 50, h: 20 },
    { text: 'world', x: 100, y: 110, w: 55, h: 20 }
  ];
  const off = locate(refs, found, { x: 0, y: 0 });
  assert.equal(off.y, -120);
  assert.equal(off.matched, 3, 'one-glyph misreads match too');
});

test('locate ignores words corrupted beyond one misread', () => {
  const found = [
    { text: 'H3ll0W0rld', x: 100, y: 80, w: 60, h: 20 }, // two flips + glued words
    { text: 'brave', x: 170, y: 80, w: 50, h: 20 },
    { text: 'world', x: 100, y: 110, w: 55, h: 20 }
  ];
  const off = locate(refs, found, { x: 0, y: 0 });
  assert.equal(off.y, -120);
  assert.equal(off.matched, 2, 'the heavily corrupted word must not match');
});

test('locate matches a reference token split into adjacent OCR words', () => {
  const ref = [
    { text: 'API_KEY=v2.5.1', x: 100, y: 200, w: 120, h: 20 },
    { text: 'Code', x: 230, y: 200, w: 40, h: 20 },
    { text: 'user@example.com', x: 100, y: 240, w: 140, h: 20 }
  ];
  const found = [
    { text: 'API', x: 100, y: 120, w: 30, h: 20 },
    { text: 'KEY=v2.5.1', x: 134, y: 120, w: 86, h: 20 },
    { text: 'Code', x: 230, y: 120, w: 40, h: 20 },
    { text: 'user@example.com', x: 100, y: 160, w: 140, h: 20 }
  ];
  const off = locate(ref, found, { x: 0, y: 0 });
  assert.deepEqual(off, { x: 0, y: -80, matched: 3 });
});

test('locate follows text containing digits and special characters', () => {
  const ref = [
    { text: '$19.99', x: 100, y: 200, w: 45, h: 20 },
    { text: '#42', x: 160, y: 200, w: 25, h: 20 },
    { text: '100%', x: 195, y: 200, w: 45, h: 20 }
  ];
  const found = ref.map(r => ({ ...r, x: r.x + 40, y: r.y - 90 }));
  const off = locate(ref, found, { x: 0, y: 0 });
  assert.deepEqual(off, { x: 40, y: -90, matched: 3 });
});

test('locate follows text that flips accents between reads', () => {
  const vi = [
    { text: 'Trường', x: 100, y: 200, w: 60, h: 20 },
    { text: 'Đại học', x: 170, y: 200, w: 70, h: 20 }
  ];
  const found = [
    { text: 'Truong', x: 100, y: 110, w: 60, h: 20 }, // en-US OCR drops the horn
    { text: 'Dai hoc', x: 170, y: 110, w: 70, h: 20 }
  ];
  const off = locate(vi, found, { x: 0, y: 0 });
  assert.deepEqual(off, { x: 0, y: -90, matched: 2 });
});

test('locate returns null when no reference word is visible', () => {
  const found = [{ text: 'other', x: 10, y: 10, w: 40, h: 20 }];
  assert.equal(locate(refs, found, { x: 0, y: 0 }), null);
  assert.equal(locate(refs, [], { x: 0, y: 0 }), null);
});

test('locate prefers the repeated-word copy nearest the last offset', () => {
  const single = [{ text: 'the', x: 300, y: 200, w: 30, h: 20 }];
  // The word "the" appears twice on the page: one copy near the original
  // place, one far away. The last known offset must pick the near one.
  const found = [
    { text: 'the', x: 300, y: 200, w: 30, h: 20 },
    { text: 'the', x: 300, y: 900, w: 30, h: 20 }
  ];
  const off = locate(single, found, { x: 0, y: 0 });
  assert.deepEqual(off, { x: 0, y: 0, matched: 1 });

  const found2 = [
    { text: 'the', x: 300, y: 260, w: 30, h: 20 },
    { text: 'the', x: 300, y: 960, w: 30, h: 20 }
  ];
  const off2 = locate(single, found2, { x: 0, y: 60 });
  assert.equal(off2.y, 60);
});

test('placeWords moves boxes by the offset', () => {
  const rects = placeWords(refs, { x: 0, y: -120 }, null);
  assert.deepEqual(rects[0], { x: 100, y: 80, width: 60, height: 20 });
  assert.equal(rects.length, 3);
});

test('placeWords drops boxes whose centre leaves the window bounds', () => {
  const bounds = { x: 0, y: 0, width: 400, height: 150 };
  // Centres: Hello/brave at y=210+off, world at y=240+off.
  // offset -120 → 90 and 120: all inside.
  let rects = placeWords(refs, { x: 0, y: -120 }, bounds);
  assert.equal(rects.length, 3);
  // offset -260 → -50 and -20: all above the window.
  rects = placeWords(refs, { x: 0, y: -260 }, bounds);
  assert.equal(rects.length, 0);
  // offset -80 → Hello/brave at 130 (in), world at 160 (out): only the top line.
  rects = placeWords(refs, { x: 0, y: -80 }, bounds);
  assert.deepEqual(rects.map(r => r.y), [120, 120]);
});

test('placeWords clamps degenerate sizes to 1px', () => {
  const rects = placeWords([{ text: 'x', x: 5, y: 5, w: 0, h: 0 }], { x: 0, y: 0 }, null);
  assert.equal(rects[0].width, 1);
  assert.equal(rects[0].height, 1);
});

test('intersect returns the overlap or null when rects only touch', () => {
  assert.deepEqual(intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 }),
    { x: 5, y: 5, width: 5, height: 5 });
  assert.equal(intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 5, height: 5 }), null);
  assert.equal(intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 20, width: 5, height: 5 }), null);
});

test('trackRegion widens the band vertically and clips to the limit', () => {
  const region = { x: 100, y: 500, width: 300, height: 40 };
  assert.deepEqual(trackRegion(region, { x: 0, y: 0, width: 1920, height: 1080 }, 100),
    { x: 100, y: 400, width: 300, height: 240 });
  // Window edge above the band: the band is cut at the window top.
  assert.deepEqual(trackRegion(region, { x: 0, y: 450, width: 1920, height: 600 }, 100),
    { x: 100, y: 450, width: 300, height: 190 });
  assert.equal(trackRegion(region, { x: 0, y: 0, width: 50, height: 50 }, 100), null);
});

test('trackRegion adds horizontal context around a narrow word when asked', () => {
  const region = { x: 100, y: 500, width: 30, height: 20 };
  assert.deepEqual(trackRegion(region, { x: 0, y: 0, width: 1920, height: 1080 }, 100, 32),
    { x: 68, y: 400, width: 94, height: 220 });
  // Context is clipped at the screen edge too.
  assert.deepEqual(trackRegion({ x: 10, y: 500, width: 30, height: 20 },
    { x: 0, y: 0, width: 1920, height: 1080 }, 100, 32),
    { x: 0, y: 400, width: 72, height: 220 });
});

test('copyChord fires once on the Ctrl+C rising edge only', () => {
  const up = { ctrl: false, c: false };
  const ctrl = { ctrl: true, c: false };
  const both = { ctrl: true, c: true };
  assert.equal(copyChord(ctrl, both), true);
  assert.equal(copyChord(both, both), false, 'holding the keys does not repeat');
  assert.equal(copyChord(up, { ctrl: false, c: true }), false, 'C alone is not a copy');
  assert.equal(copyChord(up, both), true, 'Ctrl already held when C goes down');
  assert.equal(copyChord(ctrl, { ctrl: false, c: true }), false, 'Ctrl released first');
});
