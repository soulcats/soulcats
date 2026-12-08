// Data store. Postgres in production (DATABASE_URL); in-memory for `npm run dev`.
// Amounts are HYPE in wei, kept as BigInt in JS and numeric(78,0) in Postgres.
import { cfg } from "./config.js";

const SCHEMA = `
create table if not exists meta (key text primary key, value text not null);
create table if not exists owners (token_id integer primary key, owner text not null, block bigint not null);
create index if not exists owners_owner on owners (owner);
create table if not exists messages (
  id bigserial primary key, token_id integer not null, role text not null, content text not null,
  lane text, model text, cost_usd double precision, cost_wei numeric(78,0), created_at timestamptz not null default now());
create index if not exists messages_token on messages (token_id, id);
create table if not exists usage (epoch integer not null, token_id integer not null, cost_wei numeric(78,0) not null default 0, primary key (epoch, token_id));
create table if not exists allowances (epoch integer not null, token_id integer not null, amount_wei numeric(78,0) not null, primary key (epoch, token_id));
create table if not exists epochs (epoch integer primary key, budget_wei numeric(78,0) not null, allowance_root text not null,
  receipt_root text not null, tx_hash text, posted_at timestamptz not null default now());
alter table messages add column if not exists pq text;
create table if not exists traits (token_id integer primary key, seed text not null, one_name text);
create table if not exists growth (token_id integer primary key, path text not null, chosen_by text not null,
  chosen_at timestamptz not null default now(), chats integer not null default 0, days integer not null default 0, last_day text);
create table if not exists playground (id bigserial primary key, token_id integer not null, kind text not null, title text not null,
  body text not null default '', meta text not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists playground_token on playground (token_id, id);
`;

