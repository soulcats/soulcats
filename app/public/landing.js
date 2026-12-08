import { catGrid, gridHTML, hash, ONES, LABELS, rollTraits } from "/render.js";
import { $, esc, fmt, api, fillStatus } from "/core.js";
import { digits, keccak256, utf8, toHex } from "/pq.js";

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cfg = null, stats = null;
$("#r1").textContent = "─·".repeat(200);

const LANES = {
  herald: { label: "fast replies", model: "claude-haiku-5-5", est: "$0.0002" },
  muse: { label: "writing and voice", model: "claude-sonnet-5-5", est: "$0.004" },
  seer: { label: "markets and on-chain", model: "claude-sonnet-5-5", est: "$0.004" },
  smith: { label: "code and tools", model: "claude-sonnet-5-5", est: "$0.004" },
  oracle: { label: "deep reasoning", model: "claude-opus-5-5", est: "$0.008" }
};
const model = (lane) => cfg?.lanes?.[lane]?.model || LANES[lane].model;

// ------------------------------------------------------------------ visibility: demos only play on screen
const visible = new Set(), started = new Set(), runners = {};
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const n = e.target.dataset.play;
    if (e.isIntersecting) { visible.add(n); if (!started.has(n) && runners[n]) { started.add(n); runners[n](); } } else visible.delete(n);
  }
}, { threshold: .25 });
document.querySelectorAll("[data-play]").forEach((el) => io.observe(el));
const onScreen = async (n) => { while (!visible.has(n)) await sleep(250); };

async function type(el, text, ms, n) {
  if (RM) { el.textContent += text; return; }
  el.classList.add("caret");
  for (const ch of text) {
    el.textContent += ch;
    await sleep(ch === "\n" ? ms * 4 : ms + Math.random() * ms * .7);
    if (n && !visible.has(n)) await onScreen(n);
  }
  el.classList.remove("caret");
}

