// The catroom: every minted cat lives here, drawn as a small ASCII sprite in its own coat, eyes,
// ears, crown, tail and phase. Cats sit, wander, nap, groom and play with yarn on their floor.
// Floors only animate while they're on screen, so thousands of cats stay cheap.
import { $, esc, fmt, api, fillStatus, pad4 } from "/core.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const FLOOR_ROWS = 6, SPRITE_W = 7, SLOT = 12, FPS_MS = 125;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

// ------------------------------------------------------------------ sprite parts (7 columns wide)
const EARS = { pointed: " /\\_/\\ ", tufted: " ^\\_/^ ", folded: " ~\\_/~ ", notched: " /\\_/| " };
const CROWN = {
  none: null, collar: null, box: null,
  halo: ["  ~~~  ", "gi"], orbit: ["  .o.  ", "cb"], stars: [" * . * ", "gi"],
  flame: ["  )^(  ", "pm"], lattice: [" #+#+# ", "cb"]
};
const EYE = { pom: ["o", "pm"], cob: ["o", "cb"], ink: ["•", "fg"], amber: ["o", "am"], odd: [["o", "cb"], ["o", "am"]], void: ["●", "vd"], hot: ["o", "wh"], gilt: ["o", "gi"], closed: ["-", "fg"] };
const COAT = { solid: "fg", tabby: "am", tuxedo: "fg", calico: "ca", ghost: "gh", void: "vd" };
const TAIL = { curl: ["~", "S"], up: [")", "|"], wrapped: ["_", "_"], forked: ["y", "Y"] };

function spriteOf(c, t) {
  // returns 4 rows x 7 cols of [char, cls] (null = empty), plus extras drawn around it
  const g = Array.from({ length: 4 }, () => Array(SPRITE_W).fill(null));
  const put = (r, s, cls) => [...s].forEach((ch, i) => { if (ch !== " " && i < SPRITE_W) g[r][i] = [ch, cls]; });
  if (c.boxed) {
    put(1, " _____ ", "am"); put(2, "|", "am"); put(2, "      |", "am");
    g[2][2] = ["o", "fg"]; g[2][4] = ["o", "fg"]; put(3, "|_____|", "am");
    return g;
  }
  const coat = COAT[c.coat] || "fg";
  const kitten = c.age != null && c.age < .5, young = c.age != null && c.age < 1;
  const cr = young ? null : CROWN[c.crown]; // crowns come in once grown
  if (cr) put(0, cr[0], cr[1]);
  if (c.one) g[0][6] = ["✦", "gi"];
  put(1, kitten ? "  ^ ^  " : EARS[c.ears] || EARS.pointed, coat);
  // face
  const sleeping = c.state === "sleep", blink = c.blinkUntil > t;
  const eyeL = sleeping || blink ? ["-", "fg"] : Array.isArray(EYE[c.eye]?.[0]) ? EYE[c.eye][0] : EYE[c.eye] || EYE.ink;
  const eyeR = sleeping || blink ? ["-", "fg"] : Array.isArray(EYE[c.eye]?.[0]) ? EYE[c.eye][1] : EYE[c.eye] || EYE.ink;
  put(2, "(     )", coat);
  g[2][2] = eyeL; g[2][3] = [c.grin ? "w" : ".", "fg"]; g[2][4] = eyeR;
  if (c.state === "groom") g[2][6] = ["/", coat];
  // body
  const step = Math.floor(t / 250) % 2;
  if (c.crown === "box") put(3, "[_____]", "am");
  else if (kitten) put(3, sleeping ? "  (_)  " : c.state === "walk" ? (step ? "  /'\\  " : "  |'|  ") : "  (_)  ", coat);
  else if (sleeping) put(3, " (___) ", coat);
  else if (c.state === "walk") put(3, step ? " /   \\ " : " |   | ", coat);
  else if (c.state === "pounce") put(3, " / ^ \\ ", coat);
  else put(3, " (   ) ", coat);
  if (c.crown === "collar" && !sleeping) g[3][3] = ["•", "pm"];
  if (c.coat === "tuxedo" && !sleeping && c.crown !== "box") g[3][3] = g[3][3] || ["v", "wh"];
  if (c.coat === "calico") for (let r = 1; r < 4; r++) for (let q = 0; q < SPRITE_W; q++) if (g[r][q] && g[r][q][1] === "ca") g[r][q] = [g[r][q][0], (q + r) % 3 === 0 ? "pm" : (q + r) % 3 === 1 ? "am" : "fg"];
  // decoherence and glitch
  if (c.phase === "decohering") for (let r = 1; r < 4; r++) for (let q = 0; q < SPRITE_W; q++) if (g[r][q] && Math.sin(c.id * 13 + q * 7 + r * 3 + Math.floor(t / 400)) > 0.82) g[r][q] = [".", "dim"];
  if (c.phase === "glitch" && Math.sin(c.id + Math.floor(t / 300) * 1.7) > 0.7) {
    const r = 1 + (Math.floor(t / 300) + c.id) % 3; g[r].unshift(null); g[r].length = SPRITE_W;
    g[r][Math.floor(t / 100 + c.id) % SPRITE_W] = [Math.random() < 0.5 ? "0" : "1", "cb"];
  }
  return g;
}

