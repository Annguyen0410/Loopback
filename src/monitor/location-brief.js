/**
 * Location briefing — click anywhere on the map for "what is it like there?".
 *
 * One popup, three free keyless sources: current weather and air quality from
 * Open-Meteo (both hosts already in the proxy allowlist and the page CSP), and
 * nearby activity from the app's own cached event store — no new host, no key,
 * one request pair per click and nothing polls in the background.
 */

import { map } from "./map-engine.js";
import { fetchJSON } from "./net.js";
import { esc, escAttr } from "./utils.js";
import { allEvents } from "./event-store.js";
import { briefRows, nearbyEvents } from "./brief-model.mjs";

const fmt = n => (Math.round(n * 100) / 100).toString();

export function initLocationBrief() {
  if (!map) return;
  map.on("click", async (e) => {
    /* A click that lands on a marker, polygon or popup belongs to THAT layer's
       own popup — the country/region layers must keep showing their info.
       (The city-lights tiles are pointer-events:none, so the click always
       reaches whatever real content is underneath.) */
    const t = e.originalEvent && e.originalEvent.target;
    if (t && typeof t.closest === "function" &&
        t.closest(".leaflet-marker-icon, path.leaflet-interactive, .leaflet-popup, .leaflet-tooltip, a, button")) {
      return;
    }
    const { lat, lng } = e.latlng;
    const popup = L.popup()
      .setLatLng(e.latlng)
      .setContent('<div class="popup-mag">📍 ' + fmt(lat) + ", " + fmt(lng) + '</div><div class="popup-place">Loading briefing…</div>')
      .openOn(map);
    try {
      const [wx, air] = await Promise.all([
        fetchJSON("brief.wx",
          `https://api.open-meteo.com/v1/forecast?latitude=${fmt(lat)}&longitude=${fmt(lng)}` +
          "&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&timezone=auto",
          { timeout: 10000 }),
        fetchJSON("brief.air",
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${fmt(lat)}&longitude=${fmt(lng)}` +
          "&current=pm10,pm2_5,european_aqi&timezone=auto",
          { timeout: 10000 })
      ]);
      const rows = briefRows(wx, air);
      const near = nearbyEvents(allEvents(), lat, lng);
      const rowHtml = rows.map(r =>
        '<div class="popup-place"><span class="gdacs-level ' + (r.cls || "info") + '">' + esc(r.label) + "</span> " + esc(r.value) + "</div>"
      ).join("");
      const nearHtml = near.length
        ? '<div class="popup-place"><b>Nearby events (250 km)</b></div>' + near.map(n =>
            '<div class="popup-place">· ' + esc(n.title || n.category || "event") + " · " + n.distanceKm + " km</div>").join("")
        : '<div class="popup-place"><b>Nearby events (250 km)</b></div><div class="popup-place">· none in the last 72 h</div>';
      popup.setContent(
        '<div class="popup-mag">📍 ' + fmt(lat) + ", " + fmt(lng) + "</div>" +
        rowHtml + nearHtml +
        '<div class="popup-place"><a href="https://www.open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · ' +
        '<a href="https://www.openaq.org/" target="_blank" rel="noopener">OpenAQ-grade model</a></div>'
      );
    } catch {
      popup.setContent('<div class="popup-mag">📍 ' + fmt(lat) + ", " + fmt(lng) + '</div>' +
        '<div class="popup-place">Briefing unavailable — feeds unreachable</div>');
    }
  });
}
