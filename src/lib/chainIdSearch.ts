/**
 * Find the post whose chain comment id is `target` among `items` sorted oldest → newest.
 *
 * No Steem API looks a post up by its chain id, but ids are assigned in creation order, so this
 * runs a k-ary search: each round fetches `fanout` ids in parallel and narrows the range, so a few
 * hundred posts take ~3 rounds. Dependency-free: shared by the SPA and server/pages.ts.
 */
export async function searchByChainId<T>(
  items: T[],
  chainIdOf: (item: T) => Promise<number | null>,
  target: number,
  fanout = 8,
): Promise<T | null> {
  let lo = 0;
  let hi = items.length - 1;
  while (lo <= hi) {
    const span = hi - lo + 1;
    const probes =
      span <= fanout
        ? Array.from({ length: span }, (_, i) => lo + i)
        : Array.from({ length: fanout }, (_, i) => lo + Math.floor(((i + 1) * span) / (fanout + 1)));
    const ids = await Promise.all(probes.map((i) => chainIdOf(items[i]).catch(() => null)));

    const hit = ids.indexOf(target);
    if (hit >= 0) return items[probes[hit]];
    if (span <= fanout) return null;

    let nextLo = lo;
    let nextHi = hi;
    probes.forEach((i, k) => {
      const id = ids[k];
      if (id == null) return; // failed lookup: no information from this probe
      if (id < target) nextLo = Math.max(nextLo, i + 1);
      else nextHi = Math.min(nextHi, i - 1);
    });
    if (nextLo === lo && nextHi === hi) return null; // every probe failed; give up rather than loop
    lo = nextLo;
    hi = nextHi;
  }
  return null;
}