// ------------------------------------------------------------------ intro: the box. Scroll shakes it, blows the lid off, and the cat rises.
// Every frame is a pure function of scroll progress p (plus a little clock time for idle motion), so scrolling back rewinds it.
let IN_W = 84; const IN_H = 48;
const IN_CATS = [
  { coat: "tuxedo", ears: "pointed", eye: "pom", crown: "none", phase: "solid", tail: "up" },
  { coat: "tabby", ears: "pointed", eye: "pom", crown: "none", phase: "solid", tail: "up", grin: true },
  { coat: "calico", ears: "tufted", eye: "amber", crown: "halo", phase: "solid", tail: "curl" },
  { coat: "void", ears: "pointed", eye: "hot", crown: "none", phase: "superposed", tail: "up" },
  { coat: "ghost", ears: "folded", eye: "cob", crown: "stars", phase: "solid", tail: "curl" },
];
const IN_T = { id: 0, seed: 4242, revealed: true, name: "x", lin: "Mystic", ...IN_CATS[Math.floor(Math.random() * IN_CATS.length)] };
const IN_ROWS = 30, inCatW = catGrid(IN_T, IN_ROWS, 0)[0].length;
// box geometry: front face top-left (IBX, IBY), width IBW, height IBH, depth IDP (receding up and right)
const IBW = 46, IBH = 13, IDP = 6, IBY = 31;
let IBX = Math.floor((IN_W - IBW - IDP) / 2);
const introEl = $("#intro"), introArt = $("#introArt");
let introOn = true;
new IntersectionObserver(([e]) => { introOn = e.isIntersecting; }).observe(introEl);
// the crew: cats that walk in once the first one is out, each with a feature of the platform over its head
const CREW_FEATS = [
  ["remembers you", ""], ["quantum lock", ""], ["signed replies", ""],
  ["pays its own way", ""], ["skills", "soon"], ["trades for you", "soon"],
];
const CREW_LOOKS = ["tabby", "calico", "solid", "tuxedo", "ghost", "void"].map((coat, i) => {
  const T = rollTraits(500 + i, toHex(keccak256(utf8("soulcats-crew-" + i))));
  return { ...T, coat, crown: "none", phase: "solid", eye: ["pom", "cob", "amber", "pom", "odd", "hot"][i] };
});
let CREW_N = 1, CREW_ROWS = 9, crewW = 0;
function fitIntro() {
  // wider screens get a wider stage with more cats beside the box
  CREW_N = innerWidth >= 1100 ? 3 : innerWidth >= 780 ? 2 : 1;
  CREW_ROWS = CREW_N === 1 ? 9 : 12;
  crewW = catGrid(CREW_LOOKS[0], CREW_ROWS, 0)[0].length;
  IN_W = Math.max(84, 58 + CREW_N * 2 * (crewW + 6));
  IBX = Math.floor((IN_W - IBW - IDP) / 2);
  DEB.forEach((q) => { q.x = IBX + IDP / 2 + q.hx * IBW; });
  const fs = Math.min(15, (innerWidth * .94) / (IN_W * .602), (innerHeight * .62) / (IN_H * 1.05));
  introArt.style.fontSize = Math.max(4.2, fs).toFixed(2) + "px";
}
const introP = () => {
  const r = introEl.getBoundingClientRect(), span = r.height - innerHeight;
  return RM ? 1 : Math.min(1, Math.max(0, -r.top / Math.max(1, span)));
};
const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
// debris: fixed seeds so the explosion is identical every time you scrub through it
const DEB = Array.from({ length: 90 }, (_, i) => ({
  hx: hash(i, 1, 9), x: IBX + IDP / 2 + hash(i, 1, 9) * IBW, y: IBY - IDP / 2 + hash(i, 2, 9) * IDP,
  vx: (hash(i, 3, 9) - .5) * 70, vy: -12 - hash(i, 4, 9) * 34, ch: "#*+=%:'/\\"[Math.floor(hash(i, 5, 9) * 9)],
  cl: hash(i, 6, 9) < .18 ? "pom" : hash(i, 7, 9) < .4 ? "cob" : "",
}));
// act three: a shower of 0s and 1s, with the name forming out of it in the site's ASCII headline style
// (sampled from Playfair Display 900, the same source the h1/h2 drawings use)
let TITLE = null;
function buildTitle() {
  const rows = CREW_N === 1 ? 13 : 21, cw = 6, ch = cw * 1.05 / .602, cols = Math.floor(IN_W * .9);
  const c = document.createElement("canvas"); c.width = cols * cw; c.height = rows * ch;
  const x = c.getContext("2d"), font = (px) => `900 ${px}px "Playfair Display", "Instrument Serif", Georgia, serif`;
  let px = c.height * .9; x.font = font(px);
  const wid = x.measureText("Soul Cats").width; if (wid > c.width * .96) { px *= c.width * .96 / wid; x.font = font(px); }
  x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic";
  x.fillText("Soul Cats", c.width / 2, c.height * .8);
  const d = x.getImageData(0, 0, c.width, c.height).data, RAMPT = " .:-=+*#%@", cells = [];
  for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
    let sum = 0, n = 0;
    for (let yy = 0; yy < ch; yy += 2) for (let xx = 0; xx < cw; xx += 2) { sum += d[((Math.floor(gy * ch + yy) * c.width) + gx * cw + xx) * 4 + 3]; n++; }
    const cov = Math.sqrt(sum / n / 255), k = Math.min(RAMPT.length - 1, Math.floor(cov * RAMPT.length));
    if (k > 0) cells.push([gy, gx, RAMPT[k]]);
  }
  TITLE = { rows, cols, cells, x0: Math.floor((IN_W - cols) / 2), y0: Math.floor((IN_H - rows) / 2) - 2 };
}
addEventListener("resize", fitIntro); fitIntro();
addEventListener("resize", buildTitle);
(document.fonts?.load('900 40px "Playfair Display"') || Promise.resolve()).then(buildTitle, buildTitle);
function introFrame(now) {
  if (!introOn) return;
  const t = now / 1000, P = introP();
  const p = Math.min(1, P / .44), w = Math.min(1, Math.max(0, (P - .44) / .28)), rr = Math.max(0, (P - .72) / .28); // the box, the crew, the rain
  const g = Array.from({ length: IN_H }, () => Array(IN_W).fill(null));
  const put = (y, x, ch, cl = "") => { y = Math.round(y); x = Math.round(x); if (y >= 0 && y < IN_H && x >= 0 && x < IN_W) g[y][x] = [ch, cl]; };
  const blank = (y, x) => put(y, x, " ");
  const shakeAmt = ease((p - .1) / .26) * (p < .38 ? 1 : 0);
  const sx = Math.round(Math.sin(t * 47) * 1.6 * shakeAmt), sy = shakeAmt > .5 && Math.sin(t * 31) > .6 ? -1 : 0;
  const X = IBX + sx, Y = IBY + sy;
  const boom = (p - .38) / .26; // 0..1 across the explosion
  const rise = ease((p - .5) / .3); // cat rising

  // floor shadow (it widens as the crew arrives)
  const fl = Math.round(ease(w * 2) * (IN_W / 2));
  for (let x = Math.max(0, X - 3 - fl); x < Math.min(IN_W, X + IBW + IDP + 5 + fl); x++) if ((x + Math.floor(t * 3)) % 2 === 0) put(Y + IBH + 1, x, "·", "dim");

  // the cat, drawn first so the box's front face hides its lower half
  if (p > .42) {
    const cg = catGrid(IN_T, IN_ROWS, t);
    const cx = X + IDP / 2 + IBW / 2 - inCatW / 2 + 1;
    const top = Math.round(Y - 2 - rise * 22);
    // only the part above the box's front edge shows; the rest is still inside
    cg.forEach((row, ry) => row.forEach((c, rx) => { if (c && !(c[0] === "." && !c[1]) && top + ry < Y) put(top + ry, cx + rx, c[0], c[1]); }));
  }

  // rim (top opening outline) and the box body
  const rim = (k) => X + k; // left x of the top face at depth k
  for (let k = 0; k <= IDP; k++) {
    const y = Y - k;
    if (k === IDP) for (let x = rim(k); x <= rim(k) + IBW + 1; x++) put(y, x, x === rim(k) || x === rim(k) + IBW + 1 ? "+" : "-");
    else if (k > 0) { put(y, rim(k), "/"); put(y, rim(k) + IBW + 1, "/"); }
  }
  // right side face
  for (let y = Y - IDP + 1; y <= Y + IBH - IDP; y++) put(y, X + IBW + 1 + IDP, "|");
  for (let k = 1; k < IDP; k++) put(Y + IBH - k, X + IBW + 1 + k, "/");
  for (let y = Y + 1; y < Y + IBH; y++) for (let x = X + IBW + 2; x <= X + IBW + IDP; x++) if (y - (Y + IBH) < -(x - X - IBW - 1) + 1 || true) { if (x - (X + IBW + 1) <= Y + IBH - y && y > Y - (x - X - IBW - 1)) blank(y, x); }
  for (let y = Y - IDP + 2; y < Y + IBH - IDP + 1; y++) for (let x = X + IBW + 2; x <= X + IBW + IDP; x++) if ((x + y) % 4 === 0 && x - (X + IBW + 1) <= Y + IBH - y && y > Y - (x - X - IBW - 1)) put(y, x, ".", "dim");
  // front face: occludes whatever is behind it
  for (let y = Y; y <= Y + IBH; y++) for (let x = X; x <= X + IBW + 1; x++) {
    const edgeY = y === Y || y === Y + IBH, edgeX = x === X || x === X + IBW + 1;
    put(y, x, edgeY && edgeX ? "+" : edgeY ? "-" : edgeX ? "|" : " ");
  }
  // a hole punched through the front, and whoever is inside looking out through it until the lid goes
  const HW = 21, HH = 8, hx0 = X + Math.floor((IBW + 2 - HW) / 2), hy0 = Y + Math.floor((IBH - HH) / 2) + 1;
  const hcx = hx0 + (HW - 1) / 2, hcy = hy0 + (HH - 1) / 2;
  for (let y = hy0 - 2; y <= hy0 + HH + 1; y++) for (let x = hx0 - 3; x <= hx0 + HW + 2; x++) {
    const dx = (x - hcx) / (HW / 2), dy = (y - hcy) / (HH / 2), r = Math.hypot(dx, dy) + (hash(x, y, 11) - .5) * .18;
    if (r < .84) put(y, x, " ");
    else if (r < 1.04) put(y, x, Math.abs(dx) > .82 ? (dx < 0 ? "(" : ")") : dy < 0 ? (hash(x, y, 12) > .45 ? "_" : ".") : (hash(x, y, 13) > .5 ? "'" : "`"));
    else if (r < 1.22 && hash(x, y, 14) > .8) put(y, x, hash(x, y, 15) > .5 ? "," : "'", "dim");
  }
  if (p <= .42) {
    // the same eyes, blink and all, as the cat that climbs out
    const cells = [];
    catGrid(IN_T, IN_ROWS, t).forEach((row, ry) => row.forEach((c, rx) => {
      if (c && (/\beye\b/.test(c[1]) || (IN_T.eye === "void" && c[0] === "O"))) cells.push([ry, rx, c]);
    }));
    if (cells.length) {
      const ys = cells.map((q) => q[0]), xs = cells.map((q) => q[1]);
      const ey = (Math.min(...ys) + Math.max(...ys)) / 2, ex = (Math.min(...xs) + Math.max(...xs)) / 2;
      // it looks around: slow glances side to side, darting once the box starts to shake
      const look = Math.round(Math.sin(t * .9) * 2.4 + Math.sin(t * 5.3) * 1.4 * shakeAmt);
      const bob = Math.round(Math.sin(t * .7 + 1) * .6);
      for (const [ry, rx, c] of cells) put(hcy + ry - ey + bob, hcx + rx - ex + look, c[0], c[1]);
    }
  }

  // the lid: a filled slab on the rim; it cracks, then flies up and spins away
  const lidCells = [];
  for (let k = 0; k <= IDP; k++) for (let x = rim(k); x <= rim(k) + IBW + 1; x++) {
    const edge = k === 0 || k === IDP || x === rim(k) || x === rim(k) + IBW + 1;
    let ch = edge ? (k === 0 || k === IDP ? "=" : "/") : (x + k) % 3 === 0 ? ":" : " ";
    const mid = Math.abs(x - (rim(k) + IBW / 2 + 1)) < 1 && k === Math.floor(IDP / 2);
    if (mid) ch = "?";
    lidCells.push([x, Y - k, ch, mid ? "pom" : edge ? "s" : "dim"]);
  }
  if (boom <= 0) {
    const lift = shakeAmt > .3 && Math.sin(t * 23) > .7 ? -1 : 0;
    for (const [x, y, ch, cl] of lidCells) put(y + lift, x, ch, cl);
    // cracks spread as the shaking builds
    const cracks = Math.floor(shakeAmt * 14);
    for (let i = 0; i < cracks; i++) put(Y - Math.floor(hash(i, 8, 3) * IDP), rim(0) + 2 + Math.floor(hash(i, 9, 3) * IBW), hash(i, 7, 3) < .5 ? "/" : "\\", "pom");
  } else if (boom < 1.6) {
    const cx = rim(IDP / 2) + IBW / 2 + 1, cy = Y - IDP / 2, tt = boom * 2.2;
    const ox = tt * 16, oy = -tt * 30 + tt * tt * 6, th = tt * 2.4, cs = Math.cos(th), sn = Math.sin(th);
    for (const [x, y, ch, cl] of lidCells) {
      const dx = x - cx, dy = (y - cy) * 2;
      put(cy + oy + (dx * sn + dy * cs) / 2, cx + ox + dx * cs - dy * sn, ch, cl);
    }
  }
  // debris + flash
  if (boom > 0 && boom < 1.4) {
    const tt = boom * 1.2;
    for (const q of DEB) {
      const x = q.x + q.vx * tt * .35, y = q.y + q.vy * tt * .35 + 30 * tt * tt;
      const fade = tt > .8 ? "." : q.ch;
      if (y < Y - IDP + 1 || x < X || x > X + IBW + IDP + 1 || y < Y) put(y, x, fade, q.cl);
    }
    if (boom < .22) {
      const r = boom * 60;
      for (let a = 0; a < 40; a++) { const ang = a / 40 * Math.PI * 2; put(Y - IDP / 2 + Math.sin(ang) * r / 2, rim(IDP / 2) + IBW / 2 + Math.cos(ang) * r, "*", a % 3 ? "s" : "pom"); }
    }
  }
  // act two: the crew walks in from both edges, settles beside the box, and its features appear overhead
  if (w > 0) {
    const floor = Y + IBH, slot = crewW + 6, L = X - 3, R = X + IBW + IDP + 4;
    for (let k = 0; k < CREW_N; k++) for (const side of [-1, 1]) {
      const i = k * 2 + (side < 0 ? 0 : 1), T = CREW_LOOKS[i];
      const target = side < 0 ? L - slot * (k + 1) + 3 : R + slot * k + 3;
      const start = side < 0 ? -crewW - 2 : IN_W + 2;
      const t0 = k * .14 + (side > 0 ? .07 : 0), q = ease((w - t0) / .42);
      if (q <= 0) continue;
      const x = Math.round(start + (target - start) * q), walking = q < 1;
      const bob = walking && Math.floor(Math.abs(x - start) / 2) % 2 ? -1 : 0;
      const cg = catGrid(T, CREW_ROWS, t + i * .9), top = floor - CREW_ROWS + 1 + bob;
      cg.forEach((row, ry) => row.forEach((c, rx) => { if (c && !(c[0] === "." && !c[1])) put(top + ry, x + rx, c[0], c[1]); }));
      if (walking) put(floor + 1, x + (side < 0 ? 0 : crewW) + (bob ? 1 : -1) * side, "~", "dim"); // a little dust behind
      // its feature, typed out above its head once it has stopped
      const arrive = t0 + .42, n = Math.floor((w - arrive) * 180);
      if (n > 0) {
        const [feat, soon] = CREW_FEATS[i], text = `[ ${feat} ]`, shown = text.slice(0, n);
        const lx = Math.round(x + crewW / 2 - text.length / 2), ly = top - 2 - (CREW_N === 1 ? 0 : k % 2);
        [...shown].forEach((ch, j) => put(ly, lx + j, ch, soon ? "dim" : ch === "[" || ch === "]" ? "cob" : "s"));
        if (soon && n > text.length) [...soon].forEach((ch, j) => put(ly - 1, lx + Math.floor(text.length / 2) - 2 + j, ch, "pom"));
        if (n > 2) put(ly + 1, Math.round(x + crewW / 2), "'", "dim");
      }
    }
  }
  // act three: the scene dissolves into falling binary, and the name condenses out of the shower
  if (rr > 0) {
    const dis = ease(rr * 2.4), dense = ease(rr * 1.8), bit = (a, b) => (hash(a, b, 41) > .5 ? "1" : "0");
    for (let y = 0; y < IN_H; y++) for (let x = 0; x < IN_W; x++) if (g[y][x] && g[y][x][0] !== " " && hash(x, y, 99) < dis) g[y][x] = hash(x, y, 98) < .5 ? [bit(x, y), "gh"] : null;
    const form = TITLE ? ease((rr - .28) / .5) : 0;
    const inTitle = (x, y) => TITLE && y >= TITLE.y0 - 1 && y <= TITLE.y0 + TITLE.rows + 2 && x >= TITLE.x0 - 2 && x <= TITLE.x0 + TITLE.cols + 2;
    for (let x = 0; x < IN_W; x++) {
      if (hash(x, 0, 5) > .18 + .72 * dense) continue;
      const sp = 9 + hash(x, 1, 5) * 14, len = 5 + Math.floor(hash(x, 2, 5) * 12);
      const head = Math.floor((t * sp + hash(x, 3, 5) * (IN_H + len)) % (IN_H + len));
      for (let k = 0; k < len; k++) {
        const y = head - k; if (y < 0 || y >= IN_H) continue;
        const quiet = form > .25 && inTitle(x, y); // the shower thins out behind the name so it reads
        if (quiet && hash(x, y, 13) < form * .8) continue;
        put(y, x, bit(x, y + Math.floor(t * 9)), quiet ? "gh2" : k === 0 ? "s" : k < 3 ? "cob" : "gh");
      }
    }
    if (TITLE) {
      for (const [gy, gx, ch] of TITLE.cells) {
        const h = hash(gx, gy, 77);
        if (h < form) put(TITLE.y0 + gy, TITLE.x0 + gx, ch, "tx");
        else if (h < form + .12) put(TITLE.y0 + gy, TITLE.x0 + gx, bit(gx, gy + Math.floor(t * 12)), "pom");
      }
      // a quiet line under it once it has formed
      if (form >= 1) {
        const sub = "3,333 agent cats  ·  post-quantum  ·  on Elysium", n = Math.floor((rr - .78) * 260);
        const sy = TITLE.y0 + TITLE.rows + 1, sx = Math.floor((IN_W - sub.length) / 2);
        for (let i = -2; i < sub.length + 2; i++) put(sy, sx + i, " ");
        [...sub.slice(0, Math.max(0, n))].forEach((ch, i) => put(sy, sx + i, ch, "s"));
      }
    }
  }
  introArt.innerHTML = gridHTML(g);

  // captions and hint
  document.querySelectorAll(".intro-cap .ic").forEach((el) => {
    const a = +el.dataset.a, b = +el.dataset.b, on = P >= a && P < b;
    if (on && !el.classList.contains("on")) el.querySelector(".ic-h")?.axReplay?.();
    el.classList.toggle("on", on);
  });
  $("#introHint").style.opacity = P < .05 ? "1" : "0";
}
// the site's own UI (nav, status bar) stays hidden through the intro and fades in when "Cats that think" arrives
const setNavH = () => document.documentElement.style.setProperty("--navh", document.querySelector("nav").offsetHeight + "px");
setNavH(); addEventListener("resize", setNavH);
function uiGate() {
  if (RM) return;
  document.body.classList.toggle("intro-ui-off", introEl.getBoundingClientRect().bottom > innerHeight * .55);
}
uiGate();
addEventListener("scroll", () => { introFrame(performance.now()); uiGate(); }, { passive: true });
addEventListener("resize", uiGate);

