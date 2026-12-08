// Trading on your own Hyperliquid account, with your cat. You connect by approving a trade-only API wallet
// (it can place and cancel orders, never withdraw). Your cat drafts orders and automations from what you say;
// nothing trades until you sign that exact order. Automations (DCA, price triggers, trailing stops) run
// inside limits you sign. Copy trading runs on a sub-account you pick, so it never touches your own positions.
import { esc, api, signText, signTyped, eth } from "/core.js";

const HL_API = "https://api.hyperliquid.xyz";
const WHAT = {
  order: "place this order", close: "close this position", protect: "set take profit and stop loss", cancel: "cancel this order",
  automation: "save this automation", remove: "remove this automation", pause: "pause or resume this automation",
  limits: "update my limits", copy: "copy top traders on my sub-account", disconnect: "disconnect"
};
const TIER = { 0: "Conservative", 1: "Balanced", 2: "Degen" };
// the exact texts the trading service checks (trader/cattrader/connect.py)
export const connectMessage = (id, t) => `Soul Cats: connect cat #${id} to my Hyperliquid account (trade only, it can never withdraw)\n\nTime: ${t}`;
export const actionMessage = (id, what, payload, t) => `Soul Cats: cat #${id} on my Hyperliquid account: ${WHAT[what]}\n\n${payload}\n\nTime: ${t}`;

const money = (n, d = 2) => (n == null || Number.isNaN(Number(n)) ? "·" : (Number(n) < 0 ? "-$" : "$") + Math.abs(Number(n)).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sign = (n) => (n == null ? "" : Number(n) > 0 ? "up" : Number(n) < 0 ? "down" : "");
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
const num = (v) => (v === "" || v == null ? null : Number(v));
const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };

/** Words that suggest a message asks the cat to trade (the chat then asks the cat for a draft). */
export const isTradeIntent = (t) => /\b(long|short|buy|sell|close|dca|take profit|stop loss|tp|sl|trail(ing)?|leverage|\d+x)\b/i.test(t) && /\b[A-Z]{2,10}\b|\b(btc|eth|sol|hype|bitcoin|ether)\b/i.test(t);

/** One line a human can check, for any draft or action payload. */
export function describe(kind, p) {
  if (kind === "order") return `${p.type === "limit" ? `limit ${p.side}` : p.side} ${p.coin} · ${money(p.usd, 0)} margin × ${p.leverage}x = ${money(p.usd * p.leverage, 0)} position${p.type === "limit" ? ` at ${p.limitPx}` : " at market"}${p.tpPct ? ` · take profit +${p.tpPct}%` : ""}${p.slPct ? ` · stop loss -${p.slPct}%` : ""}`;
  if (kind === "close") return `close ${p.pct ?? 100}% of your ${p.coin} position at market`;
  if (kind === "protect") return `on your ${p.coin} position:${p.tpPct ? ` take profit at +${p.tpPct}%` : ""}${p.slPct ? ` stop loss at -${p.slPct}%` : ""} (orders that live on Hyperliquid)`;
  if (kind === "automation") {
    if (p.kind === "dca") return `DCA: ${p.side} ${p.coin} ${money(p.usd, 0)} at ${p.leverage}x every ${p.everyHours}h, ${p.runs} times`;
    if (p.kind === "trigger") return `when ${p.coin} goes ${p.when} ${p.price}: ${p.then === "close" ? `close ${p.pct ?? 100}%` : `open ${p.side} ${money(p.usd, 0)} at ${p.leverage}x${p.slPct ? `, stop -${p.slPct}%` : ""}${p.tpPct ? `, take profit +${p.tpPct}%` : ""}`}`;
    if (p.kind === "trail") return `trailing stop: close ${p.coin} if it gives back ${p.trailPct}% from its best price`;
  }
  return kind;
}

