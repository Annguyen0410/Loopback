/**
 * Weather by place — search any city/country (Open-Meteo Geocoding, keyless)
 * and show current conditions plus a 7-day forecast (Open-Meteo Forecast).
 * The selected place auto-refreshes every 5 minutes, so the panel is
 * real-time for whatever country the user is watching.
 */

import { $, esc, escAttr } from "./utils.js";
import { fetchJSON } from "./net.js";
import { dailyRows, dayLine, placeLabel } from "./forecast-model.mjs";
import { wmoIcon, wmoLabel } from "./brief-model.mjs";

const GEOCODE = q =>
  "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) +
  "&count=6&language=en&format=json";
const FORECAST = (lat, lng) =>
  "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lng +
  "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m" +
  "&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,precipitation_probability_max,precipitation_sum" +
  "&timezone=auto&forecast_days=7";

let selected = null;
let refreshTimer = null;

function renderForecast(wx) {
  const box = $("wxForecast");
  if (!box) return;
  const cur = (wx && wx.current) || {};
  const rows = dailyRows(wx && wx.daily);
  let html = "";
  if (Number.isFinite(cur.temperature_2m)) {
    html += '<div class="popup-place"><b>' + wmoIcon(cur.weather_code) + " " + esc(wmoLabel(cur.weather_code)) +
      "</b> · " + Math.round(cur.temperature_2m) + "°C" +
      (Number.isFinite(cur.apparent_temperature) ? " (feels " + Math.round(cur.apparent_temperature) + "°)" : "") +
      (Number.isFinite(cur.wind_speed_10m) ? " · 💨 " + Math.round(cur.wind_speed_10m) + " km/h" : "") +
      (Number.isFinite(cur.relative_humidity_2m) ? " · 💧 " + Math.round(cur.relative_humidity_2m) + "%" : "") +
      "</div>";
  }
  html += rows.map(r => '<div class="popup-place">' + esc(dayLine(r)) + "</div>").join("");
  box.innerHTML = html || '<div class="popup-place">No forecast data.</div>';
}

async function loadForecast(place) {
  const box = $("wxForecast");
  const label = $("wxPlace");
  if (label) label.textContent = placeLabel(place);
  if (box) box.innerHTML = '<div class="panel-loading"><div class="skel"></div><div class="skel w-75"></div></div>';
  try {
    const wx = await fetchJSON("wx.forecast", FORECAST(place.latitude, place.longitude), { timeout: 12000 });
    if (selected && selected.id === place.id) renderForecast(wx);
  } catch {
    if (box) box.innerHTML = '<div class="popup-place">Forecast feed unreachable.</div>';
  }
}

function pick(place) {
  selected = place;
  if (refreshTimer) clearInterval(refreshTimer);
  loadForecast(place);
  refreshTimer = setInterval(() => loadForecast(place), 5 * 60 * 1000);
  const results = $("wxResults");
  if (results) results.hidden = true;
}

async function search(q) {
  const results = $("wxResults");
  if (!results) return;
  if (q.length < 2) { results.hidden = true; return; }
  try {
    const data = await fetchJSON("wx.geocode", GEOCODE(q), { timeout: 8000 });
    const list = (data && data.results) || [];
    if (!list.length) {
      results.innerHTML = '<div class="popup-place">No place found.</div>';
      results.hidden = false;
      return;
    }
    results.innerHTML = list.map((r, i) =>
      '<div class="popup-place" data-i="' + i + '" style="cursor:pointer">' + esc(placeLabel(r)) +
      (r.population ? " · " + Math.round(r.population / 1000) + "k" : "") + "</div>"
    ).join("");
    results.hidden = false;
    results.querySelectorAll("[data-i]").forEach(el => {
      el.addEventListener("click", () => pick(list[Number(el.getAttribute("data-i"))]));
    });
  } catch {
    results.innerHTML = '<div class="popup-place">Search feed unreachable.</div>';
    results.hidden = false;
  }
}

export function initWeatherSearch() {
  const input = $("wxSearch");
  if (!input) return;
  let t = null;
  input.addEventListener("input", () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => search(input.value.trim()), 350);
  });
  /* Default view: Hanoi, so the panel is never empty on first open. */
  pick({ id: "default-hanoi", name: "Hanoi", admin1: "", country: "Vietnam", latitude: 21.03, longitude: 105.85 });
}
