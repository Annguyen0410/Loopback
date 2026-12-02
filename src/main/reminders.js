'use strict';

/**
 * Local reminders ("nhắc việc") — the logic behind `/remind 15m mua cà phê`.
 *
 * The timer lives in the MAIN process next to `reminders.json` in userData,
 * because a reminder must fire while every window is closed (the tray keeps the
 * app alive) and must survive a restart. The renderer only parses the slash
 * command and shows confirmations. The pure helpers are exported so
 * tests/reminders.test.js proves the parsing and planning rules without
 * Electron.
 */

const fs = require('node:fs');
const atomic = require('./atomic-write.js');

/** Older than this and the list is trimmed from the front (fired ones first). */
const MAX_REMINDERS = 200;

/** setTimeout's range is ~24.8 days; longer waits re-plan when the near ones fire. */
const TIMER_CAP_MS = 2 ** 31 - 2;

/**
 * "45s" | "15m" | "2h" | "1d" | "HH:MM" (today, or tomorrow once it is past).
 * Returns the due time in epoch ms, or null when the spec means nothing.
 */
function parseDue(spec, now = Date.now()) {
  const s = String(spec || '').trim().toLowerCase();
  if (!s) return null;
  const rel = s.match(/^(\d+)\s*(s|m|h|d)$/);
  if (rel) {
    const n = Number(rel[1]);
    if (!Number.isFinite(n) || n <= 0) return null;
    const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[rel[2]];
    return now + n * mult;
  }
  const clock = s.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    const hh = Number(clock[1]), mm = Number(clock[2]);
    if (hh > 23 || mm > 59) return null;
    const d = new Date(now);
    d.setHours(hh, mm, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return null;
}

function valid(r) {
  return r && typeof r === 'object' && typeof r.id === 'string' && r.id && Number.isFinite(r.dueAt);
}

/** Unfired, future reminders that still need a timer, nearest first. */
function planable(reminders, now = Date.now(), horizon = TIMER_CAP_MS) {
  return (Array.isArray(reminders) ? reminders : [])
    .filter(r => valid(r) && !r.firedAt && r.dueAt > now && r.dueAt - now < horizon)
    .sort((a, b) => a.dueAt - b.dueAt);
}

/** Records whose time has come and that have not fired yet. */
function dueNow(reminders, now = Date.now()) {
  return (Array.isArray(reminders) ? reminders : [])
    .filter(r => valid(r) && !r.firedAt && r.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

/** A missing or broken file reads as an empty list — never throws, never invents. */
function loadReminders(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.reminders) ? raw.reminders : []);
    return list.filter(valid).slice(-MAX_REMINDERS);
  } catch {
    return [];
  }
}

function saveReminders(file, reminders) {
  try {
    atomic.writeFileAtomicSync(file, JSON.stringify({ reminders: (reminders || []).filter(valid).slice(-MAX_REMINDERS) }));
    return true;
  } catch {
    return false; // a lost write is retried by the next add/fire
  }
}

module.exports = { parseDue, planable, dueNow, loadReminders, saveReminders, MAX_REMINDERS, TIMER_CAP_MS };
