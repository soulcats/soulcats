// My cats: every cat in your wallet, together in one room. They wander, sit and nap; click one
// and it comes over so you can talk to it. Chat, allowance and growth work exactly as on /awaken.
// ?demo (or window.SOULCATS_DEMO) runs the page on sample cats with no wallet and no server.
import { catGrid, gridHTML, hash, unrevealed, rollTraits } from "/render.js";
import { choiceHTML, drawChoice, growthHTML } from "/upbringing.js";
import { shareCats } from "/share.js";
import { $, esc, fmt, short, pad4, api, session, connect, signIn, onAccountChange, fillStatus } from "/core.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const DEMO = !!window.SOULCATS_DEMO || new URLSearchParams(location.search).has("demo");
const MAX_IN_ROOM = 30, SPRITE_ROWS = 17;
const st = { cfg: null, souls: [], cats: [], cur: null, busy: false };
const SUGG = ["who are you?", "what's HYPE trading at?", "write me a four-line verse", "what do you remember about me?"];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

// ------------------------------------------------------------------ demo data (preview only)
const demo = (() => {
  const g = (path, stage, chats) => ({ path, stage, age: { kitten: 0, young: .5, grown: 1 }[stage], chats, days: 1, progress: stage === "kitten" ? .4 : 1, next: stage === "kitten" ? { stage: "young", chats: 7, hours: 12, at: new Date(Date.now() + 6 * 3600e3).toISOString() } : null });
  const cat = (id, look, growth) => ({ ...rollTraits(id, "0x" + (id * 7919).toString(16).padStart(64, "a")), ...look, growth, age: growth?.age ?? 1, pq: { locked: false, nonce: 0 } });
  const cats = [
    cat(12, { name: "Juniper Static", coat: "tabby", eye: "pom", ears: "pointed", crown: "none", phase: "solid", tail: "up", grin: true, lane: "oracle" }, g("born", "grown", 31)),
    cat(48, { name: "Mochi Lantern", coat: "calico", eye: "amber", ears: "notched", crown: "halo", phase: "solid", tail: "curl", lane: "muse" }, g("born", "kitten", 3)),
    cat(207, { name: "Ledger Moth", coat: "tuxedo", eye: "odd", ears: "tufted", crown: "orbit", phase: "superposed", tail: "forked", lane: "seer" }, g("adopted", "grown", 12)),
    cat(311, { name: "Quill Vesper", coat: "void", eye: "gilt", ears: "folded", crown: "stars", phase: "solid", tail: "wrapped", lane: "smith" }, null),
    unrevealed(1999)
  ];
  const cfg = { chainId: 99901, chainName: "Elysium", lanes: Object.fromEntries(["herald", "muse", "seer", "smith", "oracle"].map((k) => [k, { model: { herald: "claude-haiku-5-5", oracle: "claude-opus-5-5" }[k] || "claude-sonnet-5-5" }])) };
  const left = new Map(cats.map((c) => [c.id, .0042]));
  const lines = {
    seer: ["HYPE is holding its range today. Want me to watch a level for you?", "Funding's flat and the book is thin above. I'd wait for a cleaner entry."],
    muse: ["Four lines, as asked:\nthe box was dark, the lid was light,\nI was every cat all night,\nthen you looked, and I was one,\nand all my maybes came undone.", "Here's a first line to steal: \"the lid lifted, and so did I.\""],
    smith: ["Sure. Paste the function and I'll walk through it, or tell me what it should do and I'll draft it with tests.", "Here's the shape: a `withdraw(address to, uint256 amount)` guarded by `onlyOwner`, with an event. Want the full contract?"],
    herald: ["Hi! I'm here. What are we doing today?", "Short answer: yes. Long answer: ask me again with details."],
    oracle: ["I'm a Soul Cat: an agent bound to my NFT. I remember what you tell me, and the Bowl pays for every thought.", "Let's think it through step by step. What matters most to you here?"]
  };
  const laneOf = (m) => /hype|price|trad|chart|fund/i.test(m) ? "seer" : /code|solidity|function|bug|contract/i.test(m) ? "smith" : /verse|poem|write|story/i.test(m) ? "muse" : /who are you|remember|think|why/i.test(m) ? "oracle" : "herald";
  return {
    cfg, cats,
    async call(path, opts = {}) {
      await new Promise((r) => setTimeout(r, 250 + Math.random() * 400));
      if (path === "/api/config") return cfg;
      if (path === "/api/stats") return { block: 19470000 + Math.floor(Date.now() / 1000) % 1000 };
      if (path === "/api/me/souls") return { souls: cats.map((c) => ({ id: c.id, name: c.name, revealed: c.revealed, availableHype: left.get(c.id).toFixed(4), grantedHype: "0.0042" })) };
      let m;
      if ((m = path.match(/^\/api\/souls\/(\d+)$/))) return cats.find((c) => c.id === +m[1]);
      if ((m = path.match(/^\/api\/souls\/(\d+)\/history$/))) return { messages: [] };
      if ((m = path.match(/^\/api\/souls\/(\d+)\/upbringing$/))) {
        const c = cats.find((x) => x.id === +m[1]), path_ = JSON.parse(opts.body).path;
        c.growth = path_ === "born" ? g("born", "kitten", 0) : g("adopted", "grown", 0); c.age = c.growth.age;
        return { growth: c.growth };
      }
      if (path === "/api/chat") {
        const { tokenId, message } = JSON.parse(opts.body), c = cats.find((x) => x.id === tokenId);
        const lane = c.revealed ? laneOf(message) : "herald";
        const kitten = c.growth?.stage === "kitten";
        const reply = !c.revealed ? "Mrrp? It's dark in here. I'm still every cat at once." : kitten ? pick(["ooh, hi! tell me about you?", "I'm still small but I'm listening. what do you like doing?", "mrrp! that sounds important. say more?"]) : pick(lines[lane]);
        const cost = .0002 + Math.random() * .0003; left.set(c.id, Math.max(0, left.get(c.id) - cost));
        if (c.growth) c.growth.chats++;
        const model = kitten ? "claude-haiku-5-5" : cfg.lanes[lane].model;
        return { reply, lane, model, tokens: 300 + Math.floor(Math.random() * 400), costHype: cost.toFixed(5), availableHype: left.get(c.id).toFixed(4), grantedHype: "0.0042", growth: c.growth };
      }
      throw new Error("not in the demo");
    }
  };
})();
const call = (path, opts) => (DEMO ? demo.call(path, opts) : api(path, opts));

