// Raise from birth or adopt from a shelter: the one-time choice after a box opens, and the growth bar after it.
// Shared by the mint page and the Den.
import { $, esc, api, session, signIn } from "/core.js";
import { catGrid, gridHTML } from "/render.js";

const STAGES = ["kitten", "young", "grown"];
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The two choice cards. Art is drawn into [data-upb-art] by drawChoice. */
export function choiceHTML(compact = false) {
  return `<div class="upb-cards${compact ? " compact" : ""}">
    <button type="button" data-path="born"><span class="tag">grows with you</span><pre data-upb-art="0" aria-hidden="true"></pre><span>
      <h3>Raise from birth</h3><p>It wakes as a kitten and grows the more you talk to it.</p>
      ${compact ? "" : `<ul><li><b>Kitten:</b> curious and brief, wants to know about you</li><li>Grows into its full look; its crown comes in last</li><li>Its mind upgrades at each stage</li></ul>`}</span></button>
    <button type="button" data-path="adopted"><span class="tag">ready now</span><pre data-upb-art="1" aria-hidden="true"></pre><span>
      <h3>Adopt from a shelter</h3><p>It arrives grown, with its full look and full mind from day one.</p>
      ${compact ? "" : `<ul><li><b>Grown:</b> confident, ready to work</li><li>Full portrait and crown now</li><li>Strongest models from the start</li></ul>`}</span></button>
  </div>`;
}

/** Draw the kitten and grown versions of T into a choice block. */
export function drawChoice(root, T, t) {
  if (!root || !T?.revealed) return;
  const [k, g] = root.querySelectorAll("[data-upb-art]");
  if (k) k.innerHTML = gridHTML(catGrid({ ...T, age: 0 }, 22, t));
  if (g) g.innerHTML = gridHTML(catGrid({ ...T, age: 1 }, 22, t));
}

/** Wire the cards: signs in if needed, saves the choice, calls done(growth). */
export function bindChoice(root, cfg, id, done, onError) {
  root.querySelectorAll("button[data-path]").forEach((b) => b.addEventListener("click", async () => {
    if (root.dataset.busy) return;
    root.dataset.busy = "1"; root.classList.add("busy");
    try {
      if (!session.token) await signIn(cfg);
      const r = await api(`/api/souls/${id}/upbringing`, { method: "POST", body: JSON.stringify({ path: b.dataset.path }) });
      done(r.growth, b.dataset.path);
    } catch (e) {
      onError?.(e?.code === 4001 ? "You cancelled the signature. Nothing was chosen." : e.message);
    } finally { delete root.dataset.busy; root.classList.remove("busy"); }
  }));
}

/** Stage, three-step bar and what comes next. */
export function growthHTML(g) {
  if (!g) return "";
  const i = STAGES.indexOf(g.stage);
  const steps = STAGES.map((s, k) => `<i class="${k < i || g.stage === "grown" ? "done" : k === i ? "cur" : ""}" style="--f:${Math.max(6, Math.round((g.progress || 0) * 100))}%"></i>`).join("");
  const how = g.path === "born" ? "raised from birth" : g.path === "adopted" ? "adopted from a shelter" : "not chosen yet";
  const next = g.next
    ? `${g.next.stage} at ${pl(g.next.chats, "message")} or by ${new Date(g.next.at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}, whichever comes first · ${pl(g.chats, "message")} so far`
    : g.path === "born" ? "fully grown" : "grown";
  const mind = g.stage === "kitten" ? "light" : g.stage === "young" ? "growing" : "full";
  return `<div class="grow-row"><span>stage <b>${esc(g.stage)}</b> · ${esc(how)}</span><span>mind: ${mind}</span></div>
    <div class="grow-steps">${steps}</div>
    <div class="grow-row"><span>kitten</span><span>young</span><span>grown</span></div>
    <div class="grow-next">${esc(next)}</div>`;
}

/** Which model a lane uses at a stage (mirrors the server's modelFor, for display). */
export function laneModel(cfg, lane, g) {
  const want = cfg.lanes[lane]?.model;
  if (!g || g.stage === "grown") return want;
  if (g.stage === "kitten") return cfg.lanes.herald?.model || want;
  return /opus/i.test(want || "") ? cfg.lanes.seer?.model || want : want;
}
