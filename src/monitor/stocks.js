/**
 * Stocks panel — indices leaders + big tech from Yahoo Finance's free,
 * keyless `spark` batch endpoint (one request for every symbol). The quotes
 * carry the real change against the previous close. Equity quotes from free
 * feeds are exchange-delayed; the panel header says so. Poll every 2 minutes.
 */

import { $, esc } from "./utils.js";
import { fetchJSON } from "./net.js";
import { parseSpark, quoteLine } from "./market-model.mjs";

const SPARK_URL =
  "https://query1.finance.yahoo.com/v7/finance/spark?symbols=AAPL,MSFT,NVDA,TSLA,GOOGL,AMZN,META&range=1d&interval=5m";

function render(quotes) {
  const el = $("stockList");
  if (!el) return;
  const dot = $("dotStocks");
  if (dot) dot.style.display = quotes.length ? "" : "none";
  if (!quotes.length) {
    el.innerHTML = '<div class="popup-place">No quotes right now — the free feed is rate-limited; retrying.</div>';
    return;
  }
  el.innerHTML = quotes.map(q => {
    const l = quoteLine(q);
    return '<div class="popup-place"><span class="fin-item' + (l.up ? " up" : l.down ? " down" : "") + '">' +
      esc(l.text) + "</span></div>";
  }).join("");
}

async function fetchQuotes() {
  try {
    const data = await fetchJSON("yahoo.spark", SPARK_URL, { timeout: 12000 });
    render(parseSpark(data));
  } catch {
    render([]);
  }
}

export function initStocks() {
  fetchQuotes();
  setInterval(fetchQuotes, 2 * 60 * 1000);
}
