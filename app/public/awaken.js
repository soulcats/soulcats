import { catGrid, gridHTML, hash, LABELS, unrevealed } from "/render.js";
import { choiceHTML, drawChoice, bindChoice, growthHTML, laneModel } from "/upbringing.js";
import { $, esc, fmt, short, pad4, api, session, connect, signIn, onAccountChange, fillStatus, eth } from "/core.js";
import * as pq from "/pq.js";
import { shareCats } from "/share.js";
import { createPlayground } from "/playground.js";
import { createDen } from "/den.js";
import { draftCard, isTradeIntent } from "/hlconnect.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const DEMO = !!window.SOULCATS_DEMO || new URLSearchParams(location.search).has("demo");
const signedIn = () => DEMO || !!session.token;
const st = { cfg: null, souls: [], cur: null, T: null, busy: false, wokeAt: 0 };
const SLEEPER = unrevealed(7); // a closed box, two eyes peeking out
const SUGG = ["who are you?", "what's HYPE trading at?", "write me a four-line verse", "help me write a solidity function", "what do you remember about me?"];

// ------------------------------------------------------------------ art
/** The cat materializes over ~1.4s: characters fade in from the dark, eyes open last. */
function awakenHTML(T, rows, t) {
  const p = RM ? 1 : Math.min(1, (performance.now() - st.wokeAt) / 1400);
  const g = catGrid(T, rows, t);
  if (p < 1) {
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
      const c = g[y][x]; if (!c) continue;
      const h = hash(x, y, 99);
      if ((c[1] || "").includes("eye")) { if (p < .85) g[y][x] = ["-", ""]; }
      else if (h > p) g[y][x] = h < p + .12 ? [".", ""] : null;
    }
  }
  return gridHTML(g);
}

// ------------------------------------------------------------------ gate
const walletLabel = () => { $("#wallet").textContent = DEMO ? "[ demo ]" : session.addr ? "[ " + short(session.addr) + " ]" : "[ connect wallet ]"; $("#signOut").classList.toggle("hidden", !session.token || DEMO); };
function showGate(msg) {
  st.T = null; st.cur = null;
  $("#gate").classList.remove("hidden"); $("#chamber").classList.add("hidden");
  if (msg) $("#gateMsg").textContent = msg;
  walletLabel();
}
function showChamber() { $("#gate").classList.add("hidden"); $("#chamber").classList.remove("hidden"); walletLabel(); }

$("#awakenBtn").addEventListener("click", async () => {
  const b = $("#awakenBtn"); b.disabled = true; $("#gateMsg").textContent = "Something stirs in the box… confirm in your wallet.";
  try {
    if (!session.token) await signIn(st.cfg);
    await loadSouls();
  } catch (e) {
    showGate(e?.code === 4001 ? "You cancelled the signature. It's free and sends no transaction." : e.message);
  } finally { b.disabled = false; }
});
$("#wallet").addEventListener("click", () => connect(st.cfg).then(walletLabel).catch((e) => showGate(e.message)));
$("#signOut").addEventListener("click", () => { session.clear(); showGate("Signed out. Your cats are still yours."); });
onAccountChange(() => showGate("Wallet changed. Sign in again to wake the cats it holds."));

// ------------------------------------------------------------------ playground
const PLAY = ["notes", "code", "research", "trading"];
const den = createDen({
  dock: $("#dock"), stage: $("#stage"),
  pages: { cat: $("#pageCat"), grow: $("#pageGrow"), lock: $("#pageLock"), ...Object.fromEntries(PLAY.map((k) => [k, $("#playground")])) },
  onShow: (id) => { if (PLAY.includes(id)) pg.open(id); }
});
const pg = createPlayground($("#playground"), {
  embedded: true,
  onTab: (tab) => den.go(tab),
  onFlash: (t) => den.toast(t),
  onCounts: (n) => {
    const pl = (k, w) => `${k || "no"} ${w}${k === 1 ? "" : "s"}`;
    den.status("notes", pl(n.notes, "note")); den.status("code", pl(n.code, "file")); den.status("research", pl(n.research, "answer"));
  },
  onAllowance: (a, g) => setAllowance(a, g),
  catName: () => { const s = st.souls.find((x) => x.id === st.cur); return s?.revealed ? s.name : s ? `cat #${pad4(s.id)}` : "your cat"; },
  chat: (text, prefill) => {
    openChat(true);
    if (prefill) { $("#chatIn").value = text; $("#chatIn").focus(); } else send(text);
  }
});

