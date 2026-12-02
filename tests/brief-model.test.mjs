import { test } from "node:test";
import assert from "node:assert/strict";

import {
  wmoLabel,
  wmoIcon,
  aqiCategory,
  haversineKm,
  nearbyEvents,
  briefRows
} from "../src/monitor/brief-model.mjs";

test("WMO codes map to honest labels and icons", () => {
  assert.equal(wmoLabel(0), "Clear");
  assert.equal(wmoLabel(3), "Overcast");
  assert.equal(wmoLabel(45), "Fog");
  assert.equal(wmoLabel(63), "Rain");
  assert.equal(wmoLabel(75), "Snow");
  assert.equal(wmoLabel(95), "Thunderstorm");
  assert.equal(wmoLabel(42), "—");           // unknown code stays unknown
  assert.equal(wmoIcon(95), "⛈");
  assert.equal(wmoIcon(undefined), "🌍");
});

test("AQI categories follow the app's severity language", () => {
  assert.equal(aqiCategory(10).cls, "ok");
  assert.equal(aqiCategory(60).cls, "warn");
  assert.equal(aqiCategory(150).cls, "crit");
  assert.equal(aqiCategory(NaN).cls, "info");
});

test("haversine measures real distances", () => {
  const paris = haversineKm(48.8566, 2.3522, 51.5074, -0.1278); // Paris → London
  assert.ok(paris > 330 && paris < 350, paris);
  assert.equal(Math.round(haversineKm(0, 0, 0, 0)), 0);
});

test("nearby events scope to the radius and rank by severity, capped", () => {
  const events = [
    { id: "near-info", lat: 10.2, lng: 10.2, severity: "info" },
    { id: "near-crit", lat: 10.1, lng: 10.1, severity: "crit" },
    { id: "far-crit", lat: 40, lng: 40, severity: "crit" },
    { id: "no-coords", severity: "crit" }
  ];
  const near = nearbyEvents(events, 10, 10, { km: 250, max: 8 });
  assert.deepEqual(near.map(e => e.id), ["near-crit", "near-info"]);
  assert.ok(near[0].distanceKm < 30 && near[0].distanceKm >= 0);
});

test("brief rows omit missing values instead of inventing zeros", () => {
  const rows = briefRows(
    { current: { temperature_2m: 21.4, apparent_temperature: 20.2, weather_code: 0, wind_speed_10m: 12.6, relative_humidity_2m: 55 } },
    { current: { european_aqi: 63 } }
  );
  const text = rows.map(r => r.label + " " + r.value).join(" | ");
  assert.ok(text.includes("Clear"), text);
  assert.ok(text.includes("21°C"), text);
  assert.ok(text.includes("feels 20°C"), text);
  assert.ok(text.includes("13 km/h"), text);
  assert.ok(text.includes("EU AQI 63 · moderate"), text);
  assert.ok(!text.includes("Precipitation"), text); // 0 mm → no row

  const empty = briefRows({}, {});
  assert.equal(empty.length, 0);
});
