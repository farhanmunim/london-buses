/**
 * build-api.js — Assemble the public faux-API (data/api/*.json) from the
 * repo's primary-source datasets. This is the serving contract both
 * front-ends read (same shapes the Atlas API served, so the apps and their
 * test suites carry over unchanged).
 *
 * Inputs (all committed, produced by earlier pipeline steps):
 *   data/route_classifications.json  → route-meta, routes
 *   data/garage-locations.json (+ garage-overrides.json) → garages
 *   data/source/route-vehicles.json + vehicle-fleet.json + vehicle-lookup.json
 *                                    → fleet (byRoute), vehicles (byReg)
 *   data/source/tenders.json         → tenders (byRoute, bid figures)
 *   data/routes-overview.geojson     → routes-overview (v2 property names)
 *
 * Pass-through datasets NOT rebuilt here (their own fetchers own them):
 *   route-stops.json (fetch-route-stops), line-status.json + route-diversions.json
 *   (fetch-line-status / intraday), crowding*.json (seeded; BUSTO fetcher TBD).
 *
 * Sticky merge: any field this run cannot derive falls back to the value in
 * the existing data/api file (last-known-good), so a thin upstream run never
 * blanks a served field.
 *
 * Run: node scripts/build-api.js
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = p => path.join(ROOT, 'data', p);
const API = p => path.join(ROOT, 'data', 'api', p);

const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const tryRead = p => { try { return read(p); } catch { return null; } };
// Content-stable write: skip when only volatile timestamps differ from the
// file on disk. Without this every run rewrites generatedAt in ~4 MB of
// otherwise-identical JSON, and the twice-daily workflows would commit it
// all — pure git bloat.
const stripVolatile = obj => JSON.stringify(obj, (k, v) =>
  (k === 'generatedAt' || k === 'fetchedAt' || k === 'capturedAt') ? undefined : v);
const write = (p, obj) => {
  const prev = tryRead(p);
  if (prev && stripVolatile(prev) === stripVolatile(obj)) return;
  fs.writeFileSync(p, JSON.stringify(obj) + '\n', 'utf8');
};
const now = new Date().toISOString();
const sortKeys = obj => Object.fromEntries(Object.keys(obj).sort().map(k => [k, obj[k]]));

fs.mkdirSync(API(''), { recursive: true });

/* Canonical display names — the app-facing operator brand names. */
const BRAND_DISPLAY = {
  'Arriva': 'Arriva London', 'Arriva London': 'Arriva London',
  'First': 'First Bus London', 'First London': 'First Bus London', 'First Bus London': 'First Bus London',
  'Go-Ahead': 'Go-Ahead London', 'Go-Ahead London': 'Go-Ahead London',
  'Metroline': 'Metroline',
  'Stagecoach': 'Stagecoach London', 'Stagecoach London': 'Stagecoach London',
  'Transport UK': 'Transport UK London Bus', 'Transport UK London Bus': 'Transport UK London Bus',
  'Uno': 'Uno', 'Uno Buses': 'Uno',
};
const aliasIndex = (() => {
  const idx = new Map();
  const al = tryRead(DATA('operator-aliases.json'));
  for (const b of al?.brands ?? []) {
    idx.set(b.brand.toLowerCase(), b.brand);
    for (const a of b.aliases ?? []) idx.set(String(a).toLowerCase(), b.brand);
  }
  return idx;
})();
const displayOperator = raw => {
  if (!raw) return null;
  const brand = aliasIndex.get(String(raw).trim().toLowerCase()) ?? String(raw).trim();
  return BRAND_DISPLAY[brand] ?? brand;
};

const cls = read(DATA('route_classifications.json')).routes;
const prevMeta = tryRead(API('route-meta.json'))?.routes ?? {};

/* Active routes = what TfL currently serves (route_stops is fetched from
   TfL per live line). Classifications also carries withdrawn routes, so the
   app-facing route list and map layer filter to this set. */
const activeRoutes = new Set(Object.keys(read(DATA('route_stops.json')).routes ?? {}));

/* ── routes.json — bare array, the app's route directory ─────────────── */
{
  const routes = [...activeRoutes].sort().map(name => ({
    id: name,
    name,
    type: cls[name]?.type ?? 'regular',
  }));
  write(API('routes.json'), routes);
  console.log(`routes.json — ${routes.length} routes`);
}

/* ── route-meta.json ─────────────────────────────────────────────────── */
{
  const addYears = (iso, years) => {
    if (!iso || !Number.isFinite(years)) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    d.setFullYear(d.getFullYear() + Math.floor(years));
    d.setMonth(d.getMonth() + Math.round((years % 1) * 12));
    return d.toISOString().slice(0, 10);
  };
  // Routes TfL has stopped listing but that are still inside the grace period (scripts/_lib/route-grace.js).
  const unlisted = tryRead(DATA('route-unlisted.json'))?.routes ?? {};
  const routes = {};
  for (const [name, c] of Object.entries(cls)) {
    const prev = prevMeta[name] ?? {};
    const pvr = Number.isFinite(c.pvr) && c.pvr > 0 ? c.pvr : null;
    routes[name] = {
      type: c.type ?? prev.type ?? null,
      operator: displayOperator(c.operator) ?? prev.operator ?? null,
      company: prev.company ?? null,                       // sticky: company names came from LBR detail scrape
      garage: c.garageCode ?? prev.garage ?? null,
      garageName: c.garageName ?? prev.garageName ?? null,
      pvr,
      tvr: pvr != null ? Math.floor(pvr * 1.13) : null,
      fleet: c.vehicleType ?? prev.fleet ?? null,
      propulsion: c.propulsion ?? prev.propulsion ?? null,
      deck: c.deck ?? prev.deck ?? null,
      frequency: c.frequency ?? prev.frequency ?? null,
      lengthKm: prev.lengthKm ?? null,                     // sticky until a geometry-length builder lands
      contractDate: c.currentContractAwardDate ?? prev.contractDate ?? null,
      contractStart: c.contractStartDate ?? prev.contractStart ?? null,
      contractEnd: addYears(c.contractStartDate, c.contractTermYears) ?? prev.contractEnd ?? null,
      source: 'londonbusroutes.net',
    };
    const since = unlisted[name.toUpperCase()]?.since;
    if (since) routes[name].unlistedSince = since;   // only present while TfL omits the route
  }
  write(API('route-meta.json'), { generatedAt: now, source: 'londonbusroutes.net (garages.csv + details.htm)', count: Object.keys(routes).length, routes: sortKeys(routes) });
  console.log(`route-meta.json — ${Object.keys(routes).length} routes`);
}

