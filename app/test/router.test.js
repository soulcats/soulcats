import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../src/router.js";
import { systemPrompt } from "../src/agent.js";
import { rollTraits, unrevealed } from "../public/render.js";

test("lanes", () => {
  assert.equal(classify("write a solidity function that splits fees", "muse"), "smith");
  assert.equal(classify("what's the hype price doing", "muse"), "seer");
  assert.equal(classify("write me a poem about the river", "oracle"), "muse");
  assert.equal(classify("hi", "oracle"), "herald");
  assert.equal(classify("why would a treasury cap its epoch budget at five percent of balance", "herald"), "oracle");
});

test("system prompt reflects reveal state", () => {
  assert.match(systemPrompt(unrevealed(3), "herald"), /still in the box/);
  const T = rollTraits(3, "0x" + "ab".repeat(32));
  assert.match(systemPrompt(T, "muse"), new RegExp(T.name));
});

import { costOf } from "../src/router.js";
test("cost from usage", () => {
  // 1M input + 1M output on Haiku 5.5 = $0.10 + $0.50
  assert.ok(Math.abs(costOf("claude-haiku-5-5", { input_tokens: 1e6, output_tokens: 1e6 }) - 0.6) < 1e-9);
  // Sonnet: 1,000 in + 200 out = 0.002 + 0.002
  assert.ok(Math.abs(costOf("claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 200 }) - 0.004) < 1e-9);
});

test("system prompt includes a fresh HYPE price when given", () => {
  const T = rollTraits(3, "0x" + "ab".repeat(32));
  const p = systemPrompt(T, "seer", { usd: 31.2345, at: new Date("2026-11-27T05:40:00Z") });
  assert.match(p, /\$31\.23 at 05:40 UTC on 2026-11-27/);
  assert.match(systemPrompt(T, "seer", null), /cannot browse or fetch live prices/);
});
