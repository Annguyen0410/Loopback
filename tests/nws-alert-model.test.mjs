import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAlert, normalizeAlerts, alertsSummary, alertSev, alertIcon, alertPolygon, SEVERITY_RANK
} from "../src/monitor/nws-alert-model.mjs";

const feature = (over = {}) => ({
  id: 'https://api.weather.gov/alerts/urn:oid:1.2.3',
  geometry: {
    type: 'Polygon',
    coordinates: [[[-97.5, 35.2], [-97.1, 35.2], [-97.1, 35.5], [-97.5, 35.2]]]
  },
  properties: {
    id: 'https://api.weather.gov/alerts/urn:oid:1.2.3',
    event: 'Tornado Warning',
    severity: 'Extreme',
    urgency: 'Immediate',
    headline: 'Tornado Warning issued',
    areaDesc: 'Cleveland County, OK',
    onset: '2026-12-01T10:00:00-06:00',
    expires: '2026-12-01T10:30:00-06:00',
    '@id': 'https://api.weather.gov/alerts/urn:oid:1.2.3',
    ...over.properties
  },
  ...over
});

test('normalizeAlert maps the NWS fields onto one flat record', () => {
  const n = normalizeAlert(feature());
  assert.equal(n.event, 'Tornado Warning');
  assert.equal(n.sev, 'crit');
  assert.equal(n.severity, 'Extreme');
  assert.equal(n.icon, '🌪');
  assert.equal(n.area, 'Cleveland County, OK');
  assert.equal(n.id, 'https://api.weather.gov/alerts/urn:oid:1.2.3');
  assert.ok(n.url.startsWith('https://api.weather.gov/'));
});

test('a feature without an event name is dropped, never invented', () => {
  assert.equal(normalizeAlert(feature({ properties: { event: '' } })), null);
  assert.equal(normalizeAlert({}), null);
});

test('severity maps to the app scale with Extreme above Severe', () => {
  assert.equal(alertSev('Extreme'), 'crit');
  assert.equal(alertSev('Severe'), 'warn');
  assert.equal(alertSev('Moderate'), 'info');
  assert.equal(alertSev(undefined), 'info');
  assert.ok(SEVERITY_RANK.Extreme > SEVERITY_RANK.Severe);
});

test('GeoJSON [lng, lat] rings become Leaflet-ready [lat, lng]', () => {
  const ring = alertPolygon(feature().geometry);
  assert.deepEqual(ring[0], [35.2, -97.5]);
  assert.deepEqual(ring[1], [35.2, -97.1]);
  assert.equal(alertPolygon(null), null);
  assert.equal(alertPolygon({ type: 'Polygon', coordinates: [[[1, 2]]] }), null);
});

test('MultiPolygon alerts keep their first ring', () => {
  const ring = alertPolygon({ type: 'MultiPolygon', coordinates: [[[[10, 20], [11, 20], [11, 21], [10, 20]]]] });
  assert.deepEqual(ring[0], [20, 10]);
});

test('zone-based alerts without geometry stay coordinate-free', () => {
  const n = normalizeAlert(feature({ geometry: null }));
  assert.equal(n.lat, null);
  assert.equal(n.lng, null);
  assert.equal(n.polygon, null);
});

test('a polygon alert gets a centroid inside its box', () => {
  const n = normalizeAlert(feature());
  // four vertices including the closing point: (35.2+35.2+35.5+35.2)/4 = 35.275
  assert.ok(Math.abs(n.lat - 35.275) < 0.01);
  assert.ok(Math.abs(n.lng - (-97.3)) < 0.01);
});

test('normalizeAlerts sorts worst-first and respects the cap', () => {
  const payload = {
    features: [
      feature({ properties: { id: 'minor', event: 'Wind Advisory', severity: 'Moderate' } }),
      feature({ properties: { id: 'bad', event: 'Tornado Warning', severity: 'Extreme' } }),
      feature({ properties: { id: 'mid', event: 'Flood Warning', severity: 'Severe' } })
    ]
  };
  const out = normalizeAlerts(payload, { max: 2 });
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'bad');
  assert.equal(out[1].id, 'mid');
});

test('normalizeAlerts survives an empty or broken payload', () => {
  assert.deepEqual(normalizeAlerts(null), []);
  assert.deepEqual(normalizeAlerts({}), []);
  assert.deepEqual(normalizeAlerts({ features: 'nope' }), []);
});

test('alertsSummary counts each level and names the worst', () => {
  const items = normalizeAlerts({
    features: [
      feature({ properties: { id: 'a', event: 'Tornado Warning', severity: 'Extreme' } }),
      feature({ properties: { id: 'b', event: 'Flood Warning', severity: 'Severe' } }),
      feature({ properties: { id: 'c', event: 'Wind Advisory', severity: 'Moderate' } })
    ]
  });
  const s = alertsSummary(items);
  assert.equal(s.total, 3);
  assert.equal(s.crit, 1);
  assert.equal(s.warn, 1);
  assert.equal(s.info, 1);
  assert.equal(s.worst, 'crit');
  assert.equal(alertsSummary([]).worst, 'none');
});

test('every event name maps to a stable icon (no blank glyphs)', () => {
  for (const ev of ['Tornado Warning', 'Hurricane Warning', 'Tsunami Warning', 'Flash Flood Emergency',
    'Winter Storm Warning', 'Severe Thunderstorm Warning', 'High Wind Warning', 'Red Flag Warning',
    'Volcano Warning', 'Excessive Heat Warning', 'Dense Fog Advisory', 'Special Weather Statement']) {
    assert.ok(alertIcon(ev).length > 0, ev);
  }
});

test('tsunami products are always top severity and carry their own flag', () => {
  const feature = {
    type: 'Feature',
    properties: {
      id: 'urn:oid:tsunami', event: 'Tsunami Watch', severity: 'Minor',
      headline: 'Tsunami Watch for the US West Coast',
      areaDesc: 'Coastal areas of California and Oregon',
      onset: '2026-01-01T10:00:00Z', expires: '2026-01-01T14:00:00Z', '@id': 'https://api.weather.gov/alerts/x'
    },
    geometry: null
  };
  const a = normalizeAlert(feature);
  assert.equal(a.tsunami, true);
  assert.equal(a.sev, 'crit');          // "Minor" never downgrades a wave
  assert.match(a.event, /Tsunami/);

  const plain = normalizeAlert({ type: 'Feature', properties: { event: 'High Wind Warning', severity: 'Severe' } });
  assert.equal(plain.tsunami, false);
  assert.equal(plain.sev, 'warn');
});
