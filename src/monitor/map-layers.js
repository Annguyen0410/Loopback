/**
 * Map data layers — renders every layer toggle as real Leaflet content.
 *
 *  quakes        USGS live (owned by quakes.js)
 *  hazards       GDACS events (wildfires/floods/etc.) — live coords if present
 *  nwsAlerts     NWS severe-weather alert polygons (api.weather.gov)
 *  weatherEvents storm tracks (live from Open-Meteo storm warnings)
 *  aircraft      real ADS-B positions (OpenSky)
 *  ports         real world port list
 *  cables        real submarine cable geometry (TeleGeography)
 *  satellites    real ISS position + track (wheretheiss.at)
 *  airq          live PM2.5 from Open-Meteo (reuses air-quality data)
 *  conflict      GDELT reporting-country hotspots when feed is live
 */

import { map, drawGroundTrack, clearGroundTrack } from "./map-engine.js";
import { layerState } from "./layer-toggles.js";
import { $, esc, escAttr } from "./utils.js";
import { CHOKES } from "./chokepoints.js";
import { renderDatacenters, renderNuclear, renderBases, renderSpaceports } from "./sites.js";
import { fetchJSON } from "./net.js";
import { allEvents, subscribeEvents } from "./event-store.js";
import { categoryLabel, formatAge } from "./event-model.mjs";
import { clusterEvents } from "./heat-model.mjs";
import { CITIES } from "./city-data.mjs";

if (typeof window !== "undefined") window.__mapLayers = {
  debug: () => import("./map-layers.js").then(m => m.debugLayerState()),
  /* Test affordance: the monitor map has no stock zoom buttons, so the feature
     battery drives zoom through this bridge instead of fake DOM clicks. */
  zoomIn: () => { if (map) map.zoomIn(); return true; },
  zoomOut: () => { if (map) map.zoomOut(); return true; },
  zoom: () => (map ? map.getZoom() : null)
};

const layers = {}; // name -> L.layerGroup

export function getMapLayer(name) {
  if (!map) return null;
  if (!layers[name]) layers[name] = L.layerGroup();
  const el = layers[name];
  if (layerState[name] && !map.hasLayer(el)) map.addLayer(el);
  else if (!layerState[name] && map.hasLayer(el)) map.removeLayer(el);
  return el;
}

function applyState(name) {
  const el = layers[name];
  if (!el) return;
  if (layerState[name] && !map.hasLayer(el)) map.addLayer(el);
  else if (!layerState[name] && map.hasLayer(el)) map.removeLayer(el);
}

export function refreshLayer(name) { applyState(name); renderLayer(name); }

/**
 * Register a hand-built Leaflet layer (a tile layer, say) into the same toggle
 * machinery the generated layerGroups use.
 */
export function registerMapLayer(name, layer) {
  layers[name] = layer;
  applyState(name);
}

const RENDERERS = {
  airq: renderAirQuality, wildfire: renderHazards, weatherEvents: renderStorms,
  nwsAlerts: renderNwsAlertPolys, aurora: renderAurora,
  ports: renderPorts, cables: renderCables, conflict: renderConflict,
  military: drawAircraft, satellites: drawSatellites, chokepoints: renderChokepoints,
  datacenters: renderDatacenters, nuclear: renderNuclear, bases: renderBases,
  spaceports: renderSpaceports, eventHeat: renderEventHeat,
  cities: renderCities, cityLights: () => applyState("cityLights"), cyclones: renderCyclones
};

/* ---------- Major cities (bundled dataset, always available) ---------- */

function renderCities() {
  hookCitiesZoom();
  const g = getMapLayer("cities");
  if (!g) return;
  g.clearLayers();
  if (!layerState.cities) return;
  /* City dots are the zoom-in companion to the all-zoom NASA lights tiles. At
     world zoom 177 dots blanket the map and drown every other layer (found in
     the screenshot review) — from zoom 3 the dots earn their place. */
  if (map && map.getZoom() < 3) return;
  for (const c of CITIES) {
    const r = Math.max(2.5, Math.min(7, 2 + Math.sqrt(Math.max(c.pop, 0.1)) * 1.1));
    const dot = L.circleMarker([c.lat, c.lng], {
      radius: r, color: "#ffd60a", weight: 0.5, fillColor: "#ffb703", fillOpacity: 0.35
    });
    dot.bindTooltip(c.name + " · " + c.country + " · " + c.pop.toFixed(1) + "M", { direction: "top" });
    dot.addTo(g);
  }
}