// ------------------------------------------------------------------ gate
const walletLabel = () => { $("#wallet").textContent = DEMO ? "[ demo ]" : session.addr ? "[ " + short(session.addr) + " ]" : "[ connect wallet ]"; $("#signOut").classList.toggle("hidden", !session.token || DEMO); };
function showGate(msg) {
  $("#gate").classList.remove("hidden"); $("#home").classList.add("hidden");
  if (msg) $("#gateMsg").textContent = msg;
  walletLabel();
}
$("#enterBtn").addEventListener("click", async () => {
  const b = $("#enterBtn"); b.disabled = true; $("#gateMsg").textContent = "Opening the door… confirm in your wallet.";
  try { if (!DEMO && !session.token) await signIn(st.cfg); await loadCats(); }
  catch (e) { showGate(e?.code === 4001 ? "You cancelled the signature. It's free and sends no transaction." : e.message); }
  finally { b.disabled = false; }
});
$("#wallet").addEventListener("click", () => { if (!DEMO) connect(st.cfg).then(walletLabel).catch((e) => showGate(e.message)); });
$("#signOut").addEventListener("click", () => { session.clear(); closeDrawer(); showGate("Signed out. Your cats are still yours."); });
if (!DEMO) onAccountChange(() => { closeDrawer(); showGate("Wallet changed. Sign in again to see the cats it holds."); });

// ------------------------------------------------------------------ the room
const room = $("#room"), catsEl = $("#cats");
let geo = { W: 800, H: 560, floorTop: 200, cols: 100, rows: 40, wall: 15 };
const CH = { w: 13 * 0.602, h: 13 * 1.05 };

function measure() {
  const r = room.getBoundingClientRect();
  const cols = Math.ceil(r.width / CH.w) + 1, rows = Math.ceil(r.height / CH.h) + 1, wall = Math.round(rows * (r.width < 600 ? .26 : .34));
  geo = { W: r.width, H: r.height, cols, rows, wall, floorTop: wall * CH.h };
}

