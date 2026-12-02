import { test } from "node:test";
import assert from "node:assert/strict";

import {
  basinOf,
  stormCategory,
  normalizeNhc,
  normalizeGdacsTc
} from "../src/monitor/cyclone-model.mjs";

test("NHC storm ids map to basins", () => {
  assert.equal(basinOf("AL092024"), "Atlantic");
  assert.equal(basinOf("EP122024"), "East Pacific");
  assert.equal(basinOf("CP012024"), "Central Pacific");
  assert.equal(basinOf(""), "—");
});

test("Saffir–Simpson thresholds use knots exactly", () => {
  assert.equal(stormCategory(30, "TD").label, "Tropical depression");
  assert.equal(stormCategory(34, "TS").label, "Tropical storm");
  assert.equal(stormCategory(63, "TS").label, "Tropical storm");
  assert.equal(stormCategory(64, "HU").label, "Cat 1 hurricane");
  assert.equal(stormCategory(82, "HU").label, "Cat 1 hurricane");
  assert.equal(stormCategory(83, "HU").label, "Cat 2 hurricane");
  assert.equal(stormCategory(95, "HU").label, "Cat 2 hurricane");
  assert.equal(stormCategory(96, "HU").label, "Cat 3 hurricane (major)");
  assert.equal(stormCategory(112, "HU").label, "Cat 3 hurricane (major)");
  assert.equal(stormCategory(113, "HU").label, "Cat 4 hurricane");
  assert.equal(stormCategory(136, "HU").label, "Cat 4 hurricane");
  assert.equal(stormCategory(137, "HU").label, "Cat 5 hurricane");
  assert.equal(stormCategory(null, "EX").label, "Extratropical");
  assert.equal(stormCategory(50, "SD").label, "Subtropical storm");
});

test("normalizeNhc parses strings and numbers defensively", () => {
  const storms = normalizeNhc({
    storms: [
      { id: "AL092024", name: "HELENE", classification: "HU", intensity: "90", pressure: "955",
        latitude: "27.6", longitude: "-84.2", movementDir: "NNE", movementSpeed: "12" },
      { id: "AL102024", name: "TWELVE", classification: "TD", intensity: 30,
        latitude: 12.5, longitude: -45.0 },
      { id: "bad", name: "NOWHERE" } // no coordinates → dropped, never fabricated
    ]
  });
  assert.equal(storms.length, 2);
  assert.equal(storms[0].name, "HELENE");
  assert.equal(storms[0].basin, "Atlantic");
  assert.equal(storms[0].windKt, 90);
  assert.equal(storms[0].label, "Cat 2 hurricane");
  assert.equal(storms[0].movement, "NNE / 12");
  assert.equal(storms[1].label, "Tropical depression");
});

test("GDACS cyclone events normalize from the event store", () => {
  const storms = normalizeGdacsTc([
    { id: "1", title: "Tropical Cyclone KIRK-24", lat: 14.2, lng: -48.5, severity: "crit" },
    { id: "2", title: "Earthquake M 5.2", lat: 1, lng: 1, severity: "warn" },
    { id: "3", title: "Typhoon KRATHON-24", lat: 18, lng: 120, severity: "warn" }
  ]);
  assert.equal(storms.length, 2);
  assert.equal(storms[0].name, "KIRK-24");
  assert.equal(storms[0].cls, "crit");
  assert.equal(storms[1].source, "GDACS");
});