function memoryStore() {
  const meta = new Map(), owners = new Map(), messages = [], usage = new Map(), allowances = new Map(), epochs = new Map(), traits = new Map(), growth = new Map();
  const pg = []; let pgSeq = 0;
  const pgOut = (x) => (x ? { ...x, meta: JSON.parse(x.meta) } : null);
  let msgId = 0;
  const k = (e, t) => `${e}:${t}`;
  return {
    kind: "memory",
    async init() {},
    async getMeta(key) { return meta.get(key) ?? null; },
    async setMeta(key, value) { meta.set(key, String(value)); },
    async setOwner(tokenId, owner, block) { owners.set(tokenId, { owner: owner.toLowerCase(), block }); },
    async ownedBy(addr) { const a = addr.toLowerCase(); return [...owners].filter(([, o]) => o.owner === a).map(([id]) => id).sort((x, y) => x - y); },
    async addMessage(m) { messages.push({ id: ++msgId, created_at: new Date().toISOString(), ...m }); },
    async history(tokenId, limit) { return messages.filter((m) => m.token_id === tokenId).slice(-limit); },
    async clearHistory(tokenId) { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].token_id === tokenId) messages.splice(i, 1); },
    async addUsage(epoch, tokenId, wei) { usage.set(k(epoch, tokenId), (usage.get(k(epoch, tokenId)) || 0n) + wei); },
    async usageFor(epoch) { return [...usage].filter(([key]) => key.startsWith(`${epoch}:`)).map(([key, wei]) => ({ tokenId: Number(key.split(":")[1]), wei })); },
    async usedBy(epochs_, tokenId) { return epochs_.reduce((s, e) => s + (usage.get(k(e, tokenId)) || 0n), 0n); },
    async setAllowances(epoch, rows) { for (const r of rows) allowances.set(k(epoch, r.tokenId), r.wei); },
    async allowanceSum(epochs_, tokenId) { return epochs_.reduce((s, e) => s + (allowances.get(k(e, tokenId)) || 0n), 0n); },
    async countAllowances(epoch) { return [...allowances.keys()].filter((key) => key.startsWith(`${epoch}:`)).length; },
    async addEpoch(row) { epochs.set(row.epoch, { ...row, posted_at: new Date().toISOString() }); },
    async recentEpochs(n) { return [...epochs.values()].sort((a, b) => b.epoch - a.epoch).slice(0, n); },
    async setTraitSeeds(rows) { for (const r of rows) traits.set(r.tokenId, { seed: r.seed, one: r.one || null }); },
    async traitSeed(tokenId) { return traits.get(tokenId) || null; },
    async allTraitSeeds() { return [...traits].map(([tokenId, v]) => ({ tokenId, ...v })); },
    async growth(tokenId) { return growth.get(tokenId) || null; },
    async allGrowth() { return [...growth].map(([tokenId, g]) => ({ tokenId, ...g })); },
    async setUpbringing(tokenId, path, by) { if (growth.has(tokenId)) return false; growth.set(tokenId, { path, chosen_by: by, chosen_at: new Date().toISOString(), chats: 0, days: 0, last_day: null }); return true; },
    async bumpGrowth(tokenId, day) { const g = growth.get(tokenId); if (!g) return; g.chats++; if (g.last_day !== day) { g.days++; g.last_day = day; } },
    // the cat's playground: notes, files, research. Keyed to the token, so it moves with the NFT.
    async pgList(tokenId) { return pg.filter((x) => x.token_id === tokenId).sort((a, b) => (b.updated_at.localeCompare(a.updated_at)) || b.id - a.id).map(pgOut); },
    async pgGet(tokenId, id) { return pgOut(pg.find((x) => x.token_id === tokenId && x.id === id)); },
    async pgCount(tokenId) { return pg.filter((x) => x.token_id === tokenId).length; },
    async pgAdd(tokenId, it) { const now = new Date().toISOString(); const x = { id: ++pgSeq, token_id: tokenId, kind: it.kind, title: it.title, body: it.body || "", meta: JSON.stringify(it.meta || {}), created_at: now, updated_at: now }; pg.push(x); return pgOut(x); },
    async pgUpdate(tokenId, id, ch) { const x = pg.find((y) => y.token_id === tokenId && y.id === id); if (!x) return null; if (ch.title != null) x.title = ch.title; if (ch.body != null) x.body = ch.body; if (ch.meta != null) x.meta = JSON.stringify(ch.meta); x.updated_at = new Date().toISOString(); return pgOut(x); },
    async pgDelete(tokenId, id) { const i = pg.findIndex((y) => y.token_id === tokenId && y.id === id); if (i < 0) return false; pg.splice(i, 1); return true; },
    async wipeTokens() { owners.clear(); messages.length = 0; usage.clear(); allowances.clear(); traits.clear(); growth.clear(); pg.length = 0; }
  };
}

const pgRow = (x) => ({ id: Number(x.id), kind: x.kind, title: x.title, body: x.body, meta: JSON.parse(x.meta || "{}"), created_at: x.created_at, updated_at: x.updated_at });

