// All settings come from environment variables. See .env.example.
const env = process.env;
const num = (v, d) => (v === undefined || v === "" ? d : Number(v));

export const CHAINS = {
  31337: { name: "Local (anvil)", explorer: "" },
  99801: { name: "Elysium Testnet", explorer: "https://elysium.kinetiq.xyz/testnet-explorer" },
  99901: { name: "Elysium", explorer: "https://elysium.kinetiq.xyz" }
};

/** Keys and seeds pasted into a dashboard often pick up a newline, spaces, quotes or lose the 0x. Normalize them. */
function hex32(v) {
  const h = String(v || "").trim().replace(/^["']|["']$/g, "").trim().replace(/^0x/i, "");
  return /^[0-9a-fA-F]{64}$/.test(h) ? "0x" + h : (h ? String(v) : "");
}
const chainId = num(env.CHAIN_ID, 31337);
const rpcUrl = env.RPC_URL || "http://127.0.0.1:8545";

export const cfg = {
  port: num(env.PORT, 3000),
  siteUrl: (env.SITE_URL || "http://localhost:3000").replace(/\/$/, ""),

  chainId,
  chainName: (CHAINS[chainId] || { name: `Chain ${chainId}` }).name,
  explorer: (CHAINS[chainId] || {}).explorer || "",
  rpcUrl, // server-side RPC (use your Alchemy URL in production)
  publicRpcUrl: env.PUBLIC_RPC_URL || rpcUrl, // what wallets are told to add
  soulsAddress: env.SOULCATS_ADDRESS || env.QCATS_ADDRESS || env.SOULS_ADDRESS || "", // the Soul Cats collection
  obolAddress: env.BOWL_ADDRESS || env.OBOL_ADDRESS || "", // the Bowl treasury
  tokenAddress: env.TOKEN_ADDRESS || "", // $SOUL on Montra, once launched
  deployBlock: BigInt(env.DEPLOY_BLOCK || 0),

  databaseUrl: env.DATABASE_URL || "", // empty = in-memory store (only for `npm run dev`)
  sessionSecret: env.SESSION_SECRET || "dev-only-secret-change-me",
  pqSigningSeed: env.PQ_SIGNING_SEED || "", // signs cat replies (ML-DSA-65) and epochs (SLH-DSA); empty = unsigned

  anthropicKey: env.ANTHROPIC_API_KEY || "",
  anthropicUrl: env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages",
  fallbackModel: env.FALLBACK_MODEL || "claude-sonnet-5-5",
  models: {
    herald: env.MODEL_HERALD || "claude-haiku-5-5",
    muse: env.MODEL_MUSE || "claude-sonnet-5-5",
    seer: env.MODEL_SEER || "claude-sonnet-5-5",
    smith: env.MODEL_SMITH || "claude-sonnet-5-5",
    oracle: env.MODEL_ORACLE || "claude-opus-5-5"
  },
  maxReplyTokens: num(env.MAX_REPLY_TOKENS, 700),
  historyTurns: num(env.HISTORY_TURNS, 12),
  chatPerMinute: num(env.CHAT_PER_MINUTE, 12),

  // Trading (the cat-trader service in trader/): empty URL = trading off
  traderUrl: (env.TRADER_URL || "").replace(/\/$/, ""),
  traderAdminToken: env.TRADER_ADMIN_TOKEN || "",

  // Keeper (worker)
  keeperKey: hex32(env.KEEPER_PRIVATE_KEY),
  // reveal bot: opens each new batch of cats seconds after mint (both secret; worker only)
  revealerKey: hex32(env.REVEALER_PRIVATE_KEY),
  revealMaster: hex32(env.REVEAL_MASTER),
  epochSeconds: num(env.EPOCH_SECONDS, 3600),
  budgetBps: num(env.BUDGET_BPS, 0), // 0 = use the Bowl's on-chain max
  baseShare: num(env.BASE_SHARE_PCT, 40), // % of each budget split evenly; the rest by activity
  rolloverEpochs: num(env.ROLLOVER_EPOCHS, 3),
  graceAllowanceHype: num(env.GRACE_ALLOWANCE_HYPE, 0.002), // per cat, before the first epoch is posted
  hypeUsdFallback: num(env.HYPE_USD_FALLBACK, 30),
  indexChunk: BigInt(env.INDEX_CHUNK || 5000),

  maxSupply: 3333,
  priceWei: 250000000000000000n,
  maxPerTx: 5
};

export const lanes = {
  herald: { label: "fast replies", tier: "quick" },
  muse: { label: "writing and voice", tier: "default" },
  seer: { label: "on-chain and market reasoning", tier: "default" },
  smith: { label: "code and tool building", tier: "complex" },
  oracle: { label: "deep reasoning", tier: "complex" }
};
