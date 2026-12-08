// The Den's dock: every feature of your cat as a tile you can see from the start, each with a small
// animated ASCII icon and a live status line. Picking one sweeps an ASCII wave out from the tile across
// the stage, and the page underneath changes as the wave passes.

const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const RAMP = " .:-=+*#%@";

const BARS = "▁▁▂▃▄▅▆▇█";
const wave = (w, f) => {
  // a small scrolling price line, three rows tall
  const rows = [[], [], []];
  for (let x = 0; x < w; x++) {
    const v = Math.sin((x + f) * .9) * .6 + Math.sin((x + f) * .37) * .5 + (x + f) * 0;
    const r = v > .45 ? 0 : v > -.35 ? 1 : 2;
    for (let k = 0; k < 3; k++) rows[k].push(k === r ? (r === 0 ? "^" : r === 1 ? "~" : "_") : " ");
  }
  return rows.map((r) => r.join(""));
};

/** The tiles. Icons are functions of a frame counter. */
export const PAGES = [
  { id: "cat", label: "Cat", key: "1", icon: (f) => [" /\\_/\\ ", f % 9 === 8 ? "( -.- )" : "( o.o )", " > ^ < "] },
  { id: "notes", label: "Notes", key: "2", icon: (f) => ["┌─────┐", "│" + "≡".repeat(f % 5).padEnd(5, " ") + "│", "└─────┘"] },
  { id: "code", label: "Code", key: "3", icon: (f) => ["┌─────┐", "│</>" + (f % 2 ? "▌" : " ") + " │", "└─────┘"] },
  { id: "research", label: "Research", key: "4", icon: (f) => ["  .--. ", [" ( o  )", " (  o )", " ( o  )", " (o   )"][f % 4], "  '--'\\"] },
  { id: "trading", label: "Trading", key: "5", icon: (f) => ["┌─────┐", "│" + Array.from({ length: 5 }, (_, i) => BARS[Math.round(3 + 2.6 * Math.sin((i + f) * .8) + 1.2 * Math.sin((i + f) * 1.9))] || "▄").join("") + "│", "└─────┘"] },
  { id: "grow", label: "Grow", key: "6", icon: (f) => [["   .   ", "  \\|/  ", "  \\*/  "][Math.min(2, (f >> 1) % 4)], "   |   ", "  ‾‾‾  "] },
  { id: "lock", label: "Lock", key: "7", icon: (f) => ["  .-.  ", f % 2 ? " [#+#] " : " [+#+] ", f % 2 ? " [+#+] " : " [#+#] "] }
];

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `
.dock{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border-bottom:1px solid var(--line)}
.dock button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px 10px;border-right:1px solid var(--line);position:relative;min-width:0;text-align:center;transition:background .15s}
.dock button:last-child{border-right:0}
.dock button:hover{background:#ffffff07}
.dock button:focus-visible{outline:2px solid var(--cobh);outline-offset:-2px}
.dock button[aria-selected=true]{background:#ffffff0b}
.dock button[aria-selected=true]::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:2px;background:var(--pom)}
.dock pre{margin:0;font-size:11px;line-height:1.1;color:var(--mute);transition:color .15s}
.dock button:hover pre,.dock button[aria-selected=true] pre{color:var(--ink)}
.dock b{font-weight:500;font-size:13px;color:var(--ink)}
.dock small{font-size:11.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.dock kbd{position:absolute;top:5px;right:7px;font:inherit;font-size:10px;color:#8e8c9966}
.dock button.attn small{color:var(--pom)}
.dock button.attn::before{content:"";position:absolute;top:7px;left:8px;width:6px;height:6px;background:var(--pom);animation:dockpulse 1.4s ease-in-out infinite}
@keyframes dockpulse{50%{opacity:.25}}
.stage{position:relative;min-height:460px}
.stage .page{display:none}.stage .page.on{display:block}
.stage .page.fade{transition:opacity .2s}
.stage .wipe{position:absolute;inset:0;margin:0;font-size:12px;line-height:1.05;color:#ebe6d6bb;pointer-events:none;overflow:hidden;white-space:pre;z-index:5;display:none}
.stage .wipe.on{display:block}
.stage .toast{position:absolute;top:10px;right:14px;z-index:6;border:1px solid var(--cobh);background:var(--bg2);color:#c6c9ff;padding:4px 10px;font-size:12.5px;pointer-events:none;animation:dentoast 2.4s ease forwards}
@keyframes dentoast{0%{opacity:0;transform:translateY(-6px)}12%,80%{opacity:1;transform:none}100%{opacity:0}}
@media(max-width:760px){.dock{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(92px,1fr);overflow-x:auto}.dock kbd{display:none}}`;
  document.head.appendChild(s);
}

/**
 * Wire the dock and stage. `pages` maps page ids to the element shown for them (several ids can share one).
 * onShow(id) runs when a page is shown. Returns { go, status, attention, page }.
 */