// ------------------------------------------------------------------ the room
const st = { cats: [], floors: [], cols: 80, charW: 8, lineH: 16, byId: new Map(), highlight: 0, hlUntil: 0 };

function measure() {
  const probe = document.createElement("pre");
  probe.className = "floor"; probe.style.cssText = "position:absolute;visibility:hidden;width:auto";
  probe.textContent = "M".repeat(50);
  document.body.appendChild(probe);
  const r = probe.getBoundingClientRect();
  st.charW = r.width / 50; st.lineH = r.height;
  probe.remove();
  const room = $("#room"), pad = parseFloat(getComputedStyle(room).paddingLeft) + parseFloat(getComputedStyle(room).paddingRight);
  st.cols = Math.max(30, Math.floor((room.clientWidth - pad) / st.charW));
}

function newCat(row) {
  const [id, name, tier, coat, ears, eye, crown, phase, tail, lane, age] = row;
  return { id, name, tier, coat, ears, eye, crown, phase, tail, lane, age: age ?? 1, boxed: tier === "unobserved", one: tier === "one of one", grin: name === "Cheshire",
    x: 0, dir: Math.random() < 0.5 ? -1 : 1, state: "sit", until: 0, target: 0, blinkUntil: 0, floor: 0 };
}

const io = new IntersectionObserver((es) => { for (const e of es) { const fl = st.floors[+e.target.dataset.floor]; if (fl) fl.visible = e.isIntersecting; } }, { rootMargin: "200px" });

function layout() {
  measure();
  const perFloor = Math.max(2, Math.floor((st.cols - 16) / SLOT));
  const title = "┤ S O U L · C A T S ├", side = Math.max(0, Math.floor((st.cols - title.length) / 2));
  $("#roof").textContent = "─".repeat(side) + title + "─".repeat(Math.max(0, st.cols - side - title.length));
  const n = Math.max(1, Math.ceil(st.cats.length / perFloor));
  const holder = $("#room");
  io.disconnect();
  holder.innerHTML = "";
  st.floors = [];
  for (let f = 0; f < n; f++) {
    const cats = st.cats.slice(f * perFloor, (f + 1) * perFloor);
    const pre = document.createElement("pre");
    pre.className = "floor"; pre.dataset.floor = f;
    pre.setAttribute("aria-label", `Floor ${f + 1}: cats ${cats.map((c) => "#" + c.id).join(", ")}`);
    holder.appendChild(pre);
    const floor = { f, pre, cats, visible: false, yarn: null };
    cats.forEach((c, i) => { c.floor = f; if (!c.placed) { c.x = 2 + i * SLOT + Math.floor(rnd(0, SLOT - SPRITE_W - 1)); c.placed = true; } c.x = Math.min(c.x, maxX(floor)); });
    st.floors.push(floor);
    io.observe(pre);
    draw(floor, performance.now());
  }
}


