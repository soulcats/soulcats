// Trading relay + the cat's mind: holder requests pass through untouched (the trader checks signatures),
// the review can only tighten, is billed to the cat's allowance, and chat never waits on a slow trader.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
process.env.TRADER_URL = "http://trader.test";
process.env.TRADER_ADMIN_TOKEN = "admin-secret";
const { getStore } = await import("../src/store.js");
const trading = await import("../src/trading.js");
const { rollTraits } = await import("../public/render.js");

const T = { ...rollTraits(42, "0x" + "ef".repeat(32)) };
const store = await getStore();
await store.setMeta("current_epoch", 31);
await store.setAllowances(31, [{ tokenId: 42, wei: 10n ** 16n }]);

function fakeTrader(routes, seen = []) {
  return async (url, opts) => {
    const path = url.replace("http://trader.test", "");
    seen.push({ path, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null, admin: opts.headers["X-Admin-Token"] });
    const key = Object.keys(routes).find((k) => path.startsWith(k));
    const [code, data] = key ? routes[key](seen.at(-1)) : [404, { error: "not found" }];
    return { ok: code < 300, status: code, json: async () => data };
  };
}

const LIVE = { enabled: true, status: "Live", riskName: "Balanced", equity: 120.5, deposited: 100, pnl: 20.5,
  positions: [{ coin: "BTC", side: "long", upnl: 3.2 }], recent: [{ type: "fill", coin: "BTC", side: "buy", notional: 40, closedPnl: 0, time: Date.now(), reason: "0xb31e… opened a BTC long. Copied 3s later." }],
  signals24h: { copied: 2, late_join: 5 }, holderControls: { sizePct: 100 }, mind: { on: true, policy: null } };

test("holder requests are relayed with only their own fields", async () => {
  const seen = [];
  const f = fakeTrader({ "/cat/start": () => [200, { ok: true, account: "0xabc" }] }, seen);
  const out = await trading.start(42, { risk: 1, name: "Juniper", time: 1, signature: "0xs", tokenId: 999, evil: true }, f);
  assert.equal(out.account, "0xabc");
  assert.deepEqual(seen[0].body, { tokenId: 42, risk: 1, name: "Juniper", time: 1, signature: "0xs" });
  assert.equal(seen[0].admin, undefined, "holder requests never carry the admin token");
});

test("trader errors come back as readable 4xx", async () => {
  const f = fakeTrader({ "/cat/withdraw": () => [400, { error: "only this cat's holder can do that" }] });
  await assert.rejects(trading.withdraw(42, { amount: "all", time: 1, signature: "x" }, f), (e) => e.status === 400 && /holder/.test(e.message));
  const down = async () => { throw new Error("ECONNREFUSED"); };
  await assert.rejects(trading.status(42, down), (e) => e.status === 503);
});

test("the review only tightens and is billed", async () => {
  assert.deepEqual(trading.parsePolicy('```json\n{"sizePct": 300, "skip": ["zec", "$$$", "ZEC"], "note": "careful"}\n```'), { sizePct: 100, skip: ["ZEC"], note: "careful" });
  assert.equal(trading.parsePolicy('{"sizePct": 5}').sizePct, 25);
  assert.throws(() => trading.parsePolicy("no json here"), /usable/);

  const seen = [];
  const f = fakeTrader({ "/cat": () => [200, LIVE], "/lessons": () => [200, { findings: ["Sitting out is normal."] }],
    "/admin/mind": (r) => [200, { ok: true, policy: r.body.policy }] }, seen);
  let prompt = "";
  const call = async (model, system, messages) => { prompt = system + messages[0].content; return { content: [{ type: "text", text: '{"sizePct": 60, "skip": ["XMR"], "note": "BTC is carrying me; I am staying small on alts."}' }], model, costUsd: 0.002 }; };
  const before = (await import("../src/agent.js")).available;
  const r = await trading.review(store, T, { call, fetchFn: f });
  assert.deepEqual(r.policy, { sizePct: 60, skip: ["XMR"], note: "BTC is carrying me; I am staying small on alts." });
  assert.match(prompt, /Sitting out is normal/);
  assert.match(prompt, /Copied 3s later/);
  const mind = seen.find((s) => s.path === "/admin/mind");
  assert.equal(mind.admin, "admin-secret");
  assert.ok(r.costWei > 0n && r.availableWei < 10n ** 16n);
  assert.ok(before);
});

test("chat context is short, honest, and skipped when the trader is slow", async () => {
  const f = fakeTrader({ "/cat": () => [200, LIVE] });
  const ctx = await trading.contextFor(42, f);
  assert.match(ctx, /equity \$120\.5, deposited \$100, P&L \$20\.5/);
  assert.match(ctx, /long BTC \(\+\$3\.2\)/);
  assert.match(ctx, /never give financial advice/);
  assert.equal(await trading.contextFor(42, fakeTrader({ "/cat": () => [200, { enabled: false }] })), "");
  assert.equal(await trading.contextFor(42, async () => { throw new Error("timeout"); }), "");
});
