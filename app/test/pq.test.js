import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import * as pq from "../public/pq.js";

test("keccak256 matches known vectors and the SHA3 sponge", () => {
  assert.equal(pq.toHex(pq.keccak256(new Uint8Array())), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(pq.toHex(pq.keccak256(pq.utf8("abc"))), "0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  for (const n of [0, 1, 135, 136, 137, 272, 1000]) {
    const b = randomBytes(n);
    assert.equal(pq.toHex(pq.keccak256(b, 0x06)).slice(2), createHash("sha3-256").update(b).digest("hex"));
  }
  assert.equal(pq.selector("transfer(address,uint256)"), "0xa9059cbb");
});

// Same numbers as contracts/test/QuantumLock.t.sol test_MatchesJsVector
test("WOTS vector matches the Solidity test", () => {
  const seed = pq.keccak256(pq.utf8("qcats test seed"));
  const ctx = { chainId: 31337, contract: "0x0000000000000000000000000000000000000Ca7", tokenId: 7, nonce: 0 };
  const tag = pq.keyTag(ctx), pk = pq.publicKey(seed, tag);
  assert.equal(pq.toHex(tag), "0x3bfd89407ef5852a25648d785bb9917887101e6914646d79be166efb7c74ce3e");
  assert.equal(pq.toHex(pk), "0x90f8b8dea991e7d2b552fa14d801d048be31f654929f342948f7bc96c9b50fe5");
  const nextPk = pq.publicKey(seed, pq.keyTag({ ...ctx, nonce: 1 }));
  const m = pq.digest({ ...ctx, action: pq.ACTION.MOVE, to: "0x000000000000000000000000000000000000bEEF", nextPk });
  assert.equal(pq.toHex(m), "0xf62e1bcc65fc5b488685f743e679c6f9ca276a40eb37c74ec23558511f05597f");
  const sig = pq.sign(seed, tag, m);
  assert.equal(pq.toHex(sig[0]), "0x35ba5f78e4cd83035864e6c8ee4886b17847f0e9aecfd7aa50f8b86964bd352f");
  assert.equal(pq.toHex(pq.recover(tag, m, sig)), pq.toHex(pk));
});

test("WOTS rejects other messages and tampered signatures", () => {
  const seed = pq.newSeed(), tag = pq.keccak256(pq.utf8("t")), pk = pq.toHex(pq.publicKey(seed, tag));
  const m1 = pq.keccak256(pq.utf8("a")), m2 = pq.keccak256(pq.utf8("b")), sig = pq.sign(seed, tag, m1);
  assert.equal(pq.toHex(pq.recover(tag, m1, sig)), pk);
  assert.notEqual(pq.toHex(pq.recover(tag, m2, sig)), pk);
  const bad = sig.slice(); bad[10] = pq.keccak256(bad[10]);
  assert.notEqual(pq.toHex(pq.recover(tag, m1, bad)), pk);
});

test("cat phrase round-trips and catches typos", () => {
  const seed = pq.newSeed(), ph = pq.phraseOf(seed);
  assert.match(ph, /^soulcat-([0-9a-f]{4}-){16}[0-9a-f]{4}$/);
  assert.equal(pq.toHex(pq.seedOf(ph.toUpperCase().replace(/-/g, " "))), pq.toHex(seed));
  const typo = ph.slice(0, 10) + (ph[10] === "0" ? "1" : "0") + ph.slice(11);
  assert.throws(() => pq.seedOf(typo), /typo/);
  assert.throws(() => pq.seedOf(ph.slice(0, -5)), /68 hex/);
});

test("calldata encodes the SoulCats lock functions", () => {
  const sig = Array.from({ length: 67 }, (_, i) => pq.word(i));
  assert.equal(pq.encodeLock(5, "0x" + "ab".repeat(32)).length, 2 + 8 + 64 * 2);
  assert.equal(pq.encodeUnlock(5, sig).length, 2 + 8 + 64 * 68);
  assert.equal(pq.encodeMove(5, "0x" + "cd".repeat(20), new Uint8Array(32), sig).length, 2 + 8 + 64 * 70);
  assert.ok(pq.encodeMove(5, "0x" + "cd".repeat(20), new Uint8Array(32), sig).startsWith(pq.SEL.move + "0".repeat(63) + "5" + "0".repeat(24) + "cd".repeat(20)));
});