// ------------------------------------------------------------------ behaviour
const maxX = (floor) => st.cols - SPRITE_W - 2 - (floor.f === 0 ? 12 : 0);
function blocked(floor, c, nx) {
  return floor.cats.some((o) => o !== c && Math.sign(o.x - c.x) === Math.sign(nx - c.x) && Math.abs(nx - o.x) < SPRITE_W + 1);
}
function think(floor, c, t) {
  if (t < c.until && c.state !== "walk") return;
  if (c.state === "walk" && Math.abs(c.x - c.target) > 0.5 && t < c.until) return;
  const roll = Math.random();
  if (roll < 0.34) { c.state = "sit"; c.until = t + rnd(2500, 7000); }
  else if (roll < 0.62) { c.state = "walk"; c.target = Math.round(rnd(1, maxX(floor))); c.dir = c.target > c.x ? 1 : -1; c.until = t + 12000; }
  else if (roll < 0.8) { c.state = "sleep"; c.until = t + rnd(8000, 20000); }
  else if (roll < 0.9) { c.state = "groom"; c.until = t + rnd(1500, 3500); }
  else if (!floor.yarn) {
    const mate = floor.cats.find((o) => o !== c && !o.boxed && o.state !== "sleep" && Math.abs(o.x - c.x) < 34 && Math.abs(o.x - c.x) > 8);
    if (mate && !c.boxed) {
      floor.yarn = { a: c, b: mate, p: 0, dirn: 1, until: t + rnd(6000, 11000) };
      c.state = mate.state = "play"; c.until = mate.until = floor.yarn.until;
    } else { c.state = "sit"; c.until = t + 3000; }
  }
}

function step(floor, t) {
  for (const c of floor.cats) {
    if (c.boxed) continue;
    think(floor, c, t);
    if (c.state === "walk") {
      const d = c.target - c.x;
      const nx = c.x + Math.sign(d) * 0.5;
      if (Math.abs(d) <= 0.5) { c.state = "sit"; c.until = t + rnd(2000, 5000); }
      else if (blocked(floor, c, nx)) { c.state = Math.random() < 0.5 ? "groom" : "sit"; c.until = t + rnd(1500, 4000); } // bumped into a neighbour
      else c.x = nx;
    }
    if (c.state !== "sleep" && Math.random() < 0.004) c.blinkUntil = t + 180;
  }
  const y = floor.yarn;
  if (y) {
    y.p += 0.035 * y.dirn;
    if (y.p >= 1 || y.p <= 0) { y.dirn *= -1; y.p = Math.max(0, Math.min(1, y.p)); const hit = y.p >= 1 ? y.b : y.a; hit.state = "pounce"; setTimeout(() => { if (hit.state === "pounce") hit.state = "play"; }, 260); }
    y.a.dir = y.b.x > y.a.x ? 1 : -1; y.b.dir = -y.a.dir;
    if (t > y.until || y.a.state === "sleep" || y.b.state === "sleep") { for (const c of [y.a, y.b]) { c.state = "sit"; c.until = t + 2500; } floor.yarn = null; }
  }
}