let styled = false;
export function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `
.trmode{grid-column:1/-1;display:flex;border:1px solid var(--line2);margin:14px 18px 0}
.trmode button{flex:1;min-height:38px;border:0;font-size:13px;color:var(--mute)}
.trmode button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.hc .ticket{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 12px}
.hc .ticket label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--mute)}
.hc .ticket input,.hc .ticket select,.hc .say input,.hc form.set input,.hc form.set select{background:transparent;border:1px solid var(--line2);color:var(--ink);font:inherit;font-size:13.5px;padding:0 10px;min-height:38px;width:100%}
.hc .ticket .wide{grid-column:span 2}.hc .ticket .full{grid-column:1/-1}
.hc .sides{display:flex}.hc .sides button{flex:1;min-height:38px;font-size:13px;border-color:var(--line2);color:var(--mute)}
.hc .sides button[aria-pressed=true].long{background:#7ddc8a22;color:#7ddc8a;border-color:#7ddc8a88}
.hc .sides button[aria-pressed=true].short{background:#ff7a7a22;color:#ff7a7a;border-color:#ff7a7a88}
.hc .say{display:flex;gap:8px}.hc .say input{flex:1}
.hc .say button{white-space:nowrap}
.dcard{border:1px solid #8f97ff88;background:#7f8aff10;padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-size:13.5px}
.dcard .dh{display:flex;justify-content:space-between;gap:10px;color:#c6c9ff;font-size:12px}
.dcard .dl{color:var(--ink);font-size:14.5px;line-height:1.5}
.dcard .dn{color:var(--mute);font-size:12.5px}
.dcard .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.dcard button{min-height:36px;font-size:12.5px}
.dcard.done{border-color:#7ddc8a88;background:#7ddc8a10}.dcard.bad{border-color:#ff7a7a88;background:#ff7a7a10}
.dcard code{font-size:11px;color:var(--mute);overflow-wrap:anywhere}
.hc .tbl td button{min-height:28px;padding:0 8px;font-size:11.5px}
.hc .autos div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px}
.hc .autos small{display:block;color:var(--mute);font-size:11.5px}
.hc .autos .st{font-size:11px;border:1px solid var(--line2);padding:1px 6px;margin-right:6px}
.hc .autos .st.on{color:#7ddc8a;border-color:#7ddc8a55}.hc .autos .st.error{color:#ff7a7a;border-color:#ff7a7a55}
.hc .autos button{min-height:28px;padding:0 8px;font-size:11.5px}
.hc .steps{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--mute)}.hc .steps b{color:var(--ink);font-weight:500}
.hc ul.why{margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:var(--mute)}.hc ul.why b{color:var(--ink);font-weight:500}
@media(max-width:700px){.hc .ticket{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.hc .ticket .wide{grid-column:1/-1}}`;
  document.head.appendChild(s);
}

/** Sign an action for exactly this payload and send it. Returns the trader's answer. */
async function signAndAct(id, what, payloadObj) {
  const payload = JSON.stringify(payloadObj), t = Date.now();
  const signature = await signText(actionMessage(id, what, payload, t));
  return api(`/api/souls/${id}/trading/act`, { method: "POST", body: JSON.stringify({ what, payload, time: t, signature }) });
}

