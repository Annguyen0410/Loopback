import { test } from "node:test";
import assert from "node:assert/strict";

import { CITIES } from "../src/monitor/city-data.mjs";

test("the city dataset is large, valid and deduplicated", () => {
  assert.ok(CITIES.length >= 150, "covers the world: " + CITIES.length);
  const seen = new Set();
  for (const c of CITIES) {
    assert.ok(c.name && c.country, c.name);
    assert.ok(Number.isFinite(c.lat) && c.lat >= -90 && c.lat <= 90, c.name);
    assert.ok(Number.isFinite(c.lng) && c.lng >= -180 && c.lng <= 180, c.name);
    assert.ok(Number.isFinite(c.pop) && c.pop > 0, c.name);
    const key = c.name + "|" + c.country;
    assert.ok(!seen.has(key), "duplicate " + key);
    seen.add(key);
  }
});

test("every continent is represented", () => {
  const has = (latMin, latMax, lngMin, lngMax) =>
    CITIES.some(c => c.lat >= latMin && c.lat <= latMax && c.lng >= lngMin && c.lng <= lngMax);
  assert.ok(has(20, 50, 100, 145), "East Asia");
  assert.ok(has(8, 28, 68, 92), "South Asia");
  assert.ok(has(-10, 42, -12, 45), "Europe/Africa band");
  assert.ok(has(-40, -10, 110, 180), "Oceania");
  assert.ok(has(25, 50, -125, -70), "North America");
  assert.ok(has(-35, 5, -80, -35), "South America");
});
