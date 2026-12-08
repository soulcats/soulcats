// The store must not trust a reveal counter left over from an old contract: if what it synced
// doesn't match the chain, it rebuilds the reveals from the chain.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
const { getStore } = await import("../src/store.js");
const { syncReveals } = await import("../src/worker.js");

const SEED = "0x" + "ab".repeat(32);
const chain = (batches) => ({ batchCount: async () => BigInt(batches.length), batchAt: async (i) => batches[i] });

test("stale reveal state from an old contract is rebuilt from the chain", async () => {
  const s = await getStore();
  // what the old contract left behind: one batch synced, cat #1 revealed with an old seed
  await s.setMeta("batches_synced", 1);
  await s.setMeta("revealed_upto", 1);
  await s.setTraitSeeds([{ tokenId: 1, seed: "0x" + "11".repeat(32) }]);
  await syncReveals(s, chain([{ firstId: 1, lastId: 7, seed: SEED }]));
  assert.equal(Number(await s.getMeta("revealed_upto")), 7);
  assert.equal(Number(await s.getMeta("batches_synced")), 1);
  for (let id = 1; id <= 7; id++) assert.ok(await s.traitSeed(id), `cat #${id} has traits`);
  assert.notEqual((await s.traitSeed(1)).seed, "0x" + "11".repeat(32));
});

test("a store that matches the chain is left alone and picks up new batches", async () => {
  const s = await getStore();
  const before = (await s.traitSeed(3)).seed;
  await syncReveals(s, chain([{ firstId: 1, lastId: 7, seed: SEED }, { firstId: 8, lastId: 9, seed: "0x" + "cd".repeat(32) }]));
  assert.equal(Number(await s.getMeta("revealed_upto")), 9);
  assert.equal((await s.traitSeed(3)).seed, before);
  assert.ok(await s.traitSeed(9));
});
