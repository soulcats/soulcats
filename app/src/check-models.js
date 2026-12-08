// npm run models: checks every lane's model id against the Anthropic models list.
import { cfg } from "./config.js";

if (!cfg.anthropicKey) { console.error("Set ANTHROPIC_API_KEY in .env first."); process.exit(1); }
const res = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": cfg.anthropicKey, "anthropic-version": "2023-06-01" } });
if (!res.ok) { console.error(`Couldn't fetch the model list (${res.status}). Is the key right?`); process.exit(1); }
const { data } = await res.json();
const ids = new Set(data.map((m) => m.id));
let bad = 0;
for (const [lane, id] of Object.entries({ ...cfg.models, fallback: cfg.fallbackModel })) {
  if (ids.has(id)) { console.log(`ok   ${lane.padEnd(8)} ${id}`); continue; }
  bad++;
  console.log(`MISS ${lane.padEnd(8)} ${id}\n     available: ${data.map((m) => m.id).slice(0, 10).join(", ")}`);
}
console.log(bad ? `\n${bad} model id(s) need fixing. Set MODEL_<LANE> in .env.` : "\nAll lanes point at real models.");