// ------------------------------------------------------------------ hero: six of the named cats sat side by side on one ledge
// One shared ASCII scene, each cat running its own NFT animation, names chalked underneath. Phones get two rows of three.
const LINE = ["Cheshire", "Qubit", "Schrödinger", "Lattice", "Bastet", "Félicette"]
  .map((n) => { const i = ONES.findIndex((o) => o.name === n); return { id: 0, seed: (i + 1) * 97, revealed: true, ...ONES[i] }; });
const CR = 20, CW = catGrid(LINE[0], CR, 0)[0].length, GAP = -11;
let perRow = 6;
function fitLine() {
  perRow = innerWidth < 700 ? 3 : 6;
  const cols = perRow * CW + (perRow - 1) * GAP + 4;
  $("#heroLine").style.fontSize = Math.min(11, (Math.min(innerWidth, 1400) * .9) / (cols * .602)).toFixed(2) + "px";
}
addEventListener("resize", fitLine); fitLine();
const lineStart = performance.now();
function heroFrame(now) {
  const t = now / 1000, p = RM ? 1 : Math.min(1, (now - lineStart) / 2400);
  const W = perRow * CW + (perRow - 1) * GAP + 4, bandH = CR + 5, rowsN = LINE.length / perRow, H = bandH * rowsN;
  const g = Array.from({ length: H }, () => Array(W).fill(null));
  const put = (y, x, ch, cl) => { if (y >= 0 && y < H && x >= 0 && x < W) g[y][x] = [ch, cl]; };
  for (let r = 0; r < rowsN; r++) {
    const y0 = r * bandH, ly = y0 + CR;
    // the ledge: a long shelf with a lip and a soft shadow under it
    for (let x = 0; x < W; x++) { put(ly, x, x === 0 ? "╺" : x === W - 1 ? "╸" : "━", "ledge"); if (x % 3 === (Math.floor(t * 2) + r) % 3 && x > 1 && x < W - 2) put(ly + 1, x, "·", "ledge2"); }
    for (let c = 0; c < perRow; c++) {
      const i = r * perRow + c, T = LINE[i], x0 = 2 + c * (CW + GAP);
      const q = Math.min(1, Math.max(0, p * 1.7 - Math.abs(i - 2.5) * .1));
      // each cat breathes on its own beat: once in a while it settles a row lower, like shifting its weight
      const bob = !RM && Math.sin(t * .9 + i * 1.7) > .92 ? 1 : 0;
      const cg = catGrid(T, CR, t + i * .8);
      for (let y = 0; y < cg.length; y++) for (let x = 0; x < cg[y].length; x++) {
        const cell = cg[y][x]; if (!cell) continue;
        const h = hash(x, y, i * 11 + 3);
        if (h > q) { if (h < q + .12) put(y0 + y + bob - 1, x0 + x, ".", ""); continue; }
        if (y0 + y + bob - 1 < ly) put(y0 + y + bob - 1, x0 + x, cell[0], cell[1]);
      }
      // names under the ledge
      const nm = T.name, cx = x0 + Math.floor(CW / 2);
      const lab = `${nm}`, sub = `${LABELS.crown[T.crown]} · 1/1`;
      if (p > .55) {
        [...lab].forEach((ch, k) => put(ly + 2, cx - Math.floor(lab.length / 2) + k, ch, "nm"));
        [...sub].forEach((ch, k) => put(ly + 3, cx - Math.floor(sub.length / 2) + k, ch, k >= sub.length - 3 ? "one" : "sub"));
      }
    }
  }
  $("#heroLine").innerHTML = gridHTML(g);
}

