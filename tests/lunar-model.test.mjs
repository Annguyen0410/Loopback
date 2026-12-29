import { test } from "node:test";
import assert from "node:assert/strict";

import {
  solarToLunar,
  canChiYear,
  moonPhase,
  phaseName,
  phaseGlyph
} from "../src/monitor/lunar-model.mjs";

/* Public fixed facts: Tết is 1/1 âm, Rằm tháng Tám is 15/8 âm. */
const TET = [
  [[22, 1, 2023], [1, 1, 2023]],
  [[10, 2, 2024], [1, 1, 2024]],
  [[29, 1, 2025], [1, 1, 2025]],
  [[17, 2, 2026], [1, 1, 2026]]
];

test("Tết lands on 1/1 âm for four years", () => {
  for (const [[sd, sm, sy], expected] of TET) {
    const l = solarToLunar(sd, sm, sy);
    assert.deepEqual([l.day, l.month, l.year], expected, `${sd}/${sm}/${sy}`);
  }
});

test("the day before Tết 2025 is 29/12/Giáp Thìn", () => {
  const l = solarToLunar(28, 1, 2025);
  assert.deepEqual([l.day, l.month, l.year], [29, 12, 2024]);
});

test("Rằm tháng Tám is 15/8 âm (Mid-Autumn)", () => {
  const a = solarToLunar(17, 9, 2024); // Mid-Autumn 2024
  assert.deepEqual([a.day, a.month, a.year], [15, 8, 2024]);
  const b = solarToLunar(6, 10, 2025); // Mid-Autumn 2025
  assert.deepEqual([b.day, b.month, b.year], [15, 8, 2025]);
});

test("lunar years follow the 60-year element/zodiac cycle", () => {
  assert.equal(canChiYear(2023), "Water Rabbit");
  assert.equal(canChiYear(2024), "Wood Dragon");
  assert.equal(canChiYear(2025), "Wood Snake");
  assert.equal(canChiYear(2026), "Fire Horse");
});

test("2023 had a leap month 2 (tháng nhuận 2)", () => {
  const seen = new Set();
  for (let month = 1; month <= 12; month++) {
    for (let day = 1; day <= 28; day++) {
      const l = solarToLunar(day, month, 2023);
      if (l.leap) seen.add(l.month);
    }
  }
  assert.ok(seen.size >= 1, "a leap month must appear in 2023");
  assert.deepEqual([...seen], [2]);
});

test("moon phase: full moon at Mid-Autumn, new moon at Tết", () => {
  const full = moonPhase(new Date("2024-09-17T14:00:00Z")); // 21:00 VN, Rằm night
  assert.ok(full.illum > 0.97, "illum " + full.illum);
  // A mean-lunation theory knows the bright night, not the exact hour: the
  // label may say "waxing gibbous" a few hours before the true full moment.
  assert.ok(["Waxing gibbous", "Full moon"].includes(full.name), full.name);
  assert.equal(phaseName(0.5), "Full moon");

  const neu = moonPhase(new Date("2025-01-29T12:00:00Z"));
  assert.ok(neu.illum < 0.05, "illum " + neu.illum);
  assert.ok(["New moon", "Waxing crescent"].includes(neu.name), neu.name);

  const half = moonPhase(new Date("2024-09-24T14:00:00Z")); // first quarter window
  assert.ok(half.illum > 0.35 && half.illum < 0.65, "illum " + half.illum);
});

test("phase glyphs cover the full cycle", () => {
  assert.equal(phaseGlyph(0), "🌑");
  assert.equal(phaseGlyph(0.5), "🌕");
  assert.equal(phaseGlyph(0.99), "🌑");
  assert.equal(phaseGlyph(0.1), "🌒");
  assert.equal(phaseGlyph(0.9), "🌘");
});

test("moon age cycles 0..29.53 and next new moon is in the future", () => {
  const p = moonPhase(new Date("2025-06-15T00:00:00Z"));
  assert.ok(p.age >= 0 && p.age < 29.54, "age " + p.age);
  assert.ok(p.nextNewMoon.getTime() > new Date("2025-06-15T00:00:00Z").getTime());
  assert.ok(p.lastNewMoon.getTime() < new Date("2025-06-15T00:00:00Z").getTime());
});
