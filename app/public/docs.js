// Docs: fill in live addresses, the token, model lanes and the trait odds straight from the generator,
// so the numbers here can never drift from the traits the site actually gives cats.
import { $, esc, api, fillStatus } from "/core.js";
import { COATW, EARW, EYEW, CROWNW, PHASEW, TAILW, LABELS, LIN, ONES } from "/render.js";

const TRAITS = [["Coat", "coat", COATW], ["Ears", "ears", EARW], ["Eyes", "eye", EYEW], ["Crown", "crown", CROWNW], ["Phase", "phase", PHASEW], ["Tail", "tail", TAILW]];
$("#traitTables").innerHTML = TRAITS.map(([title, key, table]) => {
  const total = table.reduce((s, [, w]) => s + w, 0);
  const rows = table.map(([v, w, pts]) => `<tr><td>${esc(LABELS[key]?.[v] || v)}</td><td class="n">${((w / total) * 100).toFixed(0)}%</td><td class="n">${pts ? "+" + pts : "0"}</td></tr>`).join("");
  return `<table class="dt"><thead><tr><th>${title}</th><th class="n">odds</th><th class="n">points</th></tr></thead><tbody>${rows}</tbody></table>`;
}).join("");
$("#linList").textContent = LIN.map(([l, lane]) => `${l} → ${lane}`).join(" · ");
$("#onesList").textContent = ONES.map((o) => o.name).join(", ");

const link = (base, a) => (base ? `<a href="${esc(base)}/address/${esc(a)}" target="_blank" rel="noopener"><code>${esc(a)}</code></a>` : `<code>${esc(a)}</code>`);

(async () => {
  try {
    const cfg = await api("/api/config");
    fillStatus(cfg, null);
    if (cfg.souls) $("#aSouls").outerHTML = link(cfg.explorer, cfg.souls);
    if (cfg.obol) $("#aBowl").outerHTML = link(cfg.explorer, cfg.obol);
    if (cfg.tokenAddress) {
      $("#aToken").outerHTML = link(cfg.explorer, cfg.tokenAddress);
      $("#tokenLine").innerHTML = `It's live: ${link(cfg.explorer, cfg.tokenAddress)}.`;
    }
    const lanes = cfg.lanes || {};
    $("#laneTable tbody").innerHTML = Object.entries(lanes).map(([name, l]) => `<tr><td>${esc(name)}</td><td>${esc(l.label)}</td><td>${esc(l.model)}</td></tr>`).join("");
  } catch {}
  try {
    const k = await api("/api/pq/keys");
    if (k.enabled) { $("#kReply").textContent = k.reply.keyId; $("#kEpoch").textContent = k.epoch.keyId; }
  } catch {}
})();

// highlight the section you're reading in the table of contents
const links = [...document.querySelectorAll("#toc a")];
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id));
}, { rootMargin: "-30% 0px -60% 0px" });
document.querySelectorAll(".doc section").forEach((s) => io.observe(s));
