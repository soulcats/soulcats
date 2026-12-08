// Soul Cats generator: ASCII cats drawn from the traits in each token's on-chain traitSeed.
// Shared by the browser (art) and the server (traits, metadata, SVG).

export const A = 0.6 / 1.05; // character width / line height
export const RAMP = " .,:;-=+*#%@";

export const hash = (a, b, c) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const rng = (seed) => () => {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

// lineage -> the lane this cat leans toward
export const LIN = [["Sphinx", "oracle"], ["Familiar", "smith"], ["Bard", "muse"], ["Prowler", "seer"], ["Courier", "herald"], ["Mystic", "oracle"]];

// [value, weight, rarity points]
export const COATW = [["solid", 30, 0], ["tabby", 26, 0], ["tuxedo", 18, 1], ["calico", 13, 1], ["ghost", 8, 2], ["void", 5, 3]];
export const EARW = [["pointed", 45, 0], ["tufted", 25, 1], ["folded", 20, 1], ["notched", 10, 2]];
export const EYEW = [["pom", 30, 0], ["cob", 24, 0], ["ink", 18, 0], ["amber", 16, 1], ["odd", 6, 3], ["void", 6, 3]];
export const CROWNW = [["none", 34, 0], ["collar", 14, 1], ["halo", 12, 1], ["orbit", 12, 1], ["stars", 10, 1], ["box", 13, 2], ["flame", 5, 3]];
export const PHASEW = [["solid", 52, 0], ["superposed", 24, 1], ["glitch", 14, 2], ["decohering", 10, 2]];
export const TAILW = [["curl", 40, 0], ["up", 30, 0], ["wrapped", 20, 1], ["forked", 10, 2]];

export const LABELS = {
  coat: { solid: "solid", tabby: "tabby", tuxedo: "tuxedo", calico: "calico", ghost: "ghost", void: "void" },
  ears: { pointed: "pointed", tufted: "tufted", folded: "folded", notched: "notched" },
  eye: { pom: "ember", cob: "cobalt", ink: "moon", amber: "amber", odd: "odd-eyed", void: "hollow", gilt: "gilt", hot: "white-hot", closed: "sleeping" },
  crown: { none: "none", collar: "bell collar", halo: "halo", orbit: "electron orbit", stars: "crown of stars", box: "in a box", flame: "flame crown", lattice: "lattice" },
  phase: { solid: "solid", superposed: "superposed", glitch: "glitched", decohering: "decohering" },
  tail: { curl: "curled", up: "upright", wrapped: "wrapped", forked: "forked" }
};
export const TRAIT_KEYS = ["coat", "ears", "eye", "crown", "phase", "tail"];

// The seven named cats. Which token ids they land on is decided by the revealed seed.
export const ONES = [
  { name: "Schrödinger", lin: "Mystic", lane: "oracle", coat: "tabby", ears: "pointed", eye: "closed", crown: "box", phase: "superposed", tail: "curl" },
  { name: "Cheshire", lin: "Bard", lane: "muse", coat: "tabby", ears: "pointed", eye: "hot", crown: "none", phase: "decohering", tail: "up", grin: true },
  { name: "Bastet", lin: "Sphinx", lane: "oracle", coat: "void", ears: "tufted", eye: "gilt", crown: "collar", phase: "solid", tail: "wrapped" },
  { name: "Planck", lin: "Familiar", lane: "smith", coat: "ghost", ears: "folded", eye: "cob", crown: "stars", phase: "glitch", tail: "curl" },
  { name: "Qubit", lin: "Prowler", lane: "seer", coat: "tuxedo", ears: "pointed", eye: "odd", crown: "orbit", phase: "glitch", tail: "forked" },
  { name: "Félicette", lin: "Courier", lane: "herald", coat: "tuxedo", ears: "notched", eye: "ink", crown: "halo", phase: "solid", tail: "up" },
  { name: "Lattice", lin: "Sphinx", lane: "oracle", coat: "solid", ears: "tufted", eye: "hot", crown: "lattice", phase: "superposed", tail: "wrapped" }
];

const S1 = ["Mi", "Pur", "Nyx", "Wis", "Tab", "Lu", "Fe", "Zo", "Ka", "Pi", "Sha", "Qu"];
const S2 = ["ko", "ra", "sy", "by", "mo", "na", "lix", "rr", "zel", "to", "xie", "po"];
const pick = (r, tb) => { let x = r() * tb.reduce((s, e) => s + e[1], 0); for (const e of tb) { if ((x -= e[1]) < 0) return e; } return tb[0]; };
export const tierOf = (p) => p <= 2 ? "common" : p <= 4 ? "uncommon" : p <= 7 ? "rare" : "legendary";
const seedInt = (hex) => (parseInt(hex.slice(2, 10), 16) ^ parseInt(hex.slice(10, 18), 16)) | 0;

/** Traits for a revealed cat. seedHex = traitSeed(id) from the contract. oneName = set if this id drew a 1/1. */
export function rollTraits(id, seedHex, oneName) {
  const r = rng(seedInt(seedHex));
  const L = LIN[Math.floor(r() * LIN.length)];
  const c = pick(r, COATW), e = pick(r, EARW), y = pick(r, EYEW), cr = pick(r, CROWNW), ph = pick(r, PHASEW), tl = pick(r, TAILW);
  const T = {
    id, revealed: true, seed: seedInt(seedHex) & 0x7fffffff, lin: L[0], lane: L[1],
    coat: c[0], ears: e[0], eye: y[0], crown: cr[0], phase: ph[0], tail: tl[0],
    name: S1[Math.floor(r() * S1.length)] + S2[Math.floor(r() * S2.length)],
    pts: c[2] + e[2] + y[2] + cr[2] + ph[2] + tl[2]
  };
  T.tier = tierOf(T.pts);
  const one = oneName && ONES.find((o) => o.name === oneName);
  if (one) { Object.assign(T, one); T.tier = "one of one"; }
  return T;
}

/** Before the reveal every cat is still in the box: alive and dead until someone looks. */
export function unrevealed(id) {
  return { id, revealed: false, boxed: true, seed: id * 31, lin: "Unknown", lane: "herald", coat: "solid", ears: "pointed", eye: "pom", crown: "none", phase: "superposed", tail: "curl", name: "Unobserved", tier: "unobserved", pts: 0 };
}

const tri = (px, py, ax, ay, bx, by, cx, cy) => {
  const d = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
  const d1 = d(px, py, ax, ay, bx, by), d2 = d(px, py, bx, by, cx, cy), d3 = d(px, py, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
const ch = (d) => RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.floor(d * (RAMP.length - 1))))];

