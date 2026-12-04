/* build-v3-data.js — writes the view models the /v3 app reads.
 *
 * Runs the Intelligence model (js/intelligence/data.js, which has no DOM code) in Node over the
 * built public API in api/v1/, then writes compact JSON under app/public/data/<hash>/ plus
 * app/public/manifest.json naming that hash. Vite copies app/public/ into the built site, so every
 * data URL changes when the data does and can be cached forever; only manifest.json is revalidated.
 *
 *   core.json        scopes (All London, each operator, each garage), route rows, garages
 *   contracts.json   award history, the tender pipeline with garages in reach, price series
 *   lines.json       one simplified line per route, for the map
 *   routes/{id}.json one route in full: award history, 13 periods of performance, crowding, works
 *
 * Run after scripts/build-v1.js (it reads api/v1/). */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, setData, TODAY_ISO } from '../js/intelligence/data.js';
import { opInitials } from '../js/app/core/utils.js';
import { distToLine } from '../js/intelligence/geo.js';
import { ALL, OPS, opColour, propClass } from '../js/intelligence/tokens.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = join(ROOT, 'api/v1'), PUB = join(ROOT, 'app/public');
const get = name => {
  try{ const j = JSON.parse(readFileSync(join(API, name), 'utf8')); return j?.meta?.version === 'v1' && 'data' in j ? j.data : j; }
  catch{ return null; }
};
const need = name => { const v = get(name); if(!v) throw new Error(`build-v3-data: api/v1/${name} is missing; run scripts/build-v1.js first`); return v; };

/* same mapping as load() in js/intelligence/data.js */
const meta = need('route-meta.json'), tenders = need('tenders.json');
const fleet = get('fleet.json'), garagesAll = get('garages.json'), prog = get('tender-programme.json'), dest = get('route-destinations.json'), vehicles = get('vehicles.json');
const raw = {
  meta:meta.routes, tenders, fleet:fleet?.byRoute ?? {}, transfers:fleet?.transfers ?? [],
  garages:(garagesAll?.garages ?? []).filter(g => g.routes?.length), prog:prog?.entries ?? [],
  perf:get('route-performance.json'), sched:get('scheduled-mileage.json')?.routes ?? {}, crowd:get('crowding.json')?.routes ?? {},
  status:get('line-status.json')?.rows ?? [], dest:dest?.routes ?? dest ?? {}, overview:get('routes-overview.json'),
  manifest:get('manifest.json'), veh:vehicles?.byReg ?? {}, cpi:get('cpi-cpa.json')?.months ?? [],
  divhist:get('diversion-history.json')?.entries ?? [], works:get('roadworks.json')?.disruptions ?? [],
};
const D = build(raw); setData(D);

/* ── helpers ─────────────────────────────────────────────────────────────── */
const r1 = v => Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
const r2 = v => Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
const int = v => Number.isFinite(v) ? Math.round(v) : null;
const clean = o => { for(const k of Object.keys(o)) if(o[k] == null || o[k] === '' || (Array.isArray(o[k]) && !o[k].length)) delete o[k]; return o; };
const text = s => s == null ? null : String(s).replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
const tok = s => String(s ?? '').split('/').map(x => x.trim().toUpperCase()).filter(Boolean);