/** The room behind the cats: a wall with a night window and a shelf, a rug, the Bowl, yarn and a box. */
function roomHTML(t) {
  const { cols, rows, wall } = geo;
  const g = Array.from({ length: rows }, () => Array(cols).fill(null));
  const put = (y, x, s, cls) => { [...s].forEach((ch, i) => { if (y >= 0 && y < rows && x + i >= 0 && x + i < cols && ch !== " ") g[y][x + i] = [ch, cls]; }); };
  for (let y = 0; y < wall; y++) for (let x = 0; x < cols; x++) if (hash(x, y, 2) > .985) g[y][x] = ["·", "wl"];
  // window with a night sky
  const ww = Math.min(34, Math.floor(cols * .3)), wh = Math.min(10, wall - 5), wx = Math.floor(cols * .5 - ww / 2), wy = 3;
  if (wh >= 5) {
    put(wy, wx, "+" + "-".repeat(ww - 2) + "+", "fr"); put(wy + wh, wx, "+" + "-".repeat(ww - 2) + "+", "fr");
    for (let y = wy + 1; y < wy + wh; y++) { put(y, wx, "|", "fr"); put(y, wx + ww - 1, "|", "fr"); put(y, wx + Math.floor(ww / 2), "|", "fr");
      for (let x = wx + 1; x < wx + ww - 1; x++) { if (x === wx + Math.floor(ww / 2)) continue; const h = hash(x, y, 7); if (h > .9) put(y, x, (Math.sin(t * 2 + h * 40) > .3) ? "*" : ".", "sk"); } }
    put(wy + Math.floor(wh / 2), wx + Math.floor(wh / 2) + Math.floor(ww / 2) + 2, "C", "mn");
    put(wy + wh + 1, wx - 1, "=".repeat(ww + 2), "fr");
  }
  // shelf with a plant
  const sx = Math.floor(cols * .8);
  if (sx + 12 < cols) { put(wall - 5, sx, "  \\|/  ", "pl"); put(wall - 4, sx, "  (_)  ", "bb"); put(wall - 3, sx - 2, "===========", "fr"); }
  // baseboard and floor boards
  put(wall, 0, "_".repeat(cols), "bb");
  for (let y = wall + 2; y < rows; y += 3) for (let x = 0; x < cols; x++) if (hash(x, y, 5) > .55) g[y][x] = [hash(x, y, 6) > .5 ? "." : "-", "wl"];
  // rug
  const rcx = cols * .5, rcy = wall + (rows - wall) * .58, rrx = cols * .32, rry = (rows - wall) * .3;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const d = ((x - rcx) / rrx) ** 2 + ((y - rcy) / rry) ** 2; if (d < 1 && d > .82) g[y][x] = ["~", "rug"]; else if (d < .7 && hash(x, y, 9) > .7) g[y][x] = [":", "rug"]; }
  // the Bowl, bottom left
  const by = rows - 5, bx = 4;
  put(by, bx, "  .~~~~~.  ", "hy"); put(by + 1, bx, " \\~~~~~~~/ ", "bowl"); put(by + 2, bx, "  \\_____/  ", "bowl");
  // yarn
  const yx = Math.floor(cols * .78), yy = rows - 4;
  put(yy, yx, "@", "yn"); put(yy, yx + 1, "~-~~-~", "yn");
  // a cardboard box, right
  const kx = cols - 16, ky = wall + 3;
  if (kx > cols * .6) { put(ky, kx, "\\  ____  /", "bx"); put(ky + 1, kx, " |      | ", "bx"); put(ky + 2, kx, " |______| ", "bx"); }
  return gridHTML(g);
}

