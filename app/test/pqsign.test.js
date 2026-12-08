import { test } from "node:test";
import assert from "node:assert/strict";

process.env.PQ_SIGNING_SEED = "22".repeat(32);
process.env.QCATS_ADDRESS = "0x00000000000000000000000000000000000ca7ca";
process.env.BOWL_ADDRESS = "0x00000000000000000000000000000000000b0b1e";
const { signReply, signEpoch, verifyReceipt, publicKeys, sha256Hex } = await import("../src/pqsign.js");

test("replies are signed with ML-DSA-65 and tampering is caught", () => {
  const r = signReply({ tokenId: 3, name: "Karr", lane: "muse", model: "claude-sonnet-5-5", prompt: "hello", reply: "Two eyes, one box." });
  assert.equal(r.alg, "ML-DSA-65");
  assert.equal(r.keyId, publicKeys().reply.keyId);
  assert.ok(verifyReceipt(r));
  const p = JSON.parse(r.payload);
  assert.equal(p.promptSha256, sha256Hex("hello"));
  assert.equal(p.contract, process.env.QCATS_ADDRESS);
  assert.ok(!verifyReceipt({ ...r, payload: r.payload.replace("Two", "Three") }));
});

test("epochs are signed with SLH-DSA and keys are stable for a seed", () => {
  const r = signEpoch({ epoch: 4, budgetWei: 123n, allowanceRoot: "0x" + "11".repeat(32), receiptRoot: "0x" + "22".repeat(32), tx: "0x" + "33".repeat(32), cats: 10 });
  assert.equal(r.alg, "SLH-DSA-SHA2-128s");
  assert.ok(verifyReceipt(r));
  assert.equal(JSON.parse(r.payload).budgetWei, "123");
  assert.ok(!verifyReceipt({ ...r, payload: r.payload.replace('"epoch":4', '"epoch":5') }));
  assert.match(publicKeys().epoch.keyId, /^[0-9a-f]{16}$/);
});
