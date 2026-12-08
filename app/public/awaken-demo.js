// Preview mode for /awaken?demo: sample cats and canned replies, no wallet and no server.
// Loaded only in demo mode; it answers every api() call the page makes.
import { rollTraits, unrevealed } from "/render.js";

const g = (path, stage, chats) => ({ path, stage, age: { kitten: 0, young: .5, grown: 1 }[stage], chats, days: 1, progress: stage === "kitten" ? .4 : 1, next: stage === "kitten" ? { stage: "young", chats: 7, hours: 12, at: new Date(Date.now() + 6 * 3600e3).toISOString() } : null });
const cat = (id, look, growth) => ({ ...rollTraits(id, "0x" + (id * 7919).toString(16).padStart(64, "a")), ...look, growth, age: growth?.age ?? 1, pq: { locked: false, nonce: 0 } });
const cats = [
  cat(12, { name: "Juniper Static", coat: "tabby", eye: "pom", ears: "pointed", crown: "none", phase: "solid", tail: "up", grin: true, lane: "oracle" }, g("born", "grown", 31)),
  cat(48, { name: "Mochi Lantern", coat: "calico", eye: "amber", ears: "notched", crown: "halo", phase: "solid", tail: "curl", lane: "muse" }, g("born", "kitten", 3)),
  cat(207, { name: "Ledger Moth", coat: "tuxedo", eye: "odd", ears: "tufted", crown: "orbit", phase: "superposed", tail: "forked", lane: "seer" }, g("adopted", "grown", 12)),
  unrevealed(1999)
];
const cfg = { chainId: 99901, chainIdHex: "0x1863d", chainName: "Elysium", explorer: "https://elysium.kinetiq.xyz", souls: "0x0000000000000000000000000000000000000000",
  lanes: Object.fromEntries(["herald", "muse", "seer", "smith", "oracle"].map((k) => [k, { label: k, model: { herald: "claude-haiku-5-5", oracle: "claude-opus-5-5" }[k] || "claude-sonnet-5-5" }])) };
