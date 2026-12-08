import { catCell, catGrid, gridHTML, hash, A, unrevealed, ONES, LIN, COATW, EARW, EYEW, CROWNW, PHASEW, TAILW, LABELS } from "/render.js";
import { $, esc, fmt, short, api, eth, connect, session, onAccountChange, fillStatus } from "/core.js";
import { mintedPopup } from "/minted.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const MINT_SELECTOR = "0xa0712d68"; // mint(uint256)

const st = { cfg: null, stats: null, qty: 1, peek: null, rarity: null };

// ------------------------------------------------------------------ art
const scene = $("#scene");
const HERO = { id: 0, seed: 999 * 31, revealed: true, coat: "tuxedo", ears: "pointed", eye: "odd", crown: "orbit", phase: "superposed", tail: "curl" };
// Measure the real character width in the loaded font, so every line fits and stays centred.
let charW = 0;
function measureChar() {
  const probe = document.createElement("span");
  probe.textContent = "M".repeat(200);
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
  scene.appendChild(probe);
  charW = probe.getBoundingClientRect().width / 200 || 7.2;
  probe.remove();
}
document.fonts?.ready.then(() => { charW = 0; });
addEventListener("resize", () => { charW = 0; });

function renderScene(t) {
  if (!charW) measureChar();
  const cols = Math.max(40, Math.floor(scene.clientWidth / charW) - 1), R = 36, top = 2, Hs = R - 5;
  const cx = cols / 2, off = .1 + .03 * Math.sin(t * 2.1);
  let out = "";
  for (let y = 0; y < R; y++) {
    for (let x = 0; x < cols; x++) {
      let c = null;
      if (y >= top && y < top + Hs) {
        const u = (x - cx + .5) * A / (Hs * .5), v = (y - top + .5) / Hs;
        c = catCell(u, v, HERO, t, x, y);
        if (!c) { const g = catCell(u - off, v, { ...HERO, crown: "none", phase: "solid" }, t, x, y); if (g && g[1] !== "") c = [hash(x, y, 1) > .5 ? ":" : ".", "gh"]; }
      }
      if (!c) {
        const drift = Math.floor(t * 1.4 + hash(x, 0, 11) * 40);
        if (hash(x, y + drift, 3) > .992) c = [hash(x, y + drift, 4) > .5 ? "1" : "0", "gh"];
        else if (x % 8 === 0 && y % 4 === 0) c = ["+", "lat"];
        else if (y >= R - 2) c = [hash(x, y, 7) > .6 ? "." : " ", ""];
      }
      out += c ? (c[1] ? `<span class="${c[1]}">${c[0]}</span>` : c[0]) : " ";
    }
    out += "\n";
  }
  scene.innerHTML = out;
}
const art = (T, rows, t) => gridHTML(catGrid(T, rows, t));
const oneLooks = ONES.map((o, i) => ({ id: 0, seed: (i + 1) * 97, revealed: true, tier: "one of one", ...o }));

