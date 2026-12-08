// A shared /cat/N link gets a page with link-card tags for that cat, safely escaped.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
const { catPage } = await import("../src/web.js");
const { rollTraits, unrevealed } = await import("../public/render.js");

test("a revealed cat's page carries its name, traits and the card image", async () => {
  const T = rollTraits(12, "0x" + "ab".repeat(32));
  const html = await catPage(T);
  assert.match(html, new RegExp(`<title>${T.name} · Soul Cat #0012</title>`));
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta property="og:image" content="[^"]*\/og\.png">/);
  assert.match(html, /<meta property="og:url" content="[^"]*\/cat\/12">/);
  assert.match(html, /An AI agent on Elysium/);
});

test("an unopened cat's page says it's still in the box", async () => {
  const html = await catPage(unrevealed(7));
  assert.match(html, /<title>Soul Cat #0007<\/title>/);
  assert.match(html, /Still in the box/);
});

test("names are escaped into the tags", async () => {
  const html = await catPage({ ...rollTraits(3, "0x" + "cd".repeat(32)), name: `Mo"<b>` });
  assert.ok(!html.includes(`Mo"<b>`));
  assert.ok(html.includes("Mo&quot;&lt;b&gt;"));
});