// ------------------------------------------------------------------ gallery: twenty-one sample draws, scrollable and slowly drifting
// Drawn from the real trait tables, picked so no two look alike; each tile animates only while it's on screen.
const GAL = (() => {
  const pool = [];
  for (let i = 1; i <= 400; i++) pool.push(rollTraits(i, toHex(keccak256(utf8("soulcats-gallery-" + i)))));
  const want = { legendary: 3, rare: 6, uncommon: 6, common: 6 }, picked = [], seen = new Set();
  for (const T of pool) {
    const k = T.coat + T.crown + T.eye;
    if (!want[T.tier] || seen.has(k) || seen.has(T.coat + T.crown)) continue;
    want[T.tier]--; seen.add(k); seen.add(T.coat + T.crown); picked.push(T);
  }
  // interleave so tiers mix along the strip
  const by = {}; for (const T of picked) (by[T.tier] ||= []).push(T);
  const beat = ["rare", "common", "legendary", "uncommon", "common", "rare", "uncommon"];
  return Array.from({ length: 21 }, (_, i) => by[beat[i % 7]].shift());
})();
const track = $("#galTrack"), galOn = new Set();
track.innerHTML = GAL.map((T, i) => `<figure class="gcat" data-i="${i}">
  <pre id="g${i}"></pre>
  <figcaption><b>${esc(T.name)}</b><span class="tier-${T.tier}">${T.tier}</span><em>${esc(LABELS.coat[T.coat])} · ${esc(LABELS.crown[T.crown])}</em><em>${esc(T.lin)} · ${esc(LABELS.eye[T.eye])} eyes</em></figcaption></figure>`).join("");
const gio = new IntersectionObserver((es) => { for (const e of es) { const i = +e.target.dataset.i; e.isIntersecting ? galOn.add(i) : galOn.delete(i); } }, { root: track, rootMargin: "0px 120px" });
track.querySelectorAll(".gcat").forEach((el) => gio.observe(el));
function galFrame(t) {
  for (const i of galOn) $("#g" + i).innerHTML = gridHTML(catGrid(GAL[i], 20, t + i * .6));
}
// drift: creeps along on its own, stops while you're touching it, loops back at the end
let galHold = 0, galX = 0;
const hold = () => { galHold = performance.now() + 4000; };
["pointerdown", "wheel", "touchstart", "keydown", "focusin"].forEach((ev) => track.addEventListener(ev, hold, { passive: true }));
track.addEventListener("pointerenter", () => { galHold = Infinity; });
track.addEventListener("pointerleave", () => { galHold = performance.now() + 1200; });
const step = () => track.querySelector(".gcat").getBoundingClientRect().width + 16;
$("#galPrev").onclick = () => { hold(); track.scrollBy({ left: -step() * 2, behavior: "smooth" }); };
$("#galNext").onclick = () => { hold(); track.scrollBy({ left: step() * 2, behavior: "smooth" }); };
// drag to scroll with a mouse
{ let down = null;
  track.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; down = [e.clientX, track.scrollLeft]; track.classList.add("drag"); });
  addEventListener("pointermove", (e) => { if (down) track.scrollLeft = down[1] - (e.clientX - down[0]); });
  addEventListener("pointerup", () => { down = null; track.classList.remove("drag"); hold(); });
}
track.addEventListener("scroll", () => { galX = track.scrollLeft; $("#galPos").textContent = String(Math.min(21, Math.round(track.scrollLeft / step()) + 1)).padStart(2, "0") + " / 21"; }, { passive: true });
let galLast = 0;
function galDrift(now) {
  const dt = Math.min(64, now - galLast); galLast = now;
  if (RM || now < galHold || !galOn.size) return;
  const max = track.scrollWidth - track.clientWidth;
  if (galX >= max - 1) { galHold = now + 2500; track.scrollTo({ left: 0, behavior: "smooth" }); galX = 0; return; }
  galX += dt * .028; track.scrollLeft = galX;
}