/** A draft to check and sign. Used in the Trading tab and under the cat's chat replies. */
export function draftCard(id, name, d, { onDone } = {}) {
  style();
  const el = document.createElement("div"); el.className = "dcard";
  if (d.kind === "none") { el.innerHTML = `<div class="dh"><span>${esc(name)}</span></div><div class="dn"></div>`; el.querySelector(".dn").textContent = d.note || "Nothing to trade from that."; return el; }
  const what = d.kind === "automation" ? "automation" : d.kind;
  el.innerHTML = `<div class="dh"><span>${esc(name)} drafted ${d.kind === "automation" ? "an automation" : "an order"} · nothing happens until you sign</span><span>your Hyperliquid account</span></div>
    <div class="dl"></div>${d.note ? '<div class="dn"></div>' : ""}
    <details><summary class="dn" style="cursor:pointer">exact request you sign</summary><code></code></details>
    <div class="row"><button type="button" class="pri" data-a="ok">[ confirm & sign ]</button><button type="button" data-a="no">[ discard ]</button><span class="msg" role="status"></span></div>`;
  el.querySelector(".dl").textContent = describe(d.kind, d.payload);
  if (d.note) el.querySelector(".dn").textContent = d.note;
  el.querySelector("code").textContent = JSON.stringify(d.payload);
  const msg = el.querySelector(".msg");
  el.querySelector('[data-a="no"]').addEventListener("click", () => { el.classList.add("bad"); el.querySelector(".row").innerHTML = `<span class="dn">discarded</span>`; });
  el.querySelector('[data-a="ok"]').addEventListener("click", async (e) => {
    e.target.disabled = true; msg.textContent = "sign in your wallet…";
    try {
      const r = await signAndAct(id, what, d.payload);
      el.classList.add("done");
      el.querySelector(".row").innerHTML = `<span class="dn"></span>`;
      el.querySelector(".row .dn").textContent = (r.dryRun ? "practice mode: " : "done: ") + (r.text || "saved");
      onDone?.(r);
    } catch (err) { msg.textContent = err?.code === 4001 ? "You cancelled. Nothing was sent." : err.message; e.target.disabled = false; }
  });
  return el;
}

/** Approve the cat's trade-only API wallet on Hyperliquid, signed by the holder's wallet (an approveAgent action). */
async function approveAgent(prep) {
  if (window.SOULCATS_DEMO_SIGN) { await signTyped({ demo: "approveAgent" }); return; }
  const chainHex = await eth().request({ method: "eth_chainId" });
  const nonce = Date.now();
  const message = { hyperliquidChain: prep.hyperliquidChain, agentAddress: prep.agentAddress, agentName: prep.agentName, nonce };
  const typed = {
    domain: { name: "HyperliquidSignTransaction", version: "1", chainId: parseInt(chainHex, 16), verifyingContract: "0x0000000000000000000000000000000000000000" },
    types: {
      EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }],
      "HyperliquidTransaction:ApproveAgent": [{ name: "hyperliquidChain", type: "string" }, { name: "agentAddress", type: "address" }, { name: "agentName", type: "string" }, { name: "nonce", type: "uint64" }]
    },
    primaryType: "HyperliquidTransaction:ApproveAgent", message
  };
  const sig = await signTyped(typed);
  const raw = sig.slice(2), signature = { r: "0x" + raw.slice(0, 64), s: "0x" + raw.slice(64, 128), v: (parseInt(raw.slice(128, 130), 16) % 27) + 27 };
  const res = await fetch(`${HL_API}/exchange`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: { type: "approveAgent", signatureChainId: chainHex, ...message }, nonce, signature }) });
  const out = await res.json().catch(() => ({}));
  if (out.status !== "ok") throw new Error(`Hyperliquid said: ${typeof out.response === "string" ? out.response : JSON.stringify(out).slice(0, 160)}`);
}