async function pgStore(url) {
  const { default: pg } = await import("pg");
  // Railway's private network (*.railway.internal) and local Postgres don't use SSL; public proxies do.
  const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
  const noSsl = process.env.PGSSL === "off" || /^(localhost|127\.0\.0\.1)$/.test(host) || host.endsWith(".railway.internal");
  const pool = new pg.Pool({ connectionString: url, ssl: noSsl ? false : { rejectUnauthorized: false }, max: 5 });
  const q = (text, params) => pool.query(text, params);
  const big = (v) => BigInt(v ?? 0);
  return {
    kind: "postgres",
    async init() { await q(SCHEMA); },
    async getMeta(key) { const r = await q("select value from meta where key=$1", [key]); return r.rows[0]?.value ?? null; },
    async setMeta(key, value) { await q("insert into meta(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [key, String(value)]); },
    async setOwner(tokenId, owner, block) {
      await q("insert into owners(token_id,owner,block) values($1,$2,$3) on conflict(token_id) do update set owner=excluded.owner, block=excluded.block where owners.block <= excluded.block",
        [tokenId, owner.toLowerCase(), String(block)]);
    },
    async ownedBy(addr) { const r = await q("select token_id from owners where owner=$1 order by token_id", [addr.toLowerCase()]); return r.rows.map((x) => x.token_id); },
    async addMessage(m) {
      await q("insert into messages(token_id,role,content,lane,model,cost_usd,cost_wei,pq) values($1,$2,$3,$4,$5,$6,$7,$8)",
        [m.token_id, m.role, m.content, m.lane ?? null, m.model ?? null, m.cost_usd ?? null, m.cost_wei != null ? String(m.cost_wei) : null, m.pq ?? null]);
    },
    async history(tokenId, limit) {
      const r = await q("select * from (select id, token_id, role, content, lane, model, pq, created_at from messages where token_id=$1 order by id desc limit $2) t order by id", [tokenId, limit]);
      return r.rows;
    },
    async clearHistory(tokenId) { await q("delete from messages where token_id=$1", [tokenId]); },
    async addUsage(epoch, tokenId, wei) {
      await q("insert into usage(epoch,token_id,cost_wei) values($1,$2,$3) on conflict(epoch,token_id) do update set cost_wei = usage.cost_wei + excluded.cost_wei", [epoch, tokenId, String(wei)]);
    },
    async usageFor(epoch) { const r = await q("select token_id, cost_wei from usage where epoch=$1", [epoch]); return r.rows.map((x) => ({ tokenId: x.token_id, wei: big(x.cost_wei) })); },
    async usedBy(epochs_, tokenId) { const r = await q("select coalesce(sum(cost_wei),0) s from usage where token_id=$1 and epoch = any($2::int[])", [tokenId, epochs_]); return big(r.rows[0].s); },
    async setAllowances(epoch, rows) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        for (let i = 0; i < rows.length; i += 500) {
          const chunk = rows.slice(i, i + 500), vals = [], params = [];
          chunk.forEach((r, j) => { vals.push(`($1,$${j * 2 + 2},$${j * 2 + 3})`); params.push(r.tokenId, String(r.wei)); });
          await client.query(`insert into allowances(epoch,token_id,amount_wei) values ${vals.join(",")} on conflict do nothing`, [epoch, ...params]);
        }
        await client.query("commit");
      } catch (e) { await client.query("rollback"); throw e; } finally { client.release(); }
    },
    async countAllowances(epoch) { const r = await q("select count(*)::int n from allowances where epoch=$1", [epoch]); return r.rows[0].n; },
    async allowanceSum(epochs_, tokenId) { const r = await q("select coalesce(sum(amount_wei),0) s from allowances where token_id=$1 and epoch = any($2::int[])", [tokenId, epochs_]); return big(r.rows[0].s); },
    async addEpoch(row) {
      await q("insert into epochs(epoch,budget_wei,allowance_root,receipt_root,tx_hash) values($1,$2,$3,$4,$5) on conflict do nothing",
        [row.epoch, String(row.budget_wei), row.allowance_root, row.receipt_root, row.tx_hash ?? null]);
    },
    async recentEpochs(n) { const r = await q("select * from epochs order by epoch desc limit $1", [n]); return r.rows.map((x) => ({ ...x, budget_wei: big(x.budget_wei) })); },
    async setTraitSeeds(rows) {
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500), vals = [], params = [];
        chunk.forEach((r, j) => { vals.push(`($${j * 3 + 1},$${j * 3 + 2},$${j * 3 + 3})`); params.push(r.tokenId, r.seed, r.one || null); });
        await q(`insert into traits(token_id,seed,one_name) values ${vals.join(",")} on conflict(token_id) do update set seed=excluded.seed, one_name=excluded.one_name`, params);
      }
    },
    async traitSeed(tokenId) { const r = await q("select seed, one_name from traits where token_id=$1", [tokenId]); return r.rows[0] ? { seed: r.rows[0].seed, one: r.rows[0].one_name } : null; },
    async allTraitSeeds() { const r = await q("select token_id, seed, one_name from traits"); return r.rows.map((x) => ({ tokenId: x.token_id, seed: x.seed, one: x.one_name })); },
    async growth(tokenId) { const r = await q("select path, chosen_by, chosen_at, chats, days, last_day from growth where token_id=$1", [tokenId]); return r.rows[0] || null; },
    async allGrowth() { const r = await q("select token_id, path, chosen_at, chats, days from growth"); return r.rows.map((x) => ({ tokenId: x.token_id, ...x })); },
    async setUpbringing(tokenId, path, by) {
      const r = await q("insert into growth(token_id,path,chosen_by) values($1,$2,$3) on conflict(token_id) do nothing returning token_id", [tokenId, path, by]);
      return r.rowCount === 1;
    },
    async bumpGrowth(tokenId, day) {
      await q("update growth set chats=chats+1, days=days+(case when last_day is distinct from $2 then 1 else 0 end), last_day=$2 where token_id=$1", [tokenId, day]);
    },
    async pgList(tokenId) { const r = await q("select id, kind, title, body, meta, created_at, updated_at from playground where token_id=$1 order by updated_at desc, id desc", [tokenId]); return r.rows.map(pgRow); },
    async pgGet(tokenId, id) { const r = await q("select id, kind, title, body, meta, created_at, updated_at from playground where token_id=$1 and id=$2", [tokenId, id]); return r.rows[0] ? pgRow(r.rows[0]) : null; },
    async pgCount(tokenId) { const r = await q("select count(*)::int n from playground where token_id=$1", [tokenId]); return r.rows[0].n; },
    async pgAdd(tokenId, it) { const r = await q("insert into playground(token_id,kind,title,body,meta) values($1,$2,$3,$4,$5) returning id, kind, title, body, meta, created_at, updated_at", [tokenId, it.kind, it.title, it.body || "", JSON.stringify(it.meta || {})]); return pgRow(r.rows[0]); },
    async pgUpdate(tokenId, id, ch) {
      const r = await q("update playground set title=coalesce($3,title), body=coalesce($4,body), meta=coalesce($5,meta), updated_at=now() where token_id=$1 and id=$2 returning id, kind, title, body, meta, created_at, updated_at",
        [tokenId, id, ch.title ?? null, ch.body ?? null, ch.meta != null ? JSON.stringify(ch.meta) : null]);
      return r.rows[0] ? pgRow(r.rows[0]) : null;
    },
    async pgDelete(tokenId, id) { const r = await q("delete from playground where token_id=$1 and id=$2", [tokenId, id]); return r.rowCount > 0; },
    async wipeTokens() { await q("truncate owners, messages, usage, allowances, traits, growth, playground"); }
  };
}

/** Token ids belong to one collection. If the collection contract changed (a redeploy), start its data over:
 *  owners, chats, usage, allowances and traits for the old contract's ids would be wrong for the new one. */
const TOKEN_META = ["indexed_block", "batches_synced", "ones_used", "revealed_upto"];
export async function forCollection(s, address) {
  if (!address) return;
  const a = address.toLowerCase(), prev = await s.getMeta("collection");
  if (prev === a) return;
  // also runs when no collection was recorded yet: data written before this check existed may be from an old contract
  await s.wipeTokens();
  for (const k of TOKEN_META) await s.setMeta(k, 0);
  await s.setMeta("indexed_block", cfg.deployBlock > 0n ? cfg.deployBlock - 1n : -1n); // re-index from the deploy block
  console.log(`[store] collection is now ${a} (was ${prev || "unrecorded"}): cleared token data`);
  await s.setMeta("collection", a);
}

let storePromise;
export function getStore() {
  if (!storePromise) {
    storePromise = (async () => {
      const s = cfg.databaseUrl ? await pgStore(cfg.databaseUrl) : memoryStore();
      await s.init();
      await forCollection(s, cfg.soulsAddress);
      return s;
    })();
  }
  return storePromise;
}