/* Re-render the dots when the zoom crosses the visibility line. The hook is
   installed by the first render: at module-eval time the map is not built yet
   (map-engine assigns it inside initMap), so a module-scope `map.on` would
   silently target null. */
let citiesZoomHooked = false;
function hookCitiesZoom() {
  if (citiesZoomHooked || !map) return;
  citiesZoomHooked = true;
  map.on("zoomend", () => { if (layerState.cities) renderCities(); });
}

/* ---------- Tropical cyclones (NHC + GDACS) ---------- */

let lastCyclones = [];
export function setCyclones(items) { lastCyclones = items || []; renderCyclones(); }

function renderCyclones() {
  const g = getMapLayer("cyclones");
  if (!g) return;
  g.clearLayers();
  if (!layerState.cyclones) return;
  for (const s of lastCyclones) {
    if (s.lat == null || s.lng == null) continue;
    const col = s.cls === "crit" ? "#ff3b30" : s.cls === "warn" ? "#ff9500" : "#44ccff";
    const ring = L.circle([s.lat, s.lng], {
      radius: 60000, color: col, weight: 2, fillOpacity: 0.12, fillColor: col, dashArray: "6 4"
    });
    ring.bindPopup(
      '<div class="popup-mag" style="color:' + col + '">🌀 ' + esc(s.name) + "</div>" +
      '<div class="popup-place">' + esc(s.label) +
      (s.windKt != null ? " · " + s.windKt + " kt" : "") +
      (s.pressure != null ? " · " + s.pressure + " hPa" : "") + "</div>" +
      '<div class="popup-place">' + esc(s.basin) + " · " + esc(s.source) + "</div>"
    );
    ring.addTo(g);
    const tag = L.marker([s.lat, s.lng], {
      icon: L.divIcon({ className: "", html: '<div style="color:' + col + ';font-size:12px;font-weight:700;text-shadow:0 0 4px #000">🌀 ' + esc(s.name) + "</div>", iconSize: [120, 16], iconAnchor: [60, 8] })
    });
    tag.addTo(g);
  }
}

export function renderLayer(name) { const f = RENDERERS[name]; if (f) f(); }

/* ---------- Severe weather alerts (NWS) polygons ---------- */

let lastNws = [];
export function setNwsAlerts(items) { lastNws = items || []; renderNwsAlertPolys(); }

function renderNwsAlertPolys() {
  const g = getMapLayer("nwsAlerts");
  if (!g) return;
  g.clearLayers();
  if (!layerState.nwsAlerts) return;
  for (const it of lastNws) {
    if (!it.polygon) continue;
    /* Tsunami products get their own colour: a wave is not a storm. */
    const col = it.tsunami ? "#00e5ff" : it.sev === "crit" ? "#ff3b30" : it.sev === "warn" ? "#ff9500" : "#ffd60a";
    const poly = L.polygon(it.polygon, { color: col, weight: 2, opacity: 0.9, fillColor: col, fillOpacity: 0.15, dashArray: it.tsunami ? "8 5" : null });
    poly.bindPopup(
      '<div class="popup-mag" style="color:' + col + '">' + esc(it.event) + " · " + esc(it.severity) + "</div>" +
      '<div class="popup-place">' + esc(it.headline) + "</div>" +
      (it.area ? '<div class="popup-place">' + esc(it.area) + "</div>" : "") +
      (it.url ? '<a href="' + escAttr(it.url) + '" target="_blank" rel="noopener">NWS record</a>' : "")
    );
    poly.addTo(g);
  }
}

/* ---------- Aurora oval (SWPC OVATION, reduced to rings) ---------- */

let lastAurora = null;
export function setAurora(oval) {
  // null = feed unreachable; keep the rings already on screen (freshness is the
  // feed status's job), any other value replaces them.
  if (oval !== null) lastAurora = oval;
  renderAurora();
}

