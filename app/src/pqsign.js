// Post-quantum receipts. Every cat reply is signed with ML-DSA-65 (FIPS 204, lattice) and every
// Bowl epoch with SLH-DSA-SHA2-128s (FIPS 205, hash-based). Anyone can check them at /verify.
//
// A receipt is { alg, keyId, payload, sig }: payload is the exact JSON string that was signed,
// so verifiers never have to re-serialize anything. Both keys come from PQ_SIGNING_SEED.
import { createHash } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { cfg } from "./config.js";

const enc = new TextEncoder();
export const CONTEXT = { reply: "SOULCATS-reply-v1", epoch: "SOULCATS-epoch-v1" };
const b64 = (u8) => Buffer.from(u8).toString("base64url");
const digest = (alg, ...parts) => { const h = createHash(alg); for (const p of parts) h.update(p); return new Uint8Array(h.digest()); };
const keyId = (pk) => createHash("sha256").update(pk).digest("hex").slice(0, 16);
export const sha256Hex = (s) => createHash("sha256").update(s).digest("hex");

let keys;
function load() {
  if (keys !== undefined) return keys;
  // tolerate what a paste usually adds: spaces, a trailing newline, quotes, a 0x prefix
  const raw = (cfg.pqSigningSeed || "").trim().replace(/^["']|["']$/g, "").trim().replace(/^0x/i, "");
  if (!raw) return (keys = null);
  if (!/^[0-9a-f]{64,}$/i.test(raw)) {
    // never take chat down over this: run unsigned and say why
    console.error(`[pq] PQ_SIGNING_SEED is set but isn't hex (${raw.length} chars, expected 64+ of 0-9a-f). Signing is OFF. Generate one with: openssl rand -hex 32`);
    return (keys = null);
  }
  const seed = Buffer.from(raw, "hex");
  const ml = ml_dsa65.keygen(digest("sha256", "qcats/ml-dsa-65/", seed));
  const slh = slh_dsa_sha2_128s.keygen(digest("sha512", "qcats/slh-dsa-sha2-128s/", seed).slice(0, 48));
  keys = { ml: { ...ml, id: keyId(ml.publicKey) }, slh: { ...slh, id: keyId(slh.publicKey) } };
  return keys;
}

export const pqEnabled = () => !!load();

export function publicKeys() {
  const k = load();
  if (!k) return { enabled: false };
  return {
    enabled: true,
    reply: { alg: "ML-DSA-65", standard: "FIPS 204", context: CONTEXT.reply, keyId: k.ml.id, publicKey: b64(k.ml.publicKey) },
    epoch: { alg: "SLH-DSA-SHA2-128s", standard: "FIPS 205", context: CONTEXT.epoch, keyId: k.slh.id, publicKey: b64(k.slh.publicKey) }
  };
}

/** Sign one cat reply. Returns null when signing is off (no PQ_SIGNING_SEED). */
export function signReply({ tokenId, name, lane, model, prompt, reply }) {
  const k = load();
  if (!k) return null;
  const payload = JSON.stringify({
    v: 1, kind: "reply", chainId: cfg.chainId, contract: cfg.soulsAddress.toLowerCase(), tokenId, name,
    at: new Date().toISOString(), lane, model, promptSha256: sha256Hex(prompt), reply
  });
  const sig = ml_dsa65.sign(enc.encode(payload), k.ml.secretKey, { context: enc.encode(CONTEXT.reply) });
  return { alg: "ML-DSA-65", keyId: k.ml.id, payload, sig: b64(sig) };
}

/** Sign one posted epoch (a second or two of CPU: hash-based signing is slow by design). */
export function signEpoch({ epoch, budgetWei, allowanceRoot, receiptRoot, tx, cats }) {
  const k = load();
  if (!k) return null;
  const payload = JSON.stringify({
    v: 1, kind: "epoch", chainId: cfg.chainId, bowl: cfg.obolAddress.toLowerCase(), epoch,
    budgetWei: String(budgetWei), allowanceRoot, receiptRoot, tx, cats, at: new Date().toISOString()
  });
  const sig = slh_dsa_sha2_128s.sign(enc.encode(payload), k.slh.secretKey, { context: enc.encode(CONTEXT.epoch) });
  return { alg: "SLH-DSA-SHA2-128s", keyId: k.slh.id, payload, sig: b64(sig) };
}

/** Server-side check, same as /verify does in the browser. */
export function verifyReceipt(r) {
  const k = load();
  if (!k || !r?.payload || !r?.sig) return false;
  const sig = new Uint8Array(Buffer.from(r.sig, "base64url")), msg = enc.encode(r.payload);
  if (r.alg === "ML-DSA-65") return ml_dsa65.verify(sig, msg, k.ml.publicKey, { context: enc.encode(CONTEXT.reply) });
  if (r.alg === "SLH-DSA-SHA2-128s") return slh_dsa_sha2_128s.verify(sig, msg, k.slh.publicKey, { context: enc.encode(CONTEXT.epoch) });
  return false;
}
