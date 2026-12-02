'use strict';

/**
 * Reminder parsing and planning rules (src/main/reminders.js) — pure Node.
 * Run: npm test
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseDue, planable, dueNow, loadReminders, saveReminders, TIMER_CAP_MS } = require('../src/main/reminders.js');

const NOW = new Date('2026-12-01T14:30:00').getTime();

test('relative specs resolve against now', () => {
  assert.equal(parseDue('45s', NOW), NOW + 45_000);
  assert.equal(parseDue('15m', NOW), NOW + 15 * 60_000);
  assert.equal(parseDue('2h', NOW), NOW + 2 * 3_600_000);
  assert.equal(parseDue('1d', NOW), NOW + 86_400_000);
  assert.equal(parseDue('15 M', NOW), NOW + 15 * 60_000);
});

test('HH:MM lands today when still ahead, tomorrow when already past', () => {
  assert.equal(parseDue('15:00', NOW), new Date('2026-12-01T15:00:00').getTime());
  const rolled = parseDue('09:00', NOW);
  assert.equal(rolled, new Date('2026-12-02T09:00:00').getTime());
  assert.ok(rolled > NOW);
});

test('nonsense specs return null instead of guessing', () => {
  for (const spec of ['', '  ', 'soon', '0m', '-5m', '25:00', '12:70', 'm', '15x', 'tomorrow']) {
    assert.equal(parseDue(spec, NOW), null, spec);
  }
});

test('planable lists only unfired future reminders, nearest first, within the timer horizon', () => {
  const list = [
    { id: 'fired', dueAt: NOW + 1000, firedAt: NOW - 5 },
    { id: 'past', dueAt: NOW - 1000 },
    { id: 'far', dueAt: NOW + TIMER_CAP_MS + 10_000 },
    { id: 'late', dueAt: NOW + 5000 },
    { id: 'soon', dueAt: NOW + 1000 },
    { id: 'broken' }
  ];
  assert.deepEqual(planable(list, NOW).map(r => r.id), ['soon', 'late']);
});

test('dueNow returns what is overdue and skips what already fired', () => {
  const list = [
    { id: 'a', dueAt: NOW - 2000 },
    { id: 'b', dueAt: NOW - 1000 },
    { id: 'c', dueAt: NOW + 1000 },
    { id: 'd', dueAt: NOW - 3000, firedAt: NOW - 2999 }
  ];
  assert.deepEqual(dueNow(list, NOW).map(r => r.id), ['a', 'b']);
});

test('round-trips through the file, trimming to the newest records', () => {
  const file = path.join(os.tmpdir(), 'loopback-reminders-test-' + process.pid + '.json');
  const list = [];
  for (let i = 0; i < 250; i++) list.push({ id: 'r' + i, text: 'n' + i, dueAt: NOW + i, firedAt: null });
  assert.equal(saveReminders(file, list), true);
  const back = loadReminders(file);
  assert.equal(back.length, 200);
  assert.equal(back[back.length - 1].id, 'r249');
  fs.unlinkSync(file);
});

test('a missing or broken file reads as an empty list', () => {
  assert.deepEqual(loadReminders(path.join(os.tmpdir(), 'definitely-missing-' + process.pid + '.json')), []);
  const bad = path.join(os.tmpdir(), 'loopback-reminders-bad-' + process.pid + '.json');
  fs.writeFileSync(bad, '{not json');
  assert.deepEqual(loadReminders(bad), []);
  fs.unlinkSync(bad);
});

test('records without an id or due time never reach the file', () => {
  const file = path.join(os.tmpdir(), 'loopback-reminders-valid-' + process.pid + '.json');
  saveReminders(file, [{ id: 'ok', dueAt: NOW }, { dueAt: NOW }, { id: 'x' }, null]);
  const back = loadReminders(file);
  assert.equal(back.length, 1);
  assert.equal(back[0].id, 'ok');
  fs.unlinkSync(file);
});