// ------------------------------------------------------------------ drawing
function draw(floor, t) {
  const W = st.cols, g = Array.from({ length: FLOOR_ROWS }, () => Array(W).fill(null));
  const put = (r, q, ch, cls) => { if (r >= 0 && r < FLOOR_ROWS && q >= 0 && q < W) g[r][q] = [ch, cls]; };
  // floorboards and the floor number
  for (let q = 0; q < W; q++) put(4, q, q % 9 === 0 ? "┴" : "─", "line");
  const label = `fl ${String(floor.f + 1).padStart(2, "0")}`;
  [...label].forEach((ch, i) => put(5, W - label.length + i, ch, "dim"));
  if (floor.f === 0) { // the Bowl, of course
    const bx = Math.max(0, W - 16);
    [..."\\_BOWL_/"].forEach((ch, i) => put(3, bx + i, ch, "gi"));
  }
  const z = Math.floor(t / 500);
  for (const c of floor.cats) {
    const sp = spriteOf(c, t), x0 = Math.round(c.x);
    // superposed cats leave a faint second self beside them
    if (c.phase === "superposed" && !c.boxed) {
      const off = Math.round(Math.sin(t / 700 + c.id) * 2) || 1;
      for (let r = 0; r < 4; r++) for (let q = 0; q < SPRITE_W; q++) if (sp[r][q] && !g[r][x0 + q + off]) put(r, x0 + q + off, sp[r][q][0], "ghost");
    }
    for (let r = 0; r < 4; r++) for (let q = 0; q < SPRITE_W; q++) {
      const cell = sp[r][c.dir < 0 ? SPRITE_W - 1 - q : q];
      if (!cell) continue;
      let ch = cell[0];
      if (c.dir < 0) ch = { "/": "\\", "\\": "/", "(": ")", ")": "(", "[": "]", "]": "[" }[ch] || ch;
      put(r, x0 + q, ch, cell[1]);
    }
    if (!c.boxed) {
      const tl = TAIL[c.tail] || TAIL.curl, wag = c.state === "sleep" ? 0 : Math.floor(t / (c.state === "walk" ? 200 : 600) + c.id) % 2;
      put(3, c.dir > 0 ? x0 - 1 : x0 + SPRITE_W, tl[wag], COAT[c.coat] === "ca" ? "am" : COAT[c.coat] || "fg");
      if (c.state === "sleep") put(0 + ((z + c.id) % 2), x0 + 6 + ((z + c.id) % 2), (z + c.id) % 3 ? "z" : "Z", "dim");
    }
    if (st.highlight === c.id && t < st.hlUntil) { put(0, x0 - 1, "┌", "hl"); put(0, x0 + SPRITE_W, "┐", "hl"); put(3, x0 - 1, "└", "hl"); put(3, x0 + SPRITE_W, "┘", "hl"); }
  }
  const y = floor.yarn;
  if (y) {
    const ax = Math.round(y.a.x) + 3, bx = Math.round(y.b.x) + 3, x = Math.round(ax + (bx - ax) * y.p);
    const arc = Math.round(Math.sin(y.p * Math.PI) * 2);
    put(3 - arc, x, "@", "pm");
    if (arc === 0) put(3, x + (y.dirn > 0 ? -1 : 1), "~", "pm");
  }
  let out = "";
  for (const row of g) {
    let line = "", cls = null, run = "";
    const flush = () => { if (run) line += cls ? `<span class="${cls}">${esc(run)}</span>` : esc(run); run = ""; };
    for (const cell of row) { const k = cell ? cell[1] : null; if (k !== cls) { flush(); cls = k; } run += cell ? cell[0] : " "; }
    flush(); out += line + "\n";
  }
  floor.pre.innerHTML = out;
}

let last = 0;
function loop(now) {
  if (now - last > FPS_MS) {
    last = now;
    for (const fl of st.floors) if (fl.visible) { step(fl, now); draw(fl, now); }
    tally();
  }
  requestAnimationFrame(loop);
}

function tally() {
  const n = { sleep: 0, play: 0, walk: 0 };
  for (const c of st.cats) { if (c.state === "sleep") n.sleep++; else if (c.state === "play" || c.state === "pounce") n.play++; else if (c.state === "walk") n.walk++; }
  $("#tally").textContent = st.cats.length
    ? `${fmt(st.cats.length)} cats · ${fmt(n.sleep)} napping · ${fmt(n.play)} playing · ${fmt(n.walk)} wandering`
    : "";
}