function renderAurora() {
  const g = getMapLayer("aurora");
  if (!g) return;
  g.clearLayers();
  if (!layerState.aurora || !lastAurora) return;
  const draw = (rings, col) => {
    for (const ring of rings || []) {
      const poly = L.polygon(ring, { color: col, weight: 1.5, opacity: 0.8, fillColor: col, fillOpacity: 0.12 });
      poly.bindPopup('<div class="popup-mag" style="color:' + col + '">Aurora forecast</div>' +
        '<div class="popup-place">' + esc(lastAurora.label || "SWPC OVATION") + "</div>");
      poly.addTo(g);
    }
  };
  draw(lastAurora.north, "#7dfcb2");
  draw(lastAurora.south, "#c792ea");
}

/* ---------- Air quality (PM2.5) markers ---------- */

let lastAQ = [];
export function setAirQuality(rows) { lastAQ = rows || []; renderAirQuality(); }

function renderAirQuality() {
  const g = getMapLayer("airq");
  if (!g) return;
  g.clearLayers();
  if (!layerState.airq) return;
  for (const r of lastAQ) {
    if (r.lat == null) continue;
    const col = r.val > 150 ? "#ff4444" : r.val > 55 ? "#ffaa00" : "#00cc88";
    const m = L.circleMarker([r.lat, r.lng], {
      radius: 6, fillColor: col, color: "#000", weight: 1, opacity: 0.8, fillOpacity: 0.65
    });
    m.bindPopup('<div class="popup-mag" style="color:' + col + '">' + r.val.toFixed(0) + " PM2.5</div>" +
      '<div class="popup-place">' + esc(r.name) + "</div>");
    m.addTo(g);
  }
}

/* ---------- Hazards (GDACS) ---------- */

let lastGDACS = [];
let hazardsExtra = [];
export function setGDACS(items) { lastGDACS = items || []; renderHazards(); }
export function setHazards(items) { hazardsExtra = items || []; renderHazards(); }

function renderHazards() {
  const g = getMapLayer("wildfire");
  if (!g) return;
  g.clearLayers();
  if (!layerState.wildfire) return;
  for (const it of lastGDACS.concat(hazardsExtra)) {
    if (it.lat == null) continue;
    const sev = String(it.severity || "").toLowerCase();
    const col = sev.includes("red") ? "#ff2222" : sev.includes("orange") ? "#ff8800" : sev.includes("green") ? "#22cc66" : "#ffdd00";
    const m = L.circleMarker([it.lat, it.lng], {
      radius: 9, fillColor: col, color: "#000", weight: 1.5, opacity: 0.85, fillOpacity: 0.6
    });
    m.bindPopup('<div class="popup-mag" style="color:' + col + '">' + esc(it.icon || "⚠") + " Hazard</div>" +
      '<div class="popup-place">' + esc(it.title) + "</div>");
    m.addTo(g);
  }
}

/* ---------- Storm track (Open-Meteo severe weather) ---------- */

let lastStorms = [];
export function setStorms(list) { lastStorms = list || []; renderStorms(); }

function renderStorms() {
  const g = getMapLayer("weatherEvents");
  if (!g) return;
  g.clearLayers();
  if (!layerState.weatherEvents) return;
  for (const s of lastStorms) {
    const m = L.circleMarker([s.lat, s.lng], {
      radius: 11, fillColor: "#00ffcc", color: "#000", weight: 1, opacity: 0.85, fillOpacity: 0.35
    });
    m.bindPopup('<div class="popup-mag" style="color:#00ffcc">' + esc(s.event) + "</div>" +
      '<div class="popup-place">' + esc(s.place) + "</div>");
    m.addTo(g);
  }
}

/* ---------- Aircraft — real ADS-B only ----------------------------------
 * Positions come from OpenSky's anonymous state vector API. The old version
 * fell back to ~80 scripted airliners flying invented routes and reported
 * fictional altitudes in the popups; that is gone. If OpenSky is rate-limited
 * the layer stays empty rather than inventing traffic.
 */

let liveAircraft = null;

export function setAircraftLive(list) {
  liveAircraft = Array.isArray(list) && list.length ? list : null;
  drawAircraft();
}

