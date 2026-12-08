import { createPublicClient, createWalletClient, http, defineChain, parseAbi, parseAbiItem, keccak256, encodeAbiParameters } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { cfg } from "./config.js";

export const chain = defineChain({
  id: cfg.chainId,
  name: cfg.chainName,
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [cfg.rpcUrl] } }
});

export const soulsAbi = parseAbi([
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function totalMinted() view returns (uint256)",
  "function mintOpen() view returns (bool)",
  "function mintEnded() view returns (bool)",
  "function revealedUpTo() view returns (uint256)",
  "function pendingEnd() view returns (uint256)",
  "function pendingBlock() view returns (uint256)",
  "function seedCommit() view returns (bytes32)",
  "function batchCount() view returns (uint256)",
  "function batchAt(uint256 i) view returns (uint256 firstId, uint256 lastId, bytes32 seed)",
  "function scheduleReveal()",
  "function reveal(bytes32 seed, bytes32 nextCommit)",
  "error NotRevealer()", "error NothingToReveal()", "error RevealPending()", "error RevealNotReady()",
  "error RevealExpired()", "error BadSeed()", "error BadCommit()",
  "function pqKey(uint256 tokenId) view returns (bytes32)",
  "function pqNonce(uint256 tokenId) view returns (uint256)"
]);

export const obolAbi = parseAbi([
  "function currentEpoch() view returns (uint256)",
  "function maxEpochBps() view returns (uint256)",
  "function maxEpochBudget() view returns (uint256)",
  "function totalPaid() view returns (uint256)",
  "function paused() view returns (bool)",
  "function epochs(uint256) view returns (uint64 postedAt, uint256 budget, bytes32 allowanceRoot, bytes32 receiptRoot)",
  "function postEpoch(uint256 epoch, uint256 budget, bytes32 allowanceRoot, bytes32 receiptRoot)"
]);

export const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)");

export const pub = createPublicClient({ chain, transport: http(cfg.rpcUrl) });

const souls = (functionName, args) => pub.readContract({ address: cfg.soulsAddress, abi: soulsAbi, functionName, args });
const obol = (functionName, args) => pub.readContract({ address: cfg.obolAddress, abi: obolAbi, functionName, args });

export const read = {
  block: () => pub.getBlockNumber(),
  totalMinted: () => souls("totalMinted"),
  mintOpen: () => souls("mintOpen"),
  revealedUpTo: () => souls("revealedUpTo"),
  pendingBlock: () => souls("pendingBlock"),
  seedCommit: () => souls("seedCommit"),
  batchCount: () => souls("batchCount"),
  batchAt: async (i) => { const [firstId, lastId, seed] = await souls("batchAt", [BigInt(i)]); return { firstId: Number(firstId), lastId: Number(lastId), seed }; },
  ownerOf: async (id) => { try { return (await souls("ownerOf", [BigInt(id)])).toLowerCase(); } catch { return null; } },
  /** Quantum lock state. Contracts without the lock read as unlocked. */
  pq: async (id) => {
    try {
      const [key, nonce] = await Promise.all([souls("pqKey", [BigInt(id)]), souls("pqNonce", [BigInt(id)])]);
      return { locked: /[1-9a-f]/i.test(key.slice(2)), key, nonce: Number(nonce) };
    } catch { return { locked: false, key: null, nonce: 0, unknown: true }; }
  },
  obolBalance: () => pub.getBalance({ address: cfg.obolAddress }),
  currentEpoch: () => obol("currentEpoch"),
  maxEpochBps: () => obol("maxEpochBps"),
  totalPaid: () => obol("totalPaid"),
  paused: () => obol("paused"),
  epoch: async (n) => { const [postedAt, budget, allowanceRoot, receiptRoot] = await obol("epochs", [BigInt(n)]); return { postedAt, budget, allowanceRoot, receiptRoot }; }
};

/** Same as SoulCats.traitSeed(id): keccak256(abi.encode(batchSeed, id)). Computed locally to avoid one call per cat. */
export const traitSeedOf = (batchSeed, id) =>
  keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [batchSeed, BigInt(id)]));

/** Rolling reveal seeds: batch n uses keccak256(abi.encode(master, n)); the contract holds commit(seed of the next batch). */
export const batchSeedOf = (master, n) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [master, BigInt(n)]));
export const commitOf = (seed) => keccak256(encodeAbiParameters([{ type: "bytes32" }], [seed]));

export function revealerWallet() {
  if (!cfg.revealerKey) throw new Error("REVEALER_PRIVATE_KEY is not set");
  return createWalletClient({ account: privateKeyToAccount(cfg.revealerKey), chain, transport: http(cfg.rpcUrl) });
}

export function keeperWallet() {
  if (!cfg.keeperKey) throw new Error("KEEPER_PRIVATE_KEY is not set");
  const account = privateKeyToAccount(cfg.keeperKey);
  return createWalletClient({ account, chain, transport: http(cfg.rpcUrl) });
}

export const hashText = (s) => keccak256(new TextEncoder().encode(s));