// ------------------------------------------------------------------ side cats: variations living in the margins
// Placed down both gutters behind the content (z-index -1), so they show only where the page is empty.
// Wide screens get whole cats; mid widths get cats peeking in from the edge; phones get none.
const SIDE_ACTS = ["sit", "bob", "sleep", "peek", "sit", "bob", "peek", "sleep"];
const sideLayer = document.createElement("div");
sideLayer.id = "sideCats"; sideLayer.setAttribute("aria-hidden", "true");
document.body.prepend(sideLayer);
const sideOn = new Set(); let sideCats = [];
const sideIO = new IntersectionObserver((es) => { for (const e of es) { const i = +e.target.dataset.i; e.isIntersecting ? sideOn.add(i) : sideOn.delete(i); } }, { rootMargin: "100px 0px" });
function layoutSide() {
  sideIO.disconnect(); sideOn.clear();
  const vw = document.documentElement.clientWidth, content = Math.min(1240, vw - 2 * Math.max(vw * .05, 16));
  const gutter = (vw - content) / 2, mode = gutter >= 88 ? "full" : vw >= 900 ? "peek" : "none";
  sideLayer.className = "sc-" + mode;
  if (mode === "none") { sideLayer.innerHTML = ""; sideCats = []; return; }
  const top = $("#gallery").getBoundingClientRect().bottom + scrollY + 40, bottom = document.documentElement.scrollHeight - 260;
  sideLayer.style.height = document.documentElement.scrollHeight + "px";
  const SC_COLS = catGrid(LINE[0], 16, 0)[0].length;
  const fs = mode === "full" ? Math.min(10, (gutter - 10) / (SC_COLS * .602)) : 6.4;
  sideCats = []; let n = 0;
  for (let y = top; y < bottom; y += 380) {
    for (const side of ["l", "r"]) {
      n++;
      if (hash(n, 5, 17) < .32) continue; // leave some gaps so it doesn't look gridded
      const T = rollTraits(1000 + n, toHex(keccak256(utf8("soulcats-side-" + n))));
      const act = SIDE_ACTS[Math.floor(hash(n, 9, 3) * SIDE_ACTS.length)];
      if (act === "sleep") T.eye = "closed";
      sideCats.push({ T, side, act, y: Math.round(y + (side === "r" ? 190 : 0) + (hash(n, 2, 8) - .5) * 120), rows: 16 });
    }
  }
  sideLayer.innerHTML = sideCats.map((c, i) => `<div class="sc ${c.side} ${c.act}" data-i="${i}" style="top:${c.y}px;font-size:${fs.toFixed(2)}px;--dl:${(hash(i, 1, 1) * 6).toFixed(2)}s;--du:${(7 + hash(i, 2, 2) * 6).toFixed(2)}s;${mode === "full" ? `${c.side === "l" ? "left" : "right"}:${Math.max(2, (gutter - SC_COLS * .602 * fs) / 2 - 2).toFixed(0)}px` : ""}"><pre id="sc${i}"></pre>${c.act === "sleep" ? "<i>z</i><i>z</i><i>Z</i>" : ""}</div>`).join("");
  sideLayer.querySelectorAll(".sc").forEach((el) => sideIO.observe(el));
}
let sideT = 0;
addEventListener("resize", () => { clearTimeout(sideT); sideT = setTimeout(layoutSide, 200); });
addEventListener("load", () => setTimeout(layoutSide, 300));
document.fonts?.ready.then(() => setTimeout(layoutSide, 600));
function sideFrame(t) {
  for (const i of sideOn) { const c = sideCats[i]; if (c) $("#sc" + i).innerHTML = gridHTML(catGrid(c.T, c.rows, t + i * .9)); }
}

// ------------------------------------------------------------------ hero background: a probability wave
// A few drifting sources interfere across an ASCII field; the pointer drops in an observer that collapses it nearby.
const bg = $("#heroBg"), bx = bg.getContext("2d"), RAMP = " .·:-=+*#";
let bw = 0, bh = 0, cell = 14, ptr = null, ptrAt = 0;
function sizeBg() {
  const r = bg.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  bw = r.width; bh = r.height; cell = bw < 600 ? 11 : 14;
  bg.width = Math.round(bw * dpr); bg.height = Math.round(bh * dpr); bx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bx.font = `${cell * .86}px "JetBrains Mono", ui-monospace, monospace`; bx.textAlign = "center"; bx.textBaseline = "middle";
}
addEventListener("resize", sizeBg); sizeBg();
$("#top").addEventListener("pointermove", (e) => { const r = bg.getBoundingClientRect(); ptr = [e.clientX - r.left, e.clientY - r.top]; ptrAt = performance.now(); });
const SRC = [[.18, .3, .9, .031], [.82, .25, 1.1, .027], [.5, .85, .7, .036], [.35, .6, 1.3, .022]];
let bgVis = true;
new IntersectionObserver(([e]) => { bgVis = e.isIntersecting; }).observe(bg);
function bgFrame(now) {
  if (!bgVis || !bw) return;
  const t = now / 1000, cols = Math.ceil(bw / (cell * .62)), rows = Math.ceil(bh / cell), cw = bw / cols;
  const src = SRC.map(([x, y, w, k], i) => [bw * (x + .08 * Math.sin(t * .13 + i * 2)), bh * (y + .1 * Math.cos(t * .11 + i)), w, k]);
  const pFade = ptr ? Math.max(0, 1 - (now - ptrAt) / 2500) : 0;
  bx.clearRect(0, 0, bw, bh);
  for (let r = 0; r < rows; r++) {
    const py = (r + .5) * cell;
    for (let c = 0; c < cols; c++) {
      const px = (c + .5) * cw;
      let v = 0;
      for (const [sx, sy, w, k] of src) v += Math.sin(Math.hypot(px - sx, py - sy) * k / (cell / 14) - t * w);
      v /= src.length;                                   // -1..1, interference
      let a = v * v;                                     // probability = |amplitude|²
      if (pFade) { const d = Math.hypot(px - ptr[0], py - ptr[1]); if (d < 140) a *= (d / 140) ** (2 * pFade) ; }
      const idx = Math.min(RAMP.length - 1, Math.floor(a * 1.9 * RAMP.length));
      if (!idx) continue;
      const edge = Math.min(1, py / (bh * .25), (bh - py) / (bh * .2));
      bx.fillStyle = v > 0 ? `rgba(127,138,255,${(.05 + a * .3) * edge})` : `rgba(142,140,153,${(.03 + a * .2) * edge})`;
      bx.fillText(RAMP[idx], px, py);
    }
  }
}