// keep the sticky chat and rail just under the (sticky) nav, whatever its height
const setNavH = () => document.documentElement.style.setProperty("--navh", (document.querySelector("nav")?.offsetHeight || 92) + "px");
setNavH(); addEventListener("resize", setNavH);
// phones: the chat is a bar along the bottom that opens up
const openChat = (on) => {
  if (!matchMedia("(max-width:760px)").matches) return;
  const room = $("#room"), open = on ?? !room.classList.contains("open");
  room.classList.toggle("open", open); $("#chatToggle").setAttribute("aria-expanded", String(open)); $("#chatToggle").textContent = open ? "[ close ▾ ]" : "[ open ▴ ]";
  if (open) $("#msgs").scrollTop = 1e6;
};
$("#chatToggle").addEventListener("click", () => openChat());
document.body.classList.add("has-chatbar");

// ------------------------------------------------------------------ souls
async function loadSouls() {
  try {
    const r = await api("/api/me/souls"); st.souls = r.souls;
    if (!st.souls.length) return showGate("No cats in this wallet yet. Mint one, then come back. It shows up here about 10 seconds after the mint lands.");
    showChamber();
    renderRail();
    const fromHash = Number((location.hash.match(/^#(?:cat|soul)-(\d+)$/) || [])[1]);
    const pick = st.souls.some((s) => s.id === fromHash) ? fromHash : (st.cur && st.souls.some((s) => s.id === st.cur) ? st.cur : st.souls[0].id);
    await selectSoul(pick);
  } catch (e) { if (e.status === 401) { session.clear(); showGate("Your session expired. Sign in again."); } else showGate(e.message); }
}

function renderRail() {
  $("#rail").innerHTML = `<div class="lbl">your cats · ${st.souls.length}</div>` + st.souls.map((s) => `
    <button class="pick" type="button" data-id="${s.id}" aria-current="${s.id === st.cur}">
      <pre aria-hidden="true" data-mini="${s.id}"></pre>
      <span><b>${esc(s.revealed ? s.name : "In the box")}</b><small>#${pad4(s.id)} · ${esc(s.availableHype)} HYPE</small></span>
    </button>`).join("");
  // small static portraits: fetch each cat's look once
  for (const s of st.souls) api(`/api/souls/${s.id}`).then((T) => { const el = document.querySelector(`[data-mini="${s.id}"]`); if (el) el.innerHTML = gridHTML(catGrid(T, 16, 0)); }).catch(() => {});
}
$("#rail").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) { location.hash = "cat-" + b.dataset.id; } });
addEventListener("hashchange", () => { const id = Number((location.hash.match(/^#(?:cat|soul)-(\d+)$/) || [])[1]); if (id && id !== st.cur && st.souls.some((s) => s.id === id)) selectSoul(id); });

const traitRows = (T) => (T.revealed
  ? [["rarity", T.tier], ["lane", T.lane], ["coat", LABELS.coat[T.coat]], ["ears", LABELS.ears[T.ears]], ["eyes", LABELS.eye[T.eye]], ["crown", LABELS.crown[T.crown] + (T.rolledCrown ? " (locked)" : "")], ["phase", LABELS.phase[T.phase]], ["tail", LABELS.tail[T.tail]]]
  : [["status", "in the box"], ["reveal", "a few seconds after mint"]]).map(([k, v]) => `<div><span>${k}</span>${esc(v)}</div>`).join("");

function showLane(on) {
  const g = st.T?.growth;
  $("#lanes").innerHTML = Object.keys(st.cfg.lanes).map((k) => `<div class="${k === on ? "on" : ""}"><span>${k === on ? "▸ " : "  "}${k}</span><span>${esc(laneModel(st.cfg, k, g))}</span></div>`).join("");
}
function setAllowance(availableHype, grantedHype) {
  $("#allowTxt").textContent = availableHype;
  const g = Number(grantedHype), a = Number(availableHype);
  $("#allowBar").style.width = g > 0 ? Math.max(0, Math.min(100, a / g * 100)) + "%" : "0%";
  const s = st.souls.find((x) => x.id === st.cur); if (s) { s.availableHype = availableHype; s.grantedHype = grantedHype; }
  const mini = document.querySelector(`.pick[data-id="${st.cur}"] small`); if (mini) mini.textContent = `#${pad4(st.cur)} · ${availableHype} HYPE`;
}

async function selectSoul(id) {
  st.cur = id;
  for (const b of document.querySelectorAll(".pick")) b.setAttribute("aria-current", String(+b.dataset.id === id));
  const T = await api(`/api/souls/${id}`); st.T = T; st.wokeAt = performance.now();
  $("#soulNo").textContent = `cat #${pad4(id)}`;
  $("#soulName").textContent = T.revealed ? T.name : "Unobserved";
  $("#soulLin").textContent = T.revealed ? `lineage · ${T.lin}` : "undetermined until someone looks";
  $("#soulTraits").innerHTML = traitRows(T);
  renderChips(T);
  den.status("cat", T.revealed ? T.tier : "in the box");
  tradingStatus(id);
  $("#metaLink").href = `/api/meta/${id}`;
  showLane(T.lane);
  renderGrowth(T);
  renderLock(T);
  const s = st.souls.find((x) => x.id === id); if (s) setAllowance(s.availableHype, s.grantedHype);
  document.title = `${T.revealed ? T.name : "Cat #" + pad4(id)} · Den`;
  $("#chatWho").textContent = `chatting with ${T.revealed ? T.name : "#" + pad4(id)}`;
  pg.load(id);
  // is this cat connected to the holder's own Hyperliquid account? then trade requests in chat get a draft to sign
  st.hl = false;
  api(`/api/souls/${id}/trading/account`).then((a) => { if (st.cur === id) st.hl = !!a.connected; }).catch(() => {});
  $("#msgs").innerHTML = "";
  try {
    const h = await api(`/api/souls/${id}/history`);
    if (!h.messages.length) addMsg("s", T.revealed ? `${T.name} opens its eyes and stretches. "There you are. Ask, and I'll pick the mind to answer with."` : `The lid lifts a crack. Two eyes catch the light. "Nobody has looked at me yet, so I'm still everything at once. Ask me anything all the same."`);
    for (const m of h.messages) addMsg(m.role === "user" ? "u" : "s", m.content, m.lane ? `${m.lane} · ${m.model}` : "", false, m.pq);
  } catch (e) { addMsg("s", e.message, "", true); }
  if (!matchMedia("(max-width:760px)").matches) $("#chatIn").focus({ preventScroll: true });
}

/** Little badges under the name: everything about the cat at a glance. */
function renderChips(T) {
  const g = T.growth, L = T.pq || {};
  const chip = (k, v, hot) => `<span${hot ? ' class="hot"' : ""}>${k} <b>${esc(v)}</b></span>`;
  $("#chips").innerHTML = T.revealed ? [
    chip("rarity", T.tier, T.tier !== "common" && T.tier !== "uncommon"),
    chip("stage", g?.stage || "grown"),
    chip("mind", T.lane),
    chip("lock", L.locked ? "locked" : "off", L.locked)
  ].join("") : chip("status", "in the box");
}
async function tradingStatus(id) {
  den.status("trading", "·");
  try {
    const s = await api(`/api/souls/${id}/trading`);
    if (st.cur !== id) return;
    den.status("trading", !s.enabled ? "off" : s.status === "Pending" ? "needs USDC" : s.dryRun ? "practice" : s.status === "Live" ? "live" : String(s.status || "on").toLowerCase());
  } catch { den.status("trading", "off"); }
}
// pet the cat: little purrs float up from wherever you click
$("#soulArt").addEventListener("click", (e) => {
  if (!st.T) return;
  const box = $("#purrs"), r = $("#soulArt").getBoundingClientRect();
  const words = st.T.revealed ? (st.T.growth?.stage === "kitten" ? ["mew", "♥", "mrrp"] : ["prrr", "♥", "mrrow", "purr"]) : ["?", "…"];
  for (let i = 0; i < 3; i++) {
    const sp = document.createElement("span"); sp.textContent = words[Math.floor(Math.random() * words.length)];
    sp.style.left = (e.clientX - r.left + (i - 1) * 14) + "px"; sp.style.top = (e.clientY - r.top - 6) + "px";
    sp.style.setProperty("--dx", `${(Math.random() - .5) * 50}px`); sp.style.animationDelay = i * 120 + "ms";
    box.appendChild(sp); setTimeout(() => sp.remove(), 2000 + i * 120);
  }
});

// ------------------------------------------------------------------ upbringing and growth
function renderGrowth(T) {
  const el = $("#grow");
  den.attention("grow", T.revealed && !T.growth?.path);
  den.status("grow", !T.revealed ? "in the box" : !T.growth?.path ? "awaken it!" : T.growth.stage);
  if (!T.revealed) { el.innerHTML = `<p class="mute">Still in the box. Once it opens, you choose here how it begins.</p>`; return; }
  if (!T.growth?.path) {
    el.innerHTML = `<div class="lbl">how does it begin?</div><p class="mute" style="margin:4px 0 10px;font-size:13px">Choose once. Until you do, ${esc(T.name)} is treated as grown.</p>${choiceHTML(true)}<p class="upb-msg" id="growMsg" role="status"></p>`;
    drawChoice(el, T, performance.now() / 1000);
    bindChoice(el, st.cfg, T.id, (g, path) => {
      st.T = { ...st.T, growth: g, age: g.age }; st.wokeAt = performance.now();
      renderGrowth(st.T); showLane(st.T.lane); refreshMini(st.T); renderChips(st.T);
      addMsg("s", path === "born" ? `${T.name} curls up small, blinks big eyes at you, and yawns. "Hi. I'm new. Tell me about you?"` : `${T.name} pads in from the shelter, fully grown, and looks around like it owns the place. "Right. What are we working on?"`);
    }, (msg) => { const m = $("#growMsg"); if (m) m.textContent = msg; });
    return;
  }
  el.innerHTML = `<div class="lbl">growing up</div>` + growthHTML(T.growth) +
    `<p class="mute small" style="margin-top:14px">${T.growth.path === "born" ? `A raised cat grows with time or with talk, whichever comes first, and its mind upgrades at each stage. The growth stays with the cat if it's ever sold.` : `Adopted from a shelter: full look and full mind from day one.`}</p>`;
}
const refreshMini = (T) => { const el = document.querySelector(`[data-mini="${T.id}"]`); if (el) el.innerHTML = gridHTML(catGrid(T, 16, 0)); };

// ------------------------------------------------------------------ conversation
/** Signed replies link to /verify with the whole receipt in the URL fragment (never sent to a server). */
function pqLink(receipt) {
  const bytes = new TextEncoder().encode(JSON.stringify(receipt));
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  const a = document.createElement("a");
  a.className = "pqok"; a.target = "_blank"; a.rel = "noopener"; a.title = `${receipt.alg} signature · key ${receipt.keyId}`;
  a.href = "/verify#r=" + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  a.textContent = " · ✓ pq-signed";
  return a;
}
/** Under each of the cat's replies: keep it as a note, or put its code in the playground. */
const EXT = { html: "html", js: "js", javascript: "js", ts: "ts", typescript: "ts", solidity: "sol", sol: "sol", python: "py", py: "py", css: "css", json: "json", sql: "sql", bash: "sh", sh: "sh", rust: "rs", go: "go" };
function addActs(d, text) {
  if (!text || d.querySelector(".acts")) return;
  const acts = document.createElement("div"); acts.className = "acts";
  const btn = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", async () => { b.disabled = true; try { await fn(); b.textContent = "saved ✓"; } catch (e) { b.textContent = e.message; } }); acts.appendChild(b); };
  btn("save as note", () => pg.saveNote(text.replace(/\s+/g, " ").slice(0, 60), text.slice(0, 8000)));
  const code = text.match(/```(\w+)?\n([\s\S]*?)```/);
  if (code) btn("save code to playground", () => pg.saveFile(`snippet-${Date.now().toString(36).slice(-4)}.${EXT[(code[1] || "").toLowerCase()] || "txt"}`, code[2]));
  d.appendChild(acts);
}
function addMsg(who, text, route, isErr, receipt) {
  const d = document.createElement("div"); d.className = "m " + (who === "u" ? "u" : "s");
  d.innerHTML = `<div class="who"></div><div class="t${isErr ? " err" : ""}"></div>${route ? '<div class="route"></div>' : ""}`;
  d.querySelector(".who").textContent = who === "u" ? "you" : (st.T?.revealed ? st.T.name.toLowerCase() : "cat");
  d.querySelector(".t").textContent = text; if (route) d.querySelector(".route").textContent = "→ " + route;
  if (route && receipt) d.querySelector(".route").appendChild(pqLink(receipt));
  if (who !== "u" && route && !isErr) addActs(d, text);
  $("#msgs").appendChild(d); $("#msgs").scrollTop = 1e6; return d;
}

async function send(msg) {
  if (!msg || st.busy || !st.cur) return;
  st.busy = true; $("#sendBtn").disabled = true; $("#chatIn").value = "";
  addMsg("u", msg);
  const d = addMsg("s", "…");
  const cid = st.cur, catName = st.T?.revealed ? st.T.name : "your cat";
  const drafting = st.hl && isTradeIntent(msg)
    ? api(`/api/souls/${cid}/trading/draft`, { method: "POST", body: JSON.stringify({ text: msg }) }).catch((e) => ({ error: e.message })) : null;
  try {
    const r = await api("/api/chat", { method: "POST", body: JSON.stringify({ tokenId: st.cur, message: msg }) });
    d.querySelector(".t").textContent = r.reply;
    const rt = document.createElement("div"); rt.className = "route"; rt.textContent = `→ ${r.lane} · ${r.model} · ${fmt(r.tokens)} tok · ${r.costHype} HYPE`; if (r.pq) rt.appendChild(pqLink(r.pq)); d.appendChild(rt);
    addActs(d, r.reply);
    setAllowance(r.availableHype, r.grantedHype);
    if (drafting) {
      const dr = await drafting;
      if (dr?.draft && st.cur === cid) {
        d.appendChild(draftCard(cid, catName, dr.draft, { onDone: () => den.toast("sent to Hyperliquid ✓") }));
        if (dr.availableHype) setAllowance(dr.availableHype, dr.grantedHype);
        $("#msgs").scrollTop = 1e6;
      }
    }
    if (r.growth && st.T) {
      const before = st.T.growth?.stage;
      st.T = { ...st.T, growth: r.growth, age: r.growth.age };
      renderGrowth(st.T); renderChips(st.T);
      if (before && before !== r.growth.stage) { st.wokeAt = performance.now(); refreshMini(st.T); addMsg("s", `✦ ${st.T.name} grew up: it's ${r.growth.stage === "grown" ? "fully grown now, crown and all" : "a young cat now"}.`); }
    }
    showLane(r.lane);
  } catch (err) {
    d.querySelector(".t").textContent = err.message; d.querySelector(".t").classList.add("err");
    if (err.status === 401) { session.clear(); showGate("Your session expired. Sign in again."); }
  } finally { st.busy = false; $("#sendBtn").disabled = false; if (!matchMedia("(max-width:760px)").matches) $("#chatIn").focus(); $("#msgs").scrollTop = 1e6; }
}
$("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); openChat(true); send($("#chatIn").value.trim()); });
$("#sugg").innerHTML = SUGG.map((s) => `<button type="button">${esc(s)}</button>`).join("");
$("#sugg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) send(b.textContent); });

$("#shareBtn").addEventListener("click", () => st.T && shareCats([st.T]));
$("#forget").addEventListener("click", async () => {
  if (!st.cur || !confirm("Clear everything this cat remembers? This can't be undone.")) return;
  try { await api(`/api/souls/${st.cur}/memory`, { method: "DELETE" }); $("#msgs").innerHTML = ""; st.wokeAt = performance.now(); addMsg("s", "Memory cleared. The cat blinks at you like it has never seen you before."); }
  catch (e) { addMsg("s", e.message, "", true); }
});

// ------------------------------------------------------------------ quantum lock
// Everything secret stays on this page: the phrase is turned into one-time keys here and only
// public keys and signatures are sent. See /pq.js and contracts/src/Wots.sol.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ZERO32 = new Uint8Array(32);
const txLink = (h) => (st.cfg.explorer ? ` <a href="${esc(st.cfg.explorer)}/tx/${h}" target="_blank" rel="noopener">tx ↗</a>` : "");
const lockCtx = (nonce) => ({ chainId: st.cfg.chainId, contract: st.cfg.souls, tokenId: st.cur, nonce });

function renderLock(T) {
  const L = T.pq || { unknown: true };
  den.status("lock", L.unknown ? "·" : L.locked ? "locked" : "unlocked");
  if (L.unknown || !st.cfg?.souls) {
    $("#qState").innerHTML = `<span class="mute">Not on this contract yet.</span>`; $("#qBtns").innerHTML = ""; return;
  }
  $("#qState").innerHTML = L.locked
    ? `<b class="on">locked</b> <span class="mute">· key #${L.nonce} · moves need this wallet and your cat phrase</span>`
    : `<b>unlocked</b> <span class="mute">· a normal NFT: one wallet signature can move it</span>`;
  $("#qBtns").innerHTML = L.locked
    ? `<button type="button" data-q="move">[ move ]</button><button type="button" data-q="unlock">[ unlock ]</button>`
    : `<button type="button" data-q="lock">[ lock with a cat phrase ]</button>`;
}
$("#qBtns").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) ({ lock: lockStart, unlock: unlockStart, move: moveStart })[b.dataset.q](); });

const dlg = $("#qDlg");
function sheet(step, title, body, actions) {
  $("#qStep").textContent = step; $("#qTitle").textContent = title; $("#qBody").innerHTML = body;
  $("#qMsg").textContent = ""; $("#qMsg").className = "qmsg";
  $("#qAct").innerHTML = "";
  for (const [label, fn, pri] of [[actions.length ? "[ cancel ]" : "[ close ]", () => dlg.close()], ...actions]) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; if (pri) b.className = "pri";
    b.addEventListener("click", async () => {
      const all = $("#qAct").querySelectorAll("button"); all.forEach((x) => (x.disabled = true));
      try { await fn(); } catch (err) { say(err?.code === 4001 ? "You rejected it in your wallet. Nothing was sent." : err.message, true); }
      finally { all.forEach((x) => (x.disabled = false)); }
    });
    $("#qAct").appendChild(b);
  }
  if (!dlg.open) dlg.showModal();
}
const say = (t, err) => { $("#qMsg").textContent = t; $("#qMsg").className = "qmsg" + (err ? " err" : ""); };
const phraseInput = (ph = "") => `<textarea id="qPhrase" spellcheck="false" autocomplete="off" placeholder="soulcat-xxxx-xxxx-…" aria-label="Cat phrase">${esc(ph)}</textarea>`;
const readSeed = () => pq.seedOf($("#qPhrase").value);

/** Never sign two different messages with one key: remember what this browser signed per (cat, nonce). */
const guardKey = (nonce) => `soulcats-pq:${st.cfg.chainId}:${st.cfg.souls.toLowerCase()}:${st.cur}:${nonce}`;
function guard(nonce, m, what) {
  let prev = null; try { prev = JSON.parse(localStorage.getItem(guardKey(nonce)) || "null"); } catch {}
  if (prev && prev.m !== pq.toHex(m)) throw new Error(`This browser already signed a different request with key #${nonce} (${prev.what}). A one-time key must only ever sign one message, so repeat exactly that request, or wait for it to land.`);
  try { localStorage.setItem(guardKey(nonce), JSON.stringify({ m: pq.toHex(m), what })); } catch {}
}

async function sendTx(data) {
  await connect(st.cfg);
  say("Confirm in your wallet…");
  const hash = await eth().request({ method: "eth_sendTransaction", params: [{ from: session.addr, to: st.cfg.souls, data }] });
  say("Sent. Waiting for the block…");
  for (let i = 0; i < 180; i++) {
    const r = await eth().request({ method: "eth_getTransactionReceipt", params: [hash] }).catch(() => null);
    if (r) { if (r.status !== "0x1") throw new Error("The transaction reverted. Nothing changed."); return hash; }
    await sleep(1000);
  }
  throw new Error("Still pending after 3 minutes. Check your wallet, then reload.");
}

async function refreshLock(done) {
  sheet("quantum lock", "Done.", `<p>${done}</p><p class="mute">Updating…</p>`, []);
  await sleep(4500); // server caches lock state for 4s
  const T = await api(`/api/souls/${st.cur}`); st.T = T; st.wokeAt = performance.now();
  $("#soulTraits").innerHTML = traitRows(T); renderLock(T); renderChips(T);
  const el = document.querySelector(`[data-mini="${st.cur}"]`); if (el) el.innerHTML = gridHTML(catGrid(T, 16, 0));
  $("#qBody").innerHTML = `<p>${done}</p>`;
}

/** Check a phrase opens the current key before anything is signed. */
function checkPhrase(seed) {
  const L = st.T.pq;
  if (pq.toHex(pq.publicKey(seed, pq.keyTag(lockCtx(L.nonce)))) !== L.key.toLowerCase()) throw new Error("That phrase doesn't open this cat. Check it, or try the other phrase if you made more than one.");
}

function lockStart() {
  sheet("quantum lock · 1 of 3", "Lock this cat to a phrase.", `
    <p>Locked, this cat can only move with <b>both</b> your wallet and a one-time signature from a cat phrase. The signature is hash-based (WOTS over keccak256), so a quantum computer that cracks wallet keys still can't take it.</p>
    <p class="mute">It can still chat. Selling it means unlocking first. If you lose the phrase, it can never be moved or sold again.</p>`, [
    ["[ I already have a phrase ]", () => lockConfirm(null)],
    ["[ make a new phrase ]", () => lockShow(pq.newSeed()), true]
  ]);
}
function lockShow(seed) {
  const ph = pq.phraseOf(seed);
  sheet("quantum lock · 2 of 3", "Your cat phrase.", `
    <code class="phrase">${esc(ph)}</code>
    <p>Write it down or put it in a password manager. It was made on this page and is never sent anywhere. You can reuse it to lock your other cats.</p>
    <label class="chk"><input type="checkbox" id="qSaved"> I saved it somewhere safe, off this page.</label>`, [
    ["[ copy ]", async () => { await navigator.clipboard.writeText(ph); say("Copied. Paste it somewhere safe, then clear your clipboard."); }],
    ["[ next ]", () => { if (!$("#qSaved").checked) throw new Error("Tick the box once it's saved."); lockConfirm(seed); }, true]
  ]);
}
function lockConfirm(seed) {
  sheet("quantum lock · 3 of 3", seed ? "Type it back." : "Enter your phrase.", `
    <p>${seed ? "Paste or type the phrase from where you saved it. This proves the copy works." : "The phrase you used for your other cats."}</p>${phraseInput()}`, [
    ["[ lock it ]", async () => {
      const s = readSeed();
      if (seed && pq.toHex(s) !== pq.toHex(seed)) throw new Error("That doesn't match the phrase above. Check your copy.");
      const L = st.T.pq, tag = pq.keyTag(lockCtx(L.nonce)), pk = pq.publicKey(s, tag);
      const probe = pq.keccak256(pq.utf8("self-test"));
      if (pq.toHex(pq.recover(tag, probe, pq.sign(s, tag, probe))) !== pq.toHex(pk)) throw new Error("Self-test failed. Nothing was sent.");
      const hash = await sendTx(pq.encodeLock(st.cur, pk));
      await refreshLock(`Cat #${pad4(st.cur)} is quantum-locked. It wears the lattice crown now.${txLink(hash)}`);
    }, true]
  ]);
}

function unlockStart() {
  sheet("quantum lock · unlock", "Unlock this cat.", `
    <p>Back to a normal NFT you can list or send. Needs this wallet and your phrase.</p>${phraseInput()}`, [
    ["[ unlock ]", async () => {
      const s = readSeed(); checkPhrase(s);
      const n = st.T.pq.nonce, ctx = lockCtx(n), m = pq.digest({ ...ctx, action: pq.ACTION.UNLOCK });
      guard(n, m, "unlock");
      const hash = await sendTx(pq.encodeUnlock(st.cur, pq.sign(s, pq.keyTag(ctx), m)));
      await refreshLock(`Cat #${pad4(st.cur)} is unlocked.${txLink(hash)}`);
    }, true]
  ]);
}

function moveStart() {
  sheet("quantum lock · move", "Move this cat.", `
    <p>Sends it to another wallet without unlocking. Use this to move to a fresh wallet if you're worried about this one.</p>
    <input type="text" id="qTo" placeholder="0x… destination wallet" spellcheck="false" autocomplete="off" aria-label="Destination wallet">
    <label class="chk"><input type="checkbox" id="qKeep" checked> Arrive locked to the same phrase (only if the destination is yours).</label>
    ${phraseInput()}`, [
    ["[ move ]", async () => {
      const to = $("#qTo").value.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error("That isn't a wallet address.");
      if (to.toLowerCase() === session.addr) throw new Error("That's the wallet it's already in.");
      const s = readSeed(); checkPhrase(s);
      const n = st.T.pq.nonce, ctx = lockCtx(n), keep = $("#qKeep").checked;
      const nextPk = keep ? pq.publicKey(s, pq.keyTag(lockCtx(n + 1))) : ZERO32;
      const m = pq.digest({ ...ctx, action: pq.ACTION.MOVE, to, nextPk });
      guard(n, m, `move to ${short(to)}${keep ? ", kept locked" : ", unlocked"}`);
      const hash = await sendTx(pq.encodeMove(st.cur, to, nextPk, pq.sign(s, pq.keyTag(ctx), m)));
      sheet("quantum lock", "Moved.", `<p>Cat #${pad4(st.cur)} is in ${esc(short(to))}${keep ? ", still locked" : ", unlocked"}.${txLink(hash)}</p><p class="mute">It leaves this wallet's list in a few seconds.</p>`, []);
      setTimeout(loadSouls, 12_000);
    }, true]
  ]);
}

// ------------------------------------------------------------------ loops
let last = 0;
function frame(now) {
  const t = now / 1000;
  if (!$("#gate").classList.contains("hidden")) $("#gateArt").innerHTML = gridHTML(catGrid(SLEEPER, 34, t));
  else if (st.T) {
    $("#soulArt").innerHTML = awakenHTML(st.T, 26, t);
    if (den.page === "lock") $("#qArt").innerHTML = gridHTML(catGrid({ ...st.T, crown: "lattice", phase: "solid", age: 1 }, 18, t));
    if (st.T.revealed && !st.T.growth?.path) drawChoice($("#grow"), st.T, t);
  }
}
function loop(now) { if (now - last > 90) { last = now; frame(now); } requestAnimationFrame(loop); }

(async () => {
  if (DEMO && !window.SOULCATS_DEMO_API) await import("/awaken-demo.js");
  walletLabel();
  try { st.cfg = await api("/api/config"); fillStatus(st.cfg, null); } catch { console.warn("server unreachable"); }
  const poll = async () => { try { fillStatus(null, await api("/api/stats")); } catch {} };
  poll(); setInterval(poll, 5000);
  if (signedIn()) await loadSouls(); else showGate();
  if (RM) { frame(0); setInterval(() => frame(performance.now()), 1000); } else requestAnimationFrame(loop);
})();
