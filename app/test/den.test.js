// The hub is the Den: /den serves it, and old /awaken links (shared posts, NFT metadata) redirect there.
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.DATABASE_URL;
process.env.PORT = "3977";
const { startWeb } = await import("../src/web.js");

test("/den serves the hub and /awaken redirects to it", async (t) => {
  const server = await startWeb();
  t.after(() => server.close());
  const den = await fetch("http://127.0.0.1:3977/den");
  assert.equal(den.status, 200);
  assert.match(await den.text(), /<title>Den · Soul Cats<\/title>/);
  const old = await fetch("http://127.0.0.1:3977/awaken?demo", { redirect: "manual" });
  assert.equal(old.status, 301);
  assert.equal(old.headers.get("location"), "/den?demo");
});
