// Upbringing and growth. When its box opens, a holder can raise a cat from birth (it wakes as a kitten and grows the
// more it's talked to) or adopt it from a shelter (it arrives grown). The choice is made once per cat, by the wallet
// holding it, and growth stays with the cat when it changes hands. A cat nobody chose for behaves as grown.
//
// A raised cat grows with time and with talk, whichever comes first: hours since its holder chose, or messages sent.
import { cfg } from "./config.js";

export const PATHS = ["born", "adopted"];

/** Thresholds as { hours, chats }: a stage is reached at either. Override with GROW_YOUNG="12,7" and GROW_GROWN="24,15". */
const pair = (v, d) => { const [a, b] = String(v || "").split(",").map(Number); return a > 0 && b > 0 ? { hours: a, chats: b } : d; };
export const STAGES = {
  young: pair(process.env.GROW_YOUNG, { hours: 12, chats: 7 }),
  grown: pair(process.env.GROW_GROWN, { hours: 24, chats: 15 })
};
export const AGE = { kitten: 0, young: 0.5, grown: 1 };

const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Public growth state for a growth row (or null: no choice made yet). `now` is for tests. */
export function growthOf(row, now = Date.now()) {
  const chats = row?.chats || 0, days = row?.days || 0;
  if (!row || row.path !== "born") {
    return { path: row?.path || null, stage: "grown", age: 1, chats, days, hours: 0, progress: 1, next: null, chosenAt: row?.chosen_at || null };
  }
  const at = row.chosen_at ? new Date(row.chosen_at).getTime() : now;
  const hours = Math.max(0, (now - at) / 3600e3);
  const reached = (s) => hours >= STAGES[s].hours || chats >= STAGES[s].chats;
  const stage = reached("grown") ? "grown" : reached("young") ? "young" : "kitten";
  let progress = 1, next = null;
  if (stage !== "grown") {
    const from = stage === "young" ? STAGES.young : { hours: 0, chats: 0 }, to = stage === "young" ? STAGES.grown : STAGES.young;
    progress = clamp01(Math.max((hours - from.hours) / (to.hours - from.hours), (chats - from.chats) / (to.chats - from.chats)));
    next = { stage: stage === "young" ? "grown" : "young", hours: to.hours, chats: to.chats, at: new Date(at + to.hours * 3600e3).toISOString() };
  }
  return { path: "born", stage, age: AGE[stage], chats, days, hours: Math.round(hours * 10) / 10, progress, next, chosenAt: row.chosen_at || null };
}

/** UTC day stamp for counting days talked. */
export const dayOf = (d = new Date()) => d.toISOString().slice(0, 10);

/** How the cat speaks at its stage. Kittens are brief and curious but never wrong on purpose. */
export function stagePrompt(g) {
  if (g.path === "born" && g.stage === "kitten") return [
    "Stage: you are a kitten. Your holder chose to raise you from birth, and you only woke up recently.",
    "Be curious and warm. Keep replies short, one to four sentences. Ask your holder about themselves, their work and what they care about, one question at a time, and use what they tell you.",
    "Being young never means being careless: everything you say must be accurate. If something is beyond you for now, say so plainly and simply rather than guessing, and offer the part you can help with.",
    "You grow quickly: within a day, or sooner the more your holder talks with you."
  ].join(" ");
  if (g.path === "born" && g.stage === "young") return [
    "Stage: you are a young cat, raised from birth by your holder and growing fast.",
    "Still curious, now more capable: answer fully but keep it tight, and lean on what you know about your holder. Ask a question when it genuinely helps. Accuracy first, always."
  ].join(" ");
  if (g.path === "born") return "Stage: you are fully grown, raised from birth by your holder. Confident and opinionated, you know them well and use it. Be thorough when the task needs it.";
  if (g.path === "adopted") return "Stage: you were adopted from a shelter and arrived fully grown. Confident and ready to work: get to the task, and learn about your holder as you go.";
  return "";
}

/** The model a stage may use for a lane: kittens think with the light model, young cats can't use the heaviest one yet. */
export function modelFor(lane, g) {
  const want = cfg.models[lane] || cfg.fallbackModel;
  if (!g || g.stage === "grown") return want;
  if (g.stage === "kitten") return cfg.models.herald;
  return /opus/i.test(want) ? cfg.models.seer : want; // young: everything but the deepest lane's model
}