const left = new Map(cats.map((c) => [c.id, .0042]));
const now = () => new Date().toISOString();
let seq = 100;
const PAGE = `<!doctype html><html><body style="margin:0;background:#07080d;color:#ebe6d6;font:14px ui-monospace,monospace;display:grid;place-items:center;height:100vh">
<div style="text-align:center"><pre id="c" style="font-size:20px;color:#7f8aff;margin:0"></pre><p>a bouncing cat, built by Juniper</p></div>
<script>const f=[" /\\\\_/\\\\\\n( o.o )\\n > ^ <"," /\\\\_/\\\\\\n( -.- )\\n > ^ <"];let i=0;setInterval(()=>{document.getElementById("c").textContent=f[i++%2]},600)</script></body></html>`;
const pg = new Map([
  [12, [
    { id: 1, kind: "note", title: "Launch plan", body: "Friday: post the trailer GIF.\nSaturday: open mint to everyone.\nAsk Juniper for three tweet drafts.", meta: {}, created_at: now(), updated_at: now() },
    { id: 2, kind: "file", title: "bounce.html", body: PAGE, meta: { lang: "html" }, created_at: now(), updated_at: now() },
    { id: 3, kind: "research", title: "What makes a good NFT mint page? (sample)", body: "Sample answer for the preview: clear price and supply up top, one obvious mint button, the reveal explained in a sentence, and proof of where the money goes.", meta: { question: "What makes a good NFT mint page?", model: "claude-opus-5-5", sources: [{ url: "https://example.com/sample-source-1", title: "Sample source one" }, { url: "https://example.com/sample-source-2", title: "Sample source two" }] }, created_at: now(), updated_at: now() }
  ]]
]);
const items = (id) => (pg.has(id) ? pg.get(id) : (pg.set(id, []), pg.get(id)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const laneOf = (m) => /hype|price|trad|chart|fund/i.test(m) ? "seer" : /code|solidity|function|bug|contract|page/i.test(m) ? "smith" : /verse|poem|write|story/i.test(m) ? "muse" : /who are you|remember|think|why/i.test(m) ? "oracle" : "herald";
const replies = {
  seer: "HYPE's been ranging this week. I'd set an alert at the top of the range rather than chase it. Want me to note the levels?",
  muse: "Four lines:\nthe box was dark, the lid was light,\nI was every cat all night,\nthen you looked, and I was one,\nand all my maybes came undone.",
  smith: "Here's a start:\n```solidity\nfunction withdraw(address payable to, uint256 amount) external onlyOwner {\n    (bool ok, ) = to.call{value: amount}(\"\");\n    require(ok, \"send failed\");\n}\n```\nSave it to the playground and I can build out the rest.",
  herald: "Hi! I'm here. What are we working on?",
  oracle: "I'm a Soul Cat: an agent bound to my NFT. I remember what you tell me, I keep our playground, and the Bowl pays for every thought."
};

// ---- trading (sample numbers; on the live site these come from the cat's Hyperliquid account)
const TIERS = { 0: { name: "Conservative", maxLeverage: 2, maxPositionPct: 5, dailyStopPct: 3 }, 1: { name: "Balanced", maxLeverage: 5, maxPositionPct: 10, dailyStopPct: 6 }, 2: { name: "Degen", maxLeverage: 10, maxPositionPct: 20, dailyStopPct: 12 } };
const LESSONS = ["(sample) These come from a first week of live and paper copy trading. Samples are small: treat them as hints, not rules.",
  "(sample) Of 1,267 trader moves copy agents saw, most were not copied: late joins 37%, filtered 22%, catch-ups 15%. Sitting out is normal.",
  "(sample) Real-money copy agents made the most on BTC, SOL and ETH, and lost the most on ZEC and XMR: small, fast alts with thin books.",
  "(sample) Fees matter at small size: many tiny round trips lose money even when right."];
const SAMPLE_LEADERS = [["0x1a2b000000000000000000000000000000c0ffee", 79.8], ["0x3c4d000000000000000000000000000000c0ffee", 77.5], ["0x5e6f000000000000000000000000000000c0ffee", 74.1]];
const tradeState = new Map();
function trades(id) {
  if (!tradeState.has(id)) {
    const live = id === 12, ago = (m) => Date.now() - m * 60e3;
    tradeState.set(id, live ? { enabled: true, status: "Live", risk: 1, riskName: "Balanced", account: "0x5ca70012c0ffee0000000000000000000000beef", equity: 268.41, deposited: 250, pnl: 18.41, withdrawable: 171.2,
      positions: [{ coin: "BTC", side: "long", size: 0.0012, entry: 56410, mid: 57980, upnl: 1.88 }, { coin: "SOL", side: "short", size: -0.31, entry: 129.4, mid: 127.9, upnl: 0.47 }],
      leaders: SAMPLE_LEADERS.map(([address, score], i) => ({ address, score, copying: i !== 2, standin: i === 2 ? "0x7a8b000000000000000000000000000000c0ffee" : null })),
      holderControls: { sizePct: 100, maxLeverage: null, slPct: null, tpPct: 8, maxDrawdownPct: null, coinMode: "all", coins: [], paused: false, standIns: true },
      mind: { on: true, policy: null }, signals24h: { copied: 3, late_join: 6, catch_up: 2 },
      recent: [{ type: "fill", side: "buy", coin: "BTC", notional: 69.3, closedPnl: 0, time: ago(42), reason: "(sample) 0x1a2b…ffee added to their BTC long at 56,380. Copied 3.1s later at 56,410, sized to its sleeve (max 5x)." },
        { type: "fill", side: "sell", coin: "SOL", notional: 40.1, closedPnl: 0, time: ago(95), reason: "(sample) Joined 0x3c4d…ffee's SOL short (their entry 130.1), 0.5% from their entry." },
        { type: "fill", side: "sell", coin: "ETH", notional: 52.0, closedPnl: 6.12, time: ago(300), reason: "(sample) Took profit on ETH at +8.0%." },
        { type: "live", usd: 250, time: ago(2880) }] } : { enabled: false });
  }
  return tradeState.get(id);
}
// ---- the holder's own Hyperliquid account (sample): cat 12 is connected, the others aren't yet
const PX = { BTC: 97420, ETH: 3712.4, SOL: 182.35, HYPE: 41.27 };
const LIMITS = { maxMarginUsd: 100, maxLeverage: 5, dailyAutoUsd: 200, coins: [] };
const accts = new Map([[12, { connected: true, status: "active", account: "0xd3m0000000000000000000000000000000000c47", agent: "0xa9e7000000000000000000000000000000000001",
  equity: 1840.22, withdrawable: 1512.9, limits: { ...LIMITS }, spentToday: 20, copySub: null,
  subAccounts: [{ address: "0x5ab0000000000000000000000000000000000001", name: "cat trades" }],
  positions: [{ coin: "ETH", size: 0.054, side: "long", entry: 3650.1, mid: 3712.4, upnl: 3.36 }],
  orders: [{ coin: "ETH", oid: 901, side: "sell", size: "0.054", price: "3467.6", trigger: "3467.6", kind: "Stop Market", reduceOnly: true }],
  automations: [{ id: 1, spec: { kind: "dca", coin: "ETH", runs: 7 }, text: "buy long ETH with $20 at 1x every 24h, 7 times", status: "on", state: { runs: 2 }, note: null, created: Date.now() / 1000 - 86400 * 2 }],
  log: [{ type: "order", source: "automation #1", text: "(sample) long ETH $20 × 1x (0.0054 ETH) filled at 3,702.2", time: Date.now() - 3 * 3600e3 },
    { type: "order", source: "you", text: "(sample) long ETH $50 × 4x filled at 3,650.1; stop loss at 3,467.6", time: Date.now() - 26 * 3600e3 },
    { type: "connected", text: "connected your Hyperliquid account", time: Date.now() - 30 * 3600e3 }] }]]);
const acct = (id) => accts.get(id) || { connected: false, status: null, limits: { ...LIMITS } };
let autoSeq = 10;
const autoText = (p) => p.kind === "dca" ? `buy ${p.side} ${p.coin} with $${p.usd} at ${p.leverage}x every ${p.everyHours}h, ${p.runs} times`
  : p.kind === "trigger" ? `when ${p.coin} goes ${p.when} ${p.price}, ${p.then === "close" ? `close ${p.pct || 100}% of ${p.coin}` : `open ${p.side} ${p.coin} $${p.usd} at ${p.leverage}x`}`
  : `close ${p.coin} if it falls back ${p.trailPct}% from its best price`;
function demoAct(id, what, p) {
  const a = acct(id);
  if (!a.connected) throw Object.assign(new Error("connect your Hyperliquid account first"), { status: 400 });
  const log = (text) => a.log.unshift({ type: what, source: "you", text: "(sample) " + text, time: Date.now() });
  const coin = String(p.coin || "").toUpperCase();
  if (what === "order") {
    if (!PX[coin]) throw Object.assign(new Error(`${coin || "that"} isn't in the demo (try BTC, ETH, SOL or HYPE)`), { status: 400 });
    if (p.usd > a.limits.maxMarginUsd) throw Object.assign(new Error(`margin must be between 1 and ${a.limits.maxMarginUsd}`), { status: 400 });
    if (p.leverage > a.limits.maxLeverage) throw Object.assign(new Error(`leverage max is ${a.limits.maxLeverage}x with your limits`), { status: 400 });
    const sz = +(p.usd * p.leverage / PX[coin]).toFixed(4) * (p.side === "short" ? -1 : 1);
    const ex = a.positions.find((x) => x.coin === coin);
    if (ex) ex.size = +(ex.size + sz).toFixed(4); else a.positions.push({ coin, size: sz, side: sz > 0 ? "long" : "short", entry: PX[coin], mid: PX[coin], upnl: 0 });
    const text = `${p.side} ${coin} $${p.usd} × ${p.leverage}x filled at ${PX[coin]}${p.slPct ? `; stop loss at ${(PX[coin] * (1 - (p.side === "long" ? 1 : -1) * p.slPct / 100)).toFixed(1)}` : ""}`;
    log(text); return { ok: true, text };
  }
  if (what === "close") { a.positions = a.positions.filter((x) => x.coin !== coin); log(`closed ${coin}`); return { ok: true, text: `closed ${p.pct || 100}% of ${coin}` }; }
  if (what === "protect") { log(`${coin}: TP/SL set`); return { ok: true, text: `take profit +${p.tpPct ?? "-"}% / stop loss -${p.slPct ?? "-"}% set on ${coin}` }; }
  if (what === "cancel") { a.orders = a.orders.filter((o) => o.oid !== p.oid); return { ok: true }; }
  if (what === "automation") { const t = autoText({ ...p, coin }); a.automations.unshift({ id: ++autoSeq, spec: { ...p, coin }, text: t, status: "on", state: {}, note: null, created: Date.now() / 1000 }); log("new automation: " + t); return { ok: true, text: t }; }
  if (what === "remove" || what === "pause") { const x = a.automations.find((y) => y.id === p.id); if (x) x.status = what === "remove" ? "removed" : p.on ? "on" : "paused"; a.automations = a.automations.filter((y) => y.status !== "removed"); return { ok: true }; }
  if (what === "limits") { a.limits = { maxMarginUsd: +p.maxMarginUsd, maxLeverage: +p.maxLeverage, dailyAutoUsd: +p.dailyAutoUsd, coins: String(p.coins || "").split(/[\s,]+/).filter(Boolean).map((c) => c.toUpperCase()) }; return { ok: true, limits: a.limits }; }
  if (what === "copy") { a.copySub = p.stop ? null : p.sub; log(p.stop ? "stopped copying" : `copying top traders on ${p.sub.slice(0, 6)}…`); return { ok: true }; }
  if (what === "disconnect") { accts.delete(id); return { ok: true }; }
  throw Object.assign(new Error("not in the demo"), { status: 404 });
}
function demoDraft(text) {
  const t = text.toLowerCase(), coin = (t.match(/\b(btc|eth|sol|hype)\b/) || [])[1]?.toUpperCase();
  const usd = +(t.match(/\$\s?(\d+(?:\.\d+)?)/) || [])[1] || null, lev = +(t.match(/(\d+)\s?x\b/) || [])[1] || 1;
  const sl = +(t.match(/stop(?: loss)?(?: at| of)?\s?-?(\d+(?:\.\d+)?)\s?%/) || [])[1] || null, tp = +(t.match(/(?:take profit|tp)(?: at| of)?\s?\+?(\d+(?:\.\d+)?)\s?%/) || [])[1] || null;
  if (!coin) return { kind: "none", note: "(sample) Which coin? In the demo I know BTC, ETH, SOL and HYPE." };
  if (/\bclose\b/.test(t)) return { kind: "close", note: "(sample) Closing it at market.", payload: { coin, pct: 100 } };
  if (/\btrail/.test(t)) return { kind: "automation", note: "(sample) A trailing stop that follows the price up.", payload: { kind: "trail", coin, trailPct: +(t.match(/(\d+(?:\.\d+)?)\s?%/) || [])[1] || 5 } };
  if (/every|each|daily|dca/.test(t)) return { kind: "automation", note: "(sample) Small buys on a schedule, inside your daily budget.", payload: { kind: "dca", coin, side: /short/.test(t) ? "short" : "long", usd: usd || 20, leverage: lev, everyHours: /week/.test(t) && !/day|daily/.test(t) ? 168 : 24, runs: 7 } };
  const below = t.match(/(?:below|under|dips? to|drops? to)\s?\$?(\d+(?:\.\d+)?)/), above = t.match(/(?:above|over|breaks?)\s?\$?(\d+(?:\.\d+)?)/);
  if (below || above) return { kind: "automation", note: "(sample) I'll watch the price and open it when it gets there.", payload: { kind: "trigger", coin, when: below ? "below" : "above", price: +(below || above)[1], then: "open", side: /short/.test(t) ? "short" : "long", usd: usd || 25, leverage: lev, slPct: sl, tpPct: tp, pct: 100 } };
  if (!usd) return { kind: "none", note: `(sample) How much margin for the ${coin} ${/short/.test(t) ? "short" : "long"}?` };
  const capped = Math.min(usd, LIMITS.maxMarginUsd), lv = Math.min(lev, LIMITS.maxLeverage);
  return { kind: "order", note: `(sample) ${capped < usd || lv < lev ? `Capped to your limits ($${LIMITS.maxMarginUsd}, ${LIMITS.maxLeverage}x). ` : ""}Check it and sign if it looks right.`, payload: { coin, side: /short|sell/.test(t) ? "short" : "long", usd: capped, leverage: lv, type: "market", limitPx: null, tpPct: tp, slPct: sl } };
}

const tradeView = (id) => ({ tokenId: id, dryRun: false, feeBps: 1000, minStartUsd: 20, tiers: TIERS, defaults: { risk: 1, tpPct: 8 }, lessons: LESSONS, ...trades(id) });
window.SOULCATS_DEMO_SIGN = async () => { await wait(500); return "0x" + "d3".repeat(65); };

window.SOULCATS_DEMO_API = async (path, opts = {}) => {
  await wait(200 + Math.random() * 300);
  const method = opts.method || "GET", body = opts.body ? JSON.parse(opts.body) : {};
  let m;
  if (path === "/api/config") return cfg;
  if (path === "/api/stats") return { block: 19470000 + Math.floor(Date.now() / 1000) % 1000 };
  if (path === "/api/me/souls") return { souls: cats.map((c) => ({ id: c.id, name: c.name, revealed: c.revealed, availableHype: left.get(c.id).toFixed(4), grantedHype: "0.0042" })) };
  if ((m = path.match(/^\/api\/souls\/(\d+)$/))) return cats.find((c) => c.id === +m[1]);
  if ((m = path.match(/^\/api\/souls\/(\d+)\/history$/))) return { messages: [] };
  if ((m = path.match(/^\/api\/souls\/(\d+)\/memory$/))) return { ok: true };
  if ((m = path.match(/^\/api\/souls\/(\d+)\/upbringing$/))) { const c = cats.find((x) => x.id === +m[1]); c.growth = body.path === "born" ? g("born", "kitten", 0) : g("adopted", "grown", 0); c.age = c.growth.age; return { growth: c.growth }; }
  if ((m = path.match(/^\/api\/souls\/(\d+)\/playground(?:\/(.*))?$/))) {
    const id = +m[1], rest = m[2] || "", list = items(id), spend = (x) => { left.set(id, Math.max(0, left.get(id) - x)); return { availableHype: left.get(id).toFixed(4), grantedHype: "0.0042", costHype: x.toFixed(4) }; };
    if (!rest && method === "GET") return { tools: ["note", "file", "research"], max: 300, items: [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)) };
    if (!rest && method === "POST") { const it = { id: ++seq, kind: body.kind, title: body.title, body: body.body || "", meta: body.kind === "file" ? { lang: /\.html?$/.test(body.title) ? "html" : "text" } : {}, created_at: now(), updated_at: now() }; list.unshift(it); return { item: it }; }
    if (rest === "research") {
      await wait(1400);
      const it = { id: ++seq, kind: "research", title: body.question, body: `Sample answer for the preview. On the live site your cat searches the web and answers "${body.question}" here, with the pages it read listed below.`, meta: { question: body.question, model: "claude-opus-5-5", sources: [{ url: "https://example.com/sample-1", title: "Sample source one" }, { url: "https://example.com/sample-2", title: "Sample source two" }] }, created_at: now(), updated_at: now() };
      list.unshift(it); return { item: it, searches: 2, model: "claude-opus-5-5", ...spend(.0009) };
    }
    if (rest === "build") {
      await wait(1600);
      const page = PAGE.replace("a bouncing cat, built by Juniper", body.request.slice(0, 80));
      if (body.fileId) { const it = list.find((x) => x.id === body.fileId); it.body = page; it.updated_at = now(); return { item: it, note: "Updated the page as asked.", model: "claude-sonnet-5-5", ...spend(.0006) }; }
      const it = { id: ++seq, kind: "file", title: "page-" + seq + ".html", body: page, meta: { lang: "html" }, created_at: now(), updated_at: now() };
      list.unshift(it); return { item: it, note: "A small self-contained page. Hit preview.", model: "claude-sonnet-5-5", ...spend(.0006) };
    }
    const it = list.find((x) => x.id === +rest);
    if (it && method === "PUT") { Object.assign(it, body.title != null ? { title: body.title } : {}, body.body != null ? { body: body.body } : {}, { updated_at: now() }); return { item: it }; }
    if (it && method === "DELETE") { list.splice(list.indexOf(it), 1); return { ok: true }; }
    if (it) return { item: it };
    throw Object.assign(new Error("Not found"), { status: 404 });
  }
  if ((m = path.match(/^\/api\/souls\/(\d+)\/trading(?:\/(\w+))?$/))) {
    const id = +m[1], rest = m[2] || "", t = trades(id);
    if (!rest) return tradeView(id);
    if (rest === "account") return acct(id);
    if (rest === "connect") return { agentAddress: "0xa9e7000000000000000000000000000000000002", agentName: `soulcat ${id}`, account: "0xd3m0000000000000000000000000000000000c47", hyperliquidChain: "Mainnet" };
    if (rest === "confirm") { await wait(700); accts.set(id, { connected: true, status: "active", account: "0xd3m0000000000000000000000000000000000c47", agent: "0xa9e7…", equity: 640, withdrawable: 640, limits: { ...LIMITS }, spentToday: 0, copySub: null, subAccounts: [], positions: [], orders: [], automations: [], log: [{ type: "connected", text: "connected your Hyperliquid account", time: Date.now() }] }); return { ok: true, status: "active" }; }
    if (rest === "act") { await wait(600); return demoAct(id, body.what, JSON.parse(body.payload)); }
    if (rest === "draft") { await wait(900); left.set(id, Math.max(0, left.get(id) - .0002)); return { draft: demoDraft(body.text), model: "claude-sonnet-5-5", availableHype: left.get(id).toFixed(4), grantedHype: "0.0042", costHype: "0.0002" }; }
    if (rest === "start") { Object.assign(t, { enabled: true, status: "Pending", risk: body.risk, riskName: TIERS[body.risk].name, account: "0x5ca7" + String(id).padStart(4, "0") + "c0ffee0000000000000000000000beef" }); return { ok: true }; }
    if (rest === "settings") {
      const p = JSON.parse(body.payload);
      if (p.stop === true) Object.assign(t, { enabled: false, status: "Retired" });
      else { t.risk = p.risk ?? t.risk; t.riskName = TIERS[t.risk].name; t.holderControls = { ...t.holderControls, ...(p.controls || {}) }; if ("mindOn" in p) t.mind.on = p.mindOn; }
      return { ok: true };
    }
    if (rest === "withdraw") { await wait(800); return { ok: true, amount: body.amount === "all" ? t.withdrawable : +body.amount, fee: 2.05, dryRun: true, to: "0xdemo00000000000000000000000000000000d3m0" }; }
    if (rest === "review") { await wait(1400); t.mind.policy = { sizePct: 80, skip: ["ZEC"], note: "(sample) BTC has done the heavy lifting and my small alt copies mostly paid fees. I'm copying a bit smaller and sitting out ZEC, which has cost copy traders the most." }; t.recent.unshift({ type: "mind", policy: t.mind.policy, time: Date.now() }); left.set(id, Math.max(0, left.get(id) - .0004)); return { policy: t.mind.policy, availableHype: left.get(id).toFixed(4), grantedHype: "0.0042", costHype: "0.0004" }; }
    throw Object.assign(new Error("Not found"), { status: 404 });
  }
  if (path === "/api/chat") {
    const c = cats.find((x) => x.id === body.tokenId), lane = c.revealed ? laneOf(body.message) : "herald";
    const kitten = c.growth?.stage === "kitten";
    const reply = !c.revealed ? "Mrrp? It's dark in here. I'm still every cat at once." : kitten ? "ooh, hi! tell me about you?" : replies[lane];
    const cost = .0003; left.set(c.id, Math.max(0, left.get(c.id) - cost)); if (c.growth) c.growth.chats++;
    return { reply, lane, model: kitten ? "claude-haiku-5-5" : cfg.lanes[lane].model, tokens: 420, costHype: cost.toFixed(4), availableHype: left.get(c.id).toFixed(4), grantedHype: "0.0042", growth: c.growth };
  }
  throw Object.assign(new Error("not in the demo"), { status: 404 });
};