export function initTraffic() {
  if (!map) return;
  /* No timer: there is no licensed live feed to poll (see realtime.js), and clearing/rebuilding the marker
     group every 20 s only to draw the same positions was pure DOM churn. `setAircraftLive()` still redraws
     immediately if a licensed source is connected later. */
  drawAircraft();
}

/** Rotated ✈ marker icon. */
function planeIcon(deg) {
  return L.divIcon({
    className: "plane-marker",
    html: '<div class="plane-icon" style="transform:rotate(' + deg + 'deg)">✈</div>',
    iconSize: [18, 18], iconAnchor: [9, 9]
  });
}

function drawAircraft() {
  const g = getMapLayer("military");
  if (!g) return;
  g.clearLayers();
  if (!layerState.military || !liveAircraft) return;
  for (const s of liveAircraft.slice(0, 400)) {
    if (s.lat == null || s.lng == null) continue;
    const m = L.marker([s.lat, s.lng], { icon: planeIcon(s.heading || 0) });
    m.bindPopup('<div class="popup-mag" style="color:#0088ff">✈ ' + esc(s.call || "N/A") + "</div>" +
      '<div class="popup-row"><span class="popup-label">Alt</span><span class="popup-value">' + Math.round((s.alt || 0) * 3.28084) + " ft</span></div>" +
      '<div class="popup-row"><span class="popup-label">Speed</span><span class="popup-value">' + Math.round((s.vel || 0) * 1.94384) + " kt</span></div>" +
      '<div class="popup-row"><span class="popup-label">Source</span><span class="popup-value">OpenSky ADS-B</span></div>');
    m.addTo(g);
  }
}

/* ---------- Ports (real list) ---------- */

const PORTS = [
  ["Shanghai", 31.23, 121.48], ["Singapore", 1.26, 103.84], ["Ningbo", 29.87, 121.55],
  ["Shenzhen", 22.53, 113.86], ["Rotterdam", 51.95, 4.14], ["Los Angeles", 33.73, -118.26],
  ["Hamburg", 53.54, 9.98], ["Busan", 35.10, 129.04], ["Antwerp", 51.25, 4.40],
  ["Dubai", 25.07, 55.06], ["Felixstowe", 51.95, 1.35], ["New York", 40.64, -74.04],
  ["Hong Kong", 22.31, 114.17], ["Kaohsiung", 22.60, 120.30], ["Long Beach", 33.75, -118.21],
  ["Tanjung Pelepas", 1.36, 103.52], ["Shanghai Yangshan", 30.62, 122.06], ["Qingdao", 36.07, 120.25],
  ["Xiamen", 24.44, 118.06], ["Le Havre", 49.49, 0.11], ["Valencia", 39.46, -0.33], ["Algeciras", 36.13, -5.43]
];

function renderPorts() {
  const g = getMapLayer("ports");
  if (!g) return;
  g.clearLayers();
  if (!layerState.ports) return;
  for (const [name, lat, lng] of PORTS) {
    const m = L.circleMarker([lat, lng], {
      radius: 3.5, fillColor: "#44ccff", color: "#000", weight: 0.8, opacity: 0.8, fillOpacity: 0.75
    });
    m.bindPopup('<div class="popup-place">⚓ ' + esc(name) + "</div>");
    m.addTo(g);
  }
}

/* ---------- Submarine cables — TeleGeography public dataset -------------
 * Replaces hand-drawn polylines that merely carried real cable names. The
 * geometry here is TeleGeography's published cable map data, fetched lazily
 * the first time the layer is switched on.
 */

const CABLE_GEO_URL = "https://www.submarinecablemap.com/api/v3/cable/cable-geo.json";
let cableData = null;
let cablesLoading = false;
let cableRetryTimer = null;
const CABLE_RETRY_MS = 60 * 1000;

async function loadCables() {
  if (cableData || cablesLoading) return;
  if (cableRetryTimer) { clearTimeout(cableRetryTimer); cableRetryTimer = null; }
  cablesLoading = true;
  try {
    const geo = await fetchJSON("cables", CABLE_GEO_URL, { timeout: 40000, direct: false });
    cableData = geo && Array.isArray(geo.features) ? geo.features : [];
  } catch { cableData = null; }
  cablesLoading = false;
  if (!cableData) {
    /* Retry later instead of caching an empty result forever (and never
       recurse straight back into loadCables from renderCables). */
    if (layerState.cables) {
      cableRetryTimer = setTimeout(() => {
        cableRetryTimer = null;
        if (layerState.cables) loadCables();
      }, CABLE_RETRY_MS);
    }
    return;
  }
  renderCables();
}

