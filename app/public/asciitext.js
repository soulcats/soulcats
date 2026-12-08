// ASCII headlines: every display-serif heading and number (h1-h3, big stats) is redrawn as a field of the same characters the cats are made of,
// condensing out of scattered noise when it scrolls into view. The real text stays in the heading
// (visually hidden) for screen readers, search and copy-paste; the drawing is aria-hidden.
//
// How: lay the heading's text out in its own serif font on a canvas, cover it with a grid of
// monospace cells, and pick each cell's character by how much ink falls inside it.

const RAMP = " .:-=+*#%@";
// The ASCII is sampled from a heavy display serif: thick strokes fill whole cells, so letters stay legible.
const SOURCE = '"Playfair Display", "Instrument Serif", Georgia, serif';
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const NOISE = ".:+*";
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const esc = (c) => (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c);

/** Split a heading into styled runs: plain text, <i> text (italic, second colour), and .mute text
 *  (second colour), each with its size relative to the heading (e.g. a small "HYPE" unit after a number). */
function runsOf(label, base) {
  const runs = [], lfs = parseFloat(getComputedStyle(label).fontSize) || base;
  const walk = (node, italic, dim) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const fs = n.parentElement === label ? lfs : parseFloat(getComputedStyle(n.parentElement).fontSize) || lfs;
        if (n.textContent) runs.push({ text: n.textContent.replace(/\s+/g, " "), italic, dim, scale: fs / lfs });
      } else if (n.nodeType === 1 && !n.classList.contains("ax-art")) walk(n, italic || n.tagName === "I" || n.tagName === "EM", dim || n.classList.contains("mute"));
    }
  };
  walk(label, false, false);
  return runs;
}

const fontOf = (wd, px, family) => `${wd.italic ? "italic " : ""}900 ${px * wd.scale}px ${family}`;

/** Word-wrap the runs into lines that fit maxW. Returns [[{text, italic, dim, scale, x, w}]]. */
function layout(ctx, runs, size, maxW) {
  const words = [];
  for (const r of runs) for (const part of r.text.split(/(\s+)/)) if (part) words.push({ ...r, text: part });
  const lines = [[]]; let x = 0;
  for (const wd of words) {
    ctx.font = fontOf(wd, size, SOURCE);
    const isSpace = /^\s+$/.test(wd.text), ww = ctx.measureText(wd.text).width;
    if (!isSpace && x + ww > maxW && lines[lines.length - 1].length) { lines.push([]); x = 0; }
    if (isSpace && x === 0) continue;
    lines[lines.length - 1].push({ ...wd, x, w: ww }); x += ww;
  }
  return lines.map((l) => { while (l.length && /^\s+$/.test(l[l.length - 1].text)) l.pop(); return l; });
}

