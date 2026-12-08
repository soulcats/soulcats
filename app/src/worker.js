// Worker service: indexes ownership, tracks the HYPE price, assigns traits after the reveal,
// and posts one Bowl epoch per hour (allowances + budget to the compute wallet).
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { cfg } from "./config.js";
import { pub, read, transferEvent, traitSeedOf, batchSeedOf, commitOf, keeperWallet, revealerWallet, soulsAbi, obolAbi, hashText } from "./chain.js";
import { getStore } from "./store.js";
import { assignBatch } from "./souls.js";
import { allocate, formatHype } from "./econ.js";
import { signEpoch } from "./pqsign.js";

const ZERO = "0x" + "0".repeat(64);
const log = (...a) => console.log("[worker]", ...a);

/** Index Transfer events in chunks so we always know who holds which cat. */
export async function indexTransfers(store) {
  const latest = await read.block();
  let from = BigInt((await store.getMeta("indexed_block")) ?? (cfg.deployBlock > 0n ? cfg.deployBlock - 1n : -1n)) + 1n;
  while (from <= latest) {
    const to = from + cfg.indexChunk - 1n < latest ? from + cfg.indexChunk - 1n : latest;
    const logs = await pub.getLogs({ address: cfg.soulsAddress, event: transferEvent, fromBlock: from, toBlock: to });
    for (const l of logs) await store.setOwner(Number(l.args.tokenId), l.args.to, l.blockNumber);
    await store.setMeta("indexed_block", to.toString());
    if (logs.length) log(`indexed ${logs.length} transfers up to block ${to}`);
    from = to + 1n;
  }
}

/** HYPE/USD mid from Hyperliquid's public info API (used to convert model bills into HYPE). */
export async function refreshPrice(store) {
  try {
    const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "allMids" }) });
    const mids = await r.json();
    const p = Number(mids?.HYPE);
    if (p > 0) { await store.setMeta("hype_usd", p); await store.setMeta("hype_usd_at", Date.now()); }
  } catch (e) { log("price fetch failed:", e.message); }
}

/** Copy newly revealed batches from the chain into the store (trait seeds + 1/1s). */
let checkedAt = -1; // the synced-batch count last confirmed against the chain, so each count is checked once
export async function syncReveals(store, chain = read) {
  const onChain = Number(await chain.batchCount());
  let done = Number((await store.getMeta("batches_synced")) || 0);
  // Don't trust the stored count blindly: after a contract switch it can describe the old contract's
  // batches. If the last batch we synced isn't the chain's, rebuild every batch from the chain
  // (re-applying a batch writes the same traits, so this is safe to repeat).
  if (done > 0 && done !== checkedAt) {
    const last = done <= onChain ? await chain.batchAt(done - 1) : null;
    if (!last || (await store.getMeta(`batch_seed_${done - 1}`)) !== last.seed) {
      log(`stored reveals (${done} batches) don't match the chain (${onChain}); rebuilding from the chain`);
      done = 0;
      await store.setMeta("ones_used", 0);
      await store.setMeta("revealed_upto", 0);
      await store.setMeta("batches_synced", 0);
    }
  }
  let onesUsed = Number((await store.getMeta("ones_used")) || 0);
  while (done < onChain) {
    const b = await chain.batchAt(done);
    const r = assignBatch(b.firstId, b.lastId, b.seed, traitSeedOf, onesUsed);
    await store.setTraitSeeds(r.rows);
    onesUsed = r.onesUsed;
    await store.setMeta("ones_used", onesUsed);
    await store.setMeta("revealed_upto", b.lastId);
    await store.setMeta(`batch_seed_${done}`, b.seed);
    await store.setMeta("batches_synced", ++done);
    const ones = r.rows.filter((x) => x.one);
    log(`opened #${b.firstId}–#${b.lastId}${ones.length ? ` · 1/1: ${ones.map((x) => `#${x.tokenId} ${x.one}`).join(", ")}` : ""}`);
  }
  checkedAt = done;
}

/** The reveal bot: close a batch of fresh mints, then publish its committed seed as soon as the chain allows.
 *  On an Arbitrum chain like Elysium, the contract's block.number is the parent chain's block number, not the
 *  L2 one RPCs report, so instead of counting blocks we simulate reveal() until it stops saying "not ready". */
let revealing = false;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export async function autoReveal() {
  if (revealing) return;
  revealing = true;
  try {
    const w = revealerWallet(), at = { address: cfg.soulsAddress, abi: soulsAbi };
    const schedule = async () => {
      const h = await w.writeContract({ ...at, functionName: "scheduleReveal", gas: 150_000n });
      const rc = await pub.waitForTransactionReceipt({ hash: h });
      if (rc.status !== "success") throw new Error(`scheduleReveal reverted: ${h}`);
    };
    const [minted, upTo, pb] = await Promise.all([read.totalMinted(), read.revealedUpTo(), read.pendingBlock()]);
    if (pb === 0n) {
      if (minted <= upTo) return;
      await schedule();
    }
    const n = Number(await read.batchCount());
    const seed = batchSeedOf(cfg.revealMaster, n);
    if (commitOf(seed) !== (await read.seedCommit())) throw new Error("REVEAL_MASTER doesn't match the on-chain commitment; not revealing");
    const args = [seed, commitOf(batchSeedOf(cfg.revealMaster, n + 1))];
    for (let tries = 0; tries < 90; tries++) {
      try {
        await pub.simulateContract({ account: w.account, ...at, functionName: "reveal", args });
      } catch (e) {
        const why = `${e.shortMessage || ""} ${e.message || ""}`;
        if (/RevealNotReady/.test(why)) { await pause(1000); continue; }
        if (/RevealExpired/.test(why)) { log("reveal window passed; closing the batch again"); await schedule(); continue; }
        throw e;
      }
      const h = await w.writeContract({ ...at, functionName: "reveal", args, gas: 300_000n });
      const rc = await pub.waitForTransactionReceipt({ hash: h });
      if (rc.status === "success") return;
      await pause(1000); // landed too early after all; try again
    }
    throw new Error("reveal still not ready after ~90s");
  } finally { revealing = false; }
}