function spawnCats() {
  catsEl.innerHTML = "";
  const n = st.cats.length;
  st.cats.forEach((c, i) => {
    c.x = n === 1 ? .5 : .12 + (.76 * i) / (n - 1) + rnd(-.03, .03); c.y = rnd(.2, .8);
    c.state = c.T.revealed ? "sit" : "box"; c.until = performance.now() + rnd(1500, 5000); c.step = 0;
    const b = document.createElement("button");
    b.type = "button"; b.className = "rc"; b.dataset.id = c.id; b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-label", `${c.T.revealed ? c.T.name : "a cat still in its box"}, #${pad4(c.id)}. Talk to it.`);
    b.innerHTML = `<div class="fx"></div><pre aria-hidden="true"></pre><span class="tag">${esc(c.T.revealed ? c.T.name : "#" + pad4(c.id))}</span><i class="shadow"></i>`;
    b.addEventListener("click", () => select(c.id));
    b.addEventListener("dblclick", () => pet(c.id));
    catsEl.appendChild(b);
    c.el = b; c.pre = b.querySelector("pre"); c.fx = b.querySelector(".fx");
  });
}

/** Decide what each cat does next: sit, wander somewhere, or nap. The one you're talking to comes over. */
function think(c, now) {
  if (!c.T.revealed) { c.state = "box"; c.until = now + rnd(2500, 6000); c.hop = now; return; }
  const r = Math.random();
  if (r < .45) { c.state = "walk"; c.tx = Math.min(.92, Math.max(.08, c.x + rnd(-.35, .35))); c.ty = rnd(.1, .85); }
  else if (r < .65) { c.state = "nap"; c.until = now + rnd(6000, 12000); }
  else { c.state = "sit"; c.until = now + rnd(2500, 6000); }
}

function moveToward(c, dt, speed) {
  const dx = c.tx - c.x, dy = (c.ty - c.y) * .6, d = Math.hypot(dx, dy);
  if (d < .01) return true;
  const s = Math.min(d, speed * dt);
  c.x += dx / d * s; c.y += (dy / d * s) / .6;
  c.step += dt * 7;
  return false;
}

function place(c) {
  const pad = geo.W < 600 ? 34 : 60, left = pad + c.x * (geo.W - 2 * pad), base = geo.floorTop + 80 + c.y * Math.max(40, geo.H - geo.floorTop - 120);
  const sc = .82 + .32 * c.y, bob = (c.state === "walk" || c.state === "come") && Math.floor(c.step) % 2 ? -2 : 0;
  const hop = c.state === "box" && c.hop && performance.now() - c.hop < 300 ? -Math.sin((performance.now() - c.hop) / 300 * Math.PI) * 8 : 0;
  c.el.style.left = left + "px"; c.el.style.top = base + bob + hop + "px";
  c.el.style.transform = `translate(-50%,-100%) scale(${sc.toFixed(3)})`; c.el.style.transformOrigin = "50% 100%";
  c.el.style.zIndex = String(100 + Math.round(c.y * 100) + (c.id === st.cur ? 150 : 0));
}

function drawCat(c, t) {
  const T = c.state === "nap" ? { ...c.T, eye: "closed" } : c.T;
  c.pre.innerHTML = gridHTML(catGrid(T, SPRITE_ROWS, t + c.id * .37));
  const napping = c.state === "nap";
  if (napping !== !!c.zz) {
    c.zz = napping;
    c.fx.querySelectorAll(".zz").forEach((z) => z.remove());
    if (napping) for (let i = 0; i < 3; i++) { const z = document.createElement("span"); z.className = "zz"; z.textContent = "z"; c.fx.appendChild(z); }
  }
}