// ------------------------------------------------------------------ hover, tap, find
function catAt(pre, ev) {
  const fl = st.floors[+pre.dataset.floor]; if (!fl) return null;
  const r = pre.getBoundingClientRect(), q = (ev.clientX - r.left) / st.charW, row = (ev.clientY - r.top) / st.lineH;
  if (row > 4.2) return null;
  return fl.cats.find((c) => q >= c.x - 1 && q < c.x + SPRITE_W + 1) || null;
}
const tip = $("#tip");
function showTip(c, ev) {
  if (!c) { tip.hidden = true; return; }
  tip.hidden = false;
  tip.innerHTML = c.boxed
    ? `<b>#${pad4(c.id)}</b> · still in the box<br><span>opens a few seconds after mint</span>`
    : `<b>#${pad4(c.id)} ${esc(c.name)}</b> · ${esc(c.tier)}<br><span>${esc(c.coat)} · ${esc(c.eye)} eyes · ${esc(c.crown === "none" ? "no crown" : c.crown)} · ${esc(c.phase)}</span><br><span>${c.state === "sleep" ? "napping" : c.state === "pounce" || c.state === "play" ? "playing" : c.state === "walk" ? "wandering" : c.state === "groom" ? "grooming" : "sitting"} · click to talk</span>`;
  const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8), y = Math.max(8, ev.clientY - tip.offsetHeight - 10);
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
$("#room").addEventListener("mousemove", (ev) => { const pre = ev.target.closest(".floor"); const c = pre && catAt(pre, ev); $("#room").style.cursor = c ? "pointer" : ""; showTip(c, ev); });
$("#room").addEventListener("mouseleave", () => (tip.hidden = true));
$("#room").addEventListener("click", (ev) => {
  const pre = ev.target.closest(".floor"); const c = pre && catAt(pre, ev);
  if (!c) return;
  if (matchMedia("(hover: none)").matches && tip.dataset.id !== String(c.id)) { tip.dataset.id = c.id; showTip(c, ev); return; } // first tap shows, second opens
  location.href = `/den#cat-${c.id}`;
});

function find(id) {
  const c = st.byId.get(id);
  if (!c) { $("#findMsg").textContent = id > st.cats.length ? `Cat #${pad4(id)} hasn't been minted yet.` : "Not found."; return; }
  $("#findMsg").textContent = c.boxed ? `#${pad4(id)} is still in its box, floor ${c.floor + 1}.` : `#${pad4(id)} ${c.name} is on floor ${c.floor + 1}.`;
  st.highlight = id; st.hlUntil = performance.now() + 6000;
  st.floors[c.floor].pre.scrollIntoView({ block: "center", behavior: RM ? "auto" : "smooth" });
}
$("#findForm").addEventListener("submit", (e) => { e.preventDefault(); const id = parseInt($("#findIn").value.replace(/\D/g, ""), 10); if (id) find(id); });

// ------------------------------------------------------------------ data
async function load() {
  const d = await api("/api/cats");
  const keys = d.keys;
  let added = 0;
  for (const raw of d.cats) {
    const row = keys.map((_, i) => raw[i]);
    const have = st.byId.get(row[0]);
    if (have) {
      if (row[10] != null) have.age = row[10]; // kittens grow up while you watch
      if (have.boxed && row[2] !== "unobserved") Object.assign(have, newCat(row), { x: have.x, placed: true, floor: have.floor }); // box opened
      continue;
    }
    const c = newCat(row);
    st.cats.push(c); st.byId.set(c.id, c); added++;
  }
  $("#empty").hidden = st.cats.length > 0;
  return added;
}

(async () => {
  try { fillStatus(await api("/api/config"), null); } catch {}
  try { await load(); } catch { $("#tally").textContent = "Can't reach the server right now."; }
  layout();
  if (RM) for (const fl of st.floors) draw(fl, 0);
  requestAnimationFrame(loop);
  let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(layout, 200); });
  setInterval(async () => { try { if (await load()) layout(); } catch {} }, 20000);
  const h = location.hash.match(/^#cat-(\d+)$/); if (h) setTimeout(() => find(+h[1]), 300);
})();
