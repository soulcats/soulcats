// Share your cats on X, GIF and all. The GIF is drawn and encoded right here in the browser: just the cats, no text.
// On phones the system share sheet hands the GIF straight to the X app; on desktop X's post links
// can't carry media, so the GIF downloads and the post opens ready for you to drop it in.
import { catGrid, LABELS } from "/render.js";
import { encodeGIF, quantize } from "/gif.js";

const BG = [7, 8, 13];
const COLORS = { "": "#8e8c99", s: "#ebe6d6", pom: "#ff4d5e", cob: "#7f8aff", fl: "#ffffff", ink: "#ffffff", hot: "#ffffff", gilt: "#e8c46a", am: "#e8a25a", vd: "#6a6b88", gh: "#5a63c8", w: "#8e8c99", dim: "#4a4b52", lbl: "#8e8c99", name: "#ebe6d6" };
const FONT = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const LOOP = (2 * Math.PI) / 1.2; // the tail's sway: one full cycle, so the GIF loops without a seam
const FRAMES = 48;
const pad4 = (id) => String(id).padStart(4, "0");
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Every colour the art uses, plus its anti-aliased blends into the background. */
function buildPalette() {
  const pal = [BG];
  for (const h of new Set(Object.values(COLORS))) {
    const c = hex(h);
    for (const a of [1, .82, .64, .48, .34, .22, .12]) pal.push(c.map((v, i) => Math.round(BG[i] + (v - BG[i]) * a)));
  }
  return pal.slice(0, 256);
}
const clsColor = (cls) => {
  if (!cls) return COLORS[""];
  for (const k of cls.split(" ")) if (k !== "eye" && COLORS[k]) return COLORS[k];
  return /eye/.test(cls) ? COLORS.s : COLORS[""];
};

/** Lay cats out in a grid that suits X (one cat square, two side by side, more in rows of three). */
function layout(n) {
  if (n === 1) return { cols: 1, rows: 1, W: 480, H: 480 };
  if (n === 2) return { cols: 2, rows: 1, W: 720, H: 405 };
  const cols = n === 4 ? 2 : 3, rows = Math.ceil(n / cols);
  return { cols, rows, W: cols === 2 ? 640 : 720, H: Math.round((cols === 2 ? 640 : 720) / cols * 1.05 * rows) };
}

/** Draw the cats into GIF frames and encode. Calls onProgress(0..1). Returns a Blob. */
export async function catsGIF(cats, onProgress = () => {}) {
  cats = cats.slice(0, 9);
  try { await document.fonts.load(`700 12px "JetBrains Mono"`); } catch {}
  const L = layout(cats.length), cw = L.W / L.cols, ch = L.H / L.rows;
  const rows = 30, cols = catGrid(cats[0], rows, 0)[0].length;
  const fs = Math.min((cw - 16) / (cols * .6), (ch - 16) / (rows * 1.05));
  const canvas = document.createElement("canvas"); canvas.width = L.W; canvas.height = L.H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const pal = buildPalette(), cache = new Map(), frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const t = (f / FRAMES) * LOOP;
    ctx.fillStyle = `rgb(${BG.join(",")})`; ctx.fillRect(0, 0, L.W, L.H);
    ctx.textBaseline = "top";
    cats.forEach((T, i) => {
      const cx = (i % L.cols) * cw, cy = Math.floor(i / L.cols) * ch;
      const g = catGrid(T, rows, t + T.id * .7), gw = g[0].length * fs * .6, gh = rows * fs * 1.05;
      const x0 = cx + (cw - gw) / 2, y0 = cy + (ch - gh) / 2;
      ctx.font = `700 ${fs}px ${FONT}`;
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
        const c = g[y][x]; if (!c || c[0] === " ") continue;
        ctx.fillStyle = clsColor(c[1]); ctx.fillText(c[0], x0 + x * fs * .6, y0 + y * fs * 1.05);
      }
    });
    frames.push(quantize(ctx.getImageData(0, 0, L.W, L.H).data, pal, cache));
    onProgress((f + 1) / (FRAMES + 2));
    if (f % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  const bytes = encodeGIF(L.W, L.H, pal, frames, Math.round(LOOP / FRAMES * 100));
  onProgress(1);
  return new Blob([bytes], { type: "image/gif" });
}