// ------------------------------------------------------------------ static sections
$("#r1").textContent = "─·".repeat(200);
{
  const grp = [["coat", COATW, LABELS.coat], ["ears", EARW, LABELS.ears], ["eyes", EYEW, LABELS.eye], ["crown", CROWNW, LABELS.crown], ["phase", PHASEW, LABELS.phase], ["tail", TAILW, LABELS.tail]];
  $("#odds").innerHTML = grp.map(([g, tb, lab]) => { const tot = tb.reduce((s, e) => s + e[1], 0); return tb.map((e, i) => `<tr><td class="mute">${i ? "" : g}</td><td>${esc(lab ? lab[e[0]] : e[0])}</td><td class="n">${(e[1] / tot * 100).toFixed(0)}%</td><td class="n">${e[2]}</td></tr>`).join(""); }).join("")
    + `<tr><td class="mute">1/1 only</td><td>gilt, white-hot and sleeping eyes, the lattice crown</td><td class="n">7 cats</td><td class="n">·</td></tr>`;
}
// "Bounded by code": six short rules, each with a small looping ASCII animation (16 x 5).
const RW = 16, RH = 5;
function rgrid() { return Array.from({ length: RH }, () => Array(RW).fill(null)); }
function rput(g, r, c, str, cls = "") { [...str].forEach((ch, i) => { if (r >= 0 && r < RH && c + i >= 0 && c + i < RW && ch !== " ") g[r][c + i] = [ch, cls]; }); }
function rhtml(g) {
  return g.map((row) => { let o = "", cls = null, run = ""; const fl = () => { if (run) o += cls ? `<span class="${cls}">${esc(run)}</span>` : esc(run); run = ""; };
    for (const c of row) { const k = c ? c[1] : null; if (k !== cls) { fl(); cls = k; } run += c ? c[0] : " "; } fl(); return o; }).join("\n");
}
const RULES = [
  ["Fees feed the Bowl.", "All royalties and $SOUL fees, plus 80% of every mint.", (t) => {
    const g = rgrid(); rput(g, 0, 0, "mint  nft  token", "d");
    [1, 6, 12].forEach((x, i) => { const y = Math.floor((t * 2.2 + i * 0.7) % 3) + 1; if (y < 3) rput(g, y, x + 1, "o", "k"); });
    rput(g, 3, 2, "\\__ BOWL __/"); rput(g, 4, 5, "+0.20 HYPE", Math.floor(t * 2) % 2 ? "k" : "d"); return g; }],
  ["Cats can't overspend.", "No allowance, no reply. Leftovers last three hours.", (t) => {
    const g = rgrid(), ph = (t / 7) % 1, full = ph < 0.75 ? Math.round(10 * (1 - ph / 0.75)) : Math.round(10 * ((ph - 0.75) / 0.25));
    rput(g, 1, 0, "allowance", "d"); rput(g, 2, 0, "[" + "#".repeat(full) + "-".repeat(10 - full) + "]", full ? "" : "k");
    rput(g, 4, 0, full ? "cat: thinking..." : ph < 0.75 ? "cat: zzz (empty)" : "refill: +1 hour", full ? "d" : "k"); return g; }],
  ["The keeper can't take.", "It posts each hour's budget. It can't withdraw.", (t) => {
    const g = rgrid(), k = Math.floor(t * 4) % 16;
    rput(g, 0, 0, "BOWL ──▶ compute", "d"); rput(g, 0, 5 + (k % 4), "·", "k");
    rput(g, 2, 0, "keeper"); rput(g, 2, 7, k < 8 ? "──".slice(0, 1 + (k % 2)) + "▶" : "", "k");
    rput(g, 2, 11, "[$$]"); if (k >= 8) rput(g, 2, 8, "✗", "k");
    rput(g, 4, 0, k >= 8 ? "withdraw: denied" : "post: ok", "d"); return g; }],
  ["Memory moves with the cat.", "Sell it and the memory goes too. Clear it any time.", (t) => {
    const g = rgrid(), ph = (t / 5) % 1, x = ph < 0.3 ? 1 : ph > 0.7 ? 10 : Math.round(1 + (ph - 0.3) / 0.4 * 9);
    rput(g, 0, 0, "seller", "d"); rput(g, 0, 11, "buyer", "d");
    rput(g, 2, x, "^.^", "k"); rput(g, 3, x, "{..}", ""); rput(g, 4, 0, "────────────────", "d"); return g; }],
  ["Every hour leaves a receipt.", "Posted on Elysium for anyone to audit.", (t) => {
    const g = rgrid(), n = Math.floor(t * 1.5);
    rput(g, 0, 0, "┌─ epochs ─────┐", "d");
    for (let r = 1; r < RH; r++) { const e = n - (RH - 1 - r); if (e < 0) continue; const h = ((e * 2654435761) >>> 0).toString(16).padStart(8, "0").slice(0, 6); rput(g, r, 0, `│ E${String(e % 100).padStart(2, "0")} 0x${h}`, r === RH - 1 ? "k" : ""); }
    return g; }],
  ["Nobody knows a cat early.", "Traits are set seconds after mint, from a seed committed before it existed.", (t) => {
    const g = rgrid(), ph = (t / 4) % 1, shake = ph < 0.5 && Math.floor(t * 8) % 2 ? 1 : 0;
    if (ph < 0.55) { rput(g, 1, 4 + shake, " _____ ", ""); rput(g, 2, 4 + shake, "|  ?  |", ""); rput(g, 3, 4 + shake, "|_____|", ""); rput(g, 4, 3, "in the box", "d"); }
    else { rput(g, 1, 4, " /\\_/\\ ", "k"); rput(g, 2, 4, "( o.o )", "k"); rput(g, 3, 4, " > ^ < ", "k"); rput(g, 4, 3, "opened: rare", "d"); }
    return g; }]
];
$("#rulesGrid").innerHTML = RULES.map(([h, p], i) => `<div style="--i:${i}"><pre class="g" id="rule${i}" aria-hidden="true"></pre><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join("");
const rulesIO = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add("in"); st.rulesOn = true; } }, { threshold: 0.2 });
rulesIO.observe($("#rulesGrid"));

function renderOnes() {
  const byName = new Map((st.rarity?.ones || []).map((o) => [o.name, o.id]));
  $("#ones").innerHTML = ONES.map((o, i) => {
    const id = byName.get(o.name);
    return `<div class="panel card" ${id ? `data-peek="${id}" tabindex="0" role="button"` : ""} aria-label="${esc(o.name)}"><pre id="one${i}"></pre><div class="cap"><span>${esc(o.name)}</span><span class="mute">${id ? "#" + String(id).padStart(4, "0") : "at reveal"}</span></div><div class="cap" style="border-top:0"><span class="mute">${esc(LABELS.crown[o.crown])}</span><span class="tier-one">1/1</span></div></div>`;
  }).join("");
}
$("#ones").addEventListener("click", (e) => { const c = e.target.closest("[data-peek]"); if (c) peek(+c.dataset.peek); });

function renderTiers() {
  const r = st.rarity;
  if (!r?.revealed) { $("#tiers").innerHTML = ""; return; }
  $("#tiersLbl").textContent = "rarity across every minted cat";
  const mx = Math.max(...Object.values(r.counts)), total = Object.values(r.counts).reduce((a, b) => a + b, 0);
  $("#tiers").innerHTML = Object.entries(r.counts).map(([k, n]) => `<div><span class="tier-${k === "one of one" ? "one" : k}">${k}</span><span class="bar"><i style="width:${Math.max(.6, n / mx * 100)}%"></i></span><em>${fmt(n)} · ${(n / total * 100).toFixed(1)}%</em></div>`).join("");
}

const traitGrid = (T) => (T.revealed
  ? [["name", T.name], ["rarity", T.tier], ["coat", LABELS.coat[T.coat]], ["ears", LABELS.ears[T.ears]], ["eyes", LABELS.eye[T.eye]], ["crown", LABELS.crown[T.crown]], ["phase", LABELS.phase[T.phase]], ["tail", LABELS.tail[T.tail]], ["lineage", T.lin], ["lane", T.lane],
     ...(T.growth?.path ? [["upbringing", T.growth.path === "born" ? "raised from birth" : "adopted"], ["stage", T.growth.stage]] : [])]
  : [["status", "in the box"], ["reveal", "a few seconds after mint"]]).map(([k, v]) => `<div><span>${k}</span>${esc(v)}</div>`).join("");

async function peek(id) {
  $("#peekErr").classList.add("hidden");
  try {
    const T = await api(`/api/souls/${id}`);
    st.peek = T; $("#peekIn").value = id; $("#peekId").textContent = "#" + String(id).padStart(4, "0");
    $("#peekTraits").innerHTML = traitGrid(T);
    if (RM) $("#peekArt").innerHTML = art(T, 30, 0);
  } catch (e) { $("#peekErr").textContent = e.status === 404 ? "That cat hasn't been minted yet." : e.message; $("#peekErr").classList.remove("hidden"); }
}
$("#peekForm").addEventListener("submit", (e) => { e.preventDefault(); peek(+$("#peekIn").value); });

// ------------------------------------------------------------------ live stats
async function loadConfig() {
  st.cfg = await api("/api/config");
  const c = st.cfg;
  fillStatus(c, null);
  const link = (a) => a ? (c.explorer ? `<a href="${esc(c.explorer)}/address/${esc(a)}">${esc(a)} ↗</a>` : esc(a)) : "not set";
  $("#netTable").innerHTML = [["network", `${esc(c.chainName)} · chain ${c.chainId}`], ["gas", "HYPE"], ["rpc", esc(c.rpcUrl)], ["Soul Cats contract", link(c.souls)], ["Bowl contract", link(c.obol)], ["$SOUL token", link(c.tokenAddress)]]
    .map(([k, v]) => `<tr><td class="mute">${k}</td><td class="addr">${v}</td></tr>`).join("");
  $("#laneTable").innerHTML = Object.entries(c.lanes).map(([k, L]) => `<tr><td><b>${k}</b></td><td>${esc(L.label)}</td><td class="mute">${esc(L.model)}</td><td>${LIN.filter((l) => l[1] === k).map((l) => l[0]).join(", ") || "any"}</td></tr>`).join("");
}

async function loadStats() {
  try {
    const s = await api("/api/stats"); st.stats = s;
    fillStatus(null, s);
    $("#mintedN").textContent = fmt(s.minted);
    const pct = s.minted / s.maxSupply * 100; $("#mintBar").style.width = pct + "%";
    $("#mintState").textContent = s.minted >= s.maxSupply ? "sold out · reveal is next" : s.mintOpen ? `${pct.toFixed(1)}% of the fields filled` : "mint is not open yet";
    $("#nextId").textContent = s.minted < s.maxSupply ? "#" + String(s.minted + 1).padStart(4, "0") : "sold out";
    $("#obolBal").textContent = s.obolBalance; $("#obolPaid").textContent = s.totalPaid;
    $("#ledger").innerHTML = s.epochs.length ? s.epochs.map((e) => `<tr><td>E${e.epoch}</td><td>${esc(e.budget)}</td><td>${esc(new Date(e.postedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}</td><td>${e.signed ? `<a href="/verify#epoch-${e.epoch}">✓ pq</a>` : `<span class="mute">·</span>`}</td></tr>`).join("") : `<tr><td colspan="4">no epochs yet</td></tr>`;
    if (s.revealed && !st.rarity?.revealed) { st.rarity = await api("/api/rarity"); renderOnes(); renderTiers(); }
  } catch (e) { console.warn("can't reach the chain"); }
}

// ------------------------------------------------------------------ wallet + mint
const log = (m, cls = "") => { const d = document.createElement("div"); d.className = cls; d.textContent = "> " + m; $("#log").appendChild(d); $("#log").scrollTop = 1e6; };
const logButton = (text, fn) => { const d = document.createElement("div"); d.className = "ok"; const b = document.createElement("a"); b.href = "#"; b.textContent = "> " + text; b.addEventListener("click", (e) => { e.preventDefault(); fn(); }); d.appendChild(b); $("#log").appendChild(d); $("#log").scrollTop = 1e6; };
const logLink = (text, href) => { const d = document.createElement("div"); d.className = "ok"; const a = document.createElement("a"); a.href = href; a.textContent = "> " + text; d.appendChild(a); $("#log").appendChild(d); $("#log").scrollTop = 1e6; };
const walletLabel = () => { $("#connect").textContent = session.addr ? "[ " + short(session.addr) + " ]" : "[ connect wallet ]"; };

$("#connect").addEventListener("click", () => connect(st.cfg).then(() => { walletLabel(); log(`wallet ${short(session.addr)} on ${st.cfg.chainName}`, "ok"); }).catch((e) => log(e.message, "hot")));
onAccountChange(walletLabel);

function updQty() { const tot = .25 * st.qty; $("#qn").textContent = st.qty; $("#tot").textContent = tot.toFixed(2); $("#sObol").textContent = (tot * .8).toFixed(3) + " HYPE"; $("#sBuild").textContent = (tot * .2).toFixed(3) + " HYPE"; }
$("#qm").addEventListener("click", () => { st.qty = Math.max(1, st.qty - 1); updQty(); });
$("#qp").addEventListener("click", () => { st.qty = Math.min(st.cfg?.maxPerTx || 5, st.qty + 1); updQty(); });

async function waitReceipt(hash) {
  for (let i = 0; i < 240; i++) {
    const r = await eth().request({ method: "eth_getTransactionReceipt", params: [hash] });
    if (r) return r;
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error("Still waiting for the transaction. Check your wallet's activity.");
}

/** Wait for the reveal bot to open the new cats (usually a few seconds), then show them. */
async function openBoxes(ids, pop) {
  log("opening the box…");
  const pending = new Set(ids), opened = [];
  for (let i = 0; i < 45 && pending.size; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    for (const id of [...pending]) {
      const T = await api(`/api/souls/${id}`).catch(() => null);
      if (T?.revealed) {
        pending.delete(id); opened.push(T);
        log(`#${String(id).padStart(4, "0")} is ${T.name} · ${T.tier}${T.tier === "one of one" ? " ✦" : ""}`, "ok");
        if (id === ids[0]) peek(id);
        pop.reveal(T);
      }
    }
  }
  if (pending.size) log("Still in the box. The reveal bot may be busy; your cat opens on its own shortly.", "hot");
  pop.settle();
  logButton(`show my new ${ids.length > 1 ? "cats" : "cat"} →`, pop.show);
  logLink(`open #${String(ids[0]).padStart(4, "0")} in the Den →`, `/den#cat-${ids[0]}`);
}

