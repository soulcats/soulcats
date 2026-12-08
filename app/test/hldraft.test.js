// The cat's trade drafts on the holder's own Hyperliquid account: whatever the model says, only clean, checkable
// shapes come out (the trading service still validates every field and the holder still signs it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDraft } from "../src/trading.js";

test("orders, closes, TP/SL and automations come out in the shape the trader checks", () => {
  const o = parseDraft('Sure! {"kind":"order","coin":"ETH","side":"LONG","usd":"50","leverage":3,"type":"market","slPct":5,"note":"Drafted, check it"}');
  assert.deepEqual(o, { kind: "order", note: "Drafted, check it", payload: { coin: "ETH", side: "long", usd: 50, leverage: 3, type: "market", limitPx: null, tpPct: null, slPct: 5 } });
  assert.equal(parseDraft('{"kind":"close","coin":"BTC"}').payload.pct, 100);
  assert.deepEqual(parseDraft('{"kind":"protect","coin":"SOL","tpPct":10}').payload, { coin: "SOL", tpPct: 10, slPct: null });
  const dca = parseDraft('{"kind":"automation","automation":{"kind":"dca","coin":"ETH","usd":20,"everyHours":24}}').payload;
  assert.deepEqual(dca, { kind: "dca", coin: "ETH", side: "long", usd: 20, leverage: 1, everyHours: 24, runs: 10 });
  const trig = parseDraft('{"kind":"automation","automation":{"kind":"trigger","coin":"BTC","when":"Below","price":90000,"usd":50,"leverage":2}}').payload;
  assert.equal(trig.when, "below"); assert.equal(trig.then, "open");
  assert.equal(parseDraft('{"kind":"automation","automation":{"kind":"trail","coin":"ETH","trailPct":4}}').payload.trailPct, 4);
});

test("anything else becomes a question, never an order", () => {
  for (const t of ["no json here", '{"kind":"order","coin":"$$$","usd":50}', '{"kind":"withdraw","coin":"ETH"}', '{"kind":"automation","automation":{"kind":"martingale","coin":"ETH"}}', "{broken"]) {
    assert.equal(parseDraft(t).kind, "none", t);
  }
  assert.equal(parseDraft('{"kind":"none","note":"Which coin?"}').note, "Which coin?");
});
