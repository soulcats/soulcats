import { test } from "node:test";
import assert from "node:assert/strict";
import { allocate, epochWindow, usdToWei, formatHype, hypeToWei } from "../src/econ.js";

test("epoch window covers current plus rollover", () => {
  assert.deepEqual(epochWindow(0, 3), [0]);
  assert.deepEqual(epochWindow(1, 3), [1]);
  assert.deepEqual(epochWindow(5, 3), [3, 4, 5]);
});

test("allocate: 40% even, 60% by usage, never over budget", () => {
  const budget = 10n ** 18n; // 1 HYPE
  const rows = allocate(budget, [1, 2, 3, 4], [{ tokenId: 1, wei: 3n }, { tokenId: 2, wei: 1n }], 40);
  const byId = Object.fromEntries(rows.map((r) => [r.tokenId, r.wei]));
  assert.equal(byId[3], budget * 40n / 100n / 4n); // idle souls get only the base
  assert.ok(byId[1] > byId[2] && byId[2] > byId[3]);
  assert.ok(rows.reduce((s, r) => s + r.wei, 0n) <= budget);
});

test("allocate: no usage splits evenly", () => {
  const rows = allocate(1000n, [1, 2], [], 40);
  assert.equal(rows[0].wei, rows[1].wei);
  assert.ok(rows[0].wei * 2n <= 1000n);
});

test("usd to wei and formatting", () => {
  assert.equal(usdToWei(30, 30), 10n ** 18n);
  assert.equal(usdToWei(0, 30), 0n);
  assert.equal(formatHype(1234500000000000000n, 3), "1.234");
  assert.equal(hypeToWei(0.002), 2000000000000000n);
});