function renderCables() {
  const g = getMapLayer("cables");
  if (!g) return;
  g.clearLayers();
  if (!layerState.cables) return;
  if (!cableData) { loadCables(); return; }
  for (const f of cableData) {
    const geom = f.geometry;
    if (!geom || !geom.coordinates) continue;
    const name = (f.properties && f.properties.name) || "Submarine cable";
    const col = (f.properties && f.properties.color) || "#ff4488";
    const segs = geom.type === "MultiLineString" ? geom.coordinates : [geom.coordinates];
    for (const seg of segs) {
      if (!seg || seg.length < 2) continue;
      const pts = seg.map(c => [c[1], c[0]]);
      const line = L.polyline(pts, { color: col, weight: 1.3, opacity: 0.7 });
      line.bindPopup('<div class="popup-place">🗄 ' + esc(name) + "</div>" +
        '<div class="popup-row"><span class="popup-label">Source</span><span class="popup-value">TeleGeography</span></div>');
      line.addTo(g);
    }
  }
}

/* ---------- Satellites — real ISS telemetry only -----------------------
 * The Starlink / Tiangong markers were positioned by an orbit formula, which
 * looks precise but is not observation. Only the real ISS position from
 * wheretheiss.at is drawn, and the ground track is built from successive real
 * fixes rather than a synthetic orbit.
 */

let liveISS = null;
const issTrack = []; // real observed positions, oldest first

export function setISS(d) {
  liveISS = d && d.latitude != null ? d : null;
  if (liveISS) {
    issTrack.push([liveISS.latitude, liveISS.longitude]);
    if (issTrack.length > 150) issTrack.shift();
  }
  drawSatellites();
}

function drawSatellites() {
  const g = getMapLayer("satellites");
  if (!g) return;
  g.clearLayers();
  if (!layerState.satellites || !liveISS) { clearGroundTrack("iss"); return; }

  if (issTrack.length > 1) drawGroundTrack("iss", issTrack, "#00aaff", { dashArray: "2 3" });
  const m = L.circleMarker([liveISS.latitude, liveISS.longitude], {
    radius: 5, fillColor: "#00ccff", color: "#000", weight: 0.8, opacity: 0.9, fillOpacity: 0.9
  });
  m.bindPopup('<div class="popup-place">🛰 ISS (ZARYA)</div>' +
    '<div class="popup-row"><span class="popup-label">Alt</span><span class="popup-value">' + Math.round(liveISS.altitude || 0) + " km</span></div>" +
    '<div class="popup-row"><span class="popup-label">Velocity</span><span class="popup-value">' + Math.round(liveISS.velocity || 0) + " km/h</span></div>" +
    '<div class="popup-row"><span class="popup-label">Source</span><span class="popup-value">wheretheiss.at</span></div>');
  m.addTo(g);
}

/* ---------- Conflict hotspots (GDELT geo dots) ---------- */

let lastConflict = [];
export function setConflict(list) { lastConflict = list || []; renderConflict(); }

function renderConflict() {
  const g = getMapLayer("conflict");
  if (!g) return;
  g.clearLayers();
  if (!layerState.conflict) return;
  for (const c of lastConflict) {
    if (c.lat == null) continue;
    const m = L.circleMarker([c.lat, c.lng], {
      radius: 7, fillColor: "#ff00aa", color: "#000", weight: 1, opacity: 0.85, fillOpacity: 0.55
    });
    m.bindPopup('<div class="popup-mag" style="color:#ff00aa">⚠ ' + esc(c.title) + "</div>" +
      '<div class="popup-place">' + esc(c.place) + "</div>" +
      '<div class="popup-row"><span class="popup-label">Source</span><span class="popup-value">GDELT</span></div>' +
      '<div class="popup-row"><span class="popup-label">Plotted at</span><span class="popup-value">reporting country</span></div>');
    m.addTo(g);
  }
}

