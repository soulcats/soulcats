// Web service: serves the site from public/ and the JSON API.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, lanes } from "./config.js";
import { read } from "./chain.js";
import { getStore } from "./store.js";
import { issueNonce, verifySignIn, sessionAddress } from "./auth.js";
import { traitsFor } from "./souls.js";
import { chat, available } from "./agent.js";
import { formatHype } from "./econ.js";
import { catSVG, LABELS, TRAIT_KEYS, rollTraits, unrevealed } from "../public/render.js";
import { publicKeys } from "./pqsign.js";
import { growthOf, PATHS } from "./growth.js";
import { KINDS, MAX_ITEMS, clean, research, build } from "./playground.js";
import * as trading from "./trading.js";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const MODULES = fileURLToPath(new URL("../node_modules/", import.meta.url));

// /verify checks signatures in the browser with the same @noble/post-quantum the server signs with.
// Serve just those ES modules (and the versions of their deps that post-quantum itself installed).
const VENDOR = { "post-quantum": ["@noble/post-quantum/"], hashes: ["@noble/post-quantum/node_modules/@noble/hashes/", "@noble/hashes/"], curves: ["@noble/post-quantum/node_modules/@noble/curves/", "@noble/curves/"] };
async function vendorFile(pkg, file) {
  if (!VENDOR[pkg] || !/^[\w-]+(\/[\w-]+)*\.js$/.test(file)) return null;
  for (const dir of VENDOR[pkg]) { try { return await readFile(join(MODULES, dir, file)); } catch {} }
  return null;
}
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };

const send = (res, status, body, headers = {}) => {
  const isStr = typeof body === "string";
  res.writeHead(status, { "Content-Type": isStr ? "text/plain; charset=utf-8" : "application/json", ...headers });
  res.end(isStr ? body : JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
};
const fail = (status, message) => Object.assign(new Error(message), { status });

async function body(req, max = 16_384) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw fail(413, "Request too large"); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw fail(400, "Bad JSON"); }
}

// small caches so a busy page doesn't hammer the RPC
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, exp: Date.now() + ms });
  return value;
}

const rate = new Map();
function limited(key, perMinute) {
  const now = Date.now(), list = (rate.get(key) || []).filter((t) => now - t < 60_000);
  list.push(now); rate.set(key, list);
  return list.length > perMinute;
}

/** Lock state for a cat, cached briefly. A locked, revealed cat wears the lattice crown. */
const pqOf = (id) => cached("pq:" + id, 4000, () => read.pq(id));
const withLock = (T, pq) => ({ ...T, pq, ...(pq.locked && T.revealed ? { crown: "lattice", rolledCrown: T.crown } : {}) });
// growth: a raised cat is drawn at its age (kittens are smaller, crown comes in when grown)
const withGrowth = (T, row) => { const g = growthOf(row); return T.revealed ? { ...T, age: g.age, growth: g } : T; };

const tokenIdFrom = (s, max) => { const n = Number(s); if (!Number.isInteger(n) || n < 1 || n > max) throw fail(404, "No such cat"); return n; };

async function stats(store) {
  return cached("stats", 2000, async () => {
    const [block, minted, mintOpen, obolBalance, totalPaid, epochs, hypeUsd, hypeUsdAt, currentEpoch] = await Promise.all([
      read.block(), read.totalMinted(), read.mintOpen(), read.obolBalance(), read.totalPaid(),
      store.recentEpochs(8), store.getMeta("hype_usd"), store.getMeta("hype_usd_at"), store.getMeta("current_epoch")
    ]);
    return {
      chainId: cfg.chainId, block, minted: Number(minted), maxSupply: cfg.maxSupply, mintOpen,
      obolBalance: formatHype(obolBalance, 2), totalPaid: formatHype(totalPaid, 2),
      currentEpoch: Number(currentEpoch || 0), hypeUsd: hypeUsd ? Number(hypeUsd) : null, hypeUsdAt: hypeUsdAt ? Number(hypeUsdAt) : null,
      revealed: Number((await store.getMeta("revealed_upto")) || 0) > 0,
      revealedUpTo: Number((await store.getMeta("revealed_upto")) || 0),
      epochs: await Promise.all(epochs.map(async (e) => ({ epoch: e.epoch, budget: formatHype(e.budget_wei, 4), postedAt: e.posted_at, tx: e.tx_hash, signed: !!(await store.getMeta(`pq_epoch_${e.epoch}`)) })))
    };
  });
}

