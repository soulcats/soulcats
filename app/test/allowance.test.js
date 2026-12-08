// A cat minted after the latest epoch has no allowance row yet. It must still be able to talk
// (on the grace allowance) instead of being told it has eaten its allowance before saying a word.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
const { getStore } = await import("../src/store.js");
const { available } = await import("../src/agent.js");
const { hypeToWei } = await import("../src/econ.js");
const { cfg } = await import("../src/config.js");

const grace = hypeToWei(cfg.graceAllowanceHype);

test("a cat minted after the last epoch gets the grace allowance", async () => {
  const s = await getStore();
  await s.setMeta("current_epoch", 21);
  await s.setAllowances(21, [{ tokenId: 1, wei: 1000n }, { tokenId: 2, wei: 1000n }]);
  const st = await available(s, 7); // minted after epoch 21 was posted
  assert.equal(st.granted, grace);
  assert.ok(st.available > 0n);
});

test("a cat with an allowance keeps its own allowance, not the grace one", async () => {
  const s = await getStore();
  await s.setMeta("current_epoch", 21);
  await s.setAllowances(21, [{ tokenId: 1, wei: 1000n }]);
  const st = await available(s, 1);
  assert.equal(st.granted, 1000n);
});

test("the grace allowance is metered: once used up the cat waits for the next epoch", async () => {
  const s = await getStore();
  await s.setMeta("current_epoch", 21);
  await s.setAllowances(21, [{ tokenId: 1, wei: 1000n }]);
  await s.addUsage(21, 9, grace);
  const st = await available(s, 9);
  assert.ok(st.available <= 0n);
});