function render(h, state) {
  const cs = getComputedStyle(h), size = parseFloat(cs.fontSize);
  const center = cs.textAlign === "center", right = cs.textAlign === "right" || cs.textAlign === "end";
  if (!size) return;
  const c = state.canvas || (state.canvas = document.createElement("canvas"));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const runs = runsOf(state.label, size);
  // Give the drawing the text's natural width first, so headings inside shrink-to-fit boxes (flex rows,
  // dialogs, stat columns) size to their words; max-width:100% still lets a narrow column wrap them.
  let natural = 0;
  for (const r of runs) { ctx.font = fontOf(r, size, SOURCE); natural += ctx.measureText(r.text).width; }
  state.art.style.width = Math.ceil(natural + size * 0.12) + "px";
  const maxW = h.clientWidth;
  if (!maxW) return;
  // cell size: enough rows per line that the letterforms read clearly (~15 for the hero, ~11 for section titles, ~9 for small titles)
  const cellH = size > 70 ? size / 15 : size > 40 ? size / 12.5 : Math.max(2.9, size / 9.5), cellW = cellH * 0.6 / 1.08;
  const lineH = size * 1.02;
  const lines = layout(ctx, runs, size, maxW);
  const W = Math.ceil(maxW), H = Math.ceil(lines.length * lineH + size * 0.25);
  state.art.style.width = W + "px";
  c.width = W; c.height = H;
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  lines.forEach((l, li) => {
    const lw = l.length ? l[l.length - 1].x + l[l.length - 1].w : 0, off = center ? (W - lw) / 2 : right ? Math.max(0, W - lw - size * 0.06) : 0;
    for (const wd of l) {
      ctx.font = fontOf(wd, size, SOURCE);
      ctx.fillStyle = ctx.strokeStyle = wd.italic || wd.dim ? "#00ff00" : "#ff0000"; // channel = which colour the cell takes
      ctx.lineWidth = size * 0.012; ctx.lineJoin = "round";
      ctx.fillText(wd.text, off + wd.x, li * lineH + size * 0.86);
      ctx.strokeText(wd.text, off + wd.x, li * lineH + size * 0.86);
    }
  });
  const img = ctx.getImageData(0, 0, W, H).data;
  const gain = size > 40 ? 1.2 : 1.6; // small titles: lean on the denser characters so thin strokes still read
  const cols = Math.floor(W / cellW), rows = Math.ceil(H / cellH);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let q = 0; q < cols; q++) {
      const x0 = Math.floor(q * cellW), x1 = Math.max(x0 + 1, Math.floor((q + 1) * cellW));
      const y0 = Math.floor(r * cellH), y1 = Math.min(H, Math.max(y0 + 1, Math.floor((r + 1) * cellH)));
      let a = 0, red = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; a += img[i + 3]; red += img[i] * img[i + 3]; n++; }
      const cov = n ? Math.min(1, (a / n / 255) * gain) : 0;
      row.push({ cov, it: a ? red / a < 128 : false });
    }
    cells.push(row);
  }
  state.cells = cells; state.cols = cols; state.rows = rows;
  state.art.style.fontSize = (cellH / 1.08) + "px";
  state.art.style.lineHeight = cellH + "px";
  state.art.style.height = rows * cellH + "px";
}

function frame(state, now) {
  const { cells, rows, cols } = state;
  if (!cells) return;
  const t = state.start == null ? 0 : RM ? 1 : Math.min(1, (now - state.start) / 1400);
  const tick = Math.floor(now / 140);
  if (t >= 1 && state.done && state.lastTick === tick) return; // settled: redraw only on the 140ms shimmer tick
  state.lastTick = tick;
  let out = "";
  for (let r = 0; r < rows; r++) {
    let line = "", cls = null, run = "";
    const flush = () => { if (run) line += cls ? `<span class="${cls}">${run}</span>` : run; run = ""; };
    for (let q = 0; q < cols; q++) {
      const { cov, it } = cells[r][q], hsh = hash(q, r);
      let ch = " ", k = null;
      if (cov > 0.1) {
        const settled = hsh < t * 1.15;
        if (settled) {
          // a little life: edges shimmer between neighbouring ramp steps
          const jitter = cov < 0.85 && hash(q * 7 + tick, r) < 0.06 ? 1 : 0;
          ch = RAMP[Math.min(RAMP.length - 1, Math.max(1, Math.round(Math.sqrt(cov) * (RAMP.length - 1)) - jitter))];
          k = it ? "ax-i" : "ax-r";
        } else if (hash(q + tick, r * 3) < 0.25 * (1 - t)) { ch = NOISE[(q + r + tick) % NOISE.length]; k = "ax-n"; }
      } else if (t < 1 && hash(q * 3 + tick, r) < 0.012 * (1 - t)) { ch = "."; k = "ax-n"; }
      if (k !== cls) { flush(); cls = k; }
      run += esc(ch);
    }
    flush();
    out += line + "\n";
  }
  if (out !== state.last) { state.art.innerHTML = out; state.last = out; }
  state.done = t >= 1;
}

// The display-serif text that becomes ASCII: headings, plus the big serif numbers.
export const ASCII_SELECTOR = "h1, h2, h3, .big, .ld-strip b, .ld-k";

const states = new Map();
let io, ro, mo, loopOn = false, fontsReady = null, sel = ASCII_SELECTOR;

function wrap(h, st) {
  // move whatever the page put in the heading into the hidden label, then (re)attach the drawing
  const label = st.label;
  // the page replaced the heading's contents (el.textContent = …), which took our label out: start it fresh
  if (label.parentNode !== h) label.textContent = "";
  for (const n of [...h.childNodes]) if (n !== label && n !== st.art) label.appendChild(n);
  if (label.parentNode !== h) h.appendChild(label);
  if (st.art.parentNode !== h) h.appendChild(st.art);
}