/** The closed box an unobserved cat waits in, with two eyes peeking from under the lid. */
function boxCell(u, v, T, t, x, y) {
  const au = Math.abs(u);
  // lid flaps
  if (v >= .26 && v < .365 && au < .5 - (.365 - v) * 1.4) { if (au < .02) return ["|", "am"]; return [hash(x, y, 5) > .5 ? ":" : ".", "am"]; }
  // dark gap under the lid, two eyes peeking out
  if (v >= .365 && v < .42 && au < .5) {
    if (Math.abs(au - .12) < .06) { const blink = Math.floor(t * 1.1 + T.id) % 9 === 0; return [blink ? "-" : "@", "eye pom"]; }
    return null;
  }
  // the box
  if (v >= .42 && v < .98 && au < .5) {
    if (v < .46 || v > .945) return ["=", "am"];
    if (au > .465) return ["|", "am"];
    if (au < .03 && v < .6) return ["|", "fl"];
    if (Math.abs(v - .7) < .035 && au < .04) return ["?", "fl"];
    return hash(x, y, 9) > .7 ? [".", ""] : null;
  }
  return hash(x, y + Math.floor(t * 3), T.seed) > .985 ? ["'", "gh"] : null;
}

/** One character cell of a cat: [char, cssClass] or null. u horizontal (±1 = half height), v 0..1 top to bottom. */
export function catCell(u, v, T, t, x, y) {
  if (T.boxed) return boxCell(u, v, T, t, x, y);
  const au = Math.abs(u);

  // ---- crowns drawn over everything
  if (T.crown === "halo") { const q = (u / .22) ** 2 + ((v - .02) / .03) ** 2; if (Math.abs(q - 1) < .5) return [q < 1 ? "=" : "-", "cob"]; }
  if (T.crown === "stars" && v < .1 && au < .42 && hash(x, y, T.seed + Math.floor(t * 2)) > .8) return ["*", "fl"];
  if (T.crown === "lattice") { const q = (u / .55) ** 2 + ((v - .34) / .34) ** 2; if (Math.abs(q - 1) < .22 && (x + y) % 2 === 0) return [(x + Math.floor(t * 2)) % 3 === 0 ? "#" : "+", "cob"]; }
  if (T.crown === "orbit") {
    const th = .35, cu = u * Math.cos(th) + (v - .37) * Math.sin(th), cv = -u * Math.sin(th) + (v - .37) * Math.cos(th);
    const q = (cu / .52) ** 2 + (cv / .1) ** 2;
    if (Math.abs(q - 1) < .3) {
      const a = Math.atan2(cv / .1, cu / .52), ea = ((t * 2.2) % (2 * Math.PI)) - Math.PI;
      if (Math.abs(a - ea) < .22) return ["o", "fl"];
      if (!(au < .3 && v > .2 && v < .55)) return [".", "cob"];
    }
  }
  if (T.crown === "flame" && v < .22 && au < .1) {
    const f = Math.floor(t * 8), h = .06 + .1 * Math.abs(Math.sin(u * 30 + f * .7)) * (.4 + .6 * hash(Math.floor(u * 30) + 50, f, T.seed));
    if (v > .22 - h) return [v < .22 - h * .55 ? "'" : (hash(x, y, f) > .5 ? "^" : "*"), v < .22 - h * .55 ? "fl" : "pom"];
  }
  if (T.crown === "box" && v > .72) {
    if (au < .5) {
      if (v < .755) return ["_", "am"];
      if (au > .465) return ["|", "am"];
      if (v > .965) return ["=", "am"];
      return hash(x, y, 4) > .72 ? [".", "am"] : null;
    }
  }
  if (T.crown === "box" && v > .64 && v <= .72) { // flaps
    const lf = -.5 - (.72 - v) * 1.3, rf = .5 + (.72 - v) * 1.3;
    if (Math.abs(u - lf) < .03) return ["\\", "am"];
    if (Math.abs(u - rf) < .03) return ["/", "am"];
  }

  // ---- ears
  let apx = -.27, apy = .05;
  if (T.ears === "folded") { apx = -.38; apy = .2; }
  if (T.ears === "notched") apy = .09;
  const inEar = tri(-au, v, -.35, .33, -.09, .24, apx, apy);
  const inInner = tri(-au, v, -.3, .3, -.14, .25, apx * .92 - .02, apy + .06);
  if (T.ears === "tufted" && Math.abs(-au - apx) < .03 && v < apy && v > apy - .08) return ["'", "s"];
  if (T.ears === "notched" && inEar && Math.abs(-au + .2) < .03 && v < .17) return null;

  // ---- head + face
  const hu = u / .33, hv = (v - .37) / .18, dh = hu * hu + hv * hv;
  if (dh < 1) {
    const eu = au - .13, ev = v - .35;
    if (Math.abs(eu) < .07 && Math.abs(ev) < .03 * (1 - (eu / .07) ** 2) + .012) {
      const E = T.eye;
      if (E === "closed") return ["-", "eye ink"];
      if (E === "void") return ["O", ""];
      const blink = Math.floor(t * 1.3 + T.id) % 11 === 0;
      const cls = E === "odd" ? (u < 0 ? "pom" : "cob") : E === "amber" ? "am" : E;
      return [blink ? "-" : (Math.abs(eu) < .018 ? "|" : "o"), "eye " + cls];
    }
    if (au < .03 && Math.abs(v - .425) < .02) return ["v", "s"];
    if (T.grin && Math.abs(v - .47 + (au * au) * .6) < .018 && au < .2) return ["w", "fl"];
    if (!T.grin && au < .06 && Math.abs(v - .465) < .018) return ["w", T.coat === "ghost" ? "" : "s"];
    if (dh < .62) return hash(x, y, T.seed) > .82 ? [".", ""] : null;
  }
  // whiskers
  if (au > .11 && au < .56 && dh >= .62) {
    for (const k of [0, .12]) { const tv = .43 + (au - .11) * k + .01; if (Math.abs(v - tv) < .019) return [k ? (u < 0 ? "/" : "\\") : "-", "w"]; }
  }

  // ---- tail
  const tc = .43 + .08 * Math.sin((v - .5) * 10 + t * 1.2);
  let inTail = false;
  if ((T.tail === "curl" || T.tail === "forked") && v > .5 && v < .97 && Math.abs(u - tc) < .055) inTail = true;
  if (T.tail === "forked" && v > .5 && v < .97 && Math.abs(u + tc) < .055) inTail = true;
  if (T.tail === "up" && v > .26 && v < .9 && Math.abs(u - (.44 + .04 * Math.sin(v * 9 + t))) < .05) inTail = true;
  if (T.tail === "wrapped" && ((v > .9 && v < .99 && u > -.42 && u < .44 && Math.abs(v - (.945 + .025 * Math.sin(u * 6 + t))) < .028) || (u > .36 && u < .46 && v > .78 && v < .95))) inTail = true;

  // ---- body density
  let d = 0;
  if (inEar) d = inInner ? .2 : .85;
  if (dh < 1) d = Math.max(d, .5 + dh * .4);
  const bu = u / .38, bv = (v - .79) / .26, db = bu * bu + bv * bv;
  if (v > .52 && db < 1) d = Math.max(d, .45 + .4 * (1 - db));
  if (v > .5 && v < .6 && au < .2) d = Math.max(d, .55);
  if (inTail) d = Math.max(d, .75);
  if (T.crown === "collar" && d > 0 && v > .515 && v < .55 && au < .22) return au < .03 ? ["o", "gilt"] : ["=", "pom"];

  if (d <= .05) return hash(x, y + Math.floor(t * 3), T.seed) > .978 ? [".", ""] : null;

  // ---- coat
  let cls = "s";
  if (T.coat === "tabby" && !inTail) { const stripe = Math.sin(v * 44 + au * 9) > .45; d = stripe ? Math.min(.97, d + .25) : d - .14; }
  if (T.coat === "tabby" && inTail && Math.sin(v * 50) > .3) d = .97;
  if (T.coat === "tuxedo") { const chest = (u / .15) ** 2 + ((v - .68) / .17) ** 2 < 1, paws = v > .92 && au < .3 && au > .08; if (chest || paws) { cls = "fl"; d = .35; } }
  if (T.coat === "calico") { const n = hash(Math.floor((x + 40) / 5), Math.floor(y / 3), T.seed); cls = n > .62 ? "am" : n < .22 ? "fl" : "s"; }
  if (T.coat === "ghost") { d *= .5; cls = ""; }
  if (T.coat === "void") { d = Math.max(d, .78); cls = "vd"; }

  // ---- phase: decoherence dissolves from the bottom
  if (T.phase === "decohering" && v > .5 && hash(x, y, Math.floor(t * 5) + T.seed) < (v - .5) * 1.9) return hash(x, y, 2) > .5 ? [".", "gh"] : null;
  if (v > .82 && hash(x, y, Math.floor(t * 6) + T.seed) < (v - .82) * 2.5) d *= .3;
  d += (hash(x, y, Math.floor(t * 4) + T.seed) - .5) * .1;
  if (d <= .05) return null;
  return [ch(d), cls];
}

