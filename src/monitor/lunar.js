/**
 * Lunar calendar widget — today's âm lịch date, can-chi year and moon phase.
 * Pure math (lunar-model.mjs), no network: this panel is correct even fully
 * offline, and the hourly re-render costs nothing.
 */

import { $, esc } from "./utils.js";
import { solarToLunar, canChiYear, moonPhase, phaseGlyph } from "./lunar-model.mjs";

function render() {
  const now = new Date();
  const l = solarToLunar(now.getDate(), now.getMonth() + 1, now.getFullYear());
  const p = moonPhase(now);

  const glyph = $("lunarGlyph");
  const date = $("lunarDate");
  const year = $("lunarYear");
  const panel = $("lunarPanel");

  if (glyph) glyph.textContent = phaseGlyph(p.frac);
  if (date) date.textContent = l.day + "/" + l.month;
  if (year) year.textContent = canChiYear(l.year) + (l.leap ? " (nhuận)" : "");
  if (panel) {
    const nextFull = new Date((p.lastNewMoon ? p.lastNewMoon.getTime() : 0) + 14.765 * 86400000);
    panel.title =
      "Âm lịch: " + l.day + "/" + l.month + "/" + l.year + (l.leap ? " (tháng nhuận)" : "") + "\n" +
      p.name + " · " + Math.round(p.illum * 100) + "% sáng · ngày " + p.age.toFixed(1) + "\n" +
      "Trăng tròn kế tiếp ~ " + nextFull.toLocaleDateString() + "\n" +
      "Trăng non kế tiếp " + p.nextNewMoon.toLocaleDateString();
  }
}

export function initLunar() {
  render();
  setInterval(render, 60 * 60 * 1000);
}