function attach(h) {
  if (states.has(h) || h.hasAttribute("data-noascii") || h.closest("[data-noascii], .ax-art, pre, input, textarea, [contenteditable]")) return;
  if (h.parentElement?.closest(".ax")) return; // already inside a drawn heading
  const art = document.createElement("pre");
  art.className = "ax-art"; art.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "ax-sr";
  // italic colour comes from CSS (--ax-i); reading getComputedStyle here raced the stylesheet in Safari and gave black
  const st = { art, label, start: null, last: "", visible: false, text: "" };
  wrap(h, st);
  h.classList.add("ax");
  states.set(h, st);
  // replay the condense-from-noise, e.g. when a caption that was hidden is shown
  h.axReplay = () => { st.start = performance.now(); st.done = false; st.last = ""; };
  io.observe(h); ro.observe(h.parentElement || h);
  if (fontsReady) fontsReady.then(() => redrawOne(h, st));
}

function redrawOne(h, s) { render(h, s); s.text = s.label.textContent; s.last = ""; frame(s, performance.now()); }

// The page changed a drawn heading's text (a stat ticking up, a cat's name, a dialog title): redraw it.
function changed(h) {
  const s = states.get(h);
  if (!s || !h.isConnected) return;
  wrap(h, s);
  if (s.label.textContent === s.text) return;
  redrawOne(h, s);
  if (s.text.trim() && s.visible) { s.start = performance.now(); s.done = false; }
}

function scan(root) {
  if (root.nodeType !== 1) return;
  if (root.matches(sel)) attach(root);
  for (const h of root.querySelectorAll(sel)) if (h.textContent.trim() || h.id) attach(h);
}

/** Draw every matching heading on the page as ASCII, now and as the page adds or edits them. */
export function asciiHeadings(selector = ASCII_SELECTOR) {
  if (io) { scan(document.body); return; }
  sel = selector;
  io = new IntersectionObserver((es) => {
    for (const e of es) { const s = states.get(e.target); if (!s) continue; s.visible = e.isIntersecting; if (e.isIntersecting && s.start == null) s.start = performance.now(); }
  }, { threshold: 0.2 });
  let rz;
  ro = new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { for (const [h, s] of states) if (h.isConnected) redrawOne(h, s); }, 120); });
  for (const h of document.querySelectorAll(sel)) if (h.textContent.trim() || h.id) attach(h);
  // watch for headings the page builds later (playground, dialogs, rule cards) and for text edits to drawn ones
  const dirty = new Set(); let queued = false;
  mo = new MutationObserver((recs) => {
    for (const r of recs) {
      const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!t || t.closest(".ax-art")) continue; // our own frames
      const ax = t.closest(".ax");
      if (ax) { dirty.add(ax); continue; }
      if (t.closest("pre")) continue; // cat drawings repaint every frame; nothing to find there
      for (const n of r.addedNodes) if (n.nodeType === 1) dirty.add(n);
    }
    if (!queued && dirty.size) {
      queued = true;
      queueMicrotask(() => {
        queued = false;
        const list = [...dirty]; dirty.clear();
        for (const n of list) { if (states.has(n)) changed(n); else if (n.isConnected) scan(n); }
        for (const [h] of states) if (!h.isConnected) { states.delete(h); io.unobserve(h); }
      });
    }
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  const go = () => {
    for (const [h, s] of states) redrawOne(h, s);
    if (loopOn) return; loopOn = true;
    const loop = (now) => { for (const s of states.values()) if (s.visible && (!s.done || !RM)) frame(s, now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  };
  // canvas text doesn't trigger web-font loading, so ask for both faces explicitly before the first draw
  const fonts = document.fonts ? Promise.all([document.fonts.load(`900 48px ${SOURCE}`), document.fonts.load(`italic 900 48px ${SOURCE}`)]).catch(() => {}) : Promise.resolve();
  fontsReady = fonts.then(() => document.fonts?.ready).catch(() => {});
  fontsReady.then(go, go);
}