$("#mintBtn").addEventListener("click", async () => {
  const b = $("#mintBtn"); if (b.disabled) return; b.disabled = true;
  try {
    if (!st.cfg.souls) throw new Error("The contract address isn't configured yet.");
    await connect(st.cfg); walletLabel();
    const q = st.qty, value = "0x" + (BigInt(st.cfg.priceWei) * BigInt(q)).toString(16);
    const data = MINT_SELECTOR + q.toString(16).padStart(64, "0");
    log(`mint(${q}) for ${(q * .25).toFixed(2)} HYPE, confirm in your wallet`);
    const hash = await eth().request({ method: "eth_sendTransaction", params: [{ from: session.addr, to: st.cfg.souls, value, data }] });
    log(`sent ${hash.slice(0, 14)}…`);
    const r = await waitReceipt(hash);
    if (r.status !== "0x1") throw new Error("The mint reverted. Mint may be closed, sold out, or the amount was wrong.");
    const ids = r.logs.filter((l) => l.address.toLowerCase() === st.cfg.souls.toLowerCase() && l.topics[0] === TRANSFER).map((l) => Number(BigInt(l.topics[3])));
    ids.forEach((id) => log(`cat #${String(id).padStart(4, "0")} is in the box`, "hot"));
    log("80% went into the Bowl.", "ok");
    loadStats();
    if (ids.length) await openBoxes(ids, mintedPopup(st.cfg, ids));
  } catch (e) {
    log(e?.code === 4001 ? "You cancelled in the wallet." : (e.message || "Mint failed"), "hot");
  } finally { b.disabled = false; }
});

