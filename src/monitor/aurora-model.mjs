/**
 * Aurora-oval extraction from NOAA SWPC's OVATION grid — pure functions for
 * tests (`tests/aurora-model.test.mjs`).
 *
 * The OVATION product is a global 1° grid of `[lng, lat, intensity]` points —
 * about 65,000 of them, refreshed every few minutes. Drawing that as markers
 * would cost the map its RAM and the GPU its texture budget for a shape that is
 * really just two rings around the poles. This module reduces the grid to the
 * oval bands: for every longitude, the equatorward and poleward edge where the
 * aurora probability crosses `threshold`, assembled into closed rings.
 */

/** Intensity is the aurora probability in percent; 10 is SWPC's practical line. */
export const DEFAULT_THRESHOLD = 10;

/**
 * Grid → rings. Returns `{ north, south }`, each an array of rings; a ring is
 * an array of `[lat, lng]` (Leaflet order) walking the equatorward edge forward
 * and the poleward edge back. Longitude gaps split the oval into several rings
 * instead of drawing a line across the world.
 */
export function extractOval(coordinates, { threshold = DEFAULT_THRESHOLD } = {}) {
  const pts = Array.isArray(coordinates) ? coordinates : [];
  /* lng (0..359) -> { eq: equatorward edge, po: poleward edge } per hemisphere */
  const north = new Map();
  const south = new Map();
  for (const p of pts) {
    if (!Array.isArray(p) || p.length < 3) continue;
    const lng = p[0], lat = p[1], intensity = p[2];
    if (!(intensity > threshold)) continue;
    const isNorth = lat >= 0;
    const bin = isNorth ? north : south;
    const cur = bin.get(lng);
    /* "equatorward" is the SMALLER latitude up north and the LARGER one down
       south — flipping it here keeps ringsFromBins orientation-agnostic. */
    if (!cur) bin.set(lng, { eq: lat, po: lat });
    else {
      if (isNorth ? lat < cur.eq : lat > cur.eq) cur.eq = lat;
      if (isNorth ? lat > cur.po : lat < cur.po) cur.po = lat;
    }
  }
  return { north: ringsFromBins(north), south: ringsFromBins(south) };
}

/** Contiguous longitude runs → closed Leaflet rings (equatorward out, poleward back). */
function ringsFromBins(bins) {
  const lngs = [...bins.keys()].sort((a, b) => a - b);
  const rings = [];
  let run = [];
  const closeRun = () => {
    if (run.length >= 2) {
      const fwd = run.map(l => [bins.get(l).eq, l]);
      const back = run.slice().reverse().map(l => [bins.get(l).po, l]);
      rings.push([...fwd, ...back]);
    }
    run = [];
  };
  for (let i = 0; i < lngs.length; i++) {
    if (i > 0 && lngs[i] !== lngs[i - 1] + 1) closeRun();
    run.push(lngs[i]);
  }
  closeRun();
  return rings;
}

/** One line for the space-weather panel: which pole has an oval and how fresh it is. */
export function ovalLabel({ north, south }, observed) {
  const parts = [];
  if (north && north.length) parts.push("north");
  if (south && south.length) parts.push("south");
  if (!parts.length) return "Aurora oval: none above threshold";
  return "Aurora oval: " + parts.join(" + ") + (observed ? " · observed " + String(observed).slice(0, 16) + " UTC" : "");
}
