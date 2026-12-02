/**
 * Stock quote parsing — pure (tests/market-model.test.mjs).
 *
 * Yahoo Finance's `spark` endpoint is free and keyless and answers for a batch
 * of symbols in one request. The meta carries the real
 * `regularMarketChangePercent` against the previous close — no fake
 * "vs open" relabelling. The panel labels the quotes "delayed" because free
 * equity quotes are exchange-delayed; that honesty lives in the UI text.
 */

/** spark JSON → quotes. Symbols without a finite price are dropped. */
export function parseSpark(json) {
  const out = [];
  const results = (json && json.spark && Array.isArray(json.spark.result)) ? json.spark.result : [];
  for (const r of results) {
    const meta = (r.response && r.response[0] && r.response[0].meta) || {};
    const price = Number(meta.regularMarketPrice);
    if (!Number.isFinite(price)) continue;
    const chg = Number(meta.regularMarketChangePercent);
    out.push({
      symbol: String(r.symbol || meta.symbol || "?").toUpperCase(),
      price,
      changePct: Number.isFinite(chg) ? chg : null,
      prevClose: Number.isFinite(Number(meta.chartPreviousClose)) ? Number(meta.chartPreviousClose) : null,
      dayHigh: Number.isFinite(Number(meta.regularMarketDayHigh)) ? Number(meta.regularMarketDayHigh) : null,
      dayLow: Number.isFinite(Number(meta.regularMarketDayLow)) ? Number(meta.regularMarketDayLow) : null,
      volume: Number.isFinite(Number(meta.regularMarketVolume)) ? Number(meta.regularMarketVolume) : null
    });
  }
  return out;
}

/** One display row: "NVDA  156.67  +2.70%". */
export function quoteLine(q) {
  const chg = q.changePct != null
    ? (q.changePct >= 0 ? "+" : "") + q.changePct.toFixed(2) + "%"
    : "—";
  return { text: q.symbol + "  " + q.price.toFixed(2) + "  " + chg, up: (q.changePct ?? 0) > 0, down: (q.changePct ?? 0) < 0 };
}
