/**
 * City lights — NASA GIBS "VIIRS City Lights 2012" (Black Marble) tiles.
 * Free WMTS, no key, no proxy: tiles are plain <img> requests, covered by the
 * page CSP's img-src https:. The layer is one L.tileLayer registered into the
 * map-layers toggle machinery, so it adds/removes like any other layer.
 */

import { map } from "./map-engine.js";
import { registerMapLayer } from "./map-layers.js";

const GIBS_CITY_LIGHTS =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg";

export function initCityLights() {
  if (!map || typeof L === "undefined") return;
  const tiles = L.tileLayer(GIBS_CITY_LIGHTS, {
    minZoom: 1,
    maxZoom: 8,
    maxNativeZoom: 8,
    opacity: 0.85,
    keepBuffer: 1,
    updateWhenIdle: true,
    maxCache: 48,
    /* zIndex 2: above the base map (1), below the borders/labels reference layer (3) */
    zIndex: 2,
    /* `screen` blending turns the tiles' black background transparent, so the
       base map's country borders and region names stay visible underneath the
       lights instead of being buried by an opaque black layer. */
    className: "city-lights-layer",
    attribution: "NASA Black Marble / EOSDIS GIBS"
  });
  registerMapLayer("cityLights", tiles);
}
