// The playground: items belong to the cat, research saves its sources, the cat can write and edit files,
// and everything the cat does there is metered against its allowance.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
const { getStore } = await import("../src/store.js");
const { clean, contextFor, research, build, KINDS } = await import("../src/playground.js");
const { rollTraits } = await import("../public/render.js");

const T = { ...rollTraits(42, "0x" + "ef".repeat(32)) };
const store = await getStore();
await store.setMeta("current_epoch", 30);
await store.setAllowances(30, [{ tokenId: 42, wei: 10n ** 16n }]);

test("tools are registered by kind and validated", () => {
  assert.deepEqual(Object.keys(KINDS).sort(), ["file", "note", "research"]);
  assert.throws(() => clean("nope", { title: "x" }), /Unknown/);
  assert.throws(() => clean("note", { title: "  ", body: "x" }), /title/);
  assert.throws(() => clean("note", { title: "t", body: "x".repeat(8001) }), /too long/);
  const f = clean("file", { title: "my page!.html", body: "<p>hi</p>" });
  assert.equal(f.title, "my-page-.html");
  assert.equal(f.meta.lang, "html");
});

test("items are stored per cat, update and delete", async () => {
  const a = await store.pgAdd(42, { kind: "note", ...clean("note", { title: "Plan", body: "launch friday" }) });
  await store.pgAdd(43, { kind: "note", ...clean("note", { title: "Other cat", body: "not yours" }) });
  assert.equal((await store.pgList(42)).length, 1);
  assert.equal(await store.pgGet(42, a.id + 1), null, "another cat's item isn't reachable");
  const u = await store.pgUpdate(42, a.id, clean("note", { body: "launch saturday" }, true));
  assert.equal(u.body, "launch saturday");
  assert.equal(u.title, "Plan");
  assert.ok(await store.pgDelete(42, a.id));
  assert.equal((await store.pgList(42)).length, 0);
});

test("the cat's context mentions its notes and files, briefly", () => {
  const ctx = contextFor([{ kind: "note", title: "Goals", body: "ship the bot" }, { kind: "file", title: "bot.js", body: "" }, { kind: "research", title: "HYPE unlocks", body: "next unlock in march" }]);
  assert.match(ctx, /note "Goals": ship the bot/);
  assert.match(ctx, /files: bot\.js/);
  assert.match(ctx, /research "HYPE unlocks"/);
  assert.equal(contextFor([]), "");
  assert.ok(contextFor(Array.from({ length: 50 }, (_, i) => ({ kind: "note", title: "n" + i, body: "x".repeat(900) }))).length <= 2400);
});

const fakeSearch = async (model, system, messages, tools) => {
  if (tools?.[0]?.type === "web_search_20260318") throw Object.assign(new Error("tools.0: unknown type web_search_20260318"), { status: 400 });
  return {
    model, searches: 2, costUsd: 0.03, promptTokens: 100, completionTokens: 50,
    content: [
      { type: "server_tool_use", name: "web_search", input: { query: messages[0].content } },
      { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://a.example/x", title: "A" }, { type: "web_search_result", url: "https://b.example/y", title: "B" }] },
      { type: "text", text: "The answer is 42.", citations: [{ type: "web_search_result_location", url: "https://b.example/y", title: "B" }] }
    ]
  };
};

test("research falls back to the older search tool, saves the answer with sources, and charges the cat", async () => {
  const before = await store.usedBy([30], 42);
  const r = await research(store, T, "what is the answer?", fakeSearch);
  assert.equal(r.item.kind, "research");
  assert.equal(r.item.body, "The answer is 42.");
  assert.deepEqual(r.item.meta.sources.map((s) => s.url), ["https://b.example/y", "https://a.example/x"], "cited sources first");
  assert.ok((await store.usedBy([30], 42)) > before, "usage recorded");
});

test("build writes a new file, then edits it in place", async () => {
  const replies = ["FILE: hello.html\n```html\n<h1>hi</h1>\n```\nA tiny page.", "FILE: hello.html\n```html\n<h1>hello</h1>\n```\nBigger hello."];
  const fake = async (model, system, messages) => ({ model, costUsd: .01, searches: 0, content: [{ type: "text", text: replies.shift() }], _prompt: messages[0].content });
  const a = await build(store, T, { request: "make a hello page" }, fake);
  assert.equal(a.item.title, "hello.html"); assert.equal(a.item.body, "<h1>hi</h1>"); assert.equal(a.note, "A tiny page.");
  const b = await build(store, T, { request: "say hello", fileId: a.item.id }, fake);
  assert.equal(b.item.id, a.item.id); assert.equal(b.item.body, "<h1>hello</h1>");
});

test("build refuses a reply without a file, and research needs a question", async () => {
  await assert.rejects(build(store, T, { request: "make it" }, async (model) => ({ model, costUsd: 0, content: [{ type: "text", text: "sure!" }] })), /didn't hand back a file/);
  await assert.rejects(research(store, T, " ", fakeSearch), /Ask a question/);
});

test("an out-of-allowance cat can't research", async () => {
  await store.addUsage(30, 42, 10n ** 18n);
  await assert.rejects(research(store, T, "anything?", fakeSearch), (e) => e.status === 402);
});
