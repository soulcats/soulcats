// The "you minted" pop-up: every cat from one mint, side by side. Each starts in its box and opens when the
// reveal lands. From here a holder can awaken a cat (raise it from birth or adopt it) and share the lot on X.
import { esc } from "/core.js";
import { catGrid, gridHTML, unrevealed } from "/render.js";
import { choiceHTML, drawChoice, bindChoice } from "/upbringing.js";
import { shareCats } from "/share.js";

const pad4 = (id) => String(id).padStart(4, "0");
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement("style");
  s.textContent = `.mdlg{background:var(--bg2);color:var(--ink);border:1px solid var(--line2);padding:20px;width:min(940px,calc(100% - 28px));max-height:calc(100vh - 40px);overflow:auto}
.mdlg::backdrop{background:#000d}
.mdlg h3{font:400 34px/1.05 "Instrument Serif",serif;margin:2px 0 14px}.mdlg h3 i{color:var(--mute)}
.mdlg .mgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:14px}
.mdlg .mcat{border:1px solid var(--line2);background:var(--bg);display:flex;flex-direction:column;align-items:stretch}
.mdlg .mcat.sel{border-color:var(--ink)}
.mdlg .mcat pre{margin:0;padding:12px 0 4px;font-size:clamp(5.5px,.75vw,7.2px);line-height:1.05;text-align:center;color:var(--mute);overflow:hidden}
.mdlg .mcat pre .s{color:var(--ink)}
.mdlg .mcap{display:flex;justify-content:space-between;gap:8px;padding:6px 10px;font-size:12.5px;color:var(--mute);border-top:1px solid var(--line)}
.mdlg .mcap b{color:var(--ink);font-weight:500}
.mdlg .mcat .mact{padding:0 10px 10px}
.mdlg .mcat .mact>*{width:100%;justify-content:center;box-sizing:border-box;min-height:38px;font-size:13px}
.mdlg .mstate{font-size:12.5px;color:var(--mute);text-align:center;padding:9px 0}
.mdlg .mchoose{border:1px solid var(--line2);padding:14px;margin-bottom:14px}
.mdlg .mchoose h4{margin:0;font:400 24px/1.1 "Instrument Serif",serif}.mdlg .mchoose h4 i{color:var(--mute)}
.mdlg .upb-cards.compact{grid-template-columns:repeat(2,minmax(0,1fr))}.mdlg .upb-cards.compact pre{font-size:4.6px}
@media(max-width:640px){.mdlg .upb-cards.compact{grid-template-columns:minmax(0,1fr)}}
.mdlg .row{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.mdlg .mnote{font-size:13px;color:var(--mute);margin:0 auto 0 0}`;
  document.head.appendChild(s);
}

/**
 * Open the pop-up for the cats a mint just made. Returns { reveal(T), settle(), show() }:
 * reveal() when a box opens, settle() once the reveal wait is over, show() to bring it back after closing.
 */
