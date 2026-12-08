// Trading: each cat can copy top Hyperliquid traders with USDC its holder puts in. The trading itself runs
// in the cat-trader service (trader/). This module relays the holder's signed
// requests to it, and runs the cat's "mind": a review of its own trades, informed by past copy-trading results,
// that may make the cat more careful (copy smaller, sit out coins), never bolder.

import { cfg } from "./config.js";
import { completeWithTools } from "./router.js";
import { systemPrompt } from "./agent.js";
import { growthOf, modelFor } from "./growth.js";
import { meter, charge } from "./playground.js";

const fail = (status, msg) => Object.assign(new Error(msg), { status });
export const enabled = () => Boolean(cfg.traderUrl);

/** Call the trader. Errors keep the trader's message (it's written for holders). */
export async function trader(path, { method = "GET", body, admin = false, timeoutMs = 15_000, fetchFn = fetch } = {}) {
  if (!cfg.traderUrl) throw fail(503, "Trading isn't switched on for this site yet.");
  const headers = { "Content-Type": "application/json" };
  if (admin) headers["X-Admin-Token"] = cfg.traderAdminToken;
  let r;
  try {
    r = await fetchFn(cfg.traderUrl + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw fail(503, "The trading service isn't answering. Try again in a minute.");
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status >= 500 ? 502 : 400, data.error || `Trading service error ${r.status}`);
  return data;
}

let lessons = null, lessonsAt = 0;
async function getLessons(fetchFn) {
  if (!lessons || Date.now() - lessonsAt > 3_600_000) {
    try { lessons = await trader("/lessons", { fetchFn }); lessonsAt = Date.now(); }
    catch { return lessons || { findings: [] }; }   // only a real answer is cached
  }
  return lessons;
}

/** What the trading tab shows: the cat's trading state plus past copy-trading findings. */
export async function status(id, fetchFn) {
  const [s, l] = await Promise.all([trader(`/cat?id=${id}`, { fetchFn }), getLessons(fetchFn)]);
  return { ...s, lessons: (l.findings || []).slice(0, 12) };
}

// holder-signed: passed through as signed; the trader checks the signature against SoulCats.ownerOf
const pick = (b, keys) => Object.fromEntries(keys.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
export const start = (id, b, fetchFn) => trader("/cat/start", { method: "POST", fetchFn, body: { tokenId: id, ...pick(b, ["risk", "name", "time", "signature"]) } });
export const settings = (id, b, fetchFn) => trader("/cat/settings", { method: "POST", fetchFn, body: { tokenId: id, ...pick(b, ["payload", "time", "signature"]) } });
export const withdraw = (id, b, fetchFn) => trader("/cat/withdraw", { method: "POST", fetchFn, timeoutMs: 45_000, body: { tokenId: id, ...pick(b, ["amount", "time", "signature"]) } });

/** A few lines for the cat's chat prompt, so it can talk about its own trading. Never slows chat down. */
export async function contextFor(id, fetchFn) {
  if (!enabled()) return "";
  try {
    const s = await trader(`/cat?id=${id}`, { fetchFn, timeoutMs: 1500 });
    if (!s.enabled) return "";
    const pos = (s.positions || []).map((p) => `${p.side} ${p.coin}${p.upnl != null ? ` (${p.upnl >= 0 ? "+" : ""}$${p.upnl})` : ""}`).join(", ") || "none";
    const last = (s.recent || []).filter((e) => e.type === "fill" && e.reason).slice(0, 3).map((e) => `- ${e.reason}`).join("\n");
    return [
      "Your trading (you copy top Hyperliquid traders with USDC your holder put in; they're picked by scoring traders around the clock):",
      `status ${s.status}, ${s.riskName} tier; equity $${s.equity ?? "?"}, deposited $${s.deposited ?? "?"}, P&L $${s.pnl ?? "?"}; open: ${pos}.`,
      s.mind?.policy?.note ? `Your last review said: ${s.mind.policy.note}` : "",
      last ? `Recent trades:\n${last}` : "",
      "Talk about it honestly: results can be negative, past results don't promise anything, and you never give financial advice."
    ].filter(Boolean).join("\n");
  } catch {
    return "";
  }
}

/** Parse the review's JSON policy (tolerates a fenced block). */
export function parsePolicy(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw fail(502, "The cat's review didn't come back in a usable form. Try again.");
  let p;
  try { p = JSON.parse(m[0]); } catch { throw fail(502, "The cat's review didn't come back in a usable form. Try again."); }
  const size = Math.max(25, Math.min(100, Math.round(Number(p.sizePct) || 100)));
  const skip = [...new Set((Array.isArray(p.skip) ? p.skip : []).map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z0-9]{1,12}$/.test(c)))].slice(0, 20);
  return { sizePct: size, skip, note: String(p.note || "").replace(/\s+/g, " ").slice(0, 400) };
}

/** The cat looks over its own trading and sets its policy. Billed to its allowance like chat. */
export async function review(store, T, { call = completeWithTools, fetchFn } = {}) {
  const s = await status(T.id, fetchFn);
  if (!s.enabled) throw fail(400, "This cat isn't trading yet.");
  const state = await meter(store, T);
  const growth = growthOf(await store.growth(T.id));
  const model = modelFor("seer", growth);
  const fills = (s.recent || []).filter((e) => e.type === "fill").slice(0, 20)
    .map((e) => `${new Date(e.time).toISOString().slice(0, 16)} ${e.side} ${e.coin} $${e.notional} pnl ${e.closedPnl} — ${e.reason || ""}`);
  const facts = [
    `Tier: ${s.riskName}. Equity $${s.equity ?? "?"}, deposited $${s.deposited ?? "?"}, P&L $${s.pnl ?? "?"}.`,
    `Open positions: ${(s.positions || []).map((p) => `${p.side} ${p.coin} upnl ${p.upnl}`).join("; ") || "none"}.`,
    `Trader moves in the last 24h and what you did: ${JSON.stringify(s.signals24h || {})}.`,
    `Your holder's settings: ${JSON.stringify(s.holderControls || {})}. Your current policy: ${JSON.stringify(s.mind?.policy || null)}.`,
    `Recent fills:\n${fills.join("\n") || "none yet"}`,
    `What past copy trading has shown:\n${(s.lessons || []).map((f) => "- " + f).join("\n")}`
  ].join("\n\n");
  const system = systemPrompt(T, "seer", null, growth) + "\n" + [
    "Right now you are reviewing your own copy trading. You can only make yourself MORE careful inside your holder's settings:",
    "copy at a smaller size (sizePct 25-100, 100 = normal) and sit out coins (skip). You can't add risk, change leverage or move money.",
    "Use the facts and these findings. Small samples are noisy: change little unless something is clearly going wrong.",
    'Reply with only JSON: {"sizePct": number, "skip": ["COIN"], "note": "two or three sentences to your holder, in your voice, on how it is going and why you chose this"}.',
    "Never promise profit and never give financial advice."
  ].join(" ");
  const out = await call(model, system, [{ role: "user", content: facts }], undefined, { maxTokens: 600 });
  const text = out.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const policy = parsePolicy(text);
  const saved = await trader("/admin/mind", { method: "POST", admin: true, fetchFn, body: { tokenId: T.id, policy } });
  const bill = await charge(store, T, state, out.costUsd);
  return { policy: saved.policy, model: out.model, ...bill };
}
