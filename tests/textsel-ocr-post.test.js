'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const post = require('../src/main/textsel-ocr-post.js');

test('splitLine turns a recognised line into proportional word boxes', () => {
  const line = { text: 'GLM 5.4', x: 13, y: 14, w: 54, h: 17 };
  const words = post.splitLine(line);
  assert.deepEqual(words.map(w => w.text), ['GLM', '5.4']);
  for (const word of words) {
    assert.equal(word.y, 14);
    assert.equal(word.h, 17);
    assert.ok(word.x >= 13 && word.x + word.w <= 13 + 54 + 1);
  }
  assert.ok(words[0].x <= words[1].x);
  assert.ok(words[0].x + words[0].w <= words[1].x);
  assert.equal(words[words.length - 1].x + words[words.length - 1].w, 67);
});

test('splitLine keeps punctuation and symbols together with their token', () => {
  const line = { text: 'Qwen 3.8 Max(Preview) ~15 Theos/request', x: 10, y: 20, w: 240, h: 18 };
  const words = post.splitLine(line);
  assert.deepEqual(words.map(w => w.text),
    ['Qwen', '3.8', 'Max(Preview)', '~15', 'Theos/request']);
  const last = words[words.length - 1];
  assert.equal(last.x + last.w, 250);
  for (let i = 1; i < words.length; i++) {
    assert.ok(words[i].x >= words[i - 1].x + words[i - 1].w);
  }
});

test('splitLine ignores blank lines and collapses whitespace', () => {
  assert.deepEqual(post.splitLine({ text: '   ', x: 0, y: 0, w: 10, h: 10 }), []);
  assert.deepEqual(post.splitLine(null), []);
  assert.deepEqual(
    post.splitLine({ text: '  a   b  ', x: 0, y: 0, w: 20, h: 10 }).map(w => w.text),
    ['a', 'b']
  );
});

test('linesToWords flattens multiple lines in order', () => {
  const words = post.linesToWords([
    { text: 'GLM 5.4', x: 0, y: 0, w: 60, h: 16 },
    { text: 'DeepAI', x: 0, y: 20, w: 45, h: 14 }
  ]);
  assert.deepEqual(words.map(w => w.text), ['GLM', '5.4', 'DeepAI']);
  assert.deepEqual(words.map(w => w.y), [0, 0, 20]);
});

test('fixWords repairs the sans-serif I/l collision in DeepAI/OpenAI', () => {
  const inputs = ['DeepAl', 'Deepal', 'DeepaAl', 'Deep4l', 'DeepAI', 'OpenAl', 'Openal', 'OpenAI'];
  const fixed = post.fixWords(inputs.map((text, i) => ({ text, x: i * 10, y: 0, w: 9, h: 12 })));
  assert.deepEqual(fixed.map(w => w.text),
    ['DeepAI', 'DeepAI', 'DeepAI', 'DeepAI', 'DeepAI', 'OpenAI', 'OpenAI', 'OpenAI']);
  assert.deepEqual(fixed.map(w => w.x), inputs.map((_, i) => i * 10));
});

test('fixWords unifies repeated ambiguous readings by majority', () => {
  const words = [
    { text: 'DeepAI', x: 0, y: 0, w: 40, h: 12 },
    { text: 'DeepAl', x: 0, y: 20, w: 40, h: 12 },
    { text: 'DeepAI', x: 0, y: 40, w: 40, h: 12 }
  ];
  const fixed = post.fixWords(words);
  assert.deepEqual(fixed.map(w => w.text), ['DeepAI', 'DeepAI', 'DeepAI']);
});

test('fixWords does not corrupt ordinary words ending in -al', () => {
  const words = [
    { text: 'Nepal', x: 0, y: 0, w: 40, h: 12 },
    { text: 'final', x: 50, y: 0, w: 30, h: 12 },
    { text: 'normal', x: 100, y: 0, w: 45, h: 12 },
    { text: 'email', x: 150, y: 0, w: 35, h: 12 }
  ];
  const fixed = post.fixWords(words);
  assert.deepEqual(fixed.map(w => w.text), ['Nepal', 'final', 'normal', 'email']);
});

test('fixWords does not mutate its input', () => {
  const input = [{ text: 'DeepAl', x: 1, y: 2, w: 3, h: 4 }];
  const fixed = post.fixWords(input);
  assert.equal(input[0].text, 'DeepAl');
  assert.equal(fixed[0].text, 'DeepAI');
  assert.notEqual(fixed[0], input[0]);
});