/** The "my Hyperliquid account" view of the Trading tab. */
export function connectedView(P, root, { stillHere }) {
  style();
  const id = P.id, name = P.ctx.catName?.() || "your cat";
  const call = (path = "", opts) => api(`/api/souls/${id}/trading${path}`, opts);
  let timer = null, side = "long";
  root.classList.add("hc");
  root.innerHTML = `<p class="busy">checking your Hyperliquid connection</p>`;

  async function refresh() {
    clearTimeout(timer);
    if (!stillHere()) return;
    let a;
    try { a = await call("/account"); } catch (e) { root.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    if (!stillHere()) return;
    if (!a.connected) renderConnect(a); else renderAccount(a);
    timer = setTimeout(refresh, a.connected ? 20_000 : 60_000);
  }

  // ---- not connected yet
  function renderConnect(a) {
    root.innerHTML = `<div class="row"><span class="chip">${a.status === "pending" ? "almost connected" : "not connected"}</span>${a.dryRun ? '<span class="chip warn">practice mode · nothing trades yet</span>' : ""}</div>
      <p>Trade your own Hyperliquid account with <b>${esc(name)}</b>. Tell it what you want in chat or here; it drafts the order and you sign it. Set up automations that run while you're away.</p>
      <ul class="why"><li><b>Trade only.</b> You approve an API wallet for ${esc(name)}. It can place and cancel orders. It can never withdraw or move your money.</li>
        <li><b>You confirm every order.</b> Your wallet signs the exact order before it's sent.</li>
        <li><b>Automations stay inside your limits.</b> DCA, price triggers and trailing stops, capped by the limits you sign.</li>
        <li><b>Yours, not the cat's.</b> If ${esc(name)} changes hands, the connection switches off. You can also revoke it any time on Hyperliquid's API page.</li></ul>
      ${a.offReason ? `<p>Last connection: switched off (${esc(a.offReason)}).</p>` : ""}
      <div class="steps" aria-live="polite"><span data-s="1">1. sign a free message so ${esc(name)} makes its trade key</span><span data-s="2">2. approve that key on Hyperliquid (one more signature)</span><span data-s="3">3. done: ${esc(name)} can draft trades on your account</span></div>
      <div class="row"><button type="button" class="pri" data-a="go">[ connect my Hyperliquid account ]</button><span class="msg" role="status"></span></div>
      <p style="font-size:12.5px">Your wallet address is your Hyperliquid account, so connect with the wallet that trades there. It needs some USDC on Hyperliquid first.</p>`;
    const msg = root.querySelector(".msg"), say = (t, k = "") => { msg.textContent = t; msg.className = "msg " + k; };
    const mark = (n) => root.querySelectorAll("[data-s]").forEach((s) => { const k = +s.dataset.s; s.style.color = k < n ? "#7ddc8a" : k === n ? "var(--ink)" : ""; });
    root.querySelector('[data-a="go"]').addEventListener("click", async (e) => {
      e.target.disabled = true;
      try {
        mark(1); say("sign in your wallet…");
        const t = Date.now(), signature = await signText(connectMessage(id, t));
        const prep = await call("/connect", { method: "POST", body: JSON.stringify({ time: t, signature }) });
        mark(2); say(`approve ${short(prep.agentAddress)} on Hyperliquid in your wallet…`);
        await approveAgent(prep);
        mark(3); say("checking Hyperliquid…");
        for (let i = 0; i < 6; i++) {
          try { await call("/confirm", { method: "POST", body: "{}" }); break; }
          catch (err) { if (i === 5) throw err; await new Promise((r) => setTimeout(r, 2500)); }
        }
        say("connected ✓", "ok"); refresh();
      } catch (err) { say(err?.code === 4001 ? "You cancelled. Nothing was approved." : err.message, "err"); e.target.disabled = false; }
    });
  }

  // ---- connected
  function renderAccount(a) {
    const pos = a.positions || [], orders = a.orders || [], autos = (a.automations || []).filter((x) => x.status !== "done" || Date.now() / 1000 - x.created < 86400 * 3);
    const L = a.limits || {};
    root.innerHTML = `<div class="row"><span class="chip live">connected</span><span class="chip">${esc(short(a.account))}</span>${a.dryRun ? '<span class="chip warn">practice mode · nothing trades yet</span>' : ""}${a.copySub ? `<span class="chip">copying on ${esc(short(a.copySub))}</span>` : ""}</div>
      <div class="stats"><div>account value<b>${money(a.equity)}</b></div><div>free margin<b>${money(a.withdrawable)}</b></div><div>open positions<b>${pos.length}</b></div><div>automations today<b>${money(a.spentToday, 0)} / ${money(L.dailyAutoUsd, 0)}</b></div></div>
      <div><div class="lbl" style="margin:0 0 6px">tell ${esc(name)} what to do</div>
        <form class="say" data-f="say"><input maxlength="600" placeholder="e.g. long ETH with $50 at 3x, stop loss 5%" aria-label="What should your cat trade?"><button type="submit" class="pri">[ draft it ]</button></form>
        <div data-draft style="margin-top:10px"></div></div>
      <details ${pos.length ? "" : "open"}><summary>order ticket</summary>${ticket(L)}</details>
      <div><div class="lbl" style="margin:0 0 6px">positions</div>${pos.length ? `<table class="tbl"><tr><th>coin</th><th>side</th><th>size</th><th>entry</th><th>now</th><th>P&amp;L</th><th></th></tr>${pos.map((p) => `<tr><td>${esc(p.coin)}</td><td>${p.side}</td><td>${Math.abs(p.size)}</td><td>${p.entry ?? "·"}</td><td>${p.mid ?? "·"}</td><td class="${sign(p.upnl)}">${money(p.upnl)}</td><td><button type="button" data-close="${esc(p.coin)}">close</button> <button type="button" data-protect="${esc(p.coin)}">TP/SL</button> <button type="button" data-trail="${esc(p.coin)}">trail</button></td></tr>`).join("")}</table>` : `<p>No open positions.</p>`}</div>
      ${orders.length ? `<div><div class="lbl" style="margin:0 0 6px">open orders</div><table class="tbl"><tr><th>coin</th><th>side</th><th>size</th><th>price</th><th>kind</th><th></th></tr>${orders.map((o) => `<tr><td>${esc(o.coin)}</td><td>${esc(o.side)}</td><td>${esc(o.size)}</td><td>${esc(o.trigger ?? o.price)}</td><td><small>${esc(o.kind || "")}${o.reduceOnly ? " · reduce only" : ""}</small></td><td><button type="button" data-cancel="${esc(o.coin)}:${esc(o.oid)}">cancel</button></td></tr>`).join("")}</table></div>` : ""}
      <div><div class="lbl" style="margin:0 0 6px">automations</div><div class="autos">${autos.length ? autos.map((x) => `<div><span><span class="st ${x.status}">${esc(x.status)}</span>${esc(x.text)}${x.note ? `<small>${esc(x.note)}</small>` : x.spec.kind === "dca" && x.state.runs ? `<small>${x.state.runs} of ${x.spec.runs} done</small>` : ""}</span><span>${x.status === "on" ? `<button type="button" data-pause="${x.id}">pause</button>` : x.status === "paused" || x.status === "error" ? `<button type="button" data-resume="${x.id}">resume</button>` : ""} ${x.status !== "done" ? `<button type="button" data-remove="${x.id}">remove</button>` : ""}</span></div>`).join("") : `<p>None yet. Ask ${esc(name)} ("buy $20 of ETH every day for a week") or add one below.</p>`}</div>
        <details style="margin-top:10px"><summary>new automation</summary>${autoForm(L)}</details></div>
      <details><summary>copy top traders on a sub-account</summary>${copyBlock(a)}</details>
      <details><summary>your limits</summary>${limitsForm(L)}</details>
      <div><div class="lbl" style="margin:0 0 6px">activity</div><div class="act">${(a.log || []).length ? a.log.map((e) => `<div><small>${ago(e.time)}</small><span>${esc(e.text || e.type)}${e.source && e.source !== "you" ? ` <small>· ${esc(e.source)}</small>` : ""}</span></div>`).join("") : "<small>nothing yet</small>"}</div></div>
      <div class="row"><button type="button" data-a="disconnect">[ disconnect ]</button><span class="msg" role="status"></span><a class="mute" style="font-size:12px" href="https://app.hyperliquid.xyz/API" target="_blank" rel="noopener">revoke on Hyperliquid ↗</a></div>`;
    wireAccount(a);
  }

  const ticket = (L) => `<form class="ticket" data-f="ticket" style="margin-top:10px">
      <label>coin<input name="coin" value="ETH" maxlength="15" autocomplete="off"></label>
      <label>side<span class="sides"><button type="button" class="long" data-side="long" aria-pressed="${side === "long"}">long</button><button type="button" class="short" data-side="short" aria-pressed="${side === "short"}">short</button></span></label>
      <label>margin, $ (max ${L.maxMarginUsd})<input name="usd" type="number" min="1" max="${L.maxMarginUsd}" step="1" value="${Math.min(50, L.maxMarginUsd || 50)}"></label>
      <label>leverage (max ${L.maxLeverage}x)<input name="leverage" type="number" min="1" max="${L.maxLeverage}" step="1" value="${Math.min(2, L.maxLeverage || 2)}"></label>
      <label>type<select name="type"><option value="market">market</option><option value="limit">limit</option></select></label>
      <label>limit price<input name="limitPx" type="number" step="any" min="0" placeholder="market"></label>
      <label>take profit, % move<input name="tpPct" type="number" step="0.5" min="0.1" placeholder="off"></label>
      <label>stop loss, % move<input name="slPct" type="number" step="0.5" min="0.1" placeholder="off"></label>
      <div class="full row"><button type="submit" class="pri">[ review order ]</button></div></form>`;

  const autoForm = (L) => `<form class="ticket" data-f="auto" style="margin-top:10px">
      <label>kind<select name="kind"><option value="dca">DCA: buy on a schedule</option><option value="trigger">price trigger</option><option value="trail">trailing stop</option></select></label>
      <label>coin<input name="coin" value="ETH" maxlength="15" autocomplete="off"></label>
      <label data-k="dca trigger">side<select name="side"><option>long</option><option>short</option></select></label>
      <label data-k="dca trigger">margin, $ each<input name="usd" type="number" min="1" max="${L.maxMarginUsd}" value="20"></label>
      <label data-k="dca trigger">leverage<input name="leverage" type="number" min="1" max="${L.maxLeverage}" value="1"></label>
      <label data-k="dca">every, hours<input name="everyHours" type="number" min="1" max="720" value="24"></label>
      <label data-k="dca">how many times<input name="runs" type="number" min="1" max="365" value="7"></label>
      <label data-k="trigger">when price goes<select name="when"><option value="below">below</option><option value="above">above</option></select></label>
      <label data-k="trigger">price<input name="price" type="number" step="any" min="0"></label>
      <label data-k="trigger">then<select name="then"><option value="open">open a position</option><option value="close">close my position</option></select></label>
      <label data-k="trigger">stop loss, % move<input name="slPct" type="number" step="0.5" min="0.1" placeholder="off"></label>
      <label data-k="trail">trail, %<input name="trailPct" type="number" step="0.5" min="0.3" max="50" value="5"></label>
      <div class="full row"><button type="submit" class="pri">[ review automation ]</button></div></form>`;

  const copyBlock = (a) => a.copySub
    ? `<div style="margin-top:10px"><p>${esc(name)} copies top-scored Hyperliquid traders on your sub-account <b>${esc(short(a.copySub))}</b>. Its positions and results show there; your main account isn't touched. See it in the "cat's own account" view's settings for tier and controls.</p>
       <div class="row" style="margin-top:8px"><button type="button" data-a="copystop">[ stop copying ]</button></div></div>`
    : `<div style="margin-top:10px"><p>${esc(name)} can copy three top-scored Hyperliquid traders on one of your <b>sub-accounts</b>, so it never touches the positions on your main account. Make a sub-account in the Hyperliquid app (Portfolio → Sub-accounts) and move the USDC you want it to trade there. No fee.</p>
       ${(a.subAccounts || []).length ? `<form class="ticket" data-f="copy" style="margin-top:10px"><label class="wide">sub-account<select name="sub">${a.subAccounts.map((s) => `<option value="${esc(s.address)}">${esc(s.name || "sub")} · ${esc(short(s.address))}</option>`).join("")}</select></label>
       <label class="wide">risk tier<select name="risk">${[0, 1, 2].map((k) => `<option value="${k}" ${k === 1 ? "selected" : ""}>${TIER[k]}</option>`).join("")}</select></label>
       <div class="full row"><button type="submit" class="pri">[ start copying, signed ]</button></div></form>` : `<p style="margin-top:8px">No sub-accounts on this account yet.</p>`}</div>`;

  const limitsForm = (L) => `<form class="ticket" data-f="limits" style="margin-top:10px">
      <label class="wide">max margin per order, $<input name="maxMarginUsd" type="number" min="1" value="${L.maxMarginUsd}"></label>
      <label class="wide">max leverage<input name="maxLeverage" type="number" min="1" max="50" value="${L.maxLeverage}"></label>
      <label class="wide">automations, max $ per day<input name="dailyAutoUsd" type="number" min="0" value="${L.dailyAutoUsd}"></label>
      <label class="wide">only these coins (empty = any)<input name="coins" value="${esc((L.coins || []).join(", "))}" placeholder="e.g. BTC, ETH"></label>
      <div class="full row"><button type="submit" class="pri">[ save limits, signed ]</button><span class="msg" role="status"></span></div></form>`;

  function showDraft(d) {
    const box = root.querySelector("[data-draft]");
    box.innerHTML = ""; box.appendChild(draftCard(id, name, d, { onDone: () => setTimeout(refresh, 1500) }));
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function wireAccount(a) {
    const msg = root.querySelector(":scope > .row .msg"), say = (el, t, k = "") => { if (el) { el.textContent = t; el.className = "msg " + k; } };
    const quick = async (what, payload) => {
      try { say(msg, "sign in your wallet…"); const r = await signAndAct(id, what, payload); say(msg, (r.dryRun ? "practice mode: " : "") + (r.text || "done ✓"), "ok"); setTimeout(refresh, 1200); }
      catch (err) { say(msg, err?.code === 4001 ? "You cancelled. Nothing was sent." : err.message, "err"); }
    };
    root.querySelector('[data-f="say"]').addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = e.target.querySelector("input"), text = input.value.trim(), btn = e.target.querySelector("button"); if (!text) return;
      btn.disabled = true; root.querySelector("[data-draft]").innerHTML = `<p class="busy">${esc(name)} is drafting</p>`;
      try { const r = await call("/draft", { method: "POST", body: JSON.stringify({ text }) }); P.ctx.onAllowance?.(r.availableHype, r.grantedHype); showDraft(r.draft); }
      catch (err) { root.querySelector("[data-draft]").innerHTML = `<p class="err">${esc(err.message)}</p>`; }
      finally { btn.disabled = false; }
    });
    root.querySelectorAll("[data-side]").forEach((b) => b.addEventListener("click", () => { side = b.dataset.side; root.querySelectorAll("[data-side]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
    const f = (form, k) => form.elements[k]?.value?.trim?.() ?? "";
    root.querySelector('[data-f="ticket"]').addEventListener("submit", (e) => {
      e.preventDefault(); const F = e.target;
      showDraft({ kind: "order", payload: { coin: f(F, "coin"), side, usd: num(f(F, "usd")), leverage: num(f(F, "leverage")) || 1, type: f(F, "type"), limitPx: num(f(F, "limitPx")), tpPct: num(f(F, "tpPct")), slPct: num(f(F, "slPct")) } });
    });
    const autoF = root.querySelector('[data-f="auto"]');
    const showKind = () => autoF.querySelectorAll("[data-k]").forEach((l) => (l.style.display = l.dataset.k.split(" ").includes(autoF.elements.kind.value) ? "" : "none"));
    autoF.elements.kind.addEventListener("change", showKind); showKind();
    autoF.addEventListener("submit", (e) => {
      e.preventDefault(); const F = e.target, kind = f(F, "kind"), coin = f(F, "coin");
      const p = kind === "dca" ? { kind, coin, side: f(F, "side"), usd: num(f(F, "usd")), leverage: num(f(F, "leverage")) || 1, everyHours: num(f(F, "everyHours")), runs: num(f(F, "runs")) }
        : kind === "trigger" ? { kind, coin, when: f(F, "when"), price: num(f(F, "price")), then: f(F, "then"), side: f(F, "side"), usd: num(f(F, "usd")), leverage: num(f(F, "leverage")) || 1, slPct: num(f(F, "slPct")), pct: 100 }
        : { kind, coin, trailPct: num(f(F, "trailPct")) };
      showDraft({ kind: "automation", payload: p });
    });
    root.querySelector('[data-f="limits"]').addEventListener("submit", (e) => {
      e.preventDefault(); const F = e.target;
      quick("limits", { maxMarginUsd: num(f(F, "maxMarginUsd")), maxLeverage: num(f(F, "maxLeverage")), dailyAutoUsd: num(f(F, "dailyAutoUsd")), coins: f(F, "coins") });
    });
    // risky one-click actions ask for a second click instead of a browser dialog
    const twice = (btn, fn) => btn?.addEventListener("click", () => {
      if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return; }
      btn.dataset.label = btn.textContent; btn.dataset.armed = "1"; btn.textContent = "[ sure? click again ]";
      setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 4000);
    });
    root.querySelector('[data-f="copy"]')?.addEventListener("submit", (e) => {
      e.preventDefault(); const F = e.target;
      quick("copy", { sub: f(F, "sub"), risk: Number(f(F, "risk")), name });
    });
    twice(root.querySelector('[data-a="copystop"]'), () => quick("copy", { stop: true }));
    root.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => showDraft({ kind: "close", payload: { coin: b.dataset.close, pct: 100 } })));
    root.querySelectorAll("[data-protect]").forEach((b) => b.addEventListener("click", () => {
      const tr = b.closest("tr"), coin = b.dataset.protect;
      if (tr.nextElementSibling?.dataset.pfor === coin) { tr.nextElementSibling.remove(); return; }
      const row = document.createElement("tr"); row.dataset.pfor = coin;
      row.innerHTML = `<td colspan="7"><form class="ticket"><label>take profit, % move<input name="tp" type="number" step="0.5" min="0.1" value="10"></label><label>stop loss, % move<input name="sl" type="number" step="0.5" min="0.1" value="5"></label><div class="wide row" style="align-self:end"><button type="submit" class="pri">[ review TP/SL ]</button></div></form></td>`;
      tr.after(row);
      row.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); row.remove(); showDraft({ kind: "protect", payload: { coin, tpPct: num(e.target.tp.value), slPct: num(e.target.sl.value) } }); });
    }));
    root.querySelectorAll("[data-trail]").forEach((b) => b.addEventListener("click", () => showDraft({ kind: "automation", payload: { kind: "trail", coin: b.dataset.trail, trailPct: 5 } })));
    root.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", () => { const [coin, oid] = b.dataset.cancel.split(":"); quick("cancel", { coin, oid: Number(oid) }); }));
    root.querySelectorAll("[data-pause]").forEach((b) => b.addEventListener("click", () => quick("pause", { id: Number(b.dataset.pause), on: false })));
    root.querySelectorAll("[data-resume]").forEach((b) => b.addEventListener("click", () => quick("pause", { id: Number(b.dataset.resume), on: true })));
    root.querySelectorAll("[data-remove]").forEach((b) => twice(b, () => quick("remove", { id: Number(b.dataset.remove) })));
    twice(root.querySelector('[data-a="disconnect"]'), () => quick("disconnect", {}));
  }

  refresh();
  return { refresh };
}