export function mintedPopup(cfg, ids) {
  style();
  const cats = new Map(ids.map((id) => [id, unrevealed(id)]));
  let choosing = null, raf = 0, settled = false;
  const d = document.createElement("dialog"); d.className = "mdlg"; d.setAttribute("aria-labelledby", "mTitle");
  const many = ids.length > 1;
  d.innerHTML = `<div class="lbl" id="mLbl"></div>
    <h3 id="mTitle">${many ? `${ids.length} new cats.` : "A new cat."} <i>${many ? "Their boxes are opening." : "Its box is opening."}</i></h3>
    <div class="mchoose hidden" id="mChoose" aria-live="polite"></div>
    <div class="mgrid" id="mGrid"></div>
    <div class="row"><p class="mnote" id="mNote" role="status"></p>
      <button type="button" data-a="close">[ close ]</button>
      <button type="button" class="pri" data-a="share" disabled>[ share on X ]</button></div>`;
  document.body.appendChild(d);
  const $ = (s) => d.querySelector(s);

  function card(T) {
    const id = T.id, open = T.revealed, path = T.growth?.path;
    const act = !open ? `<div class="mstate">opening…</div>`
      : path ? `<a class="btn" href="/den#cat-${id}">[ talk in the Den → ]</a>`
      : `<button type="button" data-awaken="${id}">[ awaken ]</button>`;
    const sub = !open ? "in the box" : path ? (path === "born" ? "kitten" : "grown") : esc(T.tier);
    return `<div class="mcat${choosing === id ? " sel" : ""}" data-id="${id}"><pre aria-hidden="true" data-art="${id}"></pre>
      <div class="mcap"><span>#${pad4(id)}${open ? ` · <b>${esc(T.name)}</b>` : ""}</span><span>${sub}</span></div>
      <div class="mact">${act}</div></div>`;
  }
  function render() {
    const list = [...cats.values()], open = list.filter((T) => T.revealed);
    $("#mGrid").innerHTML = list.map(card).join("");
    $("#mLbl").textContent = `you minted ${list.length} · ${open.length} open`;
    if (open.length === list.length) $("#mTitle").innerHTML = `${many ? "Your cats are out." : `Meet ${esc(open[0].name)}.`} <i>${open.some((T) => !T.growth?.path) ? (many ? "Awaken them." : "Awaken it.") : "Say hello."}</i>`;
    d.querySelector('[data-a="share"]').disabled = !open.length;
    if (settled && open.length < list.length) $("#mNote").textContent = "Some boxes are still closed. They open on their own shortly.";
    d.querySelectorAll("[data-awaken]").forEach((b) => b.addEventListener("click", () => choose(+b.dataset.awaken)));
    draw(performance.now() / 1000);
  }
  function choose(id) {
    const T = cats.get(id); if (!T?.revealed) return;
    choosing = id;
    const box = $("#mChoose");
    box.innerHTML = `<div class="lbl">#${pad4(id)} · one time only, only the holder can choose</div>
      <h4>How does ${esc(T.name)} begin? <i>Raise it, or adopt it.</i></h4>${choiceHTML(true)}<p class="upb-msg" id="mMsg" role="status"></p>
      <div class="row"><button type="button" data-a="later">[ later ]</button></div>`;
    box.classList.remove("hidden");
    box.querySelector('[data-a="later"]').addEventListener("click", () => { choosing = null; box.classList.add("hidden"); render(); });
    bindChoice(box, cfg, id, (growth, path) => {
      cats.set(id, { ...T, growth, age: growth?.age ?? (path === "born" ? 0 : 1) });
      choosing = null; box.classList.add("hidden");
      $("#mNote").textContent = path === "born" ? `${T.name} wakes as a kitten. Talk to it and it grows.` : `${T.name} is adopted and home, fully grown.`;
      const next = [...cats.values()].find((c) => c.revealed && !c.growth?.path);
      render();
      if (next) choose(next.id);
    }, (msg) => { const m = $("#mMsg"); if (m) m.textContent = msg; });
    render();
    box.scrollIntoView({ behavior: RM ? "auto" : "smooth", block: "nearest" });
  }
  function draw(t) {
    for (const T of cats.values()) { const el = d.querySelector(`[data-art="${T.id}"]`); if (el) el.innerHTML = gridHTML(catGrid(T, 22, t + T.id * .7)); }
    if (choosing) drawChoice($("#mChoose"), cats.get(choosing), t);
  }
  const loop = (now) => { if (!d.open) { raf = 0; return; } draw(now / 1000); raf = RM ? 0 : requestAnimationFrame(loop); };
  const show = () => { if (!d.open) d.showModal(); if (!raf) raf = requestAnimationFrame(loop); };

  d.querySelector('[data-a="close"]').addEventListener("click", () => d.close());
  d.querySelector('[data-a="share"]').addEventListener("click", () => {
    const open = [...cats.values()].filter((T) => T.revealed).sort((a, b) => a.id - b.id);
    if (open.length) shareCats(open, { fresh: true });
  });
  render(); show();
  return {
    reveal(T) { cats.set(T.id, T); if (choosing !== T.id) render(); },
    settle() { settled = true; render(); },
    show
  };
}
