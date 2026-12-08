import test from "node:test";
import assert from "node:assert/strict";
import { growthOf, modelFor, stagePrompt, STAGES, dayOf } from "../src/growth.js";
import { cfg } from "../src/config.js";
import { catGrid, rollTraits, stageName } from "../public/render.js";

const born = (_d, chats) => ({ path: "born", chats, days: 1, chosen_at: new Date().toISOString() });

test("a cat nobody chose for, or an adopted cat, is grown", () => {
  for (const g of [growthOf(null), growthOf({ path: "adopted", days: 0, chats: 0 })]) {
    assert.equal(g.stage, "grown"); assert.equal(g.age, 1); assert.equal(g.next, null);
  }
  assert.equal(growthOf(null).path, null);
  assert.equal(growthOf({ path: "adopted" }).path, "adopted");
});

const H = 3600e3, T0 = Date.parse("2026-12-07T00:00:00Z");
const bornAt = (hoursAgo, chats) => ({ path: "born", chats, days: 1, chosen_at: new Date(T0 - hoursAgo * H).toISOString() });

test("a raised cat grows with time or with talk, whichever comes first", () => {
  assert.equal(growthOf(bornAt(0, 0), T0).stage, "kitten");
  assert.equal(growthOf(bornAt(0, STAGES.young.chats), T0).stage, "young", "messages alone");
  assert.equal(growthOf(bornAt(STAGES.young.hours, 0), T0).stage, "young", "time alone");
  assert.equal(growthOf(bornAt(0, STAGES.grown.chats), T0).stage, "grown", "15 messages is enough");
  assert.equal(growthOf(bornAt(STAGES.grown.hours, 0), T0).stage, "grown", "a day is enough");
  assert.deepEqual([STAGES.young, STAGES.grown], [{ hours: 12, chats: 7 }, { hours: 24, chats: 15 }]);
});

test("progress is the faster of time and messages, and points at the next stage", () => {
  const g = growthOf(bornAt(3, 5), T0); // 3 of 12 hours, 5 of 7 messages
  assert.equal(g.stage, "kitten"); assert.ok(Math.abs(g.progress - 5 / 7) < .01);
  assert.equal(g.next.stage, "young"); assert.equal(g.next.at, new Date(T0 - 3 * H + 12 * H).toISOString());
  const y = growthOf(bornAt(12, 0), T0);
  assert.equal(y.stage, "young"); assert.equal(y.progress, 0); assert.equal(y.next.stage, "grown");
});

test("kittens think with the light model, young cats can't use the deepest one, grown cats use any", () => {
  const k = growthOf(born(0, 0)), y = growthOf(born(0, STAGES.young.chats)), a = growthOf({ path: "adopted" });
  for (const lane of Object.keys(cfg.models)) assert.equal(modelFor(lane, k), cfg.models.herald);
  assert.equal(modelFor("oracle", y), /opus/i.test(cfg.models.oracle) ? cfg.models.seer : cfg.models.oracle);
  assert.equal(modelFor("muse", y), cfg.models.muse);
  for (const lane of Object.keys(cfg.models)) assert.equal(modelFor(lane, a), cfg.models[lane]);
});

test("a kitten's persona keeps accuracy first", () => {
  const p = stagePrompt(growthOf(born(0, 0)));
  assert.match(p, /kitten/); assert.match(p, /accurate/); assert.match(p, /rather than guessing/);
  assert.match(stagePrompt(growthOf({ path: "adopted" })), /adopted/);
  assert.equal(stagePrompt(growthOf(null)), "");
});

test("art: same canvas at every age, kittens are smaller and have no crown yet", () => {
  const T = { ...rollTraits(7, "0x" + "5a".repeat(32)), crown: "halo" };
  const size = (g) => g.flat().filter((c) => c && c[0] !== " " && c[0] !== ".").length;
  const k = catGrid({ ...T, age: 0 }, 30, 1), y = catGrid({ ...T, age: .5 }, 30, 1), a = catGrid(T, 30, 1);
  for (const g of [k, y]) { assert.equal(g.length, a.length); assert.equal(g[0].length, a[0].length); }
  assert.ok(size(k) < size(y) && size(y) < size(a));
  const crown = (g) => g.flat().filter((c) => c && c[1] === "cob").length;
  assert.equal(crown(k), 0); assert.ok(crown(a) > 0);
  assert.deepEqual([stageName(0), stageName(.5), stageName(1), stageName(undefined)], ["kitten", "young", "grown", "grown"]);
});

test("memory store: one choice per cat, days counted once per day", async () => {
  delete process.env.DATABASE_URL;
  const { getStore } = await import("../src/store.js");
  const s = await getStore();
  assert.equal(await s.setUpbringing(9, "born", "0xabc"), true);
  assert.equal(await s.setUpbringing(9, "adopted", "0xabc"), false, "can't change it later");
  await s.bumpGrowth(9, "2026-12-06"); await s.bumpGrowth(9, "2026-12-06"); await s.bumpGrowth(9, "2026-12-07");
  const g = await s.growth(9);
  assert.equal(g.path, "born"); assert.equal(g.chats, 3); assert.equal(g.days, 2);
  await s.bumpGrowth(10, dayOf()); assert.equal(await s.growth(10), null, "no choice, no growth row");
});
