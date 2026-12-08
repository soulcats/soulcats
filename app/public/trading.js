// The playground's Trading tab: a cat copies top Hyperliquid traders (picked by scoring traders around the clock) with
// USDC its holder puts in. Every change that matters is signed by the holder's wallet; the trading service
// checks that signature against who holds the cat on-chain, so the site alone can't move a cat's money.
import { esc, api, signText, signTyped, eth } from "/core.js";
import { connectedView, style as hcStyle } from "/hlconnect.js";

const TIER = { 0: "Conservative", 1: "Balanced", 2: "Degen" };
const HL_API = "https://api.hyperliquid.xyz";
const money = (n, d = 2) => (n == null || Number.isNaN(Number(n)) ? "·" : (Number(n) < 0 ? "-$" : "$") + Math.abs(Number(n)).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sign = (n) => (n == null ? "" : Number(n) > 0 ? "up" : Number(n) < 0 ? "down" : "");
const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };
const shortAddr = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");

// the exact texts the trading service checks (trader/cattrader/cats.py)
export const msgs = {
  start: (id, risk, t) => `Soul Cats: let cat #${id} trade (${TIER[risk]})\n\nTime: ${t}`,
  settings: (id, payload, t) => `Soul Cats: update trading for cat #${id}\n\n${payload}\n\nTime: ${t}`,
  withdraw: (id, amount, t) => `Soul Cats: withdraw ${amount === "all" ? "all available USDC" : `${amount} USDC`} from cat #${id} to my Hyperliquid account\n\nTime: ${t}`
};

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `
.tr{grid-column:1/-1;padding:16px 18px 22px;display:flex;flex-direction:column;gap:16px;min-width:0}
.tr p{margin:0;font-size:14px;line-height:1.6;color:var(--mute)}.tr p b{color:var(--ink);font-weight:500}
.tr .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.tr .chip{border:1px solid var(--line2);padding:2px 8px;font-size:12px;color:var(--mute)}.tr .chip.live{color:#7ddc8a;border-color:#7ddc8a55}.tr .chip.warn{color:#e8c46a;border-color:#e8c46a55}
.tr .tiers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line)}
.tr .tiers label{background:var(--bg);padding:12px 14px;cursor:pointer;display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--mute)}
.tr .tiers label b{color:var(--ink);font-weight:500;font-size:14px}.tr .tiers input{position:absolute;opacity:0;pointer-events:none}
.tr .tiers label:has(input:checked){background:#7f8aff14;outline:1px solid #7f8aff88;outline-offset:-1px}
.tr .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line)}
.tr .stats>div{background:var(--bg);padding:10px 14px;display:flex;flex-direction:column;gap:2px;font-size:12px;color:var(--mute)}
.tr .stats b{color:var(--ink);font-size:18px;font-weight:500;font-variant-numeric:tabular-nums}.tr .up{color:#7ddc8a!important}.tr .down{color:#ff7a7a!important}
.tr table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}.tr th{text-align:left;color:var(--mute);font-weight:400;font-size:11.5px;padding:4px 8px 4px 0;border-bottom:1px solid var(--line)}
.tr td{padding:6px 8px 6px 0;border-bottom:1px solid var(--line)}
.tr .acct{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}.tr .acct code{border:1px solid var(--line2);padding:6px 10px;overflow-wrap:anywhere;color:var(--ink)}
.tr .mind{border-left:2px solid var(--cobh,#7f8aff);padding:2px 0 2px 14px;font-size:14px;line-height:1.6;white-space:pre-wrap}
.tr .act{display:flex;flex-direction:column;gap:6px;font-size:13px;max-height:260px;overflow:auto}.tr .act div{display:grid;grid-template-columns:3.2em minmax(0,1fr);gap:8px}.tr .act small{color:var(--mute)}
.tr form.set{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px}
.tr form.set label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--mute)}
.tr form.set input,.tr form.set select,.tr .amt{background:transparent;border:1px solid var(--line2);color:var(--ink);font:inherit;font-size:13.5px;padding:0 10px;min-height:38px}
.tr form.set .chk{flex-direction:row;align-items:center;gap:8px;font-size:13px;color:var(--ink)}
.tr form.set .wide{grid-column:1/-1}
.tr details{border:1px solid var(--line);padding:10px 14px}.tr summary{cursor:pointer;font-size:13px;color:var(--ink)}
.tr .lessons{margin:8px 0 0;padding-left:18px;font-size:12.5px;line-height:1.55;color:var(--mute)}
@media(max-width:700px){.tr .tiers,.tr .stats{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.tr form.set{grid-template-columns:minmax(0,1fr)}}`;
  document.head.appendChild(s);
}