// ------------------------------------------------------------------ i. memory
const MEM = [
  { day: "day 1" },
  { who: "u", text: "I'm building a site called Cloudpaw. Remember that." },
  { who: "s", lane: "herald", text: "Cloudpaw. Filed under things worth remembering." },
  { day: "three days later" },
  { who: "u", text: "give me a tagline for my site" },
  { who: "s", lane: "muse", text: "Cloudpaw: soft landings for strange ideas." },
  { who: "u", text: "what was the site called again?" },
  { who: "s", lane: "herald", text: "Cloudpaw. You named it three days ago." }
];
runners.memory = async () => {
  const box = $("#memChat");
  for (;;) {
    box.innerHTML = "";
    for (const step of MEM) {
      await onScreen("memory");
      if (step.day) { $("#memDay").textContent = step.day; const d = document.createElement("div"); d.className = "day"; d.textContent = step.day; box.appendChild(d); await sleep(RM ? 0 : 500); continue; }
      const m = document.createElement("div"); m.className = "m " + step.who;
      m.innerHTML = `<div class="who">${step.who === "u" ? "you" : "cat"}</div><div class="t"></div>`;
      box.appendChild(m);
      await type(m.querySelector(".t"), step.text, step.who === "u" ? 22 : 34, "memory");
      if (step.lane) { const r = document.createElement("div"); r.className = "route"; r.textContent = `→ ${step.lane} · ${model(step.lane)}`; m.appendChild(r); }
      await sleep(RM ? 0 : 700);
    }
    if (RM) return;
    await sleep(5000);
  }
};

// ------------------------------------------------------------------ ii. router
const EX = [
  ["gm", "herald"],
  ["write four lines about a cat in a box", "muse"],
  ["what's HYPE trading at right now?", "seer"],
  ["write a solidity function that splits fees 80/20", "smith"],
  ["why would a treasury cap its hourly payout at 5%?", "oracle"]
];
const laneKeys = Object.keys(LANES);
function drawLanes(on, pos = -1) {
  const N = 9;
  $("#rtLanes").innerHTML = laneKeys.map((k) => {
    let w = `<span class="w">${"·".repeat(N)}</span>`;
    if (k === on) { const p = pos < 0 ? N - 1 : Math.min(pos, N - 1); w = `<span class="w"><span class="lit">${"-".repeat(p)}</span><span class="hd">&gt;</span>${"·".repeat(N - 1 - p)}</span>`; }
    return `<div class="${k === on && pos < 0 ? "on" : ""}">${w}<b>${k}</b><span class="md">${esc(model(k))}</span></div>`;
  }).join("");
}
runners.router = async () => {
  drawLanes(null);
  for (let i = 0; ; i = (i + 1) % EX.length) {
    const [msg, lane] = EX[i];
    await onScreen("router");
    $("#rtMsg").textContent = ""; drawLanes(null); $("#rtCost").textContent = "·";
    await type($("#rtMsg"), msg, 26, "router");
    if (!RM) for (let p = 0; p < 9; p++) { drawLanes(lane, p); await sleep(60); }
    drawLanes(lane);
    $("#rtCost").textContent = `≈ ${LANES[lane].est} a message (est.)`;
    if (RM) return;
    await sleep(2200);
  }
};

// ------------------------------------------------------------------ iii. writing
const CODE = `function split() external payable {
    uint256 fee = msg.value * 80 / 100;
    payable(bowl).transfer(fee);
    payable(fund).transfer(msg.value - fee);
}`;
const VERSE = `Inside the box I'm every cat at once,
both curled asleep and halfway through a pounce.
Then you looked in, and all my maybes fell:
I chose to stay. I chose you. All is well.`;
runners.write = async () => {
  for (;;) {
    await onScreen("write");
    $("#wCode").textContent = ""; $("#wVerse").textContent = "";
    await type($("#wCode"), CODE, 12, "write");
    await sleep(RM ? 0 : 500);
    await type($("#wVerse"), VERSE, 38, "write");
    if (RM) return;
    await sleep(5000);
  }
};

// ------------------------------------------------------------------ HYPE price for the live strip
function showPrice() {
  const p = stats?.hypeUsd, at = stats?.hypeUsdAt ? new Date(stats.hypeUsdAt) : null;
  if (!(p > 0)) return;
  const txt = "$" + p.toFixed(p < 10 ? 4 : 2), when = at ? at.toISOString().slice(11, 16) + " UTC" : "";
  $("#sHype").textContent = txt; $("#sHypeAt").textContent = when ? "as of " + when : "live";
}

// ------------------------------------------------------------------ the bowl: fees fall in, epochs feed the cats
const W = 58, H = 21, URN_X = 29;
const SOURCES = [{ x: 6, label: "mint" }, { x: 29, label: "royalties" }, { x: 51, label: "$SOUL fees" }];
const CATS_X = [5, 13, 21, 29, 37, 45, 53];
const URN = ["_______________", "\\             /", " \\    BOWL   / ", "  '.       .'  ", "    '-----'    ", "      :::      "];
let parts = [], lit = new Map(), lastCoin = 0, lastEpoch = 0;
function flowFrame(now) {
  const g = Array.from({ length: H }, () => Array(W).fill(null));
  const put = (x, y, ch, cls) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = [ch, cls]; };
  const text = (x, y, s, cls) => [...s].forEach((ch, i) => put(x + i, y, ch, cls));
  SOURCES.forEach((s) => { text(Math.max(0, Math.min(W - s.label.length, s.x - Math.floor(s.label.length / 2))), 0, s.label, "c"); put(s.x, 1, "▾", ""); });
  URN.forEach((l, i) => text(URN_X - 7, 7 + i, l, "u"));
  text(URN_X + 3, 14, "each hour ▾", "");
  CATS_X.forEach((x) => text(x - 1, 18, "^.^", lit.get(x) > now ? "p" : "d"));
  text(Math.floor((W - 37) / 2), 20, "40% to every cat · 60% by activity", "");

  if (!RM) {
    if (now - lastCoin > 260) { lastCoin = now; const s = SOURCES[Math.floor(Math.random() * 3)]; parts.push({ x: s.x, y: 2, tx: URN_X + (Math.random() * 6 - 3), ty: 6.2, v: .055 + Math.random() * .03, ch: "o", cls: "c" }); }
    if (now - lastEpoch > 4200) { lastEpoch = now; CATS_X.forEach((x) => parts.push({ x: URN_X, y: 13, tx: x, ty: 17.6, v: .045, ch: "·", cls: "c", cat: x })); }
    parts = parts.filter((p) => {
      p.x += (p.tx - p.x) * p.v * 2.2; p.y += (p.ty - p.y) * p.v * 2.2;
      if (Math.abs(p.ty - p.y) < .5 && Math.abs(p.tx - p.x) < .7) { if (p.cat) lit.set(p.cat, now + 700); return false; }
      put(Math.round(p.x), Math.round(p.y), p.ch, p.cls); return true;
    });
  }
  $("#flow").innerHTML = g.map((l) => l.map((c) => (c ? (c[1] ? `<span class="${c[1]}">${esc(c[0])}</span>` : esc(c[0])) : " ")).join("")).join("\n");
}