/* Douglas–Peucker in metres, so lines stay true at street zoom but drop the redundant points */
function simplify(coords, tol){
  if(coords.length < 3) return coords;
  const kx = 111320 * Math.cos(51.5 * Math.PI / 180), ky = 110540;
  const P = coords.map(([x, y]) => [x * kx, y * ky]), keep = new Uint8Array(coords.length); keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while(stack.length){
    const [a, b] = stack.pop(); let best = 0, at = -1;
    const [ax, ay] = P[a], [bx, by] = P[b], vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
    for(let i = a + 1; i < b; i++){
      const t = len2 ? Math.max(0, Math.min(1, ((P[i][0] - ax) * vx + (P[i][1] - ay) * vy) / len2)) : 0;
      const dx = P[i][0] - ax - t * vx, dy = P[i][1] - ay - t * vy, d = dx * dx + dy * dy;
      if(d > best){ best = d; at = i; }
    }
    if(at > 0 && best > tol * tol){ keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return coords.filter((_, i) => keep[i]);
}
const q5 = cs => cs.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);

/* ── route lines (direction 1, or the longest feature) ───────────────────── */
const lines = new Map();
for(const r of D.routes){
  const g = get(`routes/${r.id}/geometry.json`); if(!g?.features?.length) continue;
  const fs = g.features.filter(f => f.geometry?.type === 'LineString' && f.geometry.coordinates?.length > 1); if(!fs.length) continue;
  const f = fs.find(f => f.properties?.direction === '1') ?? fs.sort((a, b) => b.geometry.coordinates.length - a.geometry.coordinates.length)[0];
  lines.set(r.id, f.geometry.coordinates);
}

/* ── scopes ──────────────────────────────────────────────────────────────── */
const fleetOut = F => F ? clean({ n:F.n, avg:r1(F.avg), ze:r1(F.ze), young:r1(F.young), old:r1(F.old), oldest:F.oldest, hist:F.hist, limit:F.limit, makes:F.makes, mix:F.mix && Object.fromEntries(Object.entries(F.mix).map(([k, v]) => [k, r1(v)])) }) : null;
const statOut = (sc, extra = {}) => { const s = sc.st; return clean({
  kind:sc.kind, name:sc.name, colour:sc.colour, ...extra,
  n:s.n, pvr:s.pvr, value:int(s.value), cpm:r2(s.cpm), age:r1(s.age), ze:r1(s.ze), dd:r1(s.dd),
  mix:Object.fromEntries(Object.entries(s.mix).map(([k, v]) => [k, r1(v)])),
  opPct:r2(s.opPct), opSeries:s.opSeries.map(r2), yoy:r2(s.yoy), lostKm:int(s.lostKm), relPassPct:r1(s.relPassPct), relN:s.relN,
  crowded:s.crowded, disrupted:s.disrupted, attention:s.attention.map(r => r.id),
  exp24:s.exp24.length, renewalValue:int(s.renewalValue), exp24InProg:s.exp24InProg, waut:r1(s.waut),
  valuePerPvr:int(s.valuePerPvr), kmPerPvr:r1(s.kmPerPvr), singleBid:r1(s.singleBid), bidN:s.bidN, garages:s.garages, companies:s.companies, spare:r2(s.spare),
  fleet:fleetOut(sc.F), rec:sc.rec ?? null,
}); };
const ops = OPS.filter(o => D.ST[o]?.n > 0);
const scopes = { all:statOut(D.scope(ALL)) };
for(const o of ops) scopes['op:' + o] = statOut(D.scope(o));
const garages = [];
for(const g of raw.garages){
  const sc = D.garageScope(g.code); if(!sc) continue;
  scopes['gar:' + g.code] = statOut(sc, { code:g.code, op:sc.op });
  garages.push(clean({ code:g.code, name:g.name, op:sc.op, company:text(g.company), postcode:g.postcode, lat:g.lat, lng:g.lng,
    pvr:sc.st.pvr, cap:g.capacity ?? null, util:g.capacity ? r2(sc.st.pvr / g.capacity) : null, n:sc.st.n }));
}
garages.sort((a, b) => b.pvr - a.pvr);

/* ── route rows ──────────────────────────────────────────────────────────── */
const routes = D.routes.map(r => clean({
  id:r.id, op:r.op, g:r.garage, gn:r.garageName, pvr:r.pvr, veh:r.vehicle, prop:r.prop, pc:propClass(r.prop), deck:r.deck, freq:r.freq, km:r.km, type:r.type,
  cs:r.cStart, ce:r.cEnd, from:r.from, to:r.to, age:r1(r.age), bids:r.bids, cpm:r2(r.cpm), bid:int(r.cur?.acceptedBid),
  opPct:r2(r.opPct), opMin:r.opMin, rel:r2(r.rel), relStd:r.relStd, ewt:/EWT/.test(r.relMetric ?? '') ? 1 : null, relOk:D.relPass(r) == null ? null : D.relPass(r) ? 1 : 0,
  vc:r2(r.crowd?.peakVC), st:r.status && r.status.status !== 'Good Service' ? r.status.status : null, flags:r.flags,
  nx:r.next ? clean({ issue:r.next.issueDate, start:r.next.contractStart }) : null,
}));

/* ── contracts: awards, pipeline, price ──────────────────────────────────── */
const award = a => clean({
  id:a.btID, route:a.route, op:D.grp(a.operator) ?? a.operator, raw:a.operatorRaw !== a.operator ? a.operatorRaw : null, date:a.awardDate,
  n:a.numberOfTenderers, bid:int(a.acceptedBid), lo:int(a.lowestBid), hi:int(a.highestBid), cpm:r2(a.costPerMile), miles:int(a.contractedMilesPA),
  from:a.fromOperator ? (D.grp(a.fromOperator) ?? a.fromOperator) : null, chg:a.operatorChange ? 1 : null, start:a.contractStart, end:a.contractEnd, term:a.termYears,
  prov:a.provisional ? 1 : null, joint:a.jb?.isJoint ? 1 : null, note:text(a.notes),
});
const awards = D.awards.filter(a => a.awardDate).sort((a, b) => b.awardDate.localeCompare(a.awardDate)).map(award);

const gByCode = new Map(raw.garages.map(g => [g.code, g]));
const reach = id => {                              // garages within 8 km of the route line, nearest first
  const line = lines.get(id), out = []; if(!line) return out;
  for(const g of raw.garages){ if(!Number.isFinite(g.lat)) continue; const d = distToLine(g.lat, g.lng, line); if(d <= 8000) out.push([g.code, Math.round(d)]); }
  return out.sort((a, b) => a[1] - b[1]);
};
const pipeline = []; { const seen = new Set();
  for(const e of D.prog.filter(e => e.contractStart && e.contractStart >= TODAY_ISO).sort((a, b) => (a.issueDate ?? a.contractStart).localeCompare(b.issueDate ?? b.contractStart))){
    const ids = tok(e.route).filter(t => D.byId.has(t)); if(!ids.length) continue;
    const k = ids.join('/'); if(seen.has(k)) continue; seen.add(k);
    const rs = ids.map(id => D.byId.get(id)), lead = [...rs].sort((a, b) => b.pvr - a.pvr)[0];
    const awarded = lead.hist.find(a => a.contractStart && Math.abs(Date.parse(a.contractStart) - Date.parse(e.contractStart)) < 150 * 864e5);
    pipeline.push(clean({ route:e.route, ids, lead:lead.id, pvr:rs.reduce((s, r) => s + (r.pvr || 0), 0), tranche:e.tranche, issue:e.issueDate, ret:e.returnDate, est:e.awardEstimated,
      start:e.contractStart, veh:e.vehicleType, ext:e.twoYearExtension ? 1 : null, awarded:awarded ? clean({ op:D.grp(awarded.operator) ?? awarded.operator, date:awarded.awardDate }) : null, near:reach(lead.id) }));
  }
}
const ser = (pred, real) => D.PRICE.series(pred, real).map(p => [r2(p.net), r2(p.op), p.nn, p.on]);
const price = { years:D.PRICE.years, cpiNow:D.cpiNow,
  net:{ nom:ser(null, false).map(p => [p[0], p[2]]), real:ser(null, true).map(p => [p[0], p[2]]) },
  ops:Object.fromEntries(ops.map(o => [o, { nom:ser(p => p.g === o, false).map(p => [p[1], p[3]]), real:ser(p => p.g === o, true).map(p => [p[1], p[3]]) }])) };
const transfers = D.transfers.slice(0, 200).map(t => clean({ reg:t.reg, from:t.from, to:t.to, at:t.at?.slice(0, 10), fg:t.fromGarage, tg:t.toGarage, op:D.grp(t.operator) ?? t.operator }));

/* ── per-route detail ────────────────────────────────────────────────────── */
const detail = r => clean({
  id:r.id, company:text(r.company), tvr:r.tvr, fleetN:r.fleetN, makes:r.makes,
  hist:r.hist.map(award),
  periods:D.last13, op:D.last13.map(p => r.pf?.operatedPct?.[p] ?? null), rel:D.last13.map(p => r.pf?.reliability?.[p] ?? null), relMetric:r.relMetric,
  opLY:r2(r.opLY), dk:r.dk, trips:r.trips,
  crowd:r.crowd ? clean({ vc:r2(r.crowd.peakVC), band:r.crowd.band, load:int(r.crowd.load), cap:int(r.crowd.capacity), time:r.crowd.time?.slice(0, 5), stop:r.crowd.stopname, day:r.crowd.dayType,
    byDay:r.crowd.byDay && Object.fromEntries(Object.entries(r.crowd.byDay).map(([k, v]) => [k, { vc:r2(v.vc), time:v.time?.slice(0, 5), stop:v.stopname }])) }) : null,
  status:r.status && r.status.status !== 'Good Service' ? clean({ status:r.status.status, reason:text(r.status.reason) }) : null,
  works:(r.works ?? []).slice(0, 12).map(w => clean({ id:w.id, where:text(w.location), sub:w.subCategory, sev:w.severity, text:text(w.comments), end:w.endDateTime?.slice(0, 10), closure:w.hasClosures ? 1 : null })),
  next:r.next ? clean({ issue:r.next.issueDate, ret:r.next.returnDate, est:r.next.awardEstimated, start:r.next.contractStart, veh:r.next.vehicleType, tranche:r.next.tranche }) : null,
  near:reach(r.id).slice(0, 14), line:lines.has(r.id) ? q5(simplify(lines.get(r.id), 12)) : null,
});

/* ── write ───────────────────────────────────────────────────────────────── */
const core = {
  asOf:raw.manifest?.generatedAt ?? null, today:TODAY_ISO, period:D.latestPeriod, year:D.YEAR, benchCpm:D.bench?.cpm ?? null, last13:D.last13,
  ops:ops.map(o => ({ name:o, colour:opColour(o), code:opInitials(o) })), scopes, routes, garages, incoming:D.INCOMING ?? [],
};
const files = new Map([
  ['core.json', core],
  ['contracts.json', { awards, pipeline, price, transfers }],
  ['lines.json', Object.fromEntries([...lines].map(([id, cs]) => [id, q5(simplify(cs, 25))]))],
  ...D.routes.map(r => [`routes/${r.id}.json`, detail(r)]),
]);
const body = new Map([...files].map(([k, v]) => [k, JSON.stringify(v)]));
// TODAY_ISO is in core.json, so the hash moves at least daily: dates in the app never go stale behind an immutable cache
const h = createHash('sha256'); for(const [k, v] of body){ h.update(k); h.update(v); }
const hash = h.digest('hex').slice(0, 12), out = join(PUB, 'data', hash);
rmSync(join(PUB, 'data'), { recursive:true, force:true });
mkdirSync(join(out, 'routes'), { recursive:true });
let bytes = 0; for(const [k, v] of body){ writeFileSync(join(out, k), v); bytes += v.length; }
writeFileSync(join(PUB, 'manifest.json'), JSON.stringify({ data:hash, generatedAt:core.asOf, routes:routes.length }));
const kb = k => (body.get(k).length / 1024).toFixed(0) + ' KB';
console.log(`v3 data: ${body.size} files, ${(bytes / 1048576).toFixed(1)} MB (core ${kb('core.json')}, contracts ${kb('contracts.json')}, lines ${kb('lines.json')}) → app/public/data/${hash}/`);
