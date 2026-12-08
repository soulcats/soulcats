// Soul Cats quantum lock: hash-based one-time signatures (WOTS, w=16) over keccak256.
// Runs in the browser and in Node. Must match contracts/src/Wots.sol byte for byte.
//
//   tag   = keccak256(abi.encode(chainId, contract, tokenId, nonce))      one key per (cat, nonce)
//   sk_i  = keccak256(seed ‖ tag ‖ uint8 i)                               never leaves the browser
//   step  = keccak256(tag ‖ uint8 i ‖ uint8 j ‖ x)                         66 bytes
//   pk    = keccak256(end_0 ‖ … ‖ end_66)
//   msg   = keccak256(abi.encode(DOMAIN, chainId, contract, tokenId, nonce, action, to, nextPk))
//
// Security rests only on keccak256 preimage resistance (128-bit against Grover), so a
// quantum computer that breaks ECDSA still can't move a locked cat.

// ---------------------------------------------------------------- keccak-f[1600], 32-bit lanes

const RC = [
  [0x00000001, 0x00000000], [0x00008082, 0x00000000], [0x0000808a, 0x80000000], [0x80008000, 0x80000000],
  [0x0000808b, 0x00000000], [0x80000001, 0x00000000], [0x80008081, 0x80000000], [0x00008009, 0x80000000],
  [0x0000008a, 0x00000000], [0x00000088, 0x00000000], [0x80008009, 0x00000000], [0x8000000a, 0x00000000],
  [0x8000808b, 0x00000000], [0x0000008b, 0x80000000], [0x00008089, 0x80000000], [0x00008003, 0x80000000],
  [0x00008002, 0x80000000], [0x00000080, 0x80000000], [0x0000800a, 0x00000000], [0x8000000a, 0x80000000],
  [0x80008081, 0x80000000], [0x00008080, 0x80000000], [0x80000001, 0x00000000], [0x80008008, 0x80000000]
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function permute(s) {
  const C = new Uint32Array(10), B = new Uint32Array(50);
  for (let r = 0; r < 24; r++) {
    for (let x = 0; x < 5; x++) {
      C[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40];
      C[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41];
    }
    for (let x = 0; x < 5; x++) {
      const p = (x + 4) % 5, n = (x + 1) % 5;
      const lo = C[2 * p] ^ ((C[2 * n] << 1) | (C[2 * n + 1] >>> 31));
      const hi = C[2 * p + 1] ^ ((C[2 * n + 1] << 1) | (C[2 * n] >>> 31));
      for (let y = 0; y < 25; y += 5) { s[2 * (x + y)] ^= lo; s[2 * (x + y) + 1] ^= hi; }
    }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
      const i = x + 5 * y, k = ROT[i], lo = s[2 * i], hi = s[2 * i + 1];
      let a, b;
      if (k === 0) { a = lo; b = hi; }
      else if (k < 32) { a = (lo << k) | (hi >>> (32 - k)); b = (hi << k) | (lo >>> (32 - k)); }
      else if (k === 32) { a = hi; b = lo; }
      else { const m = k - 32; a = (hi << m) | (lo >>> (32 - m)); b = (lo << m) | (hi >>> (32 - m)); }
      const d = y + 5 * ((2 * x + 3 * y) % 5);
      B[2 * d] = a; B[2 * d + 1] = b;
    }
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) {
      const i = 2 * (x + y), j = 2 * (((x + 1) % 5) + y), k = 2 * (((x + 2) % 5) + y);
      s[i] = B[i] ^ (~B[j] & B[k]);
      s[i + 1] = B[i + 1] ^ (~B[j + 1] & B[k + 1]);
    }
    s[0] ^= RC[r][0]; s[1] ^= RC[r][1];
  }
}

/** keccak256 (pad 0x01) by default; pad 0x06 gives NIST SHA3-256, used only to test the sponge. */
export function keccak256(bytes, pad = 0x01) {
  const rate = 136, s = new Uint32Array(50);
  const blocks = Math.floor(bytes.length / rate) + 1;
  const buf = new Uint8Array(blocks * rate);
  buf.set(bytes);
  buf[bytes.length] ^= pad;
  buf[buf.length - 1] ^= 0x80;
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < rate / 4; i++) {
      const o = b * rate + 4 * i;
      s[i] ^= buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24);
    }
    permute(s);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { const w = s[i]; out[4 * i] = w; out[4 * i + 1] = w >>> 8; out[4 * i + 2] = w >>> 16; out[4 * i + 3] = w >>> 24; }
  return out;
}

// ---------------------------------------------------------------- bytes