// ------------------------------------------------------------------ coming: an eye that looks, a scroll that writes itself
function eyeFrame(t) {
  const dx = Math.round(Math.sin(t * .9) * 2);
  const core = " ".repeat(3 + dx) + "(@)" + " ".repeat(3 - dx); // 9 wide
  const scan = Array.from({ length: 19 }, (_, i) => (i === Math.floor((t * 6) % 19) ? "|" : hash(i, 3, Math.floor(t)) > .55 ? "#" : ".")).join("");
  $("#nEye").innerHTML = [
    "    .-'''''''-.    ",
    "  .'   .---.   '.  ",
    ` |   <span class="c">${core}</span>   | `,
    "  '.   '---'   .'  ",
    "    '-.......-'    ",
    `<span class="c">${scan}</span>`
  ].join("\n");
}
function scrollFrame(t) {
  const w = 11, lines = 3, k = Math.floor((t * 5) % (lines * w + 12));
  const body = Array.from({ length: lines }, (_, i) => { const n = Math.max(0, Math.min(w, k - i * w)); return ` |  <span class="c">${"~".repeat(n)}</span>${" ".repeat(w - n)}| `; });
  $("#nScroll").innerHTML = [" ._____________. ", "(_______________)", ...body, "(_______________)"].join("\n");
}

// ------------------------------------------------------------------ coming: a chart the cat trades, a terminal it types into
// Trading: a price line scrolls left; the cat buys dips (▲ red→cobalt) and sells pops (▼), one decision at a time.
function tradeFrame(t) {
  const W = 19, H = 5, step = Math.floor(t * 4);
  const px = (i) => { const k = i + step; return Math.sin(k * .45) * 1.3 + Math.sin(k * .17 + 1) * .9 + Math.sin(k * 1.3) * .25; };
  const vals = Array.from({ length: W }, (_, i) => px(i)), lo = -2.5, hi = 2.5;
  const rowOf = (v) => Math.max(0, Math.min(H - 1, Math.round((hi - v) / (hi - lo) * (H - 1))));
  const g = Array.from({ length: H }, () => Array(W).fill(" "));
  vals.forEach((v, i) => { const r = rowOf(v), pr = i ? rowOf(vals[i - 1]) : r; g[r][i] = r < pr ? "/" : r > pr ? "\\" : "_"; });
  // mark local turns near the right edge as the cat's trades
  const marks = [];
  for (let i = 2; i < W - 1; i++) {
    const a = vals[i - 1], b = vals[i], c = vals[i + 1];
    if (b < a && b < c && b < -.6) marks.push([i, "▲", "c"]);
    if (b > a && b > c && b > .6) marks.push([i, "▼", "pom"]);
  }
  const rows = g.map((r) => r.map(esc));
  for (const [i, ch, cl] of marks) { const r = rowOf(vals[i]); const y = ch === "▲" ? Math.min(H - 1, r + 1) : Math.max(0, r - 1); rows[y][i] = `<span class="${cl}">${ch}</span>`; }
  const last = marks.filter(([i]) => i > W - 8).pop();
  const pos = last ? (last[1] === "▲" ? `<span class="c">long  ·  size 0.4 / cap 1.0</span>` : `<span class="pom">flat  ·  took profit</span>`) : `<span class="s">watching  ·  no edge yet</span>`;
  $("#nTrade").innerHTML = rows.map((r) => " " + r.join("")).join("\n") + "\n " + pos;
}
// Coding: a few lines type themselves out, then the tests go green and it starts the next file.
const DEV = [
  ["$ cat build --feature price-alert", "s"],
  ["  + alerts.js     +42", "c"],
  ["  ~ worker.js     +6 -1", "c"],
  ["  running tests ...", ""],
  ["  ✓ 18 passed", "ok"],
];
function codeFrame(t) {
  const total = DEV.reduce((n, [l]) => n + l.length, 0) + 24, k = Math.floor((t * 22) % total);
  let left = k;
  const out = DEV.map(([l, cl]) => { const n = Math.max(0, Math.min(l.length, left)); left -= l.length; return n ? (cl ? `<span class="${cl}">${esc(l.slice(0, n))}</span>` : esc(l.slice(0, n))) : ""; });
  const cur = out.findIndex((x, i) => x.length < 1 || (i < DEV.length && k < DEV.slice(0, i + 1).reduce((n, [l]) => n + l.length, 0)));
  const ci = cur < 0 ? DEV.length - 1 : cur;
  if (Math.floor(t * 2) % 2 === 0) out[ci] = (out[ci] || "") + '<span class="pom">▌</span>';
  $("#nCode").innerHTML = out.join("\n");
}

// Gaming: two cats rally a ball across a tiny arena; paddles chase it, the score and Elo tick up as points land.
function gameFrame(t) {
  const W = 19, H = 4, tri = (v, n) => { const p = ((v % (2 * n)) + 2 * n) % (2 * n); return p <= n ? p : 2 * n - p; };
  const bx = 1 + Math.round(tri(t * 7, W - 3)), by = Math.round(tri(t * 3.1, H - 1));
  const toward = Math.floor((t * 7) / (W - 3)) % 2 === 0;          // ball heading right?
  const lead = (side) => Math.max(0, Math.min(H - 2, by - (side === toward ? 0 : Math.round(Math.sin(t * 2) + 1))));
  const lp = lead(false), rp = lead(true);
  const pt = Math.floor(t / 4.2), a = (pt * 5 + 3) % 10, b = (pt * 3 + 1) % 10;
  const rows = Array.from({ length: H }, (_, y) => {
    const r = Array.from({ length: W }, (_, x) => (x === 9 ? `<span class="s">:</span>` : " "));
    if (y === lp || y === lp + 1) r[0] = `<span class="c">]</span>`;
    if (y === rp || y === rp + 1) r[W - 1] = `<span class="c">[</span>`;
    if (y === by) r[bx] = `<span class="pom">o</span>`;
    return " " + r.join("");
  });
  const elo = 1240 + pt * 6 % 90;
  $("#nGame").innerHTML = [
    ` <span class="c">=^.^=</span>  ${a} <span class="s">:</span> ${b}  <span class="c">=^o^=</span>`,
    " " + "-".repeat(W), ...rows, " " + "-".repeat(W),
    ` <span class="s">ranked · elo ${elo}</span> <span class="${a >= b ? "c" : "pom"}">${a >= b ? "▲" : "▼"}</span>`
  ].join("\n");
}

