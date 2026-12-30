/**
 * Grace period for routes TfL has stopped listing.
 *
 * TfL's /Line/Mode/bus drops lines for stretches and brings them back: ten
 * routes vanished on 2026-12-05 and nine returned within nine days; school
 * routes 625 and 664 went at the end of term. Each fetcher rebuilds from that
 * list, so without this a route loses its page, map line and place in every
 * count for as long as TfL omits it.
 *
 * A route that was served yesterday (a key of data/route_stops.json) and is
 * missing from today's list stays for GRACE_DAYS, counted from the first day
 * it was missing. data/route-unlisted.json holds only the routes currently in
 * grace, so it changes when a route goes missing, returns or expires, and not
 * otherwise. After GRACE_DAYS the route is treated as withdrawn and dropped.
 *
 * Every fetcher that calls this in one refresh gets the same answer: the
 * result depends only on today's list, yesterday's route_stops.json and the
 * state file, and route_stops.json keeps graced routes until they expire.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROUTE_STOPS = path.join(ROOT, 'data', 'route_stops.json');
const STATE = path.join(ROOT, 'data', 'route-unlisted.json');

export const GRACE_DAYS = 30;
const MIN_PLAUSIBLE_LIST = 500;   // a thinner list is a TfL fault, not 170 withdrawals

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

/** Pure core, exported for the test: which previously served routes stay, and since when they have been unlisted. */
export function computeGrace(listedIds, servedIds, prevState, today) {
  const listed = new Set(listedIds.map(id => String(id).toUpperCase()));
  const out = {};
  for (const raw of servedIds) {
    const id = String(raw).toUpperCase();
    if (listed.has(id)) continue;
    const since = prevState?.[id]?.since ?? today;
    const days = Math.round((Date.parse(today) - Date.parse(since)) / 86_400_000);
    if (days <= GRACE_DAYS) out[id] = { since };
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * @param {string[]} listedIds  route ids in today's /Line/Mode/bus
 * @returns {Record<string, {since: string}>} routes to keep although TfL no longer lists them
 */
export function gracedRoutes(listedIds) {
  const prevState = readJson(STATE)?.routes ?? {};
  if (listedIds.length < MIN_PLAUSIBLE_LIST) return prevState;   // leave the state alone on a broken list
  const served = Object.keys(readJson(ROUTE_STOPS)?.routes ?? {});
  const routes = computeGrace(listedIds, served, prevState, new Date().toISOString().slice(0, 10));
  // The file always exists once this has run: the nightly workflow stages it by name.
  if (!fs.existsSync(STATE) || JSON.stringify(routes) !== JSON.stringify(prevState)) {
    fs.writeFileSync(STATE, JSON.stringify({ graceDays: GRACE_DAYS, routes }, null, 2) + '\n', 'utf8');
  }
  return routes;
}
