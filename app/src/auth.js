// Sign-in with a wallet signature. Sessions are HMAC-signed tokens (no server state besides nonces).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { verifyMessage } from "viem";
import { cfg } from "./config.js";

const nonces = new Map(); // address -> { nonce, exp }
const SESSION_MS = 7 * 24 * 3600 * 1000;
const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);

export function messageFor(address, nonce) {
  return `Sign in to Soul Cats\n\nThis only proves you own this wallet. It costs nothing and sends no transaction.\n\nAddress: ${address.toLowerCase()}\nChain: ${cfg.chainId}\nNonce: ${nonce}`;
}

export function issueNonce(address) {
  if (!isAddr(address)) throw Object.assign(new Error("Bad address"), { status: 400 });
  const nonce = randomBytes(12).toString("hex");
  nonces.set(address.toLowerCase(), { nonce, exp: Date.now() + 10 * 60 * 1000 });
  return { message: messageFor(address, nonce) };
}

const sign = (payload) => createHmac("sha256", cfg.sessionSecret).update(payload).digest("base64url");

export async function verifySignIn(address, signature) {
  if (!isAddr(address) || typeof signature !== "string") throw Object.assign(new Error("Bad request"), { status: 400 });
  const entry = nonces.get(address.toLowerCase());
  if (!entry || entry.exp < Date.now()) throw Object.assign(new Error("Sign-in expired. Try again."), { status: 401 });
  const ok = await verifyMessage({ address, message: messageFor(address, entry.nonce), signature });
  if (!ok) throw Object.assign(new Error("Signature did not match"), { status: 401 });
  nonces.delete(address.toLowerCase());
  const payload = Buffer.from(JSON.stringify({ a: address.toLowerCase(), exp: Date.now() + SESSION_MS })).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, address: address.toLowerCase() };
}

/** Returns the signed-in address, or null. */
export function sessionAddress(req) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expect = Buffer.from(sign(payload)), got = Buffer.from(mac);
  if (expect.length !== got.length || !timingSafeEqual(expect, got)) return null;
  try {
    const { a, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return exp > Date.now() && isAddr(a) ? a : null;
  } catch { return null; }
}

// clean old nonces now and then
setInterval(() => { const now = Date.now(); for (const [k, v] of nonces) if (v.exp < now) nonces.delete(k); }, 60_000).unref();
