/**
 * Tropical cyclone tracking — real-time storms on the map and in the sidebar.
 *
 * Sources (both free, keyless):
 *  • NHC Current Storms JSON — official Atlantic + Pacific storm fixes, every
 *    3 minutes. NHC updates advisories every ~3 h but the poll stays close so
 *    a new storm appears within minutes.
 *  • GDACS TC events from the app's own event store (already polled).
 */

import { $, esc } from "./utils.js";
import { fetchJSON } from "./net.js";
import { allEvents, subscribeEvents } from "./event-store.js";
import { normalizeNhc, normalizeGdacsTc } from "./cyclone-model.mjs";
import { setCyclones } from "./map-layers.js";

const NHC_URL = "https://www.nhc.noaa.gov/CurrentStorms.json";

let nhcStorms = [];

function merged() {
  return [...nhcStorms, ...normalizeGdacsTc(allEvents())];
}

function renderPanel() {
  const el = $("stormList");
  if (!el) return;
  const storms = merged();
  const dot = $("dotStorms");
  if (dot) dot.style.display = storms.length ? "" : "none";
  if (!storms.length) {
    el.innerHTML = '<div class="popup-place">No active tropical cyclones.</div>';
  } else {
    el.innerHTML = storms.map(s =>
      '<div class="popup-place"><span class="gdacs-level ' + s.cls + '">' + esc(s.name) + "</span> · " +
      esc(s.label) + (s.windKt != null ? " · " + s.windKt + " kt" : "") +
      (s.pressure != null ? " · " + s.pressure + " hPa" : "") +
      "<br><span class=\"choke-ref\">" + esc(s.basin) + " · " + esc(s.source) + "</span></div>"
    ).join("");
  }
  setCyclones(storms);
}

async function fetchStorms() {
  try {
    const data = await fetchJSON("nhc.storms", NHC_URL, { timeout: 12000 });
    nhcStorms = normalizeNhc(data);
    renderPanel();
  } catch {
    /* keep the last known storms — the FEED STATUS row reports the outage */
    renderPanel();
  }
}

export function initCyclones() {
  fetchStorms();
  setInterval(fetchStorms, 3 * 60 * 1000);
  subscribeEvents(() => renderPanel()); // GDACS cyclone events flow in live
}
