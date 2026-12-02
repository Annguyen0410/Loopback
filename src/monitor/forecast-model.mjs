/**
 * Weather forecast formatting — pure functions (tests/forecast-model.test.mjs).
 * Open-Meteo daily/current payloads → display rows. Free keyless source;
 * the network lives in weather-search.js.
 */

import { wmoLabel, wmoIcon } from "./brief-model.mjs";

/**
 * Open-Meteo `daily` (column arrays) → one row per day. Values that are null
 * are omitted from the row, never shown as 0.
 */
export function dailyRows(daily) {
  if (!daily || !Array.isArray(daily.time)) return [];
  const n = daily.time.length;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const code = daily.weather_code ? daily.weather_code[i] : undefined;
    const row = {
      date: daily.time[i],
      icon: wmoIcon(code),
      label: wmoLabel(code),
      tmax: num(daily.temperature_2m_max && daily.temperature_2m_max[i]),
      tmin: num(daily.temperature_2m_min && daily.temperature_2m_min[i]),
      wind: num(daily.wind_speed_10m_max && daily.wind_speed_10m_max[i]),
      pop: num(daily.precipitation_probability_max && daily.precipitation_probability_max[i]),
      precip: num(daily.precipitation_sum && daily.precipitation_sum[i])
    };
    rows.push(row);
  }
  return rows;
}

/** One display line for a day row, e.g. "☀ Clear · 32°/24° · 💨 18 km/h · 🌧 40%". */
export function dayLine(row) {
  const parts = [];
  parts.push(row.icon + " " + row.label);
  if (row.tmax != null || row.tmin != null) {
    parts.push(Math.round(row.tmax ?? 0) + "°/" + Math.round(row.tmin ?? 0) + "°");
  }
  if (row.wind != null) parts.push("💨 " + Math.round(row.wind) + " km/h");
  if (row.pop != null && row.pop > 0) parts.push("🌧 " + Math.round(row.pop) + "%");
  return parts.join(" · ");
}

/** Geocoding result → "Hanoi, Vietnam" (or with region when present). */
export function placeLabel(r) {
  if (!r) return "";
  const tail = [r.admin1, r.country].filter(Boolean).join(", ");
  return r.name + (tail ? ", " + tail : "");
}

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
