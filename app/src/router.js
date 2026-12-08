// Picks a lane for each message and calls that lane's Claude model through the Anthropic Messages API.
import { cfg } from "./config.js";

/** Lane for a message. Keyword rules first, then the cat's own lineage lane. */
export function classify(msg, defaultLane) {
  const m = msg.toLowerCase();
  if (/\b(code|solidity|function|script|contract|bug|deploy|typescript|python|javascript|regex|sql|api)\b/.test(m)) return "smith";
  if (/\b(price|market|chart|hype|trade|perp|funding|wallet|on-?chain|token|liquidity|tx|transaction)\b/.test(m)) return "seer";
  if (/\b(poem|lore|story|write|tweet|post|name|verse|caption)\b/.test(m)) return "muse";
  if (/\b(why|plan|strategy|research|explain|compare|think|should)\b/.test(m) && m.length > 40) return "oracle";
  if (m.length < 28) return "herald";
  return defaultLane;
}

// USD per million tokens [input, output]. Source: platform.claude.com/docs/en/about-claude/pricing
// Override with PRICES='{"model-id":[in,out]}' if prices change.
const PRICES = {
  "claude-haiku-5-5": [0.10, 0.50],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
  ...(process.env.PRICES ? JSON.parse(process.env.PRICES) : {})
};

/** Cost in USD from a Messages API usage block. Cache reads are billed far below input, cache writes at 1.25x. */
export function costOf(model, u = {}) {
  const [pin, pout] = PRICES[model] || PRICES[cfg.fallbackModel] || [2, 10];
  const readMult = model.includes("haiku") ? 0.1 : 0.05;
  return ((u.input_tokens || 0) * pin + (u.output_tokens || 0) * pout + (u.cache_read_input_tokens || 0) * pin * readMult + (u.cache_creation_input_tokens || 0) * pin * 1.25) / 1e6;
}

async function call(model, system, messages) {
  const res = await fetch(cfg.anthropicUrl, {
    method: "POST",
    headers: { "x-api-key": cfg.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: cfg.maxReplyTokens, system, messages })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body?.error?.message || `Anthropic API ${res.status}`);
    err.status = res.status;
    err.type = body?.error?.type;
    throw err;
  }
  const text = (body.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim()
    || (body.stop_reason === "refusal" ? "I won't answer that one." : "…");
  const u = body.usage || {};
  return { text, model: body.model || model, promptTokens: u.input_tokens || 0, completionTokens: u.output_tokens || 0, costUsd: costOf(model, u) };
}

/**
 * One Messages API call with tools (e.g. Anthropic's server-side web search). Returns the raw
 * content blocks so callers can read citations, plus cost including any per-search fees.
 */
export async function completeWithTools(model, system, messages, tools, { maxTokens = cfg.maxReplyTokens * 2 } = {}) {
  if (!cfg.anthropicKey) throw Object.assign(new Error("ANTHROPIC_API_KEY is not set"), { status: 503 });
  const res = await fetch(cfg.anthropicUrl, {
    method: "POST",
    headers: { "x-api-key": cfg.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages, tools })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429 || res.status === 529) throw Object.assign(new Error("The cats are busy. Try again in a moment."), { status: 503 });
    throw Object.assign(new Error(body?.error?.message || `Anthropic API ${res.status}`), { status: res.status, type: body?.error?.type });
  }
  const u = body.usage || {}, searches = u.server_tool_use?.web_search_requests || 0;
  return { content: body.content || [], model: body.model || model, promptTokens: u.input_tokens || 0, completionTokens: u.output_tokens || 0, searches, costUsd: costOf(model, u) + searches * 0.01 };
}

/** messages[0] is the system prompt; the rest alternate user/assistant and end on user. */
export async function complete(lane, messages, modelOverride) {
  if (!cfg.anthropicKey) throw Object.assign(new Error("ANTHROPIC_API_KEY is not set"), { status: 503 });
  const system = messages[0]?.role === "system" ? messages[0].content : undefined;
  const turns = messages.filter((m) => m.role !== "system");
  const model = modelOverride || cfg.models[lane] || cfg.fallbackModel;
  try {
    return await call(model, system, turns);
  } catch (e) {
    if (e.status === 404 || (e.status === 400 && /model/i.test(e.message))) {
      if (model !== cfg.fallbackModel) {
        console.warn(`[router] ${model} failed (${e.message}); retrying on ${cfg.fallbackModel}`);
        return await call(cfg.fallbackModel, system, turns);
      }
    }
    if (e.status === 429 || e.status === 529) throw Object.assign(new Error("The cats are busy. Try again in a moment."), { status: 503 });
    throw e;
  }
}
