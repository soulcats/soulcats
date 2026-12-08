// Trait lookup and the post-reveal assignment of trait seeds and the seven 1/1s.
import { rollTraits, unrevealed, ONES } from "../public/render.js";

/** Chance that a revealed cat is a 1/1, while any are left: 12 in 3,333, so all 7 almost surely appear. */
export const ONE_THRESHOLD = (2n ** 256n * 12n) / 3333n;

/**
 * Rolling reveal: one batch of ids at a time, in id order. A cat becomes the next unclaimed 1/1 when its
 * seed falls under ONE_THRESHOLD, until all seven are taken. Depends only on earlier ids, so it never changes.
 */
export function assignBatch(firstId, lastId, batchSeed, seedOf, onesUsed) {
  const rows = [];
  for (let id = firstId; id <= lastId; id++) {
    const seed = seedOf(batchSeed, id);
    const one = onesUsed < ONES.length && BigInt(seed) < ONE_THRESHOLD ? ONES[onesUsed++].name : null;
    rows.push({ tokenId: id, seed, one });
  }
  return { rows, onesUsed };
}

export async function traitsFor(store, id) {
  const row = await store.traitSeed(id);
  return row ? rollTraits(id, row.seed, row.one) : unrevealed(id);
}