/** Post the next epoch if an hour has passed since the last one. */
export async function maybePostEpoch(store, { force = false } = {}) {
  const current = Number(await read.currentEpoch());
  if (current > 0 && !force) {
    const last = await read.epoch(current);
    if (Date.now() / 1000 < Number(last.postedAt) + cfg.epochSeconds) return null;
  }
  if (await read.paused()) { log("the Bowl is paused; skipping epoch"); return null; }
  const minted = Number(await read.totalMinted());
  if (minted === 0) return null;

  const balance = await read.obolBalance();
  const maxBps = await read.maxEpochBps();
  const bps = cfg.budgetBps > 0 && BigInt(cfg.budgetBps) < maxBps ? BigInt(cfg.budgetBps) : maxBps;
  const budget = (balance * bps) / 10000n;

  const ids = Array.from({ length: minted }, (_, i) => i + 1);
  const usage = await store.usageFor(current);
  const rows = allocate(budget, ids, usage, cfg.baseShare);
  const tree = StandardMerkleTree.of(rows.map((r) => [String(r.tokenId), r.wei.toString()]), ["uint256", "uint256"]);
  const receipts = JSON.stringify(usage.map((u) => [u.tokenId, u.wei.toString()]).sort((a, b) => a[0] - b[0]));
  const receiptRoot = hashText(`soulcats-receipts:${current}:${receipts}`);
  const next = current + 1;

  const wallet = keeperWallet();
  const hash = await wallet.writeContract({ address: cfg.obolAddress, abi: obolAbi, functionName: "postEpoch", args: [BigInt(next), budget, tree.root, receiptRoot] });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`postEpoch reverted: ${hash}`);

  await store.setAllowances(next, rows);
  await store.addEpoch({ epoch: next, budget_wei: budget, allowance_root: tree.root, receipt_root: receiptRoot, tx_hash: hash });
  await store.setMeta("current_epoch", next);
  await store.setMeta(`tree_${next}`, JSON.stringify(tree.dump())); // proofs for anyone who asks
  try {
    const r = signEpoch({ epoch: next, budgetWei: budget, allowanceRoot: tree.root, receiptRoot, tx: hash, cats: minted });
    if (r) { await store.setMeta(`pq_epoch_${next}`, JSON.stringify(r)); await store.setMeta(`receipts_${next}`, receipts); }
  } catch (e) { log(`signing epoch ${next} failed:`, e.message); }
  log(`posted epoch ${next}: budget ${formatHype(budget)} HYPE across ${minted} cats (tx ${hash})`);
  return next;
}

/** Keep the store in step with the chain. If the store lost the current epoch's allowances
 *  (in-memory store restarted, or a fresh database), rebuild them from the on-chain budget, split evenly. */
export async function syncEpoch(store) {
  const onChain = Number(await read.currentEpoch());
  if (Number((await store.getMeta("current_epoch")) || 0) !== onChain) await store.setMeta("current_epoch", onChain);
  if (onChain > 0 && (await store.countAllowances(onChain)) === 0) {
    const { budget } = await read.epoch(onChain);
    const minted = Number(await read.totalMinted());
    const ids = Array.from({ length: minted }, (_, i) => i + 1);
    await store.setAllowances(onChain, allocate(budget, ids, [], cfg.baseShare));
    log(`rebuilt allowances for epoch ${onChain} from its on-chain budget (${formatHype(budget)} HYPE across ${minted} cats)`);
  }
}

async function safely(name, fn) { try { await fn(); } catch (e) { log(`${name} failed:`, e.shortMessage || e.message); } }

export async function startWorker() {
  if (!cfg.soulsAddress || !cfg.obolAddress) throw new Error("Set QCATS_ADDRESS and BOWL_ADDRESS");
  const store = await getStore();
  // keep the store's epoch in step with the chain (e.g. after a redeploy of the worker)
  await safely("sync", () => syncEpoch(store));
  log(`started · chain ${cfg.chainId} · store ${store.kind} · epoch every ${cfg.epochSeconds}s`);

  const tick = async () => {
    await safely("index", () => indexTransfers(store));
    await safely("reveal sync", () => syncReveals(store));
  };
  await safely("price", () => refreshPrice(store));
  await tick();
  setInterval(tick, 10_000);
  setInterval(() => safely("price", () => refreshPrice(store)), 5 * 60_000);
  if (cfg.revealerKey && /^0x[0-9a-fA-F]{64}$/.test(cfg.revealMaster)) {
    // fast loop: open new cats within a few seconds of mint
    setInterval(() => safely("reveal", async () => { await autoReveal(); await syncReveals(store); }), 2_000);
    log("reveal bot on: new cats open a few seconds after mint");
  } else {
    log("REVEALER_PRIVATE_KEY / REVEAL_MASTER not set: reveal bot off (scripts/reveal.sh reveals by hand)");
  }
  if (cfg.keeperKey) {
    await safely("epoch", () => maybePostEpoch(store));
    setInterval(() => safely("epoch", () => maybePostEpoch(store)), 60_000);
  } else {
    log("KEEPER_PRIVATE_KEY not set: indexing only, no epochs will be posted");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) startWorker();
