/**
 * Last-known-good merge for per-route fetchers.
 *
 * A fetcher that rebuilds its whole file each night loses a route's record
 * whenever that one fetch comes back empty: on 2026-12-30 five school routes
 * lost their destinations because TfL returned none and the fallback source
 * did not cover them. keepLastKnown() puts yesterday's record back for every
 * route that should still be present, and tooThin() lets the caller refuse to
 * write a result that is implausibly small.
 */

/**
 * @param {Record<string, any>} fresh  today's records, by route id (mutated and returned)
 * @param {Record<string, any>} prev   yesterday's records
 * @param {string[]} ids               routes that should be present (listed by TfL, or in grace)
 * @param {string[]} [parts]           sub-records to restore one by one when the route itself was fetched without them
 * @returns {{ records: Record<string, any>, restored: string[] }}
 */
export function keepLastKnown(fresh, prev, ids, parts = []) {
  const restored = [];
  for (const id of ids) {
    const old = prev?.[id];
    if (old == null) continue;
    if (fresh[id] == null) { fresh[id] = old; restored.push(id); continue; }
    for (const p of parts) {
      if (fresh[id][p] == null && old[p] != null) { fresh[id][p] = old[p]; if (!restored.includes(id)) restored.push(id); }
    }
  }
  return { records: fresh, restored };
}

/** True when a result is too small to be a real refresh; the caller should exit without writing. */
export const tooThin = (count, min) => !Number.isFinite(count) || count < min;