// ---- growth: a raised cat starts as a kitten and fills out. T.age is 0 (kitten), .5 (young) or 1 (grown, the default).
// The adult cat is drawn through a lens with kitten proportions: v is remapped so ears are short, the head tall and
// the body short; u is widened in the head and narrowed in the body. Kittens are also physically smaller, and their
// crown only comes in once they're grown, so every trait carries over at every age.
const KIT_V = [0, .2, .31, .76, 1], ADULT_V = [0, .05, .19, .55, 1];
const lerp = (a, b, k) => a + (b - a) * k;
function growCell(u, v, T, t, x, y, g) {
  const K = KIT_V.map((k, i) => lerp(k, ADULT_V[i], g));
  let i = 0; while (i < K.length - 2 && v > K[i + 1]) i++;
  const f = (v - K[i]) / Math.max(1e-6, K[i + 1] - K[i]), va = ADULT_V[i] + f * (ADULT_V[i + 1] - ADULT_V[i]);
  const mix = Math.min(1, Math.max(0, (va - .5) / .1)), ua = u / lerp(lerp(1.28, 1, g), lerp(.74, 1, g), mix);
  const c = catCell(ua, va, g < .72 ? { ...T, crown: "none" } : T, t, x, y);
  if (c && c[1] === "w" && Math.abs(ua) > lerp(.34, .56, g)) return null; // a kitten's whiskers are short
  return c;
}
/** Stage name for an age. */
export const stageName = (age) => (age == null || age >= 1 ? "grown" : age >= .5 ? "young" : "kitten");