/* ── garages.json ────────────────────────────────────────────────────── */
{
  const locs = read(DATA('garage-locations.json')).garages;         // keyed by code
  const overrides = tryRead(DATA('garage-overrides.json'))?.garages ?? {};
  const prev = new Map((tryRead(API('garages.json'))?.garages ?? []).map(g => [g.code, g]));
  const routesByGarage = {};
  for (const [name, c] of Object.entries(cls)) {
    if (!c.garageCode) continue;
    for (const code of String(c.garageCode).split(/[^A-Za-z]+/).filter(Boolean))
      (routesByGarage[code.toUpperCase()] ??= []).push(name);
  }
  const garages = Object.entries(locs).map(([code, g]) => {
    const o = overrides[code] ?? {};
    const p = prev.get(code) ?? {};
    const postcode = o.postcode ?? (g.address?.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i)?.[0] ?? p.postcode ?? null);
    const pvr = Number.isFinite(g.pvr) && g.pvr > 0 ? g.pvr : null;
    return {
      code,
      name: g.name,
      operator: displayOperator(g.operator) ?? p.operator ?? null,
      company: p.company ?? null,                          // sticky
      postcode,
      postcodeSource: o.postcode ? 'override' : (p.postcodeSource === 'override' && postcode === p.postcode ? 'override' : 'garage'),
      lat: o.lat ?? g.lat ?? p.lat ?? null,
      lng: o.lng ?? g.lon ?? p.lng ?? null,
      pvr,
      capacity: Number.isFinite(g.capacity) && g.capacity > 0 ? g.capacity : (p.capacity ?? null),
      utilisation: null,
      // current allocation only: falling back to the previous build's list kept stale routes on garages
      // that had lost them (and on superseded duplicates such as HF beside UB)
      routes: (routesByGarage[code] ?? []).sort(),
      licence: p.licence ?? null,                          // sticky: DVSA VOL enrichment
    };
  });
  // Garages the source list has never carried (coach/school operators from the
  // licence sweep, e.g. CP, NM) survive from the previous build wholesale.
  // Codes superseded by another code for the SAME physical site must not:
  // the carried entry renders as a duplicate garage page forever. Fold their
  // sticky fields into the canonical entry and drop them.
  //   LI → HO: Lea Interchange (Stagecoach) — one site; the upstream CSV
  //   and every route allocation use HO, LI is the legacy contract code.
  const SUPERSEDED = { LI: 'HO' };
  for (const [code, p] of prev) {
    const target = SUPERSEDED[code];
    if (target) {
      const t = garages.find(g => g.code === target);
      if (t) for (const k of ['company', 'licence', 'capacity', 'postcode']) t[k] ??= p[k] ?? null;
      continue;
    }
    if (locs[code]) continue;
    // The carry-forward is for bus garages the licence sweep knows but this
    // run's scrape missed — never for non-bus depots. Without this guard the
    // tram depot (Therapia Lane, "Tram Operations Limited") that
    // fetch-garages now filters out would survive here wholesale forever.
    // Match on company AND depot name — the carried entry's company can be
    // null (sticky field), leaving "Therapia Lane" as the only tram marker.
    if (/\btram|\bferr(y|ies)|cable\s*car|river\s*bus|therapia\s*lane/i.test(`${p.company ?? ''} ${p.name ?? ''}`)) continue;
    garages.push({ ...p, routes: (routesByGarage[code] ?? []).sort() });
  }
  garages.sort((a, b) => a.code.localeCompare(b.code));
  write(API('garages.json'), { generatedAt: now, source: 'londonbusroutes.net + postcodes.io + DVSA VOL (OGL)', count: garages.length, garages });
  console.log(`garages.json — ${garages.length} garages`);
}