// ------------------------------------------------------------------ post-quantum: hash chains and signed receipts
// Uses the real WOTS digit math from /pq.js, so the chain lengths on screen are the ones a real signature would have.
const waitVisible = async (n) => { while (!visible.has(n)) await sleep(400); };
{
  const rows = 34, cols = 220, L = [];
  for (let y = 0; y < rows; y++) L.push(Array.from({ length: cols }, (_, x) => (y % 3 === 0 ? (x % 6 === 0 ? "+" : "-") : x % 6 === 0 ? "|" : " ")).join(""));
  $("#qLattice").textContent = L.join("\n");
}
const SHOW = 12, STEPS = 15;
function chainsHTML(d, walked, done, forged) {
  const out = [];
  for (let i = 0; i < SHOW; i++) {
    let row = "";
    for (let j = 0; j < STEPS; j++) row += j < d[i] ? `<span class="sg">#</span>` : j < d[i] + walked ? `<span class="wk">=</span>` : "·";
    const end = d[i] + walked >= STEPS ? `<span class="en">◆</span>` : " ";
    out.push(`chain ${String(i).padStart(2, "0")}  ${row} ${end}`);
  }
  out.push(`  … 55 more chains walked the same way`, "");
  out.push(`<span class="sg">#</span> revealed by the signature   <span class="wk">=</span> hashed by the contract`, "");
  if (done) out.push(forged
    ? `keccak256(67 ends)  0x${forged}…\nstored key          0x90f8b8de…0fe5\n<span class="no">✗ BadPQSignature · the cat stays put</span>`
    : `keccak256(67 ends)  0x90f8b8de…0fe5\nstored key          0x90f8b8de…0fe5\n<span class="ok">✓ match · the cat moves, key #n+1 armed</span>`);
  else out.push("\n\n ");
  return out.join("\n");
}
runners.qlock = async () => {
  for (let round = 0; ; round++) {
    await waitVisible("qlock");
    const forged = round % 2 === 1;
    const d = digits(keccak256(utf8("qcats-demo-" + round))).slice(0, SHOW);
    $("#qlState").textContent = forged ? "wallet key forged · no phrase" : "your wallet + your phrase";
    if (RM) { $("#qChains").innerHTML = chainsHTML(d, STEPS, true, null); return; }
    for (let w = 0; w <= STEPS; w++) { $("#qChains").innerHTML = chainsHTML(d, w, false); await sleep(110); }
    $("#qChains").innerHTML = chainsHTML(d, STEPS, true, forged ? toHex(keccak256(utf8("forged" + round))).slice(2, 10) : null);
    await sleep(3600);
  }
};

const RECEIPT = (word, ok) => [
  `cat <span class="tx">#0412 · Cloudpaw</span> · muse · claude-sonnet-5-5`,
  `signed 2026-12-06 04:12 UTC`,
  ``,
  `reply   <span class="tx">"Nobody has looked at me yet,</span>`,
  `        <span class="tx">so I'm still ${word} cat at once."</span>`,
  ``,
  `prompt  sha256 3f9a1c07…e04b`,
  `sig     ML-DSA-65 · FIPS 204 · 3,309 bytes`,
  `        <span class="k">Hk2vQ0mX9tLr…xV0aPz7c</span>`,
  `key     <span class="k">0d53884ac3d1656d</span>`,
  ``,
  ok === null ? `check   …` : ok ? `check   <span class="ok">✓ valid · nothing changed since it was signed</span>` : `check   <span class="no">✗ signature does not match · this was edited</span>`
].join("\n");
runners.qsign = async () => {
  for (;;) {
    await waitVisible("qsign");
    $("#qsState").textContent = "as signed";
    $("#qReceipt").innerHTML = RECEIPT("every", null);
    if (RM) { $("#qReceipt").innerHTML = RECEIPT("every", true); return; }
    await sleep(900); $("#qReceipt").innerHTML = RECEIPT("every", true); await sleep(2600);
    $("#qsState").textContent = "one word edited";
    $("#qReceipt").innerHTML = RECEIPT(`<span class="bad">no</span>`, null); await sleep(900);
    $("#qReceipt").innerHTML = RECEIPT(`<span class="bad">no</span>`, false); await sleep(3000);
  }
};

// ------------------------------------------------------------------ live numbers
async function refresh() {
  try {
    stats = await api("/api/stats");
    fillStatus(null, stats);
    $("#sMinted").textContent = fmt(stats.minted);
    $("#sObol").textContent = stats.obolBalance; $("#oBal").textContent = stats.obolBalance + " HYPE";
    $("#oPaid").textContent = stats.totalPaid + " HYPE";
    $("#sEpoch").textContent = stats.currentEpoch ? "E" + stats.currentEpoch : "none yet";
    $("#oLast").textContent = stats.epochs[0] ? `${stats.epochs[0].budget} HYPE` : "none yet";
    showPrice();
  } catch { console.warn("can't reach the chain"); }
}

let last = 0;
function loop(now) {
  galDrift(now);
  if (now - last > 90) {
    last = now; const t = now / 1000;
    introFrame(now); heroFrame(now); bgFrame(now); galFrame(t); sideFrame(t); flowFrame(now); eyeFrame(t); scrollFrame(t); tradeFrame(t); codeFrame(t); gameFrame(t);
  }
  requestAnimationFrame(loop);
}

(async () => {
  try { cfg = await api("/api/config"); fillStatus(cfg, null); } catch {}
  await refresh(); setInterval(refresh, 5000);
  if (RM) { const n = performance.now(); introFrame(n); heroFrame(n); bgFrame(n); setTimeout(() => { galFrame(0); sideFrame(0); }, 900); flowFrame(n); eyeFrame(0); scrollFrame(3); tradeFrame(2); codeFrame(9); gameFrame(1); }
  else requestAnimationFrame(loop);
})();

// "coming next" details stay under wraps: animated ascii gibberish shaped like a paragraph.
// The real copy is not in the page at all, so view-source shows nothing either.
(() => {
  const els = [...document.querySelectorAll("p.redact")];
  if (!els.length) return;
  const G = "#@%&*+=-~:;/\\|<>{}[]01$?!^";
  const pick = () => G[(Math.random() * G.length) | 0];
  const cards = els.map((el, k) => {
    const n = +el.dataset.n || 160;
    let seed = 7 + k * 131;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const shape = [];
    while (shape.length < n) {
      const w = 2 + ((rnd() * 8) | 0);
      for (let i = 0; i < w && shape.length < n; i++) shape.push(1);
      if (shape.length < n - 1) shape.push(0);
    }
    const chars = shape.map((on) => (on ? pick() : " "));
    el.textContent = "";
    const a = document.createTextNode(""), band = document.createElement("span"), b = document.createTextNode("");
    band.className = "rd-band";
    el.append(a, band, b);
    return { el, shape, chars, a, band, b, n, off: k * 37, visible: false };
  });
  const draw = (c, t) => {
    if (!RM) for (let i = 0; i < c.n; i++) if (c.shape[i] && Math.random() < 0.14) c.chars[i] = pick();
    const s = c.chars.join("");
    const w = 14, at = RM ? -w : Math.floor(((t / 28) + c.off) % (c.n + w * 2)) - w;
    const lo = Math.max(0, at), hi = Math.max(lo, Math.min(c.n, at + w));
    c.a.data = s.slice(0, lo); c.band.textContent = s.slice(lo, hi); c.b.data = s.slice(hi);
  };
  const io = new IntersectionObserver((es) => { for (const e of es) cards.find((c) => c.el === e.target).visible = e.isIntersecting; });
  for (const c of cards) { draw(c, 0); io.observe(c.el); }
  if (RM) return;
  setInterval(() => { const t = performance.now(); for (const c of cards) if (c.visible) draw(c, t); }, 85);
})();