let lastT = performance.now(), lastBg = 0, lastDraw = 0;
function tick(now) {
  const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  if (!$("#home").classList.contains("hidden")) {
    for (const c of st.cats) {
      if (c.id === st.cur) { if (c.state !== "come" && c.state !== "listen") { c.state = "come"; c.tx = .5; c.ty = .9; } }
      else if (c.state === "come" || c.state === "listen") { c.state = "walk"; c.tx = Math.min(.92, Math.max(.08, c.x + (Math.random() < .5 ? -1 : 1) * rnd(.15, .3))); c.ty = rnd(.15, .6); }
      if (c.state === "walk") { if (moveToward(c, dt, .07)) { c.state = "sit"; c.until = now + rnd(2000, 5000); } }
      else if (c.state === "come") { if (moveToward(c, dt, .16)) c.state = "listen"; }
      else if (c.state !== "listen" && now > c.until) think(c, now);
      place(c);
    }
    if (now - lastDraw > 110) { lastDraw = now; for (const c of st.cats) drawCat(c, now / 1000); }
    if (now - lastBg > 700) { lastBg = now; $("#roomBg").innerHTML = roomHTML(now / 1000); }
    const c = st.cats.find((x) => x.id === st.cur);
    if (c) { $("#dArt").innerHTML = gridHTML(catGrid(c.T, 16, now / 1000)); if (c.T.revealed && !c.T.growth?.path) drawChoice($("#grow"), c.T, now / 1000); }
  } else if (!$("#gate").classList.contains("hidden") && now - lastDraw > 110) {
    lastDraw = now; $("#gateArt").innerHTML = gridHTML(catGrid(unrevealed(7), 34, now / 1000));
  }
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ loading
async function loadCats() {
  try {
    const r = await call("/api/me/souls"); st.souls = r.souls;
    if (!st.souls.length) return showGate("No cats in this wallet yet. Mint one, then come back. It shows up here about 10 seconds after the mint lands.");
    const ids = st.souls.slice(0, MAX_IN_ROOM).map((s) => s.id);
    const Ts = await Promise.all(ids.map((id) => call(`/api/souls/${id}`).catch(() => null)));
    st.cats = ids.map((id, i) => ({ id, T: Ts[i] || unrevealed(id) }));
    $("#gate").classList.add("hidden"); $("#home").classList.remove("hidden"); walletLabel();
    $("#roomCount").textContent = `${st.souls.length} cat${st.souls.length === 1 ? "" : "s"}${st.souls.length > MAX_IN_ROOM ? ` · ${MAX_IN_ROOM} in the room` : ""}`;
    measure(); spawnCats();
    const fromHash = Number((location.hash.match(/^#cat-(\d+)$/) || [])[1]);
    if (st.cats.some((c) => c.id === fromHash)) select(fromHash);
  } catch (e) { if (e.status === 401) { session.clear(); showGate("Your session expired. Sign in again."); } else showGate(e.message); }
}

// ------------------------------------------------------------------ talking to one cat
const catOf = (id) => st.cats.find((c) => c.id === id);
const soulOf = (id) => st.souls.find((s) => s.id === id);

function setAllowance(availableHype, grantedHype) {
  $("#allowTxt").textContent = availableHype;
  const g = Number(grantedHype), a = Number(availableHype);
  $("#allowBar").style.width = g > 0 ? Math.max(0, Math.min(100, a / g * 100)) + "%" : "0%";
  const s = soulOf(st.cur); if (s) { s.availableHype = availableHype; s.grantedHype = grantedHype; }
}

function stageText(T) {
  if (!T.revealed) return "still in the box";
  const g = T.growth;
  return !g?.path ? "upbringing not chosen" : g.path === "born" ? `${g.stage} · raised from birth` : "grown · adopted";
}

async function select(id) {
  const c = catOf(id); if (!c) return;
  if (st.cur === id && !$("#home").classList.contains("closed")) return;
  st.cur = id; history.replaceState(null, "", "#cat-" + id);
  for (const x of st.cats) x.el.setAttribute("aria-pressed", String(x.id === id));
  $("#home").classList.remove("closed");
  measure();
  const T = c.T;
  $("#dNo").textContent = `#${pad4(id)}`; $("#dName").textContent = T.revealed ? T.name : "Unobserved"; $("#dStage").textContent = stageText(T);
  $("#awakenLink").href = `/den#cat-${id}`;
  renderGrowth(c);
  const s = soulOf(id); if (s) setAllowance(s.availableHype, s.grantedHype);
  $("#msgs").innerHTML = "";
  try {
    const h = await call(`/api/souls/${id}/history`);
    if (st.cur !== id) return;
    if (!h.messages.length) addMsg("s", T.revealed ? `${T.name} trots over and sits by your feet. "Hi. What are we doing?"` : `The box scoots toward you. Two eyes blink from the hole. "Nobody has looked at me yet. Talk to me anyway?"`);
    for (const m of h.messages.slice(-30)) addMsg(m.role === "user" ? "u" : "s", m.content, m.lane ? `${m.lane} · ${m.model}` : "", false, m.pq);
  } catch (e) { addMsg("s", e.message, "", true); }
  if (matchMedia("(max-width:900px)").matches) $("#drawer").scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "start" });
  else $("#chatIn").focus({ preventScroll: true });
}

function closeDrawer() {
  const c = catOf(st.cur);
  st.cur = null; history.replaceState(null, "", location.pathname + location.search);
  $("#home").classList.add("closed");
  if (c) c.el.setAttribute("aria-pressed", "false");
  requestAnimationFrame(measure);
}
$("#dClose").addEventListener("click", closeDrawer);
addEventListener("keydown", (e) => { if (e.key === "Escape" && st.cur) closeDrawer(); });
addEventListener("resize", () => measure());

function renderGrowth(c) {
  const el = $("#grow"), T = c.T;
  if (!T.revealed) { el.innerHTML = ""; return; }
  if (!T.growth?.path) {
    el.innerHTML = `<div class="lbl">how does it begin?</div><p class="mute" style="margin:4px 0 10px;font-size:13px">Choose once. Until you do, ${esc(T.name)} is treated as grown.</p>${choiceHTML(true)}<p class="upb-msg" id="growMsg" role="status"></p>`;
    el.querySelectorAll("button[data-path]").forEach((b) => b.addEventListener("click", async () => {
      if (el.dataset.busy) return; el.dataset.busy = "1";
      try {
        if (!DEMO && !session.token) await signIn(st.cfg);
        const r = await call(`/api/souls/${T.id}/upbringing`, { method: "POST", body: JSON.stringify({ path: b.dataset.path }) });
        c.T = { ...c.T, growth: r.growth, age: r.growth.age };
        $("#dStage").textContent = stageText(c.T); renderGrowth(c);
        addMsg("s", b.dataset.path === "born" ? `${T.name} curls up small, blinks big eyes at you, and yawns. "Hi. I'm new. Tell me about you?"` : `${T.name} stretches, fully grown, and looks around like it owns the place. "Right. What are we working on?"`);
      } catch (e) { const m = $("#growMsg"); if (m) m.textContent = e?.code === 4001 ? "You cancelled the signature. Nothing was chosen." : e.message; }
      finally { delete el.dataset.busy; }
    }));
    return;
  }
  el.innerHTML = `<div class="lbl">growing up</div>` + growthHTML(T.growth);
}

/** Signed replies link to /verify with the receipt in the URL fragment (never sent to a server). */
function pqLink(receipt) {
  const bytes = new TextEncoder().encode(JSON.stringify(receipt));
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  const a = document.createElement("a");
  a.className = "pqok"; a.target = "_blank"; a.rel = "noopener"; a.title = `${receipt.alg} signature · key ${receipt.keyId}`;
  a.href = "/verify#r=" + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  a.textContent = " · ✓ pq-signed";
  return a;
}
function addMsg(who, text, route, isErr, receipt, extraCls) {
  const c = catOf(st.cur);
  const d = document.createElement("div"); d.className = "m " + (who === "u" ? "u" : "s") + (extraCls ? " " + extraCls : "");
  d.innerHTML = `<div class="who"></div><div class="t${isErr ? " err" : ""}"></div>${route ? '<div class="route"></div>' : ""}`;
  d.querySelector(".who").textContent = who === "u" ? "you" : (c?.T.revealed ? c.T.name.toLowerCase() : "cat");
  d.querySelector(".t").textContent = text; if (route) d.querySelector(".route").textContent = "→ " + route;
  if (route && receipt) d.querySelector(".route").appendChild(pqLink(receipt));
  $("#msgs").appendChild(d); $("#msgs").scrollTop = 1e6; return d;
}

/** A speech bubble over the cat in the room. */
function say(c, text, think_) {
  c.el.querySelector(".bubble")?.remove(); clearTimeout(c.bubbleT);
  if (!text) return;
  const b = document.createElement("div"); b.className = "bubble" + (think_ ? " think" : "");
  b.textContent = text.length > 110 ? text.slice(0, 107).trimEnd() + "…" : text;
  // sit the bubble just above the drawn cat, not the top of its frame (kittens are drawn small at the bottom)
  const g = catGrid(c.T, SPRITE_ROWS, 0), first = Math.max(0, g.findIndex((r) => r.some(Boolean)));
  b.style.top = Math.round(c.pre.offsetTop + first * (c.pre.offsetHeight / g.length)) - 8 + "px";
  c.el.appendChild(b);
  if (!think_) c.bubbleT = setTimeout(() => b.remove(), Math.min(9000, 2500 + text.length * 40));
}

async function send(msg) {
  if (!msg || st.busy || !st.cur) return;
  const id = st.cur, c = catOf(id);
  st.busy = true; $("#sendBtn").disabled = true; $("#chatIn").value = "";
  addMsg("u", msg);
  const d = addMsg("s", "…");
  say(c, "…", true);
  try {
    const r = await call("/api/chat", { method: "POST", body: JSON.stringify({ tokenId: id, message: msg }) });
    d.querySelector(".t").textContent = r.reply;
    const rt = document.createElement("div"); rt.className = "route"; rt.textContent = `→ ${r.lane} · ${r.model} · ${fmt(r.tokens)} tok · ${r.costHype} HYPE`; if (r.pq) rt.appendChild(pqLink(r.pq)); d.appendChild(rt);
    say(c, r.reply);
    if (st.cur === id) setAllowance(r.availableHype, r.grantedHype); else { const s = soulOf(id); if (s) { s.availableHype = r.availableHype; s.grantedHype = r.grantedHype; } }
    if (r.growth) {
      const before = c.T.growth?.stage;
      c.T = { ...c.T, growth: r.growth, age: r.growth.age };
      if (st.cur === id) { renderGrowth(c); $("#dStage").textContent = stageText(c.T); }
      if (before && before !== r.growth.stage) { addMsg("s", `✦ ${c.T.name} grew up: it's ${r.growth.stage === "grown" ? "fully grown now, crown and all" : "a young cat now"}.`); say(c, "✦ I grew!"); }
    }
  } catch (err) {
    d.querySelector(".t").textContent = err.message; d.querySelector(".t").classList.add("err"); say(c, null);
    if (err.status === 401) { session.clear(); closeDrawer(); showGate("Your session expired. Sign in again."); }
  } finally { st.busy = false; $("#sendBtn").disabled = false; $("#msgs").scrollTop = 1e6; if (!matchMedia("(max-width:900px)").matches) $("#chatIn").focus({ preventScroll: true }); }
}
$("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); send($("#chatIn").value.trim()); });
$("#sugg").innerHTML = SUGG.map((s) => `<button type="button">${esc(s)}</button>`).join("");
$("#sugg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) send(b.textContent); });

/** Petting is just for you and the cat: hearts, a purr, nothing sent anywhere. */
function pet(id) {
  const c = catOf(id); if (!c) return;
  if (c.state === "nap") { c.state = "sit"; c.until = performance.now() + 3000; }
  if (!RM) for (let i = 0; i < 5; i++) {
    const h = document.createElement("span"); h.className = "heart"; h.textContent = "♥";
    h.style.setProperty("--dx", `${Math.round(rnd(-26, 26))}px`); h.style.left = `${Math.round(rnd(-14, 14))}px`; h.style.animationDelay = `${i * 110}ms`;
    c.fx.appendChild(h); setTimeout(() => h.remove(), 1800 + i * 110);
  }
  const purr = c.T.revealed ? pick(["purrrr", "mrrp ♥", "*leans into your hand*", "prrrt!", "*slow blink*"]) : "*the box purrs*";
  say(c, purr);
  if (st.cur === id) addMsg("s", purr, "", false, null, "petted");
}
$("#petBtn").addEventListener("click", () => st.cur && pet(st.cur));
$("#shareBtn").addEventListener("click", () => { const c = catOf(st.cur); if (c) shareCats([c.T]); });
$("#shareAll").addEventListener("click", () => shareCats(st.cats.map((c) => c.T)));

// ------------------------------------------------------------------ start
(async () => {
  walletLabel();
  try { st.cfg = await call("/api/config"); if (!DEMO) fillStatus(st.cfg, null); } catch { console.warn("server unreachable"); }
  if (!DEMO) { const poll = async () => { try { fillStatus(null, await api("/api/stats")); } catch {} }; poll(); setInterval(poll, 5000); }
  if (DEMO || session.token) await loadCats(); else showGate();
  requestAnimationFrame(tick);
})();
