/**
 * Aurora forecast — NOAA SWPC OVATION (free, keyless, refreshed about every
 * five minutes; the host is already in the proxy allowlist for space weather).
 *
 * The grid is reduced to oval rings by aurora-model.mjs before it touches the
 * map, so the layer costs two Leaflet polygons instead of 65,000 markers.
 */

import { fetchJSON } from "./net.js";
import { setAurora } from "./map-layers.js";
import { extractOval, ovalLabel } from "./aurora-model.mjs";

const OVATION_URL = "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json";

export async function fetchAurora() {
  try {
    const data = await fetchJSON("aurora", OVATION_URL, { timeout: 15000 });
    const oval = extractOval(data && data.coordinates);
    const observed = (data && (data["Observation Time"] || data["Forecast Time"])) || "";
    setAurora({ ...oval, observed, label: ovalLabel(oval, observed) });
  } catch {
    // Unreachable ≠ "no aurora": keep the last oval and let FEED STATUS say offline.
    setAurora(null);
  }
}