/* ── fleet.json + vehicles.json ──────────────────────────────────────── */
{
  const rv = read(DATA('source/route-vehicles.json'));
  const vf = read(DATA('source/vehicle-fleet.json')).vehicles ?? {};
  const lookup = tryRead(DATA('vehicle-lookup.json'))?.vehicles ?? {};
  const prevReg = tryRead(API('vehicles.json'))?.byReg ?? {};
  const yearNow = new Date().getFullYear() + new Date().getMonth() / 12;

  const prevRoute = tryRead(API('fleet.json'))?.byRoute ?? {};
  const byRoute = {};
  const regRoutes = {};
  // A rolling recency window keeps "fleet" meaning the current allocation,
  // not every vehicle that has ever worked the route. If the window empties
  // a route (sweep gap), fall back to all sightings rather than blanking.
  const RECENT_MS = 14 * 864e5;
  const cutoff = Date.now() - RECENT_MS;
  for (const [name, obs] of Object.entries(rv.routes ?? {})) {
    const recent = (obs ?? []).filter(o => new Date(o.lastSeenAt ?? 0).getTime() >= cutoff);
    const pool = recent.length ? recent : (obs ?? []);
    const regs = [...new Set(pool.map(o => String(o.reg).toUpperCase()))].sort();
    if (!regs.length) { byRoute[name] = prevRoute[name] ?? { route: name, regs: [], count: 0 }; continue; }
    const years = regs.map(r => vf[r]?.yearOfManufacture).filter(Number.isFinite);
    const makeCount = {};
    const propulsion = { electric: 0, hydrogen: 0, hybrid: 0, diesel: 0 };
    let enriched = 0;
    for (const r of regs) {
      const v = vf[r];
      if (v?.make || Number.isFinite(v?.yearOfManufacture)) enriched++;
      const mk = v?.make;
      if (mk) makeCount[mk] = (makeCount[mk] ?? 0) + 1;
      const pr = String(v?.fuelType ?? '').toLowerCase();
      if (pr in propulsion) propulsion[pr]++;
      (regRoutes[r] ??= new Set()).add(name);
    }
    byRoute[name] = {
      route: name,
      regs,
      count: regs.length,
      enriched,
      avgAgeYears: years.length ? Math.round((yearNow - years.reduce((a, b) => a + b, 0) / years.length) * 10) / 10 : null,
      propulsion,
      makes: Object.entries(makeCount).sort((a, b) => b[1] - a[1]).map(([make, n]) => ({ make, n })),
    };
  }
  // Routes the sweep has not covered yet keep their previous fleet snapshot.
  for (const [name, p] of Object.entries(prevRoute)) byRoute[name] ??= p;

  // Rare workings. A bus's HOME routes are the ones it has been seen on across
  // many sweep days in the observation window (TTL 56 d); a sighting on another
  // route on only a day or two, while it has a home elsewhere, is a rare
  // working — a bus borrowed for a few journeys. Flagged, not removed: the
  // registration stays in `regs` (it did work the route), and the UI shows it
  // apart from the regular allocation. A bus with no home yet (new, or little
  // data) is never flagged. Note the sweep only records buses with live
  // arrival predictions, so these are real passenger journeys — a bus logged
  // on to a route while running dead to the garage (a "ghost") never gets here.
  // A home must be CURRENT (seen there inside the 14-day window) — a bus moved
  // to a new route three weeks ago is a transfer, not a run of rare workings.
  const HOME_DAYS = 5, RARE_DAYS = 2;
  const perReg = {};                                       // reg → [{ route, days, sightings, lastSeenAt }]
  for (const [name, obs] of Object.entries(rv.routes ?? {}))
    for (const o of obs ?? []) (perReg[String(o.reg).toUpperCase()] ??= []).push({ route: name, days: o.days ?? 0, sightings: o.sightings ?? 0, lastSeenAt: o.lastSeenAt ?? null, firstSeenAt: o.firstSeenAt ?? null });
  const recentMs = x => new Date(x.lastSeenAt ?? 0).getTime();
  const homeOf = {}, rareOf = {};
  for (const [reg, list] of Object.entries(perReg)) {
    const home = list.filter(x => x.days >= HOME_DAYS && recentMs(x) >= cutoff).map(x => x.route).sort();
    if (!home.length) continue;
    homeOf[reg] = home;
    for (const x of list)
      if (!home.includes(x.route) && x.days <= RARE_DAYS && recentMs(x) >= cutoff)
        (rareOf[reg] ??= []).push(x.route);
  }
  let rareTotal = 0;
  for (const [name, fr] of Object.entries(byRoute)) {
    const rare = (fr.regs ?? []).filter(r => rareOf[r]?.includes(name)).map(r => {
      const o = perReg[r]?.find(x => x.route === name);
      return { reg: r, days: o?.days ?? null, lastSeenAt: o?.lastSeenAt ?? null, home: homeOf[r] ?? [] };
    });
    fr.rare = rare;
    rareTotal += rare.length;
  }
  // Transfers: a bus whose current home (seen there 5+ days, first seen within 21 days) replaced an older home
  // it has not been seen on for 10+ days — a reallocation between routes, usually between garages.
  const transfers = [];
  const routeGarage = Object.fromEntries(Object.entries(cls).map(([k, v]) => [k, v.garageCode ?? v.garage ?? null]));
  for (const [reg, list] of Object.entries(perReg)) {
    const homes = list.filter(x => x.days >= HOME_DAYS);
    const fresh = homes.filter(x => recentMs(x) >= cutoff && x.firstSeenAt && Date.parse(x.firstSeenAt) >= Date.now() - 21 * 864e5);
    const old = homes.filter(x => recentMs(x) < Date.now() - 10 * 864e5);
    if (!fresh.length || !old.length) continue;
    const at = fresh.map(x => x.firstSeenAt).sort()[0];
    transfers.push({ reg, from: old.map(x => x.route).sort(), to: fresh.map(x => x.route).sort(), at, fromGarage: routeGarage[old[0].route] ?? null, toGarage: routeGarage[fresh[0].route] ?? null, operator: displayOperator(vf[reg]?.operator) ?? null });
  }
  transfers.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  write(API('fleet.json'), { generatedAt: now, enriched: true, byRoute: sortKeys(byRoute), transfers: transfers.slice(0, 600) });
  console.log(`fleet.json — ${transfers.length} recent transfers · ${rareTotal} rare workings flagged across ${Object.values(byRoute).filter(f => f.rare?.length).length} routes`);

  const byReg = {};
  for (const [reg, v] of Object.entries(vf)) {
    const routes = [...(regRoutes[reg] ?? [])].sort();
    const primary = routes[0] ? cls[routes[0]] : null;
    const prev = prevReg[reg] ?? {};
    byReg[reg] = {
      reg,
      routes: routes.length ? routes : (prev.routes ?? []),
      operator: displayOperator(v.operator) ?? prev.operator ?? null,
      make: v.make ?? prev.make ?? null,
      year: v.yearOfManufacture ?? prev.year ?? null,
      fuel: v.fuelTypeRaw ?? prev.fuel ?? null,
      propulsion: v.fuelType ?? prev.propulsion ?? null,
      body: prev.body ?? null,                             // sticky: bustimes enrichment TBD
      deck: (primary && lookup[primary.vehicleType]?.deck) ?? primary?.deck ?? prev.deck ?? null,
      fleetCode: v.bonnetNo ?? prev.fleetCode ?? null,
      propulsionSource: prev.propulsionSource ?? (v.fuelType ? 'dvla' : null),
      home: homeOf[reg] ?? [],                              // routes it works regularly (5+ sweep days)
      rare: (rareOf[reg] ?? []).sort(),                     // recent one-off workings away from home
    };
  }
  write(API('vehicles.json'), { generatedAt: now, byReg: sortKeys(byReg) });
  console.log(`fleet.json — ${Object.keys(byRoute).length} routes · vehicles.json — ${Object.keys(byReg).length} regs`);
}