/* Cyber and disease incident layers were removed: no free public feed
   publishes live incident/outbreak locations, and inventing them put fake
   incident markers on real cities. */

/* ---------- Maritime chokepoints (real straits, reference only) ---------- */

function renderChokepoints() {
  const g = getMapLayer("chokepoints");
  if (!g) return;
  g.clearLayers();
  if (!layerState.chokepoints) return;
  for (const c of CHOKES) {
    const m = L.circleMarker([c.lat, c.lng], {
      radius: 6, fillColor: "#ff8844", color: "#000", weight: 1, opacity: 0.85, fillOpacity: 0.5
    });
    m.bindPopup('<div class="popup-mag" style="color:#ff8844">⛴ ' + esc(c.name) + "</div>" +
      '<div class="popup-place">' + esc(c.note) + "</div>");
    m.addTo(g);
  }
}

/* ---------- Event density (derived from the normalized event store) ----------
 * One circle per coarse lat/lng cell over the last 24 h. It is a count of
 * cached records that carried coordinates — not a risk or casualty estimate.
 * Events without coordinates are excluded, never snapped to a country. */

function renderEventHeat() {
  const g = getMapLayer("eventHeat");
  if (!g) return;
  g.clearLayers();
  if (!layerState.eventHeat) return;
  const clusters = clusterEvents(allEvents(), {
    from: Date.now() - 24 * 60 * 60 * 1000,
    cellSize: 6,
    max: 60
  });
  for (const cluster of clusters) {
    const sev = cluster.crit > 0 ? "crit" : cluster.warn > 0 ? "warn" : "info";
    const color = sev === "crit" ? "#ff5c66" : sev === "warn" ? "#ff7a45" : "#3d9dff";
    const radius = Math.min(26, 6 + Math.sqrt(cluster.count) * 3.5);
    const marker = L.circleMarker([cluster.lat, cluster.lng], {
      radius, fillColor: color, color, weight: 1, opacity: 0.75, fillOpacity: 0.25
    });
    const cats = cluster.categories.slice(0, 3)
      .map(cat => esc(categoryLabel(cat.id)) + " " + cat.count).join(" · ");
    marker.bindPopup('<div class="popup-mag" style="color:' + color + '">' + cluster.count +
      " event" + (cluster.count === 1 ? "" : "s") + " · 24h</div>" +
      '<div class="popup-place">' + cats + "</div>" +
      '<div class="popup-row"><span class="popup-label">Severity</span><span class="popup-value">' +
      cluster.crit + " critical · " + cluster.warn + " warning</span></div>" +
      '<div class="popup-row"><span class="popup-label">Latest</span><span class="popup-value">' +
      esc(formatAge(cluster.latest)) + "</span></div>" +
      '<div class="popup-row"><span class="popup-label">Note</span><span class="popup-value">cached records, not a risk score</span></div>');
    marker.addTo(g);
  }
}

/* ---------- master init + re-render on toggle ---------- */

export function initMapLayers() {
  renderAirQuality();
  renderHazards();
  renderStorms();
  renderPorts();
  renderCables();
  renderConflict();
  renderChokepoints();
  renderDatacenters();
  renderNuclear();
  renderBases();
  renderSpaceports();
  renderEventHeat();
  subscribeEvents(() => { if (layerState.eventHeat) renderEventHeat(); });
  initTraffic();
  drawSatellites();
  /* Satellites move slowly across a world map, and ports/cables are static reference data. Rebuilding those
     marker groups on a timer produced no new information; they redraw on toggle and when their data changes. */
  setInterval(drawSatellites, 60 * 1000);
  // Cable geometry is static; only re-draw when the layer is toggled.
}

export function applyLayerStateAll() {
  for (const name of Object.keys(layers)) applyState(name);
}

export function debugLayerState() {
  const out = {};
  for (const name of Object.keys(layers)) {
    const el = layers[name];
    /* A registered tile layer (city lights) is not a group — it has no sub-layers. */
    const markers = typeof el.getLayers === "function" ? el.getLayers().length : 0;
    out[name] = { on: layerState[name] === true, markers, onMap: map.hasLayer(el) };
  }
  return out;
}