async function route(req, res, store) {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const m = (re) => p.match(re);

  if (p === "/healthz") return send(res, 200, "ok");
  if (req.method === "GET" && p === "/api/config") {
    return send(res, 200, {
      chainId: cfg.chainId, chainIdHex: "0x" + cfg.chainId.toString(16), chainName: cfg.chainName, rpcUrl: cfg.publicRpcUrl, explorer: cfg.explorer,
      souls: cfg.soulsAddress, obol: cfg.obolAddress, tokenAddress: cfg.tokenAddress, priceWei: cfg.priceWei.toString(), maxPerTx: cfg.maxPerTx, maxSupply: cfg.maxSupply,
      lanes: Object.fromEntries(Object.entries(lanes).map(([k, v]) => [k, { ...v, model: cfg.models[k] }]))
    });
  }
  if (req.method === "GET" && p === "/api/stats") return send(res, 200, await stats(store));
  // Every minted cat, compactly, for the catroom.
  if (req.method === "GET" && p === "/api/cats") return send(res, 200, await cached("cats", 8000, async () => {
    const minted = Number(await read.totalMinted());
    const seeds = new Map((await store.allTraitSeeds()).map((r) => [r.tokenId, r]));
    const ages = new Map((await store.allGrowth()).map((r) => [r.tokenId, growthOf(r).age]));
    const cats = [];
    for (let id = 1; id <= minted; id++) {
      const r = seeds.get(id), T = r ? rollTraits(id, r.seed, r.one) : unrevealed(id);
      cats.push(T.revealed ? [id, T.name, T.tier, T.coat, T.ears, T.eye, T.crown, T.phase, T.tail, T.lane, ages.get(id) ?? 1] : [id, "", "unobserved"]);
    }
    return { minted, keys: ["id", "name", "tier", "coat", "ears", "eye", "crown", "phase", "tail", "lane", "age"], cats };
  }));
  if (req.method === "GET" && p === "/api/pq/keys") return send(res, 200, publicKeys(), { "Cache-Control": "public, max-age=300" });

  if (req.method === "GET" && p === "/api/rarity") {
    return send(res, 200, await cached("rarity", 60_000, async () => {
      const rows = await store.allTraitSeeds();
      if (!rows.length) return { revealed: false };
      const { rollTraits } = await import("../public/render.js");
      const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0, "one of one": 0 }, ones = [];
      for (const r of rows) { const T = rollTraits(r.tokenId, r.seed, r.one); counts[T.tier]++; if (r.one) ones.push({ id: r.tokenId, name: r.one }); }
      return { revealed: true, counts, ones: ones.sort((a, b) => a.id - b.id) };
    }));
  }

  if (req.method === "POST" && p === "/api/auth/nonce") { const b = await body(req); return send(res, 200, issueNonce(b.address)); }
  if (req.method === "POST" && p === "/api/auth/verify") { const b = await body(req); return send(res, 200, await verifySignIn(b.address, b.signature)); }

  let mm;
  if (req.method === "GET" && (mm = m(/^\/api\/epochs\/(\d+)\/receipt$/))) {
    const r = await store.getMeta(`pq_epoch_${Number(mm[1])}`);
    if (!r) throw fail(404, "No signed receipt for that epoch");
    return send(res, 200, JSON.parse(r), { "Cache-Control": "public, max-age=3600" });
  }
  if (req.method === "GET" && (mm = m(/^\/vendor\/noble\/([\w-]+)\/(.+)$/))) {
    const data = await vendorFile(mm[1], mm[2]);
    if (!data) throw fail(404, "Not found");
    res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "public, max-age=86400" });
    return res.end(data);
  }
  if (req.method === "GET" && (mm = m(/^\/api\/souls\/(\d+)$/))) {
    const minted = Number(await cached("minted", 2000, read.totalMinted));
    const id = tokenIdFrom(mm[1], minted);
    const [T, pq, gr] = await Promise.all([traitsFor(store, id), pqOf(id), store.growth(id)]);
    return send(res, 200, withGrowth(withLock(T, pq), gr), { "Cache-Control": "no-store" });
  }
  // ERC-721 metadata (BASE_URI = SITE_URL/api/meta/)
  if (req.method === "GET" && (mm = m(/^\/api\/meta\/(\d+)$/))) {
    const minted = Number(await cached("minted", 2000, read.totalMinted));
    const id = tokenIdFrom(mm[1], minted);
    const [T, pq, gr] = await Promise.all([traitsFor(store, id), pqOf(id), store.growth(id)]);
    const g = growthOf(gr), cap = (s) => s[0].toUpperCase() + s.slice(1);
    const attrs = [...(T.revealed
      ? [["Lineage", T.lin], ["Lane", T.lane], ...TRAIT_KEYS.map((k) => [k === "eye" ? "Eyes" : k[0].toUpperCase() + k.slice(1), LABELS[k][T[k]]]), ["Rarity", T.tier],
        ...(g.path ? [["Upbringing", g.path === "born" ? "Raised from birth" : "Adopted"]] : []), ["Stage", cap(g.stage)]]
      : [["Status", "In the box"]]), ["Quantum lock", pq.locked ? "Locked" : "Unlocked"]];
    return send(res, 200, {
      name: T.revealed ? `${T.name} #${T.id}` : `Soul Cat #${T.id}`,
      description: "A Soul Cat is an AI agent bound to this token on Elysium. Its compute is paid from the Bowl, a treasury funded by the collection's own fees. Until the reveal, every cat is still in the box.",
      image: `${cfg.siteUrl}/api/image/${T.id}.svg`,
      animation_url: `${cfg.siteUrl}/soul.html?id=${T.id}`,
      external_url: `${cfg.siteUrl}/den#cat-${T.id}`,
      attributes: attrs.map(([trait_type, value]) => ({ trait_type, value }))
    }, { "Cache-Control": "public, max-age=60" });
  }
  if (req.method === "GET" && (mm = m(/^\/api\/image\/(\d+)\.svg$/))) {
    const minted = Number(await cached("minted", 2000, read.totalMinted));
    const id = tokenIdFrom(mm[1], minted);
    const [T, pq, gr] = await Promise.all([traitsFor(store, id), pqOf(id), store.growth(id)]);
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=60" });
    // animated by default (loops in wallets and marketplaces that show `image`); ?still=1 for one frame
    return res.end(catSVG(withGrowth(withLock(T, pq), gr), 34, { frames: url.searchParams.get("still") ? 1 : 12 }));
  }

  // --- signed-in routes
  if (p.startsWith("/api/me") || p.startsWith("/api/chat") || m(/^\/api\/souls\/\d+\/(history|memory|upbringing|playground|trading)(\/.*)?$/)) {
    const addr = sessionAddress(req);
    if (!addr) throw fail(401, "Sign in first");

    if (req.method === "GET" && p === "/api/me/souls") {
      const ids = await store.ownedBy(addr);
      const souls = [];
      for (const id of ids) { const T = await traitsFor(store, id); const a = await available(store, id); const g = growthOf(await store.growth(id)); souls.push({ id, name: T.name, tier: T.tier, revealed: T.revealed, upbringing: g.path, stage: g.stage, availableHype: formatHype(a.available), grantedHype: formatHype(a.granted) }); }
      return send(res, 200, { address: addr, souls });
    }

    const ownerCheck = async (id) => {
      const owner = await read.ownerOf(id);
      if (owner !== addr) throw fail(403, "That cat isn't in your wallet");
    };

    // ---- the playground: the cat's workspace (owner only; it moves with the NFT)
    if ((mm = m(/^\/api\/souls\/(\d+)\/playground(?:\/(.*))?$/))) {
      const id = Number(mm[1]), rest = mm[2] || ""; await ownerCheck(id);
      const T = await traitsFor(store, id);
      const pay = (r) => ({ ...r, availableHype: formatHype(r.availableWei), grantedHype: formatHype(r.grantedWei), costHype: formatHype(r.costWei), availableWei: undefined, grantedWei: undefined, costWei: undefined });
      if (rest === "" && req.method === "GET") return send(res, 200, { tools: Object.keys(KINDS), max: MAX_ITEMS, items: await store.pgList(id) });
      if (rest === "" && req.method === "POST") {
        const b = await body(req, 262_144);
        if ((await store.pgCount(id)) >= MAX_ITEMS) throw fail(400, "The playground is full. Delete something first.");
        return send(res, 201, { item: await store.pgAdd(id, { kind: b.kind, ...clean(b.kind, b) }) });
      }
      if ((rest === "research" || rest === "build") && limited(addr, cfg.chatPerMinute)) throw fail(429, "Slow down a little. Try again in a minute.");
      if (rest === "research" && req.method === "POST") { const b = await body(req, 262_144); return send(res, 200, pay(await research(store, T, b.question))); }
      if (rest === "build" && req.method === "POST") { const b = await body(req, 262_144); return send(res, 200, pay(await build(store, T, { request: b.request, fileId: b.fileId }))); }
      const im = rest.match(/^(\d+)$/);
      if (im) {
        const itemId = Number(im[1]), item = await store.pgGet(id, itemId);
        if (!item) throw fail(404, "Not in this cat's playground");
        if (req.method === "GET") return send(res, 200, { item });
        if (req.method === "PUT") { const b = await body(req, 262_144); return send(res, 200, { item: await store.pgUpdate(id, itemId, clean(item.kind, b, true)) }); }
        if (req.method === "DELETE") { await store.pgDelete(id, itemId); return send(res, 200, { ok: true }); }
      }
      throw fail(404, "Not found");
    }

    // ---- trading: relayed to the cat-trader service. Money moves only on the holder's wallet signature,
    // which the trader checks against SoulCats.ownerOf itself; the session here is just the first gate.
    if ((mm = m(/^\/api\/souls\/(\d+)\/trading(?:\/(\w+))?$/))) {
      const id = Number(mm[1]), rest = mm[2] || ""; await ownerCheck(id);
      if (rest === "" && req.method === "GET") return send(res, 200, await trading.status(id));
      if (req.method === "POST" && ["start", "settings", "withdraw"].includes(rest)) {
        if (limited(addr, cfg.chatPerMinute)) throw fail(429, "Slow down a little. Try again in a minute.");
        const b = await body(req);
        return send(res, 200, await trading[rest](id, b));
      }
      if (rest === "account" && req.method === "GET") return send(res, 200, await trading.account(id));
      if (req.method === "POST" && ["connect", "confirm", "act"].includes(rest)) {
        if (limited(addr, cfg.chatPerMinute * 2)) throw fail(429, "Slow down a little. Try again in a minute.");
        const b = await body(req);
        return send(res, 200, await ({ connect: trading.connectPrepare, confirm: trading.connectConfirm, act: trading.act })[rest](id, b));
      }
      if (req.method === "POST" && rest === "draft") {
        if (limited(addr, cfg.chatPerMinute)) throw fail(429, "Slow down a little. Try again in a minute.");
        const b = await body(req);
        const text = String(b.text || "").trim();
        if (!text || text.length > 600) throw fail(400, "Tell your cat what to trade, in under 600 characters");
        const r = await trading.draft(store, await traitsFor(store, id), text);
        return send(res, 200, { draft: r.draft, model: r.model, costHype: formatHype(r.costWei, 6), availableHype: formatHype(r.availableWei), grantedHype: formatHype(r.grantedWei) });
      }
      if (req.method === "POST" && rest === "review") {
        if (limited(addr, cfg.chatPerMinute)) throw fail(429, "Slow down a little. Try again in a minute.");
        const T = await traitsFor(store, id);
        const r = await trading.review(store, T);
        return send(res, 200, { policy: r.policy, model: r.model, costHype: formatHype(r.costWei, 6), availableHype: formatHype(r.availableWei), grantedHype: formatHype(r.grantedWei) });
      }
      throw fail(404, "Not found");
    }

    if ((mm = m(/^\/api\/souls\/(\d+)\/history$/)) && req.method === "GET") {
      const id = Number(mm[1]); await ownerCheck(id);
      const h = await store.history(id, 50);
      return send(res, 200, { messages: h.map((x) => ({ role: x.role, content: x.content, lane: x.lane, model: x.model, at: x.created_at, pq: x.pq ? JSON.parse(x.pq) : null })) });
    }
    if ((mm = m(/^\/api\/souls\/(\d+)\/memory$/)) && req.method === "DELETE") {
      const id = Number(mm[1]); await ownerCheck(id);
      await store.clearHistory(id);
      return send(res, 200, { ok: true });
    }
    // raise from birth or adopt: once per cat, by the wallet holding it, after its box has opened
    if ((mm = m(/^\/api\/souls\/(\d+)\/upbringing$/)) && req.method === "POST") {
      const id = Number(mm[1]); await ownerCheck(id);
      const b = await body(req), path = String(b.path || "");
      if (!PATHS.includes(path)) throw fail(400, "Choose born or adopted");
      const T = await traitsFor(store, id);
      if (!T.revealed) throw fail(409, "Its box hasn't opened yet. Try again in a few seconds.");
      if (!(await store.setUpbringing(id, path, addr))) throw fail(409, "This cat's upbringing was already chosen");
      cache.delete?.("cats");
      return send(res, 200, { ok: true, growth: growthOf(await store.growth(id)) });
    }
    if (p === "/api/chat" && req.method === "POST") {
      if (limited(addr, cfg.chatPerMinute)) throw fail(429, "Slow down a little. Try again in a minute.");
      const b = await body(req);
      const id = Number(b.tokenId), message = String(b.message || "").trim();
      if (!Number.isInteger(id) || id < 1) throw fail(400, "Pick a cat");
      if (!message || message.length > 2000) throw fail(400, "Message must be 1 to 2,000 characters");
      await ownerCheck(id);
      const [T0, pq] = await Promise.all([traitsFor(store, id), pqOf(id)]);
      const r = await chat(store, withLock(T0, pq), message);
      const growth = growthOf(await store.growth(id));
      return send(res, 200, { reply: r.reply, lane: r.lane, model: r.model, tokens: r.tokens, costHype: formatHype(r.costWei, 6), availableHype: formatHype(r.availableWei), grantedHype: formatHype(r.grantedWei), pq: r.pq, growth });
    }
  }

  // A public page per cat for sharing: the animated cat, plus a link card for X and friends.
  if (req.method === "GET" && (mm = m(/^\/cat\/(\d+)\/?$/))) {
    const minted = Number(await cached("minted", 2000, read.totalMinted));
    const id = tokenIdFrom(mm[1], minted);
    const html = await catPage(await traitsFor(store, id));
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "public, max-age=60" });
    return res.end(req.method === "HEAD" ? undefined : html);
  }

  if (p.startsWith("/api/")) throw fail(404, "Not found");

  // --- static files
  if (req.method !== "GET" && req.method !== "HEAD") throw fail(405, "Method not allowed");
  // the hub used to be called Awaken: old links (and wallet/marketplace metadata) land in the Den
  if (p === "/awaken" || p === "/awaken/" || p === "/awaken.html") {
    res.writeHead(301, { Location: "/den" + url.search });
    return res.end();
  }
  let rel = normalize(decodeURIComponent(p === "/den" || p === "/den/" ? "/awaken.html" : p)).replace(/^([/\\])+/, "") || "index.html";
  if (!extname(rel)) rel = rel.replace(/\/$/, "") + ".html"; // /awaken -> awaken.html
  const file = join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) throw fail(403, "Forbidden");
  try {
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": extname(file) === ".html" ? "no-cache" : "public, max-age=300" });
    return res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    throw fail(404, "Not found");
  }
}