/* ── tenders.json ────────────────────────────────────────────────────── */
{
  const src = read(DATA('source/tenders.json')).tenders ?? {};
  // LBSL tendering-programme index: route → contract starts (ascending) with
  // tranche/vehicle/extension detail, for joining awards to the contract
  // they produced (programmes cover 2017/18 onward).
  const progByRoute = (() => {
    const idx = {};
    const tp = tryRead(DATA('source/tender-programme.json'));
    for (const y of tp?.years ?? []) for (const e of y.entries ?? []) {
      if (!e?.route_id || !e.contract_start_date) continue;
      for (const tok of String(e.route_id).toUpperCase().split('/').map(t => t.trim()).filter(Boolean))
        (idx[tok] ??= []).push(e);
    }
    for (const list of Object.values(idx)) list.sort((a, b) => String(a.contract_start_date).localeCompare(String(b.contract_start_date)));
    return idx;
  })();
  // TfL's award pages carry typos and stray test values; canonicalise the
  // display operator (operatorRaw keeps the page's exact text). Applied
  // BEFORE the per-route chronology so operatorChange never fires on a typo.
  // Operator business sales: awards dated on/after `on` treat the buyer as the incumbent.
  // HCT Group (CT Plus) went into administration 27 Aug 2022; Stagecoach bought its TfL bus operations (17 routes).
  const OPERATOR_SALES = [{ from: /^(CT Plus|HCT Group)$/i, to: 'Stagecoach East London', on: '2022-08-27' }];
  const TENDER_OP_FIX = {
    'STagecoach East London': 'Stagecoach East London',
    'Stagecoach Eat London': 'Stagecoach East London',
    'Fisrt CentreWest': 'First CentreWest',
    'First London Wst': 'First London West',
    'Tower Traansit': 'Tower Transit',
    'Abellio London`': 'Abellio',
    'Abellio London Limited': 'Abellio',
    'Abellio London West': 'Abellio West London',
    'Docklands Minibus': 'Docklands Minibuses',
    'Docklands': 'Docklands Minibuses',
    'National Car Parks': 'NCP Challenger',
    'NCP': 'NCP Challenger',
    'Arriva (The Shires)': 'Arriva The Shires',
    'Arriva The Shires Ltd': 'Arriva The Shires',
    'Arriva (Kent Thameside)': 'Arriva Kent Thameside',
    'Arriva London North Limited': 'Arriva London',
    'Arriva London North East': 'Arriva London',
    'Arriva Wandsworth': 'Arriva London',
    'TGM Group': 'TGM',
    'Transport UK London Bus Limited': 'Transport UK London Bus',
    'London General Transport Services Limited': 'Go-Ahead London',
    'London General Transport Co Ltd': 'Go-Ahead London',
    'Metroline (Thorpes)': 'Metroline',
    'HR Richmond (Quality Line)': 'Quality Line',
    'Travel London West': 'Travel London',
    'Travel London Middlesex': 'Travel London',
    'test': null, 'console.log(1)': null,   // stray artefacts on TfL's pages
  };
  const tenderOperator = raw => {
    const d = displayOperator(raw);
    return d != null && Object.prototype.hasOwnProperty.call(TENDER_OP_FIX, d) ? TENDER_OP_FIX[d] : d;
  };
  const byRoute = {};
  const byId = {};
  const tokenCopies = {};   // btID → per-route-token copies, in route-id order
  const num = v => (Number.isFinite(v) && v > 0 ? v : null);
  // TfL's register double-publishes the odd bulletin under two btIDs (11
  // byte-identical pairs as of 2026-09, e.g. 2396/2397 = 220/N220) and
  // carries a few literal "test" pages. Keep the first (lowest-btID) copy of
  // any identical award and drop the test rows — they inflated the served
  // count and showed twice in the route history.
  const seenAward = new Set();
  for (const [btId, t] of Object.entries(src)) {
    t.bt_id = t.bt_id ?? btId;
    if (String(t.route_id ?? '').trim().toLowerCase() === 'test') continue;
    // TfL's form carries the odd stray artefact in the route field ("test", "console.log(1)"). Real entries
    // include names as well as ids ("ELS", "Hammersmith - Heathrow Airport (T2/3)"), so only drop what is
    // plainly code: an empty field, or code-like punctuation.
    if (!String(t.route_id ?? '').trim() || /[;{}<>]|\w\.\w+\(/.test(String(t.route_id))) continue;
    const dupKey = JSON.stringify([t.route_id, t.award_announced_date, t.awarded_operator, t.accepted_bid,
                                   t.lowest_bid, t.highest_bid, t.cost_per_mile, t.number_of_tenderers, t.notes]);
    if (seenAward.has(dupKey)) continue;
    seenAward.add(dupKey);
    const jointRaw = t.joint_bids && t.joint_bids !== 'N/A' ? String(t.joint_bids) : null;
    const jointTotal = jointRaw ? Number(jointRaw.match(/totalling\s*£\s*([\d,]+)/i)?.[1]?.replace(/,/g, '') ?? NaN) : NaN;
    // Partner route numbers — with the monetary clause stripped first so
    // "totalling £13,376,000" doesn't shed digit groups into the list.
    const partnerText = jointRaw ? jointRaw.replace(/totalling[^.]*\.?/i, '') : '';
    const partners = [...partnerText.matchAll(/\b([A-Z]?\d{1,3}[A-Z]?|[A-Z]\d{1,3})\b/g)].map(m => m[1]);
    const notes = String(t.notes ?? '').trim();
    const nl = notes.toLowerCase();
    const award = {
      btID: String(t.bt_id ?? t.btID ?? ''),
      route: t.route_id,
      operator: tenderOperator(t.awarded_operator),
      operatorRaw: t.awarded_operator ?? null,
      awardDate: t.award_announced_date ?? null,
      numberOfTenderers: num(t.number_of_tenderers),
      acceptedBid: num(t.accepted_bid),
      lowestBid: num(t.lowest_bid),
      highestBid: num(t.highest_bid),
      costPerMile: num(t.cost_per_mile),
      contractedMilesPA: num(t.accepted_bid) && num(t.cost_per_mile)
        ? Math.round(t.accepted_bid / t.cost_per_mile) : null,
      jointBid: jointRaw,
      jb: { isJoint: !!jointRaw, partners, total: Number.isFinite(jointTotal) ? jointTotal : null, raw: jointRaw },
      notes: notes || null,
      vehicle: notes ? {
        basis: nl.includes('existing') ? 'existing' : (nl.includes('new') ? 'new' : null),
        propulsion: ['electric', 'hydrogen', 'hybrid', 'diesel'].find(p => nl.includes(p)) ?? null,
        deck: nl.includes('double') ? 'double' : (nl.includes('single') ? 'single' : null),
        raw: notes,
      } : null,
      tranche: null,
    };
    byId[award.btID] = award;
    // Fan out a COPY per route token. The per-route enrichment below joins
    // each token to ITS programme row — a multi-route award like 299/389/399
    // can legitimately match different tranches/starts per route, and a
    // shared object turned that into last-write-wins contamination (route
    // 299 showed tranche 904 with 389/399's start date — a pair that exists
    // in no source). byId is reconciled from the primary token afterwards.
    for (const name of String(t.route_id ?? '').split('/').map(s => s.trim().toUpperCase()).filter(Boolean)) {
      const copy = { ...award };
      (tokenCopies[award.btID] ??= []).push(copy);
      (byRoute[name] ??= []).push(copy);
    }
  }
  // ── Supplementary provisional awards (community-reported) ─────────────
  // TfL's register lags months behind the weekly award bulletins; the
  // fandom Tender Results pages track them same-week and cross-checked at
  // 100% on winner / ~99% on date+accepted bid. Add ONLY awards TfL hasn't
  // published yet (no route-token + ±21-day date overlap with a TfL row),
  // flagged provisional — once the TfL page appears its row wins and the
  // provisional one drops out on the next build. Only the trusted fields
  // are carried (winner, date, current operator, PVR, vehicles, accepted
  // bid); lowest/highest/cost-per-mile stay null by design.
  {
    const fandom = tryRead(DATA('source/fandom-tenders.json'));
    let added = 0;
    for (const [i, e] of (fandom?.entries ?? []).entries()) {
      if (!e?.award_date || !e?.route_id) continue;
      const tokens = String(e.route_id).split('/').map(s => s.trim().toUpperCase()).filter(Boolean);
      const dupe = tokens.some(tok => (byRoute[tok] ?? []).some(a =>
        a.awardDate && Math.abs(Date.parse(a.awardDate) - Date.parse(e.award_date)) <= 21 * 864e5));
      if (dupe) continue;
      const award = {
        btID: `P${i}`,                        // provisional key — no TfL btID yet
        provisional: true,
        route: e.route_id,
        operator: tenderOperator(e.awarded_operator),
        operatorRaw: e.awarded_operator ?? null,
        awardDate: e.award_date,
        numberOfTenderers: null,
        acceptedBid: num(e.accepted_bid),
        lowestBid: null, highestBid: null,
        costPerMile: null,
        contractedMilesPA: null,
        jointBid: null, jb: { isJoint: false, partners: [], total: null, raw: null },
        notes: 'Provisional — community-reported award (london-bus-routes.fandom.com); TfL result page not yet published.',
        vehicle: e.vehicles ? { basis: null, propulsion: null, deck: null, raw: e.vehicles } : null,
        tranche: null,
        pvr: e.pvr ?? null,
      };
      byId[award.btID] = award;
      for (const tok of tokens) {
        const copy = { ...award };
        (tokenCopies[award.btID] ??= []).push(copy);
        (byRoute[tok] ??= []).push(copy);
      }
      added++;
    }
    if (added) console.log(`tenders.json — +${added} provisional awards from fandom feed`);
  }

  for (const list of Object.values(byRoute))
    list.sort((a, b) => String(b.awardDate ?? '').localeCompare(String(a.awardDate ?? '')));

  // Per-route chronological enrichment. Only honest joins:
  //   contractStart — the first programme start on this route 0–24 months
  //                   after the award (the contract this award produced);
  //   contractEnd   — the NEXT award's contract start (observed handover);
  //                   the newest award has no observed end (route-meta
  //                   carries the current contract's projected end);
  //   termYears     — end − start, 1 dp, only when both are observed;
  //   operatorChange/fromOperator — vs the previous award on the route.
  const metaRoutes = tryRead(API('route-meta.json'))?.routes ?? {};
  for (const [name, list] of Object.entries(byRoute)) {
    const asc = [...list].reverse();
    const prog = progByRoute[name] ?? [];
    for (let i = 0; i < asc.length; i++) {
      const a = asc[i];
      const prevA = asc[i - 1];
      a.fromOperator = prevA?.operator ?? null;
      // A business sale is not a re-tender: once the buyer owns a contract, a later award is measured against the buyer.
      const sale = a.fromOperator && a.awardDate && OPERATOR_SALES.find(x => x.from.test(a.fromOperator) && a.awardDate >= x.on);
      if (sale) { a.fromOperatorRaw = a.fromOperator; a.fromOperator = sale.to; }
      a.operatorChange = !!(a.fromOperator && a.operator && a.fromOperator !== a.operator);
      if (a.awardDate) {
        const lo = a.awardDate, hi = (Number(a.awardDate.slice(0, 4)) + 2) + a.awardDate.slice(4, 10);
        const pe = prog.find(e => e.contract_start_date >= lo && (!hi || e.contract_start_date <= hi));
        if (pe) {
          a.contractStart = pe.contract_start_date;
          a.tranche = a.tranche ?? (pe.tranche ? Number(pe.tranche) || pe.tranche : null);
          a.vehicle = a.vehicle ?? (pe.vehicle_type ? { basis: null, propulsion: null, deck: null, raw: pe.vehicle_type } : null);
          a.twoYearExtension = pe.two_year_extension ?? null;
        }
      }
    }
    for (let i = 0; i < asc.length; i++) {
      const a = asc[i], nextA = asc[i + 1];
      // Newest award with no programme join (TfL never listed the route in
      // an LBSL programme PDF — Superloop launches, new routes like 310):
      // the route page already shows the LBR-scraped current-contract start,
      // so the awards table showing a blank start (and, via the guard below,
      // an end with no start) was an inconsistency, not honesty. Adopt the
      // route-meta start when it can only be this award's contract: it
      // postdates the award by at most 3 years.
      if (!nextA && !a.contractStart && a.awardDate) {
        const ms = metaRoutes[name]?.contractStart;
        if (ms) {
          const gap = Date.parse(ms) - Date.parse(a.awardDate);
          if (gap >= 0 && gap <= 3 * 365.25 * 864e5) a.contractStart = ms;
        }
      }
      let end = nextA?.contractStart ?? null;
      if (!nextA) {
        // Newest award: route-meta carries the CURRENT contract's projected
        // end — attach it only when that contract is demonstrably this
        // award's (starts match within 60 days), or when there is no start
        // to check against. Without the guard, a future-dated win inherits
        // the OUTGOING contract's end (negative/zero terms), and an old
        // award that was never re-tendered in the register inherits a much
        // newer contract's end (11–12-year phantom terms).
        const meta = metaRoutes[name];
        const startsMatch = a.contractStart && meta?.contractStart
          && Math.abs(Date.parse(a.contractStart) - Date.parse(meta.contractStart)) <= 60 * 864e5;
        if (!a.contractStart || startsMatch) end = meta?.contractEnd ?? null;
      }
      // Superseded/duplicate-cycle guard: an observed "end" at, before, or
      // within 90 days of the start is the same handover seen through two
      // programme-PDF revisions, or a re-award that replaced this contract
      // before it ran — either way not a contract term.
      if (end && a.contractStart && Date.parse(end) - Date.parse(a.contractStart) < 90 * 864e5) end = null;
      a.contractEnd = end;
      if (a.contractStart && a.contractEnd)
        a.termYears = Math.round((Date.parse(a.contractEnd) - Date.parse(a.contractStart)) / 3.15576e10 * 10) / 10;
    }
  }
  // ── LOTS award bulletins: the stated contract term ─────────────────────
  // lots.org.uk writes the term in words on every award ("for 7 years
  // starting on 09/10/2027"). Join each bulletin line to the award it
  // describes (same route token, and either the same contract start or an
  // award date within 60 days of the post) and carry the STATED term, which
  // beats the inferred one: termYears is otherwise end − start with the end
  // decoded from londonbusroutes.net's contract code, and is missing on ~40%
  // of awards since 2025. A bulletin line that matches no award at all is
  // added as a provisional row (source: lots) — a backstop should the wiki
  // feed fall silent; the TfL page wins once it appears, as with fandom rows.
  {
    const lots = tryRead(DATA('source/lots-tenders.json'));
    const byTok = {};
    for (const e of lots?.entries ?? []) for (const tok of String(e.route_id ?? '').split('/').map(x => x.trim().toUpperCase()).filter(Boolean)) (byTok[tok] ??= []).push(e);
    const near = (a, e) => (a.contractStart && e.contract_start && Math.abs(Date.parse(a.contractStart) - Date.parse(e.contract_start)) <= 7 * 864e5)
      || (a.awardDate && e.posted && Math.abs(Date.parse(a.awardDate) - Date.parse(e.posted)) <= 60 * 864e5);
    const matched = new Set();
    let stated = 0, filled = 0;
    for (const [name, list] of Object.entries(byRoute)) {
      for (const a of list) {
        const cands = (byTok[name] ?? []).filter(e => near(a, e));
        if (!cands.length) continue;
        const e = cands.sort((x, y) => Math.abs(Date.parse(x.posted) - Date.parse(a.awardDate ?? x.posted)) - Math.abs(Date.parse(y.posted) - Date.parse(a.awardDate ?? y.posted)))[0];
        matched.add(e);
        if (!a.contractStart && e.contract_start) { a.contractStart = e.contract_start; filled++; }
        if (e.term_years) {
          // The stated term wins over the inferred one (end − start, with the end decoded from a contract code):
          // where they disagree by more than half a year the end date is re-derived from the stated term.
          a.termYearsStated = e.term_years; a.termSource = 'lots'; stated++;
          const disagree = Number.isFinite(a.termYears) && Math.abs(a.termYears - e.term_years) > 0.6;
          a.termYears = e.term_years;
          if (a.contractStart && (!a.contractEnd || disagree)) {
            const d = new Date(a.contractStart); d.setUTCDate(d.getUTCDate() + Math.round(e.term_years * 365.25)); a.contractEnd = d.toISOString().slice(0, 10);
          }
        }
        if (!a.fromOperator && e.previous_operator) a.fromOperator = tenderOperator(e.previous_operator);
        if (!a.pvr && e.pvr) a.pvr = e.pvr;
        if (!a.vehicle && e.vehicles) a.vehicle = { basis: null, propulsion: null, deck: null, raw: e.vehicles };
      }
    }
    let added = 0;
    const cut = new Date(Date.now() - 18 * 30 * 864e5).toISOString().slice(0, 10);
    for (const [i, e] of (lots?.entries ?? []).entries()) {
      if (matched.has(e) || !e.posted || e.posted < cut || !e.route_id) continue;
      const tokens = String(e.route_id).split('/').map(x => x.trim().toUpperCase()).filter(Boolean);
      const award = {
        btID: `L${i}`, provisional: true, provisionalSource: 'lots',
        route: e.route_id, operator: tenderOperator(e.awarded_operator), operatorRaw: e.awarded_operator ?? null,
        awardDate: e.posted, numberOfTenderers: null, acceptedBid: null, lowestBid: null, highestBid: null, costPerMile: null, contractedMilesPA: null,
        jointBid: null, jb: { isJoint: false, partners: [], total: null, raw: null },
        notes: 'Provisional — reported in the LOTS news bulletin (lots.org.uk); TfL result page not yet published. Dated by the bulletin, not the award.',
        vehicle: e.vehicles ? { basis: null, propulsion: null, deck: null, raw: e.vehicles } : null, tranche: null, pvr: e.pvr ?? null,
        contractStart: e.contract_start ?? null, termYears: e.term_years ?? null, termYearsStated: e.term_years ?? null, termSource: e.term_years ? 'lots' : null,
        fromOperator: e.previous_operator ? tenderOperator(e.previous_operator) : null,
      };
      if (award.contractStart && award.termYears) { const d = new Date(award.contractStart); d.setUTCDate(d.getUTCDate() + Math.round(award.termYears * 365.25)); award.contractEnd = d.toISOString().slice(0, 10); }
      award.operatorChange = !!(award.fromOperator && award.operator && award.fromOperator !== award.operator);
      byId[award.btID] = award;
      for (const tok of tokens) { const copy = { ...award }; (tokenCopies[award.btID] ??= []).push(copy); (byRoute[tok] ??= []).push(copy); }
      added++;
    }
    for (const list of Object.values(byRoute)) list.sort((a, b) => String(b.awardDate ?? '').localeCompare(String(a.awardDate ?? '')));
    if (lots) console.log(`tenders.json — LOTS terms: ${stated} awards with a stated term, ${filled} contract starts filled${added ? `, +${added} LOTS-only provisional awards` : ''}`);
  }

  // Reconcile byId from the PRIMARY route token's enriched copy (first token
  // of the award's route id — e.g. 299 for "299/389/399"), so the flat table
  // row always matches that route's page instead of whichever token happened
  // to be enriched last. 477 of 480 multi-route awards have identical copies
  // anyway; for the divergent ones the primary token is the deterministic,
  // source-faithful choice.
  for (const [btID, copies] of Object.entries(tokenCopies)) {
    const primary = copies[0];
    if (!primary) continue;
    for (const f of ['fromOperator', 'fromOperatorRaw', 'operatorChange', 'contractStart', 'tranche', 'vehicle', 'twoYearExtension', 'contractEnd', 'termYears', 'termYearsStated', 'termSource', 'pvr'])
      if (f in primary) byId[btID][f] = primary[f];
  }
  write(API('tenders.json'), {
    generatedAt: now,
    source: 'TfL tender results (13923/13796.aspx)',
    count: Object.keys(byId).length,
    byId: sortKeys(byId),
    byRoute: sortKeys(byRoute),
  });
  console.log(`tenders.json — ${Object.keys(byId).length} awards · ${Object.keys(byRoute).length} routes with award history`);
}

/* ── tender-programme.json — the other half of TfL's forms page ──────── */
{
  const tp = tryRead(DATA('source/tender-programme.json'));
  const entries = [];
  for (const y of tp?.years ?? []) for (const e of y.entries ?? []) {
    if (!e?.route_id) continue;
    entries.push({
      programmeYear: e.programme_year ?? null,
      tranche: e.tranche ? (Number(e.tranche) || e.tranche) : null,
      route: String(e.route_id).toUpperCase(),
      description: e.route_description ?? null,
      issueDate: e.tender_issue_date ?? null,
      returnDate: e.tender_return_date ?? null,
      awardEstimated: e.award_estimated ?? null,
      contractStart: e.contract_start_date ?? null,
      vehicleType: e.vehicle_type ?? null,
      twoYearExtension: e.two_year_extension ?? null,
    });
  }
  entries.sort((a, b) => String(b.contractStart ?? b.issueDate ?? '').localeCompare(String(a.contractStart ?? a.issueDate ?? '')));
  // One source PDF per programme year — a compact year→URL map beats
  // repeating the same ~70-char URL on every one of the 1,300+ entries.
  const sources = {};
  for (const y of tp?.years ?? []) if (y.programme_year && y.source_url) sources[y.programme_year] = y.source_url;
  write(API('tender-programme.json'), {
    generatedAt: now,
    source: 'LBSL tendering programmes (content.tfl.gov.uk PDFs, one per financial year)',
    count: entries.length,
    sources,
    entries,
  });
  console.log(`tender-programme.json — ${entries.length} programme entries`);
}

/* ── routes-overview.json (v2 property contract) ─────────────────────── */
{
  const gj = read(DATA('routes-overview.geojson'));
  const features = (gj.features ?? [])
    .filter(f => activeRoutes.has(f.properties.routeId ?? f.properties.name))
    .map(f => ({
      type: 'Feature',
      properties: {
        routeId: f.properties.routeId ?? f.properties.name,
        name: f.properties.routeId ?? f.properties.name,
        direction: f.properties.direction ?? null,
        routeType: f.properties.routeType ?? null,
      },
      geometry: f.geometry,
    }));
  write(API('routes-overview.json'), {
    type: 'FeatureCollection',
    metadata: {
      generatedAt: now,
      routeCount: new Set(features.map(f => f.properties.routeId)).size,
      featureCount: features.length,
      partial: false,
      simplificationTolerance: gj.metadata?.simplificationTolerance ?? null,
      coordinatePrecision: gj.metadata?.coordinatePrecision ?? null,
    },
    features,
  });
  console.log(`routes-overview.json — ${features.length} features`);

  // Per-route bounding boxes [minLng, minLat, maxLng, maxLat], padded ~500 m.
  // The /api/live/vehicles endpoint uses these to bound its BODS SIRI-VM
  // query — TfL's SIRI LineRef is the internal iBus number, so the function
  // filters by PublishedLineName within the route's bbox instead.
  const PAD = 0.006;
  const bboxes = {};
  for (const f of features) {
    const name = f.properties.routeId;
    const b = bboxes[name] ?? (bboxes[name] = [Infinity, Infinity, -Infinity, -Infinity]);
    const segs = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
    for (const seg of segs) for (const [lng, lat] of seg) {
      if (lng < b[0]) b[0] = lng;
      if (lat < b[1]) b[1] = lat;
      if (lng > b[2]) b[2] = lng;
      if (lat > b[3]) b[3] = lat;
    }
  }
  for (const b of Object.values(bboxes)) {
    b[0] = Math.round((b[0] - PAD) * 1e4) / 1e4;
    b[1] = Math.round((b[1] - PAD) * 1e4) / 1e4;
    b[2] = Math.round((b[2] + PAD) * 1e4) / 1e4;
    b[3] = Math.round((b[3] + PAD) * 1e4) / 1e4;
  }
  write(API('route-bboxes.json'), { generatedAt: now, routes: sortKeys(bboxes) });
  console.log(`route-bboxes.json — ${Object.keys(bboxes).length} routes`);
}

/* ── manifest.json ───────────────────────────────────────────────────── */
{
  const DATASET_META = {
    'routes':           { source: 'TfL Unified API · /Line/Mode/bus + /Route/Sequence', cadence: 'daily' },
    'route-stops':      { source: 'TfL Unified API · /Line/{id}/Route/Sequence', cadence: 'daily' },
    'routes-overview':  { source: 'TfL Unified API · route geometry (simplified)', cadence: 'daily' },
    'route-bboxes':     { source: 'derived from route geometry', cadence: 'daily' },
    'route-meta':       { source: 'londonbusroutes.net (garages.csv + details.htm)', cadence: 'daily' },
    'garages':          { source: 'londonbusroutes.net + postcodes.io + DVSA VOL (OGL)', cadence: 'daily' },
    'fleet':            { source: 'TfL arrivals sweep + DVLA VES', cadence: 'every 8 hours (07:20/15:20/23:20 UTC)' },
    'vehicles':         { source: 'TfL arrivals sweep + DVLA VES', cadence: 'every 8 hours (07:20/15:20/23:20 UTC)' },
    'tenders':          { source: 'TfL tender results (13923/13796.aspx)', cadence: 'hourly 07:20–20:20 UTC (TfL publishes ~1pm/3pm)' },
    'tender-programme': { source: 'LBSL tendering programme PDFs', cadence: 'nightly (TfL republishes ~monthly)' },
    'line-status':      { source: 'TfL Unified API · /Line/{ids}/Status', cadence: 'several times daily' },
    'diversion-history': { source: 'TfL /Line/{ids}/Status disruptions, accumulated per status snapshot', cadence: 'several times daily (rolling archive)' },
    'roadworks':         { source: 'TfL Unified API /Road/all/Disruption (TIMS), corridor-joined to routes', cadence: 'several times daily' },
    'roadworks-history': { source: 'TIMS snapshots, accumulated per status refresh', cadence: 'several times daily (rolling archive)' },
    'streetworks-history': { source: 'DfT Street Manager open data (SNS push, London-filtered)', cadence: 'several times daily once registered' },
    'dtro':               { source: 'DfT D-TRO service (statutory traffic regulation orders), London search', cadence: 'every 2 h (coverage grows as TRAs onboard)' },
    'scheduled-mileage': { source: 'TfL Unified API timetables × route geometry (estimate)', cadence: 'nightly' },
    'route-performance': { source: 'TfL QSI & Mileage per-route PDFs (bus.data.tfl.gov.uk)', cadence: 'nightly check (TfL republishes quarterly)' },
    'route-diversions': { source: 'TfL Unified API · /Line/{ids}/Status (disruptions)', cadence: 'several times daily' },
    'crowding':         { source: 'seeded snapshot (TfL BUSTO)', cadence: 'static' },
    'crowding-profile': { source: 'seeded snapshot (TfL BUSTO)', cadence: 'static' },
    'stations':         { source: 'TfL Unified API · /StopPoint/Mode/{modes} (station records, clipped to the bus network)', cadence: 'nightly' },
    'bridges':          { source: 'seeded snapshot (TfL/London Datastore EPOWR height restrictions + OSM cross-check)', cadence: 'static' },
    'accidents':        { source: 'seeded snapshot (DfT STATS19, bus/coach-involved, 2021–2025)', cadence: 'static' },
    'cpi-cpa':          { source: 'ONS · CPI All Items Index (D7BT, 2015=100) + derived CPA rates', cadence: 'on ONS release day, from 07:00 UK time' },
  };
  const rowsOf = j => {
    for (const k of ['routes', 'byRoute', 'byReg', 'garages', 'features', 'rows', 'stops']) {
      const v = j?.[k];
      if (Array.isArray(v)) return v.length;
      if (v && typeof v === 'object') return Object.keys(v).length;
    }
    return Array.isArray(j) ? j.length : (Number.isFinite(j?.count) ? j.count : null);
  };
  const datasets = {};
  for (const f of fs.readdirSync(API('')).filter(f => f.endsWith('.json') && f !== 'manifest.json')) {
    const key = f.replace('.json', '');
    const j = tryRead(API(f));
    datasets[key] = {
      source: DATASET_META[key]?.source ?? null,
      fetchedAt: j?.generatedAt ?? j?.metadata?.generatedAt ?? j?.capturedAt ?? new Date(fs.statSync(API(f)).mtime).toISOString(),
      status: 'ok',
      rows: rowsOf(j),
      files: [`data/api/${f}`],
      cadence: DATASET_META[key]?.cadence ?? null,
    };
  }
  // The manifest's per-dataset fetchedAt stamps ARE content — they're the
  // freshness rows the UI shows — so the generic write() (which strips
  // fetchedAt before comparing) would leave them stale whenever only
  // timestamps moved. Compare ignoring just the manifest's own generatedAt.
  // A dataset's fetchedAt only advances when that dataset's content changed
  // (their writes are content-stable), so this adds no commits of its own.
  {
    const manifest = { generatedAt: now, datasets: sortKeys(datasets) };
    const prev = tryRead(API('manifest.json'));
    const stable = m => JSON.stringify({ ...m, generatedAt: null });
    if (!prev || stable(prev) !== stable(manifest)) {
      fs.writeFileSync(API('manifest.json'), JSON.stringify(manifest) + '\n', 'utf8');
    }
  }
  console.log(`manifest.json — ${Object.keys(datasets).length} datasets`);
}

console.log('build-api complete');