export const toHex = (b) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export function fromHex(h) {
  const s = h.replace(/^0x/i, "");
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error("bad hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}
export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** 32-byte big-endian word from a bigint, number, 0x-hex address or bytes32. */
export function word(v) {
  if (v instanceof Uint8Array) { if (v.length > 32) throw new Error("too long"); const w = new Uint8Array(32); w.set(v, 32 - v.length); return w; }
  if (typeof v === "string") return word(fromHex(v));
  let n = BigInt(v); const w = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { w[i] = Number(n & 0xffn); n >>= 8n; }
  return w;
}
export const utf8 = (s) => new TextEncoder().encode(s);
export const selector = (sig) => toHex(keccak256(utf8(sig)).slice(0, 4));

// ---------------------------------------------------------------- WOTS

export const W = 16, LEN1 = 64, LEN2 = 3, LEN = LEN1 + LEN2;
export const ACTION = { UNLOCK: 1, MOVE: 2 };
export const DOMAIN = keccak256(utf8("SOULCATS-PQ-v1"));

export const keyTag = ({ chainId, contract, tokenId, nonce }) =>
  keccak256(concat(word(chainId), word(contract), word(tokenId), word(nonce)));

export const digest = ({ chainId, contract, tokenId, nonce, action, to = "0x" + "00".repeat(20), nextPk = new Uint8Array(32) }) =>
  keccak256(concat(DOMAIN, word(chainId), word(contract), word(tokenId), word(nonce), word(action), word(to), word(nextPk)));

/** 64 base-16 digits of the message, then a 3-digit checksum, so no forgery can only advance chains. */
export function digits(m) {
  const d = new Array(LEN);
  let csum = 0;
  for (let k = 0; k < LEN1; k++) { d[k] = k % 2 ? m[k >> 1] & 15 : m[k >> 1] >> 4; csum += 15 - d[k]; }
  d[64] = (csum >> 8) & 15; d[65] = (csum >> 4) & 15; d[66] = csum & 15;
  return d;
}

function chain(tag, i, x, from, to) {
  const buf = new Uint8Array(66);
  buf.set(tag, 0); buf[32] = i;
  for (let j = from; j < to; j++) { buf[33] = j; buf.set(x, 34); x = keccak256(buf); }
  return x;
}
const sk = (seed, tag, i) => keccak256(concat(seed, tag, Uint8Array.of(i)));

export function publicKey(seed, tag) {
  const ends = new Uint8Array(LEN * 32);
  for (let i = 0; i < LEN; i++) ends.set(chain(tag, i, sk(seed, tag, i), 0, W - 1), 32 * i);
  return keccak256(ends);
}

/** Deterministic: signing the same message twice gives the same signature. Never sign two different messages with one tag. */
export function sign(seed, tag, m) {
  const d = digits(m);
  return d.map((di, i) => chain(tag, i, sk(seed, tag, i), 0, di));
}

/** What the contract does: walk each chain to its end and hash the ends. Compare to the stored key. */
export function recover(tag, m, sig) {
  const d = digits(m), ends = new Uint8Array(LEN * 32);
  for (let i = 0; i < LEN; i++) ends.set(chain(tag, i, sig[i], d[i], W - 1), 32 * i);
  return keccak256(ends);
}

// ---------------------------------------------------------------- cat phrase (32 random bytes + 2-byte check)

export function newSeed() {
  const s = new Uint8Array(32);
  globalThis.crypto.getRandomValues(s);
  return s;
}
export function phraseOf(seed) {
  const hex = toHex(concat(seed, keccak256(seed).slice(0, 2))).slice(2);
  return "soulcat-" + hex.match(/.{4}/g).join("-");
}
export function seedOf(phrase) {
  const hex = String(phrase).trim().toLowerCase().replace(/^soulcat/, "").replace(/[^0-9a-f]/g, "");
  if (hex.length !== 68) throw new Error("A cat phrase has 68 hex characters after soulcat-. Check for a missing group.");
  const b = fromHex(hex), seed = b.slice(0, 32), chk = keccak256(seed).slice(0, 2);
  if (chk[0] !== b[32] || chk[1] !== b[33]) throw new Error("That phrase has a typo: its check digits don't match.");
  return seed;
}

// ---------------------------------------------------------------- calldata for SoulCats

export const SEL = {
  lock: selector("quantumLock(uint256,bytes32)"),
  unlock: selector("quantumUnlock(uint256,bytes32[67])"),
  move: selector("quantumTransfer(uint256,address,bytes32,bytes32[67])"),
  pqKey: selector("pqKey(uint256)"),
  pqNonce: selector("pqNonce(uint256)")
};
const call = (sel, ...words) => sel + toHex(concat(...words)).slice(2);
export const encodeLock = (tokenId, pk) => call(SEL.lock, word(tokenId), word(pk));
export const encodeUnlock = (tokenId, sig) => call(SEL.unlock, word(tokenId), ...sig);
export const encodeMove = (tokenId, to, nextPk, sig) => call(SEL.move, word(tokenId), word(to), word(nextPk), ...sig);
