/**
 * Location briefing rules — pure functions for tests (tests/brief-model.test.mjs).
 *
 * The briefing answers "what is it like right there?" for any clicked point on
 * the map: current weather (Open-Meteo), air quality (Open-Meteo AQ) and how
 * much has been happening nearby (the app's own cached event store). Everything
 * here is formatting and geometry — no fetch, no DOM.
 */

/** WMO weather interpretation codes → short label + glyph. */
const WMO = [
  [[0], "Clear", "☀"],
  [[1, 2], "Partly cloudy", "🌤"],
  [[3], "Overcast", "☁"],
  [[45, 48], "Fog", "🌫"],
  [[51, 53, 55, 56, 57], "Drizzle", "🌦"],
  [[61, 63, 65, 66, 67], "Rain", "🌧"],
  [[71, 73, 75, 77], "Snow", "❄"],
  [[80, 81, 82], "Showers", "🌦"],
  [[95, 96, 99], "Thunderstorm", "⛈"]
];

export function wmoLabel(code) {
  for (const [codes, label] of WMO) if (codes.includes(code)) return label;
  return "—";
}

export function wmoIcon(code) {
  for (const [codes, , icon] of WMO) if (codes.includes(code)) return icon;
  return "🌍";
}

/** european_aqi → the same three-level language the rest of the app speaks. */
export function aqiCategory(aqi) {
  if (!Number.isFinite(aqi)) return { label: "unknown", cls: "info" };
  if (aqi > 100) return { label: "poor", cls: "crit" };
  if (aqi > 40) return { label: "moderate", cls: "warn" };
  return { label: "good", cls: "ok" };
}

/** Great-circle distance in km — used only to scope "nearby events". */
export function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Cached events within `km` of the point, most severe first (bounded). */
export function nearbyEvents(events, lat, lng, { km = 250, max = 8 } = {}) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || !Number.isFinite(e.lat) || !Number.isFinite(e.lng)) continue;
    const d = haversineKm(lat, lng, e.lat, e.lng);
    if (d <= km) out.push({ ...e, distanceKm: Math.round(d) });
  }
  const rank = { crit: 0, warn: 1, info: 2 };
  out.sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3) || a.distanceKm - b.distanceKm);
  return out.slice(0, max);
}

/**
 * Open-Meteo `current` payloads → the popup rows. Unknown/missing values are
 * omitted, never invented: an absent row is more honest than "0".
 */
export function briefRows(wx, air) {
  const rows = [];
  const cur = (wx && wx.current) || {};
  if (Number.isFinite(cur.temperature_2m)) {
    const feels = Number.isFinite(cur.apparent_temperature) ? ` (feels ${Math.round(cur.apparent_temperature)}°C)` : "";
    rows.push({ label: wmoIcon(cur.weather_code) + " " + wmoLabel(cur.weather_code), value: `${Math.round(cur.temperature_2m)}°C${feels}`, cls: "" });
  }
  if (Number.isFinite(cur.wind_speed_10m)) {
    rows.push({ label: "💨 Wind", value: `${Math.round(cur.wind_speed_10m)} km/h`, cls: "" });
  }
  if (Number.isFinite(cur.relative_humidity_2m)) {
    rows.push({ label: "💧 Humidity", value: `${Math.round(cur.relative_humidity_2m)}%`, cls: "" });
  }
  if (Number.isFinite(cur.precipitation) && cur.precipitation > 0) {
    rows.push({ label: "🌧 Precipitation", value: `${cur.precipitation} mm`, cls: "" });
  }
  const aq = (air && air.current) || {};
  const cat = aqiCategory(aq.european_aqi);
  if (Number.isFinite(aq.european_aqi)) {
    rows.push({ label: "🫁 Air quality", value: `EU AQI ${Math.round(aq.european_aqi)} · ${cat.label}`, cls: cat.cls });
  }
  return rows;
}
