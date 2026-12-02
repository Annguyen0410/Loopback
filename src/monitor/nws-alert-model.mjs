/**
 * NWS active-alert normalization — pure functions, no DOM and no fetch, so the
 * rules run under plain Node (`tests/nws-alert-model.test.mjs`).
 *
 * Source: api.weather.gov `/alerts/active` (US National Weather Service).
 * Keyless, free, CORS-open, and updated the moment an office issues or cancels
 * an alert — which makes a 60 s poll a genuinely real-time stream for the
 * events it covers: tornado, hurricane, flood, tsunami, ashfall, red flag.
 *
 * Coverage is honest: this is US + territorial waters only. Global disasters
 * stay with GDACS (`disasters.js`); this feed adds the official wording and
 * polygons for the US side instead of pretending to be worldwide.
 */

/** Severe events worth waking the event stream for; the API call also filters. */
export const SEVERITY_RANK = { Extreme: 3, Severe: 2, Moderate: 1, Minor: 0, Unknown: 0 };

const EVENT_ICON = [
  [/tornado/i, "🌪"],
  [/hurricane|tropical/i, "🌀"],
  [/tsunami/i, "🌊"],
  [/flood|flash/i, "💧"],
  [/blizzard|winter|snow|ice|freeze/i, "❄"],
  [/thunder|severe/i, "⛈"],
  [/wind/i, "💨"],
  [/fire|red flag/i, "🔥"],
  [/volcan|ash/i, "🌋"],
  [/heat|excessive/i, "🌡"],
  [/fog/i, "🌫"],
  [/coastal|surf/i, "🌊"],
];

export function alertIcon(event) {
  for (const [re, icon] of EVENT_ICON) if (re.test(event || "")) return icon;
  return "⚠";
}

/** NWS severity (Extreme/Severe/Moderate/Minor) → the app's three-level scale. */
export function alertSev(severity) {
  const s = String(severity || "");
  if (s === "Extreme") return "crit";
  if (s === "Severe") return "warn";
  return "info";
}

/** First polygon ring of a GeoJSON Polygon/MultiPolygon as [[lat, lng], …], or null. */
export function alertPolygon(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  let ring = null;
  if (geometry.type === "Polygon") ring = geometry.coordinates[0];
  else if (geometry.type === "MultiPolygon") ring = geometry.coordinates[0] && geometry.coordinates[0][0];
  if (!Array.isArray(ring) || ring.length < 3) return null;
  return ring.map(([lng, lat]) => [lat, lng]);
}

/** Centroid of the polygon ring (null when the alert is zone-based, with no geometry). */
function centroid(ring) {
  if (!ring || !ring.length) return null;
  let la = 0, ln = 0;
  for (const [lat, lng] of ring) { la += lat; ln += lng; }
  return { lat: la / ring.length, lng: ln / ring.length };
}

/**
 * One GeoJSON feature → one flat record the panel, map and event store all
 * read. Returns null for a feature without an event name (never invents one).
 */
export function normalizeAlert(feature) {
  const p = (feature && feature.properties) || {};
  if (!p.event) return null;
  const ring = alertPolygon(feature && feature.geometry);
  const c = centroid(ring);
  /* Tsunami products are never "Minor": a watch is already an evacuation-grade
     event, so the flag forces the top severity and its own map colour. */
  const tsunami = /tsunami/i.test(p.event);
  return {
    id: String(p.id || feature.id || p.event + "|" + p.onset),
    event: String(p.event),
    icon: alertIcon(p.event),
    sev: tsunami ? "crit" : alertSev(p.severity),
    tsunami,
    severity: String(p.severity || "Unknown"),
    urgency: String(p.urgency || ""),
    headline: String(p.headline || p.event).slice(0, 200),
    area: String(p.areaDesc || "").slice(0, 160),
    onset: p.onset || p.effective || p.sent || null,
    expires: p.expires || null,
    url: String(p["@id"] || p.id || ""),
    lat: c ? c.lat : null,
    lng: c ? c.lng : null,
    polygon: ring,
  };
}

/** Normalize a whole API response, drop empties, worst-first, bounded. */
export function normalizeAlerts(payload, { max = 40 } = {}) {
  const feats = (payload && Array.isArray(payload.features)) ? payload.features : [];
  const out = [];
  for (const f of feats) {
    const n = normalizeAlert(f);
    if (n) out.push(n);
    if (out.length >= max * 3) break;
  }
  out.sort((a, b) =>
    (SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]) ||
    String(b.onset || "").localeCompare(String(a.onset || "")));
  return out.slice(0, max);
}

/** Panel/event counts: worst level present and how many of each. */
export function alertsSummary(items) {
  const s = { crit: 0, warn: 0, info: 0, total: (items || []).length };
  for (const it of items || []) if (s[it.sev] != null) s[it.sev]++;
  s.worst = s.crit ? "crit" : s.warn ? "warn" : s.info ? "info" : "none";
  return s;
}