export function createDen({ dock, stage, pages, onShow }) {
  style();
  const D = { page: "cat", f: 0, busy: false };
  dock.setAttribute("role", "tablist"); dock.setAttribute("aria-label", "Your cat's features");
  dock.innerHTML = PAGES.map((p) => `<button type="button" role="tab" data-page="${p.id}" aria-selected="${p.id === D.page}" title="${p.label} (${p.key})">
    <kbd>${p.key}</kbd><pre aria-hidden="true" data-icon="${p.id}"></pre><b>${p.label}</b><small data-status="${p.id}">·</small></button>`).join("");
  const wipe = document.createElement("pre"); wipe.className = "wipe"; wipe.setAttribute("aria-hidden", "true"); stage.appendChild(wipe);

  const show = (id) => {
    const el = pages[id];
    for (const p of new Set(Object.values(pages))) p.classList.toggle("on", p === el);
    for (const b of dock.querySelectorAll("[data-page]")) b.setAttribute("aria-selected", String(b.dataset.page === id));
    D.page = id; onShow?.(id);
  };

  /** Sweep a wave of ASCII out from (ox, oy) in stage cells; swap the page at the halfway mark. */
  function sweep(ox, swap) {
    const probe = document.createElement("span"); probe.textContent = "M".repeat(20); wipe.appendChild(probe); wipe.classList.add("on");
    const cw = probe.getBoundingClientRect().width / 20 || 7.2, lh = parseFloat(getComputedStyle(wipe).lineHeight) || 12.6; probe.remove();
    const W = stage.clientWidth, H = Math.min(stage.clientHeight, innerHeight);
    const cols = Math.ceil(W / cw), rows = Math.ceil(H / lh), cx = Math.round(ox / cw), maxD = Math.hypot(Math.max(cx, cols - cx), rows * 1.9);
    const noise = new Float32Array(cols * rows).map(() => Math.random());
    const old = pages[D.page]; let swapped = false;
    const T0 = performance.now(), DUR = 700;
    return new Promise((done) => {
      const tick = (now) => {
        const p = Math.min(1, (now - T0) / DUR);
        if (!swapped && p >= .5) { swapped = true; swap(); }
        const a = Math.min(1, p / .5), b = Math.max(0, (p - .5) / .5);
        (swapped ? pages[D.page] : old).style.opacity = swapped ? String(b) : String(1 - a);
        let out = "";
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const e = Math.hypot(x - cx, y * 1.9) / maxD + (noise[y * cols + x] - .5) * .12;
            const k = swapped ? e - b : a - e;      // how deep inside the wave this cell is
            const n = noise[y * cols + x];
            out += k <= 0 ? " " : k > .3 ? (n > .62 ? " " : n > .34 ? "." : n > .14 ? ":" : "+") : RAMP[Math.max(2, Math.min(9, Math.round(9 - k * 26 + (n - .5) * 2)))];
          }
          out += "\n";
        }
        wipe.textContent = out;
        if (p < 1) requestAnimationFrame(tick);
        else { wipe.classList.remove("on"); wipe.textContent = ""; for (const el of Object.values(pages)) el.style.opacity = ""; done(); }
      };
      requestAnimationFrame(tick);
    });
  }

  async function go(id, from) {
    if (!pages[id] || id === D.page || D.busy) { if (pages[id] && id === D.page) onShow?.(id); return; }
    if (RM || !stage.offsetParent) { show(id); return; }
    D.busy = true;
    const tile = from || dock.querySelector(`[data-page="${id}"]`);
    const r = tile.getBoundingClientRect(), s = stage.getBoundingClientRect();
    try { await sweep(r.left + r.width / 2 - s.left, () => show(id)); } finally { D.busy = false; }
  }

  dock.addEventListener("click", (e) => { const b = e.target.closest("[data-page]"); if (b) go(b.dataset.page, b); });
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || document.querySelector("dialog[open]")) return;
    const p = PAGES.find((x) => x.key === e.key); if (p) { e.preventDefault(); go(p.id); }
  });

  const draw = () => { for (const p of PAGES) { const el = dock.querySelector(`[data-icon="${p.id}"]`); if (el) el.textContent = p.icon(D.f).join("\n"); } D.f++; };
  draw(); if (!RM) setInterval(draw, 420);
  show(D.page);

  return {
    go,
    get page() { return D.page; },
    status(id, text) { const el = dock.querySelector(`[data-status="${id}"]`); if (el) el.textContent = text; },
    toast(text) { stage.querySelector(".toast")?.remove(); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text; stage.appendChild(t); setTimeout(() => t.remove(), 2600); },
    attention(id, on) { dock.querySelector(`[data-page="${id}"]`)?.classList.toggle("attn", !!on); }
  };
}
