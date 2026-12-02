import { test } from "node:test";
import assert from "node:assert/strict";

import { parseSpark, quoteLine } from "../src/monitor/market-model.mjs";

const SPARK = {
  spark: {
    result: [
      { symbol: "AAPL", response: [{ meta: { symbol: "AAPL", regularMarketPrice: 227.15, regularMarketChangePercent: -0.82, chartPreviousClose: 229.03, regularMarketVolume: 41250000 } }] },
      { symbol: "NVDA", response: [{ meta: { symbol: "NVDA", regularMarketPrice: 156.67, regularMarketChangePercent: 2.701, chartPreviousClose: 152.55 } }] },
      { symbol: "GONE", response: [{ meta: {} }] }
    ]
  }
};

test("spark parses to quotes and drops symbols without a price", () => {
  const q = parseSpark(SPARK);
  assert.equal(q.length, 2);
  assert.equal(q[0].symbol, "AAPL");
  assert.equal(q[1].price, 156.67);
  assert.equal(q[1].prevClose, 152.55);
  assert.equal(q[0].volume, 41250000);
});

test("change percent is the real one against previous close", () => {
  const q = parseSpark(SPARK);
  assert.equal(q[0].changePct, -0.82);
  const down = quoteLine(q[0]);
  assert.equal(down.down, true);
  assert.ok(down.text.startsWith("AAPL  227.15  -0.82%"), down.text);
  const up = quoteLine(q[1]);
  assert.equal(up.up, true);
  assert.ok(up.text.includes("+2.70%"), up.text);
});

test("garbage input yields no quotes instead of throwing", () => {
  assert.deepEqual(parseSpark(null), []);
  assert.deepEqual(parseSpark({}), []);
  assert.deepEqual(parseSpark({ spark: { result: "not-an-array" } }), []);
});