/** Grid of cells for a portrait `rows` tall. Superposed cats get a faint second self; glitched cats shear and leak qubits. */
export function catGrid(T, rows, t) {
  const g = T.boxed || T.age == null ? 1 : Math.max(0, Math.min(1, T.age));
  if (g < 1) {
    // smaller cat on the same canvas: draw it shorter and pad it so it sits on the same floor
    const inner = catGridAt(T, Math.max(6, Math.round(rows * lerp(.6, 1, g))), t, g);
    const W = Math.round(1.02 * rows / A), w = inner[0].length, pad = Math.floor((W - w) / 2);
    const out = Array.from({ length: rows - inner.length }, () => Array(W).fill(null));
    for (const r of inner) out.push([...Array(pad).fill(null), ...r, ...Array(W - pad - w).fill(null)]);
    return out;
  }
  return catGridAt(T, rows, t, 1);
}
function catGridAt(T, rows, t, g) {
  const cell = g < 1 ? (u, v, TT, tt, x, y) => growCell(u, v, TT, tt, x, y, g) : catCell;
  const cols = Math.round(1.02 * rows / A), out = [];
  const off = .1 + .03 * Math.sin(t * 2.1);
  for (let y = 0; y < rows; y++) {
    const line = [];
    let shift = 0;
    if (T.phase === "glitch" && hash(y, Math.floor(t * 4), T.seed) > .86) shift = hash(y, Math.floor(t * 4), 7) > .5 ? 2 : -2;
    for (let x = 0; x < cols; x++) {
      const xs = x + shift;
      const u = (xs - cols / 2 + .5) * A / (rows * .5), v = (y + .5) / rows;
      let c = cell(u, v, T, t, xs, y);
      if (!c && T.phase === "superposed" && !T.boxed) { const gh = cell(u - off, v, { ...T, crown: "none", phase: "solid" }, t, xs, y); if (gh && gh[1] !== "" ) c = [hash(x, y, 1) > .5 ? ":" : ".", "gh"]; }
      if (c && T.phase === "glitch" && shift && hash(x, y, Math.floor(t * 4)) > .7) c = [hash(x, y, 3) > .5 ? "1" : "0", "cob"];
      line.push(c);
    }
    out.push(line);
  }
  return out;
}