/** What the post says, before you edit it. */
export function postText(cats, { fresh = false, site = location.origin } = {}) {
  const host = site.replace(/^https?:\/\//, "");
  if (cats.length === 1) {
    const T = cats[0];
    if (!T.revealed) return `my Soul Cat is still in the box ฅ^•ﻌ•^ฅ\n\n#${pad4(T.id)} on Elysium\n\n${host}/cat/${T.id}`;
    const eye = LABELS.eye[T.eye] || T.eye;
    const bits = [T.tier === "one of one" ? "one of one ✦" : T.tier, `${LABELS.coat[T.coat] || T.coat} coat`, /-eyed$/.test(eye) ? eye : `${eye} eyes`, T.crown && T.crown !== "none" ? LABELS.crown[T.crown] : null].filter(Boolean);
    const stage = T.growth?.path === "born" && T.growth.stage !== "grown" ? `\nraising it from birth (${T.growth.stage} for now) ♡` : "";
    return `${fresh ? "just opened a Soul Cat" : "meet my Soul Cat"} ฅ^•ﻌ•^ฅ\n\n#${pad4(T.id)} ${T.name} · ${bits.join(" · ")}${stage}\n\nan AI agent on Elysium that talks, remembers and grows up\n${host}/cat/${T.id}`;
  }
  const names = cats.slice(0, 6).map((T) => (T.revealed ? T.name : `#${pad4(T.id)}`)).join(", ") + (cats.length > 6 ? ` +${cats.length - 6}` : "");
  return `${fresh ? "just opened" : "my"} Soul Cats ฅ^•ﻌ•^ฅ\n\n${names}\n\n${cats.length} AI agent cats on Elysium, all mine\n${host}`;
}

const intent = (text) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
const download = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const canShareFiles = () => { try { return matchMedia("(pointer: coarse)").matches && !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], "x.gif", { type: "image/gif" })] }); } catch { return false; } };

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `.shdlg{background:var(--bg2,#0d0e15);color:var(--ink,#ebe6d6);border:1px solid var(--line2,#ebe6d644);padding:20px;max-width:620px;width:calc(100% - 28px)}
.shdlg::backdrop{background:#000c}
.shdlg h3{font-family:"Instrument Serif",serif;font-weight:400;font-size:30px;margin:2px 0 12px}
.shdlg .shimg{display:grid;place-items:center;background:#07080d;border:1px solid var(--line,#ebe6d61f);min-height:200px;margin-bottom:12px}
.shdlg .shimg img{max-width:100%;max-height:52vh;display:block}
.shdlg .shbar{height:4px;width:60%;border:1px solid var(--line2,#ebe6d644);position:relative}.shdlg .shbar i{position:absolute;inset:0 auto 0 0;background:var(--ink,#ebe6d6)}
.shdlg textarea{width:100%;box-sizing:border-box;min-height:120px;background:transparent;border:1px solid var(--line2,#ebe6d644);color:inherit;font:inherit;font-size:14px;line-height:1.45;padding:10px;resize:vertical}
.shdlg .shcount{font-size:12px;color:var(--mute,#8e8c99);text-align:right;margin:4px 0 12px}
.shdlg .shcount.over{color:#ff7a7a}
.shdlg .row{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.shdlg .shmsg{font-size:13px;color:var(--mute,#8e8c99);min-height:1.2em;margin:10px 0 0}
.shdlg .shmsg.ok{color:#8f97ff}`;
  document.head.appendChild(s);
}

/** Open the share sheet for one or more cats. */
export async function shareCats(cats, opts = {}) {
  if (!cats?.length) return;
  style();
  const many = cats.length > 1;
  const d = document.createElement("dialog"); d.className = "shdlg"; d.setAttribute("aria-labelledby", "shTitle");
  d.innerHTML = `<div class="lbl">share on X</div><h3 id="shTitle">${many ? "Show off your cats." : "Show off your cat."}</h3>
    <div class="shimg" id="shImg"><div style="text-align:center"><div class="mute" style="font-size:13px;margin-bottom:8px">drawing your GIF…</div><div class="shbar"><i style="width:0%"></i></div></div></div>
    <textarea id="shText" aria-label="Post text" spellcheck="true"></textarea><div class="shcount" id="shCount"></div>
    <div class="row"><button type="button" data-a="close">[ close ]</button><button type="button" data-a="dl" disabled>[ download GIF ]</button><button type="button" class="pri" data-a="post" disabled>[ post on X ]</button></div>
    <p class="shmsg" id="shMsg" role="status"></p>`;
  document.body.appendChild(d);
  const $ = (s) => d.querySelector(s);
  const text = $("#shText"); text.value = opts.text || postText(cats, { fresh: !!opts.fresh });
  const count = () => { const n = [...text.value.replace(/https?:\/\/\S+|\b[\w-]+\.(?:online|com|xyz)\/\S*/g, "x".repeat(23))].length; $("#shCount").textContent = `${n} / 280`; $("#shCount").classList.toggle("over", n > 280); };
  text.addEventListener("input", count); count();
  d.addEventListener("close", () => d.remove());
  d.showModal();
  const name = many ? `soulcats-${cats.length}.gif` : `soulcat-${pad4(cats[0].id)}.gif`;
  let blob = null;
  try {
    blob = await catsGIF(cats, (p) => { const i = $(".shbar i"); if (i) i.style.width = Math.round(p * 100) + "%"; });
    const img = document.createElement("img"); img.alt = many ? "Your cats, animated" : "Your cat, animated"; img.src = URL.createObjectURL(blob);
    $("#shImg").innerHTML = ""; $("#shImg").appendChild(img);
    d.querySelectorAll("button[disabled]").forEach((b) => (b.disabled = false));
    if (cats.length > 9) $("#shMsg").textContent = "The GIF shows your first 9 cats.";
  } catch (e) { $("#shImg").innerHTML = `<p class="mute" style="padding:20px">Couldn't draw the GIF: ${String(e.message || e)}</p>`; }
  d.addEventListener("click", async (e) => {
    const a = e.target.closest("button[data-a]")?.dataset.a; if (!a) return;
    if (a === "close") return d.close();
    if (!blob) return;
    if (a === "dl") { download(blob, name); return; }
    if (a === "post") {
      const msg = $("#shMsg"); msg.className = "shmsg";
      if (canShareFiles()) {
        try { await navigator.share({ files: [new File([blob], name, { type: "image/gif" })], text: text.value }); msg.textContent = "Pick X in the share sheet. The GIF is attached."; msg.classList.add("ok"); return; }
        catch (err) { if (err?.name === "AbortError") return; }
      }
      download(blob, name);
      window.open(intent(text.value), "_blank", "noopener");
      msg.textContent = "The GIF just downloaded. Drag it into the post that opened on X, then post."; msg.classList.add("ok");
    }
  });
}
