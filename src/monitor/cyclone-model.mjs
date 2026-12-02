/**
 * Tropical cyclone normalization — pure (tests/cyclone-model.test.mjs).
 *
 * Two free keyless sources:
 *  • NHC "Current Storms" JSON (nhc.noaa.gov) — official Atlantic + East/Central
 *    Pacific advisories: name, class, max wind (kt), pressure, movement.
 *  • GDACS TC events — global coverage (the app's own event store).
 * Coverage is honest: NHC storms come with official numbers, GDACS fills the
 * rest of the world at GDACS resolution. Nothing is extrapolated.
 */

/** Basin from the NHC storm id ("AL092024" → Atlantic). */
export function basinOf(id) {
  const b = String(id || "").slice(0, 2).toUpperCase();
  return { AL: "Atlantic", EP: "East Pacific", CP: "Central Pacific" }[b] || b || "—";
}

/**
 * Saffir–Simpson from max wind in knots (NHC convention) plus the NHC class
 * letters for the sub-storm stages.
 */
export function stormCategory(windKt, classification) {
  // Number(null) is 0 — a missing intensity must stay missing, not "calm".
  const w = windKt == null || windKt === "" ? NaN : Number(windKt);
  const cls = String(classification || "").toUpperCase();
  if (!Number.isFinite(w)) {
    if (cls === "EX") return { label: "Extratropical", cls: "info" };
    return { label: "Disturbance", cls: "info" };
  }
  if (w >= 137) return { label: "Cat 5 hurricane", cls: "crit" };
  if (w >= 113) return { label: "Cat 4 hurricane", cls: "crit" };
  if (w >= 96) return { label: "Cat 3 hurricane (major)", cls: "crit" };
  if (w >= 83) return { label: "Cat 2 hurricane", cls: "warn" };
  if (w >= 64) return { label: "Cat 1 hurricane", cls: "warn" };
  if (w >= 34) return { label: cls === "SD" ? "Subtropical storm" : "Tropical storm", cls: "warn" };
  return { label: cls === "SD" ? "Subtropical depression" : "Tropical depression", cls: "info" };
}

/** NHC CurrentStorms.json → display storms. Defensive: strings or numbers. */
export function normalizeNhc(json) {
  const storms = (json && Array.isArray(json.storms)) ? json.storms : [];
  return storms
    .map(s => {
      const lat = Number(s.latitude), lng = Number(s.longitude);
      const rawWind = s.intensity == null || s.intensity === "" ? NaN : Number(s.intensity);
      const windKt = rawWind;
      const cat = stormCategory(Number.isFinite(windKt) ? windKt : null, s.classification);
      return {
        id: String(s.id || s.name || Math.random()),
        name: String(s.name || "Unnamed").toUpperCase(),
        basin: basinOf(s.id),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        windKt: Number.isFinite(windKt) ? windKt : null,
        pressure: Number.isFinite(Number(s.pressure)) ? Number(s.pressure) : null,
        movement: [s.movementDir, s.movementSpeed].filter(v => v != null && v !== "").join(" / "),
        label: cat.label,
        cls: cat.cls,
        source: "NHC",
        updated: s.lastUpdate || null
      };
    })
    .filter(s => s.lat != null && s.lng != null);
}

/**
 * GDACS events (the app's event store) with category TC → display storms.
 * GDACS titles look like "Tropical Cyclone KIRK-24".
 */
export function normalizeGdacsTc(events) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || !/tropical cyclone|typhoon|hurricane|cyclone/i.test(e.title || "")) continue;
    if (e.lat == null || e.lng == null) continue;
    const m = /(?:Tropical Cyclone|Typhoon|Hurricane|Cyclone)\s+([A-Z0-9-]+)/i.exec(e.title || "");
    out.push({
      id: "gdacs-" + (e.id || e.title),
      name: (m ? m[1] : e.title).toUpperCase(),
      basin: "Global (GDACS)",
      lat: e.lat,
      lng: e.lng,
      windKt: null,
      pressure: null,
      movement: "",
      label: "Tropical cyclone",
      cls: e.severity === "crit" ? "crit" : e.severity === "warn" ? "warn" : "info",
      source: "GDACS",
      updated: e.updated || null
    });
  }
  return out;
}