// ------------------------------------------------------------------ loops
function frame(now) {
  const t = now / 1000;
  renderScene(t);
  if (st.stats) $("#nextArt").innerHTML = art(unrevealed(st.stats.minted + 1), 30, t);
  oneLooks.forEach((T, i) => { const el = $("#one" + i); if (el) el.innerHTML = art(T, 22, t); });
  if (st.peek) $("#peekArt").innerHTML = art(st.peek, 30, t);
  $("#awakenArt").innerHTML = art(AWAKE_LOOK, 22, t);
  if (st.rulesOn || RM) RULES.forEach(([, , f], i) => { const el = $("#rule" + i); if (el) el.innerHTML = rhtml(f(t)); });
}
const AWAKE_LOOK = { id: 0, seed: 4242, revealed: true, coat: "calico", ears: "tufted", eye: "amber", crown: "none", phase: "solid", tail: "up" };
let last = 0;
function loop(now) { if (now - last > 90) { last = now; frame(now); } requestAnimationFrame(loop); }

(async () => {
  renderOnes(); updQty(); walletLabel();
  try { await loadConfig(); } catch { console.warn("server unreachable"); }
  await loadStats();
  setInterval(loadStats, 3000);
  try { st.rarity = await api("/api/rarity"); renderOnes(); renderTiers(); } catch {}
  peek(1);
  if (RM) frame(0); else requestAnimationFrame(loop);
  if (RM) new ResizeObserver(() => { charW = 0; renderScene(0); }).observe(scene);
})();
