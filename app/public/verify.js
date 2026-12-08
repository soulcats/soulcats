import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { $, esc, api, fillStatus, fmt } from "/core.js";
import { selector, word, toHex } from "/pq.js";

const enc = new TextEncoder();
const st = { cfg: null, keys: null };
const ALGS = {
  "ML-DSA-65": { impl: ml_dsa65, slot: "reply" },
  "SLH-DSA-SHA2-128s": { impl: slh_dsa_sha2_128s, slot: "epoch" }
};

export const b64u = {
  dec(s) { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); },
  enc(u8) { let s = ""; for (const x of u8) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
};
const sha256Hex = async (s) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))).slice(2);
const kv = (rows) => `<div class="kv">${rows.map(([k, v]) => `<div>${esc(k)}</div><div>${v}</div>`).join("")}</div>`;
const verdict = (ok, text) => { const v = $("#verdict"); v.className = "verdict " + (ok === true ? "ok" : ok === false ? "bad" : ""); v.textContent = text; };

function showKeys() {
  const k = st.keys;
  if (!k?.enabled) { $("#keys").innerHTML = `<span class="mute">Signing isn't switched on for this server yet.</span>`; return; }
  $("#keys").innerHTML = ["reply", "epoch"].map((s) => `<div><b>${s === "reply" ? "replies" : "epochs"}</b> · ${esc(k[s].alg)} (${esc(k[s].standard)}) · key id <b>${esc(k[s].keyId)}</b></div>`).join("");
}

/** Check a receipt. Returns { ok, payload } and fills the right-hand panel. */
async function check(receipt) {
  $("#detail").innerHTML = "";
  let r = receipt;
  if (typeof r === "string") { try { r = JSON.parse(r); } catch { return verdict(false, "That isn't valid JSON."); } }
  const a = ALGS[r?.alg];
  if (!a || typeof r.payload !== "string" || typeof r.sig !== "string") return verdict(false, "That doesn't look like a Soul Cats receipt (needs alg, keyId, payload and sig).");
  const key = st.keys?.[a.slot];
  if (!key) return verdict(false, "This server has no signing key yet, so there's nothing to check against.");
  if (r.keyId !== key.keyId) return verdict(false, `Signed with key ${r.keyId}, but this server's ${a.slot} key is ${key.keyId}. It was signed by a different key, or the key was rotated.`);
  let ok = false;
  try { ok = a.impl.verify(b64u.dec(r.sig), enc.encode(r.payload), b64u.dec(key.publicKey), { context: enc.encode(key.context) }); } catch { ok = false; }
  let p = null; try { p = JSON.parse(r.payload); } catch {}
  if (!ok) { verdict(false, "✗ Signature does not match. This text was changed, or it wasn't signed by Soul Cats."); }
  else verdict(true, `✓ Valid ${r.alg} signature from key ${r.keyId}. Not one character of this ${p?.kind || "receipt"} has changed since it was signed.`);
  if (p?.kind === "reply") showReply(p, ok);
  else if (p?.kind === "epoch") await showEpoch(p, ok);
  return { ok, p };
}

function showReply(p, ok) {
  $("#detail").innerHTML = kv([
    ["cat", `#${esc(String(p.tokenId).padStart(4, "0"))}${p.name ? " · " + esc(p.name) : ""}`],
    ["when", esc(new Date(p.at).toLocaleString())],
    ["model", `${esc(p.lane)} · ${esc(p.model)}`],
    ["collection", `${esc(p.contract)} · chain ${esc(p.chainId)}`]
  ]) + `<div class="reply">${esc(p.reply)}</div>
    <div class="lbl">optional: check the question</div>
    <input id="promptIn" type="text" placeholder="type the exact message that was sent to the cat" aria-label="Original message">
    <div class="chk" id="promptChk">The receipt holds only a hash of the question, so it stays private.</div>`;
  $("#promptIn").addEventListener("input", async (e) => {
    const h = await sha256Hex(e.target.value), c = $("#promptChk");
    const match = h === p.promptSha256;
    c.className = "chk " + (e.target.value ? (match ? "ok" : "bad") : "");
    c.textContent = !e.target.value ? "The receipt holds only a hash of the question, so it stays private." : match ? "✓ That's the question this reply answered." : "Not a match yet (it must be exact).";
  });
}

async function showEpoch(p, ok) {
  $("#detail").innerHTML = kv([
    ["epoch", esc(p.epoch)],
    ["budget", `${esc(fmt(Number(BigInt(p.budgetWei)) / 1e18))} HYPE`],
    ["cats", esc(p.cats)],
    ["allowance root", `<code>${esc(p.allowanceRoot)}</code>`],
    ["receipt root", `<code>${esc(p.receiptRoot)}</code>`],
    ["tx", st.cfg?.explorer ? `<a href="${esc(st.cfg.explorer)}/tx/${esc(p.tx)}" target="_blank" rel="noopener">${esc(p.tx.slice(0, 18))}… ↗</a>` : esc(p.tx)],
    ["signed", esc(new Date(p.at).toLocaleString())]
  ]) + `<div class="chk" id="chainChk">Checking the Bowl on-chain…</div>`;
  const c = $("#chainChk");
  try {
    // Bowl.epochs(n) -> (uint64 postedAt, uint256 budget, bytes32 allowanceRoot, bytes32 receiptRoot)
    const data = selector("epochs(uint256)") + toHex(word(p.epoch)).slice(2);
    const res = await fetch(st.cfg.rpcUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: p.bowl, data }, "latest"] }) }).then((x) => x.json());
    if (!res.result || res.result.length < 2 + 64 * 4) throw new Error(res.error?.message || "empty");
    const w = res.result.slice(2).match(/.{64}/g);
    const same = BigInt("0x" + w[1]) === BigInt(p.budgetWei) && "0x" + w[2] === p.allowanceRoot.toLowerCase() && "0x" + w[3] === p.receiptRoot.toLowerCase();
    c.className = "chk " + (same ? "ok" : "bad");
    c.textContent = same ? "✓ Matches what the Bowl recorded on-chain for this epoch." : "✗ The Bowl's on-chain record for this epoch is different.";
  } catch (e) { c.textContent = `Couldn't reach the chain to compare (${e.message}).`; }
}

async function fromHash() {
  const h = location.hash;
  let m;
  if ((m = h.match(/^#r=([\w-]+)$/))) {
    const json = new TextDecoder().decode(b64u.dec(m[1]));
    $("#input").value = JSON.stringify(JSON.parse(json), null, 1);
    await check(json);
  } else if ((m = h.match(/^#epoch-(\d+)$/))) await loadEpoch(m[1]);
}
async function loadEpoch(n) {
  try { const r = await api(`/api/epochs/${n}/receipt`); $("#input").value = JSON.stringify(r, null, 1); verdict(null, "Checking… (hash-based signatures take a moment)"); await new Promise((r) => setTimeout(r, 30)); await check(r); }
  catch (e) { verdict(false, e.message); }
}

$("#verifyBtn").addEventListener("click", () => check($("#input").value.trim()));
$("#epochBtn").addEventListener("click", () => { const n = $("#epochIn").value.trim(); if (/^\d+$/.test(n)) loadEpoch(n); });
addEventListener("hashchange", fromHash);

(async () => {
  try { st.cfg = await api("/api/config"); fillStatus(st.cfg, null); } catch { console.warn("server unreachable"); }
  try { st.keys = await api("/api/pq/keys"); } catch { st.keys = null; }
  showKeys();
  await fromHash();
})();