/** The view, in the playground's tool registry shape: (P, body, tool). */
export function tradingView(P, body) {
  style();
  const id = P.id, name = P.ctx.catName?.() || "your cat";
  const call = (path = "", opts) => api(`/api/souls/${id}/trading${path}`, opts);
  // two ways to trade: the cat's own account you fund (copy trading), or your own Hyperliquid account, connected
  hcStyle();
  const modeKey = `soulcats-trmode-${id}`;
  let mode = "own"; try { mode = localStorage.getItem(modeKey) || "own"; } catch {}
  body.innerHTML = `<div class="trmode" role="group" aria-label="Which account"><button type="button" data-mode="own" aria-pressed="${mode === "own"}">[ ${esc(name)}'s own account ]</button><button type="button" data-mode="mine" aria-pressed="${mode === "mine"}">[ my Hyperliquid account ]</button></div>
    <div class="tr"><p class="busy">checking ${esc(name)}'s trading account</p></div>`;
  const root = body.querySelector(".tr");
  let timer = null;
  const stillHere = () => P.id === id && P.tab === "trading" && root.isConnected;
  body.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.mode === mode) return;
    try { localStorage.setItem(modeKey, b.dataset.mode); } catch {}
    tradingView(P, body);
  }));
  if (mode === "mine") { connectedView(P, root, { stillHere }); return; }
  const say = (el, text, kind = "") => { if (el) { el.textContent = text; el.className = "msg " + kind; } };

  async function refresh() {
    clearTimeout(timer);
    if (!stillHere()) return;
    let s;
    try { s = await call(); } catch (e) { root.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    if (!stillHere()) return;
    render(s);
    timer = setTimeout(refresh, s.status === "Pending" ? 12_000 : 30_000);
  }

  function lessonsBlock(s) {
    if (!s.lessons?.length) return "";
    return `<details><summary>what ${esc(name)} learned from past copy trading</summary><ul class="lessons">${s.lessons.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></details>`;
  }
  const dry = (s) => (s.dryRun ? `<span class="chip warn">practice mode · no real trades yet</span>` : "");

  function render(s) {
    if (!s.enabled) return renderStart(s);
    if (s.status === "Pending") return renderDeposit(s);
    return renderLive(s);
  }

  // ---- off: pick a tier, sign, go
  function renderStart(s) {
    const tiers = s.tiers || {};
    root.innerHTML = `<div class="row"><span class="chip">not trading</span>${dry(s)}</div>
      <p>Let <b>${esc(name)}</b> trade. It copies three top-scored Hyperliquid traders, inside the caps of the tier you choose. You fund it with USDC on Hyperliquid and can withdraw whenever you like. ${s.feeBps / 100}% of profit (never of deposits) feeds the cats' compute.</p>
      <div class="tiers" role="radiogroup" aria-label="Risk tier">${[0, 1, 2].map((k) => `<label><input type="radio" name="risk" value="${k}" ${k === (s.defaults?.risk ?? 1) ? "checked" : ""}><b>${TIER[k]}</b>up to ${tiers[k]?.maxLeverage}x · ${tiers[k]?.maxPositionPct}% per coin · stops for the day at -${tiers[k]?.dailyStopPct}%</label>`).join("")}</div>
      <p>Trading perps can lose money, including all of what you put in. Past results don't promise anything. This isn't financial advice.</p>
      <div class="row"><button type="button" class="pri" data-a="start">[ let ${esc(name)} trade ]</button><span class="msg" role="status"></span></div>${lessonsBlock(s)}`;
    root.querySelector('[data-a="start"]').addEventListener("click", async (e) => {
      const msg = root.querySelector(".msg"), risk = Number(root.querySelector('input[name="risk"]:checked').value);
      e.target.disabled = true; say(msg, "sign in your wallet…");
      try {
        const t = Date.now(), signature = await signText(msgs.start(id, risk, t));
        say(msg, "setting up its account…");
        await call("/start", { method: "POST", body: JSON.stringify({ risk, name, time: t, signature }) });
        refresh();
      } catch (err) { say(msg, err.message, "err"); e.target.disabled = false; }
    });
  }

  // ---- waiting for money
  function renderDeposit(s) {
    root.innerHTML = `<div class="row"><span class="chip warn">waiting for a deposit</span><span class="chip">${esc(s.riskName)}</span>${dry(s)}</div>
      <p>${esc(name)} has its own Hyperliquid account. Send it at least <b>${money(s.minStartUsd, 0)} USDC</b> and it starts copying within a minute.</p>
      <div class="acct"><code>${esc(s.account || "creating…")}</code><button type="button" data-a="copy">[ copy ]</button></div>
      ${s.dryRun ? `<p>Deposits open when trading goes live. Nothing you send now would be traded.</p>` :
        `<form class="row" data-f="dep"><input class="amt" type="number" min="${s.minStartUsd}" step="1" value="${Math.max(50, s.minStartUsd)}" aria-label="USDC to send"><button type="submit" class="pri">[ send from my Hyperliquid account ]</button><span class="msg" role="status"></span></form>
         <p>Or send USDC to that address from Hyperliquid yourself (Send, in the Hyperliquid app). It has to come from Hyperliquid, not from another chain.</p>`}
      <p>Its balance belongs to the cat: if you sell ${esc(name)}, the money goes with it, so withdraw first.</p>
      <div class="row"><button type="button" data-a="stop">[ cancel ]</button></div>${lessonsBlock(s)}`;
    root.querySelector('[data-a="copy"]').addEventListener("click", () => navigator.clipboard?.writeText(s.account || ""));
    root.querySelector('[data-a="stop"]').addEventListener("click", () => saveSettings(s, { stop: true }, root.querySelector(".msg")));
    root.querySelector('[data-f="dep"]')?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = e.target.querySelector(".msg"), amount = Number(e.target.querySelector("input").value);
      if (!(amount >= s.minStartUsd)) return say(msg, `At least ${money(s.minStartUsd, 0)}`, "err");
      try { say(msg, "sign in your wallet…"); await hlSend(s.account, amount); say(msg, "sent. waiting for it to land…", "ok"); setTimeout(refresh, 4000); }
      catch (err) { say(msg, err.message, "err"); }
    });
  }

  // ---- trading
  function renderLive(s) {
    const c = s.holderControls || {}, pnlCls = sign(s.pnl);
    const statusChip = s.status === "Live" ? `<span class="chip live">trading</span>` : s.status === "Stopped" ? `<span class="chip warn">stopped for the day (daily stop)</span>` : `<span class="chip">stopped</span>`;
    const pos = s.positions || [];
    const fills = (s.recent || []).filter((e) => ["fill", "stop", "withdrawn", "topup", "live", "mind", "paused", "transferred"].includes(e.type));
    const line = (e) => e.type === "fill" ? `${esc(e.side)} ${esc(e.coin)} ${money(e.notional)}${Number(e.closedPnl) ? ` · <span class="${sign(e.closedPnl)}">${money(e.closedPnl)}</span>` : ""}${e.reason ? `<br><small>${esc(e.reason)}</small>` : ""}`
      : e.type === "stop" ? `stopped: ${esc(e.reason || "")}` : e.type === "withdrawn" ? `withdrew ${money(e.usd)}${e.fee ? ` (fee ${money(e.fee)})` : ""}` : e.type === "topup" ? `deposit ${money(e.usd)}`
      : e.type === "live" ? `started trading with ${money(e.usd)}` : e.type === "mind" ? `adjusted itself: ${e.policy?.sizePct}% size${e.policy?.skip?.length ? `, sitting out ${esc(e.policy.skip.join(", "))}` : ""}`
      : e.type === "transferred" ? `changed hands` : esc(e.type);
    root.innerHTML = `<div class="row">${statusChip}<span class="chip">${esc(s.riskName)}</span>${c.paused ? `<span class="chip warn">paused</span>` : ""}${dry(s)}</div>
      <div class="stats"><div>equity<b>${money(s.equity)}</b></div><div>deposited<b>${money(s.deposited)}</b></div><div>P&amp;L<b class="${pnlCls}">${money(s.pnl)}</b></div><div>free to withdraw<b>${money(s.withdrawable)}</b></div></div>
      <div><div class="lbl" style="margin:0 0 6px">open positions</div>${pos.length ? `<table><tr><th>coin</th><th>side</th><th>size</th><th>entry</th><th>now</th><th>P&amp;L</th></tr>${pos.map((p) => `<tr><td>${esc(p.coin)}</td><td>${p.side}</td><td>${Math.abs(p.size)}</td><td>${p.entry ?? "·"}</td><td>${p.mid ?? "·"}</td><td class="${sign(p.upnl)}">${money(p.upnl)}</td></tr>`).join("")}</table>` : `<p>Nothing open. ${esc(name)} waits for its traders to make a move it can copy.</p>`}</div>
      <div><div class="lbl" style="margin:0 0 6px">who it copies</div><table><tr><th>trader</th><th>score</th><th></th></tr>${(s.leaders || []).map((l) => `<tr><td><a href="https://app.hyperliquid.xyz/explorer/address/${esc(l.address)}" target="_blank" rel="noopener">${esc(l.name || shortAddr(l.address))}</a></td><td>${l.score ?? "·"}</td><td><small>${l.standin ? `slipping: copying ${esc(shortAddr(l.standin))} instead` : l.copying ? "copying" : ""}</small></td></tr>`).join("")}</table></div>
      <div><div class="lbl" style="margin:0 0 6px">${esc(name)}'s read</div>${s.mind?.policy?.note ? `<div class="mind">${esc(s.mind.policy.note)}</div><p style="margin-top:6px;font-size:12.5px">Copying at ${s.mind.policy.sizePct}% size${s.mind.policy.skip?.length ? `, sitting out ${esc(s.mind.policy.skip.join(", "))}` : ""}. It can only be more careful than your settings.</p>` : `<p>${esc(name)} hasn't looked over its trades yet.</p>`}
        <div class="row" style="margin-top:8px"><button type="button" data-a="review" ${s.mind?.on ? "" : "disabled"}>[ ask ${esc(name)} to review its trades ]</button><span class="msg" role="status"></span></div></div>
      <div><div class="lbl" style="margin:0 0 6px">activity</div><div class="act">${fills.length ? fills.map((e) => `<div><small>${ago(e.time)}</small><span>${line(e)}</span></div>`).join("") : `<small>nothing yet</small>`}</div></div>
      <details><summary>settings</summary>${settingsForm(s)}</details>
      <details><summary>withdraw</summary><form class="row" data-f="wd" style="margin-top:10px"><input class="amt" type="number" min="1" step="0.01" placeholder="all" aria-label="USDC to withdraw"><button type="submit" class="pri">[ withdraw to my Hyperliquid account ]</button><span class="msg" role="status"></span></form>
        <p style="margin-top:8px">Goes to the wallet holding ${esc(name)} right now, on Hyperliquid. ${s.feeBps / 100}% of any profit since the last settlement is taken first. Money in open positions isn't free: pause to close them.</p></details>
      ${lessonsBlock(s)}`;
    root.querySelector('[data-a="review"]').addEventListener("click", async (e) => {
      const msg = e.target.nextElementSibling; e.target.disabled = true; say(msg, `${name} is looking over its trades…`);
      try { const r = await call("/review", { method: "POST" }); P.ctx.onAllowance?.(r.availableHype, r.grantedHype); refresh(); }
      catch (err) { say(msg, err.message, "err"); e.target.disabled = false; }
    });
    wireSettings(s);
    root.querySelector('[data-f="wd"]').addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = e.target.querySelector(".msg"), v = e.target.querySelector("input").value.trim();
      const amount = v ? Number(v).toFixed(2) : "all";
      if (v && !(Number(v) > 0)) return say(msg, "Enter an amount, or leave it empty for everything free", "err");
      try {
        say(msg, "sign in your wallet…");
        const t = Date.now(), signature = await signText(msgs.withdraw(id, amount, t));
        say(msg, "sending…");
        const r = await call("/withdraw", { method: "POST", body: JSON.stringify({ amount, time: t, signature }) });
        say(msg, r.dryRun ? `practice mode: would send ${money(r.amount)} (fee ${money(r.fee)})` : `sent ${money(r.amount)} to ${shortAddr(r.to)}${r.fee ? ` (fee ${money(r.fee)})` : ""}`, "ok");
        setTimeout(refresh, 3000);
      } catch (err) { say(msg, err.message, "err"); }
    });
  }

  function settingsForm(s) {
    const c = s.holderControls || {}, max = s.tiers?.[s.risk]?.maxLeverage || 5;
    const v = (x) => (x == null ? "" : x);
    return `<form class="set" style="margin-top:10px">
      <label>risk tier<select name="risk">${[0, 1, 2].map((k) => `<option value="${k}" ${k === s.risk ? "selected" : ""}>${TIER[k]} (up to ${s.tiers?.[k]?.maxLeverage}x)</option>`).join("")}</select></label>
      <label>size, % of normal<input name="sizePct" type="number" min="10" max="100" step="5" value="${v(c.sizePct ?? 100)}"></label>
      <label>max leverage (tier max ${max}x)<input name="maxLeverage" type="number" min="1" max="${max}" step="1" value="${v(c.maxLeverage)}" placeholder="${max}"></label>
      <label>stop loss per trade, %<input name="slPct" type="number" min="0.5" max="90" step="0.5" value="${v(c.slPct)}" placeholder="off"></label>
      <label>take profit per trade, %<input name="tpPct" type="number" min="0.5" max="1000" step="0.5" value="${v(c.tpPct)}" placeholder="off"></label>
      <label>stop everything at a drawdown of, %<input name="maxDrawdownPct" type="number" min="1" max="90" step="1" value="${v(c.maxDrawdownPct)}" placeholder="off"></label>
      <label class="wide">coins<select name="coinMode"><option value="all" ${c.coinMode === "all" || !c.coinMode ? "selected" : ""}>all its traders trade</option><option value="skip" ${c.coinMode === "skip" ? "selected" : ""}>all except these</option><option value="only" ${c.coinMode === "only" ? "selected" : ""}>only these</option></select><input name="coins" value="${esc((c.coins || []).join(", "))}" placeholder="e.g. BTC, ETH, SOL"></label>
      <label class="chk wide"><input type="checkbox" name="mindOn" ${s.mind?.on ? "checked" : ""}> let ${esc(name)} make itself more careful after reviewing its trades</label>
      <label class="chk wide"><input type="checkbox" name="paused" ${c.paused ? "checked" : ""}> pause (closes its positions and copies nothing until you resume)</label>
      <div class="row wide"><button type="submit" class="pri">[ save, signed ]</button><button type="button" data-a="stop">[ stop trading ]</button><span class="msg" role="status"></span></div></form>`;
  }

  function wireSettings(s) {
    const f = root.querySelector("form.set"); if (!f) return;
    const msg = f.querySelector(".msg");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const n = (k) => (f[k].value === "" ? null : Number(f[k].value));
      const controls = { sizePct: n("sizePct") ?? 100, maxLeverage: n("maxLeverage"), slPct: n("slPct"), tpPct: n("tpPct"), maxDrawdownPct: n("maxDrawdownPct"),
        takeProfitPct: s.holderControls?.takeProfitPct ?? null, coinMode: f.coinMode.value, standIns: true, paused: f.paused.checked,
        coins: f.coinMode.value === "all" ? [] : f.coins.value.split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter(Boolean) };
      saveSettings(s, { risk: Number(f.risk.value), controls, mindOn: f.mindOn.checked }, msg);
    });
    f.querySelector('[data-a="stop"]').addEventListener("click", () => {
      if (confirm(`Stop ${name} trading? It closes every position; the balance stays in its account for you to withdraw.`)) saveSettings(s, { stop: true }, msg);
    });
  }

  async function saveSettings(s, change, msg) {
    try {
      const payload = JSON.stringify({ risk: s.risk, controls: s.holderControls || {}, mindOn: s.mind?.on ?? true, ...change });
      say(msg, "sign in your wallet…");
      const t = Date.now(), signature = await signText(msgs.settings(id, payload, t));
      await call("/settings", { method: "POST", body: JSON.stringify({ payload, time: t, signature }) });
      say(msg, "saved ✓", "ok"); refresh();
    } catch (err) { say(msg, err.message, "err"); }
  }

  refresh();
}

/** Move USDC from the holder's own Hyperliquid account to the cat's (a Hyperliquid usdSend, signed here). */
export async function hlSend(destination, amount, { fetchFn = fetch } = {}) {
  const chainHex = window.SOULCATS_DEMO_SIGN ? "0x1" : await eth().request({ method: "eth_chainId" });
  const time = Date.now(), amt = String(Math.round(amount * 100) / 100);
  const message = { hyperliquidChain: "Mainnet", destination, amount: amt, time };
  const typed = {
    domain: { name: "HyperliquidSignTransaction", version: "1", chainId: parseInt(chainHex, 16), verifyingContract: "0x0000000000000000000000000000000000000000" },
    types: {
      EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }],
      "HyperliquidTransaction:UsdSend": [{ name: "hyperliquidChain", type: "string" }, { name: "destination", type: "string" }, { name: "amount", type: "string" }, { name: "time", type: "uint64" }]
    },
    primaryType: "HyperliquidTransaction:UsdSend", message
  };
  const sig = await signTyped(typed);
  if (window.SOULCATS_DEMO_SIGN) return { status: "ok", demo: true };
  const raw = sig.slice(2), signature = { r: "0x" + raw.slice(0, 64), s: "0x" + raw.slice(64, 128), v: (parseInt(raw.slice(128, 130), 16) % 27) + 27 };
  const res = await fetchFn(`${HL_API}/exchange`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: { type: "usdSend", signatureChainId: chainHex, ...message }, nonce: time, signature }) });
  const out = await res.json().catch(() => ({}));
  if (out.status !== "ok") throw new Error(`Hyperliquid said: ${typeof out.response === "string" ? out.response : JSON.stringify(out).slice(0, 160)}`);
  return out;
}
