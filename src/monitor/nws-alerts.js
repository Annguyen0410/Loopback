/**
 * Severe weather alerts — US National Weather Service (api.weather.gov).
 *
 * Keyless and free; NWS publishes, revises and cancels alerts within seconds,
 * so the 60 s poll is a real-time stream. Every alert is normalized by
 * nws-alert-model.mjs, drawn as its official polygon on the map (the
 * "Storms" layer's data used to be inferred from Open-Meteo conditions), listed
 * in the INTEL sidebar, and pushed into the normalized event store so the
 * EVENTS tab, timeline, palette search and watch rules see it like any other
 * record. GDACS stays the global source; this one is labelled US/NWS.
 */

import { $, esc, escAttr, safeHref } from "./utils.js";
import { fetchJSON } from "./net.js";
import { setNwsAlerts } from "./map-layers.js";
import { logWorldEvent } from "./events.js";
import { setThreatInput } from "./threat-level.js";
import { normalizeAlerts, alertsSummary } from "./nws-alert-model.mjs";

/* Extreme + Severe only: a nationwide flood-watch listing would bury a tornado
   warning. The model keeps the three-level scale, the query keeps the noise out. */
const ALERTS_URL =
  "https://api.weather.gov/alerts/active?status=actual&severity=Extreme%2CSevere";

let lastItems = null;

export async function fetchNwsAlerts() {
  try {
    const data = await fetchJSON("nws.alerts", ALERTS_URL, { timeout: 12000 });
    const items = normalizeAlerts(data, { max: 40 });
    lastItems = items;
    renderNwsAlerts(items);
    setNwsAlerts(items);
    // Worst-first already; only warn/crit rows wake the live event stream.
    for (const it of items) {
      if (it.sev === "info") continue;
      logWorldEvent({
        cat: "WEATHER",
        sev: it.sev,
        title: it.event + " — " + it.headline,
        key: "nws|" + it.id,
        source: "NWS",
        sourceUrl: it.url || undefined,
        url: it.url || undefined,
        lat: it.lat != null ? it.lat : undefined,
        lng: it.lng != null ? it.lng : undefined,
        country: "US",
        time: it.onset || undefined,
        summary: it.area || undefined,
      });
    }
    const s = alertsSummary(items);
    setThreatInput("nwsAlerts", s.crit * 2 + s.warn);
    const dot = $("dotNws");
    if (dot) dot.style.display = items.length ? "" : "none";
    return items;
  } catch {
    // null = the feed itself is unreachable — never a quiet panel.
    lastItems = null;
    renderNwsAlerts(null);
    setNwsAlerts([]);
    return null;
  }
}

export function renderNwsAlerts(items) {
  const el = $("nwsList");
  if (!el) return;
  if (items == null) {
    el.innerHTML = '<div class="panel-empty">NWS unreachable — retrying…</div>';
    return;
  }
  if (!items.length) {
    el.innerHTML = '<div class="panel-empty">No active extreme/severe US alerts</div>';
    return;
  }
  let html = "";
  for (const it of items.slice(0, 12)) {
    const cls = it.sev === "crit" ? "crit" : it.sev === "warn" ? "warn" : "info";
    const href = it.url ? escAttr(safeHref(it.url)) : "#";
    const meta = [it.severity, it.area].filter(Boolean).join(" · ");
    /* NWS headlines already start with the event name — "Winter Storm Watch —
       Winter Storm Watch issued…" reads like a stutter (screenshot review). */
    const head = String(it.headline || "");
    const repeats = head.toLowerCase().startsWith(String(it.event || "").toLowerCase());
    const line = repeats && head ? head : [it.event, head].filter(Boolean).join(" — ");
    html +=
      '<div class="fin-row">' +
      '<span class="gdacs-level ' + cls + '" title="' + escAttr(meta) + '">' + it.icon + "</span>" +
      '<span class="gdacs-title"><a href="' + href + '" target="_blank" rel="noopener">' +
      esc(line) + "</a></span>" +
      "</div>";
  }
  el.innerHTML = html;
}

export function nwsItems() { return lastItems || []; }