export async function startWeb() {
  const store = await getStore();
  const server = http.createServer(async (req, res) => {
    try {
      await route(req, res, store);
    } catch (e) {
      const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
      if (status >= 500) console.error("[web]", req.method, req.url, e);
      if (!res.headersSent) send(res, status, { error: status >= 500 && !e.status ? "Something went wrong" : e.message });
      else res.end();
    }
  });
  await new Promise((r) => server.listen(cfg.port, r));
  console.log(`[web] listening on :${cfg.port} · chain ${cfg.chainId} · store ${store.kind}`);
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) startWeb();

const htmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** soul.html with link-card tags for one cat, so a shared /cat/12 link previews nicely. */
export async function catPage(T) {
  const tpl = await readFile(join(PUBLIC, "soul.html"), "utf8");
  const no = String(T.id).padStart(4, "0");
  const title = T.revealed ? `${T.name} · Soul Cat #${no}` : `Soul Cat #${no}`;
  const eye = LABELS.eye[T.eye] || T.eye;
  const desc = T.revealed
    ? `${T.tier} · ${LABELS.coat[T.coat]} coat · ${/-eyed$/.test(eye) ? eye : eye + " eyes"}${T.crown !== "none" ? " · " + LABELS.crown[T.crown] : ""}. An AI agent on Elysium that talks, remembers and grows up.`
    : "Still in the box. Every Soul Cat is an AI agent on Elysium that talks, remembers and grows up.";
  const url = `${cfg.siteUrl}/cat/${T.id}`, img = `${cfg.siteUrl}/og.png`;
  const meta = [
    `<meta name="description" content="${htmlEsc(desc)}">`,
    `<meta property="og:type" content="website">`, `<meta property="og:url" content="${htmlEsc(url)}">`,
    `<meta property="og:title" content="${htmlEsc(title)}">`, `<meta property="og:description" content="${htmlEsc(desc)}">`,
    `<meta property="og:image" content="${htmlEsc(img)}">`, `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${htmlEsc(title)}">`, `<meta name="twitter:description" content="${htmlEsc(desc)}">`,
    `<meta name="twitter:image" content="${htmlEsc(img)}">`
  ].join("\n");
  return tpl.replace("<title>Soul Cat</title>", `<title>${htmlEsc(title)}</title>\n${meta}`);
}
