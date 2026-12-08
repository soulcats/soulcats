import { test } from "node:test";
import assert from "node:assert/strict";
import { rollTraits, unrevealed, ONES, catSVG, catGrid, TRAIT_KEYS, LABELS } from "../public/render.js";
import * as SOULS from "../src/souls.js";

const fakeSeed = (fs, id) => "0x" + ((BigInt(id) * 2654435761n + 97n) % (2n ** 64n)).toString(16).padStart(64, "0");

test("traits are deterministic per seed and differ across seeds", () => {
  const a = rollTraits(5, fakeSeed(0, 5)), b = rollTraits(5, fakeSeed(0, 5)), c = rollTraits(6, fakeSeed(0, 6));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.revealed, true);
});

test("rolling reveal: 1/1s go to seeds under the threshold, in id order, at most seven", () => {
  const { ONE_THRESHOLD } = SOULS;
  const low = (k) => "0x" + (ONE_THRESHOLD - 1n - BigInt(k)).toString(16).padStart(64, "0");
  const high = "0x" + "f".repeat(64);
  const lowIds = new Set([3, 9, 10, 40, 41, 42, 50, 60, 70]); // nine candidates, only the first seven win
  const seedOf = (_b, id) => (lowIds.has(id) ? low(id) : high);
  let r1 = SOULS.assignBatch(1, 20, "0x01", seedOf, 0);
  assert.deepEqual(r1.rows.filter((r) => r.one).map((r) => r.tokenId), [3, 9, 10]);
  const r2 = SOULS.assignBatch(21, 80, "0x02", seedOf, r1.onesUsed);
  assert.deepEqual(r2.rows.filter((r) => r.one).map((r) => [r.tokenId, r.one]), [[40, ONES[3].name], [41, ONES[4].name], [42, ONES[5].name], [50, ONES[6].name]]);
  assert.equal(r2.onesUsed, 7);
  const T = rollTraits(3, r1.rows[2].seed, r1.rows[2].one);
  assert.equal(T.tier, "one of one");
});

test("unobserved cats render in the box and SVG is well-formed", () => {
  const T = unrevealed(12);
  assert.equal(T.revealed, false);
  assert.equal(T.boxed, true);
  const g = catGrid(T, 30, 0);
  assert.equal(g.length, 30);
  const svg = catSVG(rollTraits(9, fakeSeed(0, 9)));
  assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"));
  assert.ok(!/<tspan[^>]*>[^<]*[<&][^<]*<\/tspan>/.test(svg.replace(/&amp;|&lt;|&gt;/g, "")));
});

test("every rolled trait has a label", () => {
  for (let id = 1; id <= 300; id++) {
    const T = rollTraits(id, "0x" + (BigInt(id) * 0x9E3779B97F4A7C15n * 0x100000001B3n).toString(16).padStart(64, "0").slice(-64));
    for (const k of TRAIT_KEYS) assert.ok(LABELS[k][T[k]], `${k}=${T[k]} has no label`);
  }
  for (const o of ONES) for (const k of TRAIT_KEYS) assert.ok(LABELS[k][o[k]], `${o.name} ${k}`);
});

test("animated svg loops 12 frames with no script", () => {
  const svg = catSVG(rollTraits(9, fakeSeed(0, 9)), 34, { frames: 12 });
  assert.equal((svg.match(/<g class="f f\d+">/g) || []).length, 12);
  assert.ok(svg.includes("@keyframes") && !svg.includes("<script"));
  assert.ok(svg.length < 160_000);
});
