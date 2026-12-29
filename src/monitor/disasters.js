/**
 * Disaster alert feed (GDACS) — RSS XML fetched via proxy text and parsed
 * with DOMParser. No API key needed.
 */

import { $, esc, escAttr, safeHref } from "./utils.js";
import { fetchText } from "./net.js";
import { setGDACS } from "./map-layers.js";
import { logWorldEvent } from "./events.js";
import { setThreatInput } from "./threat-level.js";

/** GDACS event type → glyph, so the panel reads at a glance. */
const TYPE_ICON = { EQ: "🌎", TC: "🌀", FL: "🌊", VO: "🌋", WF: "🔥", DR: "🏜" };
const TYPE_NAME = { EQ: "Earthquake", TC: "Cyclone", FL: "Flood", VO: "Volcano", WF: "Wildfire", DR: "Drought" };

/**
 * GDACS RSS. Note the real element names: the alert tier is
 * `gdacs:alertlevel` (Green/Orange/Red), the event kind is `gdacs:eventtype`
 * and coordinates live in `<geo:lat>` / `<geo:long>` — an earlier version of
 * this module read `gdacs:severity` and `geo:lon`, which do not exist in the
 * feed, so every item lost its severity and its map position.
 */
export async function fetchGDACS() {
  try {
    const xml = await fetchText("gdacs", "https://www.gdacs.org/xml/rss.xml", { timeout: 12000 });
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    const txt = (node, sel) => {
      const el = node.querySelector(sel);
      return el && el.textContent ? el.textContent.trim() : "";
    };
    const items = [...(doc.querySelectorAll("item") || [])].map(item => {
      const lat = parseFloat(txt(item, "geo\\:lat, lat"));
      const lng = parseFloat(txt(item, "geo\\:long, geo\\:lon, lon"));
      const type = txt(item, "gdacs\\:eventtype").toUpperCase();
      const it = {
        title: txt(item, "title"),
        pubDate: txt(item, "pubDate"),
        link: txt(item, "link") || "https://www.gdacs.org/",
        // `gdacs:severity` is a magnitude element (value/unit attrs) — the
        // alert tier we want for colour coding is `gdacs:alertlevel`.
        severity: txt(item, "gdacs\\:alertlevel, alertlevel") || txt(item, "gdacs\\:severity, severity"),
        type,
        kind: TYPE_NAME[type] || "Hazard",
        icon: TYPE_ICON[type] || "⚠",
        country: txt(item, "gdacs\\:country"),
        eventId: txt(item, "gdacs\\:eventid"),
        severityText: txt(item, "gdacs\\:severity"),
        population: txt(item, "gdacs\\:population")
      };
      if (isFinite(lat) && isFinite(lng)) { it.lat = lat; it.lng = lng; }
      return it;
    });
    const clean = items.filter(i => i.title);
    setGDACS(clean);
    return clean;
  } catch { /* recorded by fetchText */ }
  // Unreachable. Callers distinguish this from a clean-but-empty fetch.
  return null;
}

/**
 * GDACS RSS titles read "Green earthquake (Magnitude 6.8M, Depth:10km) in
 * Chile 26 Km From Ovalle" — the colour word is the alert level (already on
 * the badge) and the parenthesis is data (belongs in meta). The panel shows
 * the place, not the schema (screenshot review).
 */
export function splitGdacsTitle(raw) {
  let t = String(raw || "").replace(/^(Green|Orange|Red|Yellow)\s+/i, "");
  /* The parenthesis can sit anywhere ("earthquake (Magnitude 6.8M, Depth:10km)
     in Mexico …") — extract it wherever it is and let the title keep the place. */
  let badge = "";
  t = t.replace(/\(([^)]*)\)/g, (_, inside) => {
    const mag = /Magnitude\s*([\d.]+)\s*M?/i.exec(inside);
    const dep = /Depth:?\s*([\d.]+)\s*km/i.exec(inside);
    badge = [mag ? "M" + mag[1] : "", dep ? Math.round(Number(dep[1])) + "km" : ""].filter(Boolean).join(" · ");
    return " ";
  });
  /* GDACS quake titles embed "30/11/2026 13:36 UTC, " — the panel's meta already
     carries a date, and keeping both squeezed the title down to "Ea… i…"
     (found in the post-fix screenshot). */
  t = t.replace(/\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}\s*UTC,?\s*/gi, " ");
  t = t.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  if (t && /[a-z]/.test(t[0])) t = t[0].toUpperCase() + t.slice(1);
  return { title: t, badge };
}

export function renderGDACS(items) {
  const el = $("gdacsList");
  if (!el) return;
  // null = the feed itself was unreachable — never present that as a quiet world.
  if (items == null) {
    el.innerHTML = '<div class="panel-empty">GDACS unreachable — retrying…</div>';
    return;
  }
  if (!items.length) {
    el.innerHTML = '<div class="panel-empty">No recent GDACS alerts</div>';
    return;
  }
  let html = "";
  let red = 0;
  let orange = 0;
  for (const it of items.slice(0, 14)) {
    const lvl = (it.severity || "").toLowerCase();
    const cls = lvl.includes("red") ? "crit" : lvl.includes("orange") ? "warn" : lvl.includes("green") ? "ok" : "info";
    const sev = lvl.includes("red") ? "crit" : lvl.includes("orange") ? "warn" : "info";
    if (sev === "crit") red++;
    if (sev === "warn") orange++;
    // Only Orange/Red alerts are newsworthy enough for the live event stream.
    if (sev !== "info") {
      logWorldEvent({
        cat: it.kind ? it.kind.toUpperCase() : "DISASTER",
        sev,
        title: it.title,
        // GDACS publishes a date; when it is missing the record is marked
        // time-unknown rather than stamped with the poll time.
        time: it.pubDate ? (Date.parse(it.pubDate) || null) : null,
        key: "gd" + (it.eventId || it.title),
        source: "GDACS",
        sourceUrl: "https://www.gdacs.org/",
        url: it.link || "https://www.gdacs.org/",
        lat: it.lat,
        lng: it.lng,
        country: it.country,
        summary: [it.severity, it.severityText, it.population ? it.population + " people in the alert area" : ""]
          .filter(Boolean).join(" · "),
        quality: "official"
      });
    }
    /* Compact meta: a rounded badge + the date without its weekday — the long
       version stole the title's width (screenshot review). */
    const meta = [splitGdacsTitle(it.title).badge, String(it.pubDate || "").replace(/^[A-Za-z]{3},\s*/, "").slice(0, 11)]
      .filter(Boolean).join(" · ");
    const href = safeHref(it.link || "https://www.gdacs.org/");
    html += '<div class="gdacs-row">' +
      '<span class="gdacs-level ' + cls + '" title="' + escAttr((it.severity || "unknown") + " — " + (it.kind || "")) + '">' + esc(it.icon || "⚠") + "</span>" +
      '<span class="gdacs-title"><a href="' + href + '" target="_blank" rel="noopener">' + esc(splitGdacsTitle(it.title).title) + "</a></span>" +
      '<span class="gdacs-meta">' + esc(meta) + "</span></div>";
  }
  el.innerHTML = html;
  // Orange counts half a step so a wave of flood warnings still moves the dial.
  setThreatInput("redAlerts", red + (orange ? Math.min(1, orange / 4) : 0));
}