export const gridHTML = (g) => g.map((l) => l.map((c) => c ? (c[1] ? `<span class="${c[1]}">${c[0]}</span>` : c[0]) : " ").join("")).join("\n");

const SVG_COLORS = { s: "#ebe6d6", "": "#8e8c99", pom: "#ff4d5e", cob: "#7f8aff", fl: "#ffffff", ink: "#ffffff", gilt: "#e8c46a", hot: "#ffffff", am: "#e8a25a", vd: "#55566e", gh: "#5a63c8", w: "#8e8c99" };
const xmlEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** SVG for marketplaces and metadata. With frames > 1 it loops on its own (CSS inside the SVG, no script):
 *  12 frames at 0.25s make one 3s cycle, the period of the superposed drift, so the loop has no seam. */
export function catSVG(T, rows = 34, { frames = 1, step = 0.25 } = {}) {
  const fs = 12, lh = fs * 1.05, cw = fs * .6, pad = 24;
  const frame = (t) => catGrid(T, rows, t).map((l, y) => {
    let spans = "", run = "", runCls = null;
    const flush = () => { if (run.trim()) spans += `<tspan fill="${SVG_COLORS[runCls] ?? SVG_COLORS[""]}">${xmlEsc(run)}</tspan>`; else if (run) spans += run; run = ""; };
    for (const c of l) {
      const chr = c ? c[0] : " ", cls = c ? (c[1] || "").replace("eye ", "") : "";
      if (chr !== " " && cls !== runCls) { flush(); runCls = cls; }
      run += chr;
    }
    flush();
    return `<text x="${pad}" y="${(pad + (y + 1) * lh).toFixed(1)}" xml:space="preserve">${spans.replace(/ +$/, "")}</text>`;
  }).join("");
  const cols = catGrid(T, rows, 0)[0].length;
  const W = Math.ceil(cols * cw + pad * 2), H = Math.ceil(rows * lh + pad * 2);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#07080d"/>`;
  const font = `font-family="ui-monospace,Menlo,Consolas,monospace" font-size="${fs}"`;
  if (frames <= 1) return `${head}<g ${font}>${frame(0)}</g></svg>`;
  const dur = (frames * step).toFixed(2), slot = (100 / frames).toFixed(3);
  const css = `<style>.f{visibility:hidden;animation:q ${dur}s steps(1,end) infinite}@keyframes q{0%{visibility:visible}${slot}%,100%{visibility:hidden}}` +
    Array.from({ length: frames }, (_, i) => `.f${i}{animation-delay:${(i * step - frames * step).toFixed(2)}s}`).join("") +
    `@media (prefers-reduced-motion:reduce){.f{animation:none}.f0{visibility:visible}}</style>`;
  const gs = Array.from({ length: frames }, (_, i) => `<g class="f f${i}">${frame(i * step)}</g>`).join("");
  return `${head}${css}<g ${font}>${gs}</g></svg>`;
}

// Back-compat names used around the app
export const soulCell = catCell, soulGrid = catGrid, soulSVG = catSVG;
