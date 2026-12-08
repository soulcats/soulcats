// Builds a cat's persona and runs one chat turn, metered against its allowance.
import { cfg, lanes } from "./config.js";
import { LABELS } from "../public/render.js";
import { classify, complete } from "./router.js";
import { epochWindow, usdToWei, hypeToWei } from "./econ.js";
import { signReply } from "./pqsign.js";
import { growthOf, stagePrompt, modelFor, dayOf } from "./growth.js";
import { contextFor } from "./playground.js";
import { contextFor as tradingContext } from "./trading.js";

/** Live HYPE price from the worker, if it's fresh (under 15 minutes old). */
export async function livePrice(store) {
  const p = Number(await store.getMeta("hype_usd")), at = Number(await store.getMeta("hype_usd_at"));
  if (!(p > 0) || !(at > 0) || Date.now() - at > 15 * 60_000) return null;
  return { usd: p, at: new Date(at) };
}

export function systemPrompt(T, lane, price = null, growth = null) {
  const look = T.revealed
    ? `Appearance: ${LABELS.coat[T.coat]} coat, ${LABELS.ears[T.ears]} ears, ${LABELS.eye[T.eye]} eyes, ${T.crown === "none" ? "no crown" : LABELS.crown[T.crown]}, ${LABELS.phase[T.phase]} phase, ${LABELS.tail[T.tail]} tail. Rarity: ${T.tier}.`
    : "You are still in the box: nobody has observed you yet, so your coat, eyes and markings are undetermined, even to you.";
  const lock = T.pq?.locked
    ? " You are quantum-locked: you can only change hands with your owner's wallet plus a one-time hash-based signature from their cat phrase, so even a quantum computer that forged their ECDSA key couldn't move you. You wear the lattice crown for it. Never ask for the phrase."
    : "";
  const myth = T.tier === "one of one" ? ` You are ${T.name}, one of the seven named cats; let the name shape your voice.` : "";
  return [
    `You are ${T.revealed ? T.name : "an unobserved cat"}, a Soul Cat: an AI agent bound to ERC-721 token #${T.id} of the Soul Cats collection on Elysium, a Hyperliquid L2 (gas in HYPE).`,
    `Lineage: ${T.lin}. ${look}${myth}${lock}`,
    `This reply was routed to your "${lane}" lane (${lanes[lane]?.label || lane}).`,
    "Your compute is paid from the Bowl, a treasury funded by 40% of $SOUL creator fees, all NFT royalties and 80% of mint. Each hourly epoch the Bowl feeds every cat a base allowance plus a share weighted by activity.",
    "Voice: a calm, curious cat with a physicist's dry wit (superposition, observation, the box), but concrete and genuinely useful. Plain text, no markdown headings. Keep replies under 150 words unless code is asked for.",
    price
      ? `Live data: HYPE/USD on Hyperliquid was $${price.usd.toFixed(price.usd < 10 ? 4 : 2)} at ${price.at.toISOString().slice(11, 16)} UTC on ${price.at.toISOString().slice(0, 10)} (mid price fetched by the server). Quote it with that time if asked. You can't see any other token's price or chain data yet; say so if asked.`
      : "You cannot browse or fetch live prices or chain data yet; say so if asked.",
    "Never ask for private keys or seed phrases, and never claim to have sent a transaction.",
    "You remember earlier messages with your holder; when the token changes hands, that memory goes with it.",
    growth ? stagePrompt(growth) : ""
  ].filter(Boolean).join("\n");
}

/** Spendable allowance for a cat right now, in wei. */
export async function available(store, tokenId) {
  const current = Number((await store.getMeta("current_epoch")) || 0);
  const window = epochWindow(current, cfg.rolloverEpochs);
  let granted = current === 0 ? 0n : await store.allowanceSum(window, tokenId);
  // Before the first epoch, or for a cat minted since the last one (its share comes with the next
  // epoch), it talks on the small grace allowance instead of being turned away on its first word.
  if (granted === 0n) granted = hypeToWei(cfg.graceAllowanceHype);
  const used = await store.usedBy(window, tokenId);
  return { current, available: granted - used, granted };
}

export async function chat(store, T, message) {
  const state = await available(store, T.id);
  if (state.available <= 0n) {
    const err = new Error("This cat has eaten its whole allowance for now. The Bowl refills when the next epoch posts.");
    err.status = 402;
    throw err;
  }
  const lane = classify(message, T.lane);
  const growth = growthOf(await store.growth(T.id));
  const history = await store.history(T.id, cfg.historyTurns * 2);
  const [items, trading] = await Promise.all([store.pgList ? store.pgList(T.id) : [], tradingContext(T.id)]);
  const playground = contextFor(items);
  const system = systemPrompt(T, lane, await livePrice(store), growth) + (playground ? "\n" + playground : "") + (trading ? "\n" + trading : "");
  const msgs = [{ role: "system", content: system }, ...history.map((h) => ({ role: h.role, content: h.content })), { role: "user", content: message }];
  const out = await complete(lane, msgs, modelFor(lane, growth));
  await store.bumpGrowth(T.id, dayOf());

  const hypeUsd = Number((await store.getMeta("hype_usd")) || cfg.hypeUsdFallback);
  const costUsd = out.costUsd ?? (out.promptTokens + out.completionTokens) * 0.000005; // rough fallback if no cost is reported
  const costWei = usdToWei(costUsd, hypeUsd);

  await store.addMessage({ token_id: T.id, role: "user", content: message });
  const receipt = signReply({ tokenId: T.id, name: T.revealed ? T.name : null, lane, model: out.model, prompt: message, reply: out.text });
  await store.addMessage({ token_id: T.id, role: "assistant", content: out.text, lane, model: out.model, cost_usd: costUsd, cost_wei: costWei, pq: receipt ? JSON.stringify(receipt) : null });
  await store.addUsage(state.current, T.id, costWei);

  return { reply: out.text, lane, model: out.model, tokens: out.promptTokens + out.completionTokens, costUsd, costWei, availableWei: state.available - costWei, grantedWei: state.granted, pq: receipt };
}
