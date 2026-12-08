// Allowance math. Pure functions, unit-tested in test/econ.test.js.

const WEI = 10n ** 18n;

/** Epochs whose allowances a soul can still spend: the current one plus up to (rollover-1) before it. Epoch 0 = before the first post. */
export function epochWindow(current, rollover) {
  if (current <= 0) return [0];
  const from = Math.max(1, current - rollover + 1), out = [];
  for (let e = from; e <= current; e++) out.push(e);
  return out;
}

/**
 * Split an epoch budget across souls: basePct% evenly, the rest by last epoch's usage.
 * If nobody used anything, the activity share is split evenly too. Rounds down; dust stays unallocated.
 */
export function allocate(budget, tokenIds, usageRows, basePct = 40) {
  const n = BigInt(tokenIds.length);
  if (n === 0n || budget <= 0n) return tokenIds.map((tokenId) => ({ tokenId, wei: 0n }));
  const basePool = (budget * BigInt(basePct)) / 100n;
  const actPool = budget - basePool;
  const each = basePool / n;
  const used = new Map(usageRows.map((r) => [r.tokenId, r.wei]));
  const total = tokenIds.reduce((s, id) => s + (used.get(id) || 0n), 0n);
  return tokenIds.map((tokenId) => {
    const act = total > 0n ? (actPool * (used.get(tokenId) || 0n)) / total : actPool / n;
    return { tokenId, wei: each + act };
  });
}

/** Model bills are in USD; allowances are in HYPE. */
export function usdToWei(usd, hypeUsd) {
  if (!(usd > 0)) return 0n;
  const price = hypeUsd > 0 ? hypeUsd : 1;
  return BigInt(Math.ceil((usd / price) * 1e18));
}

export function formatHype(wei, digits = 4) {
  const neg = wei < 0n, w = neg ? -wei : wei;
  const whole = w / WEI, frac = (w % WEI).toString().padStart(18, "0").slice(0, digits);
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

export const hypeToWei = (h) => BigInt(Math.round(h * 1e9)) * 10n ** 9n;
