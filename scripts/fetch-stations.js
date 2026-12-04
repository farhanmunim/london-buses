/**
 * fetch-stations.js — Rail, Underground and tram stations (TfL)
 *
 * The map layer that shows where a bus route meets the rest of the network.
 * Source: TfL Unified API, GET /StopPoint/Mode/{modes} ("a list of StopPoints
 * filtered by the modes available at that StopPoint"). Each response mixes
 * stations with their platforms, entrances and access areas; only the station
 * records (stopType NaptanMetroStation / NaptanRailStation) are kept.
 *
 * National Rail is nationwide (about 6,900 stop points) and the unpaged call
 * times out, so it is read with ?page=N (1,000 per page) and clipped to the
 * area the bus network covers. The other modes are small enough for one call each.
 *
 * A station served by several modes appears once per mode family in TfL's data
 * (Stratford has an Underground record, a rail record and a DLR record, joined
 * by hubNaptanCode). Records are merged by hub, or by name and position when
 * TfL gives no hub, so the map shows one marker per station.
 *
 *   data/api/stations.json:
 *     { generatedAt, source, count,
 *       stations: [{ id, name, lat, lng, modes: ["tube","overground"], lines: ["Victoria","Mildmay"] }] }
 *
 *   modes are ordered tube, elizabeth-line, overground, dlr, tram, national-rail.
 *
 * If any mode fails the previous file is kept as it is: a partial station list
 * would silently drop a whole mode from the map.
 *
 * Run: node scripts/fetch-stations.js
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadEnv } from './_lib/env.js';
import { fetchWithTimeout, userAgentHeaders } from './_lib/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'api', 'stations.json');
const BBOX_PATH = path.join(ROOT, 'data', 'api', 'route-bboxes.json');
const SCRIPT = 'stations';
const BASE = 'https://api.tfl.gov.uk';
const MODES = ['tube', 'elizabeth-line', 'overground', 'dlr', 'tram', 'national-rail'];
const STATION_TYPES = new Set(['NaptanMetroStation', 'NaptanRailStation']);
const PAD_DEG = 0.02;                 // about 1.5 km beyond the outermost bus route

loadEnv();
const KEY = process.env.BUS_API_KEY ?? '';
if (!KEY) console.warn('Warning: BUS_API_KEY not set — requests may be rate-limited');
const url = (p, q = {}) => { const u = new URL(BASE + p); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); if (KEY) u.searchParams.set('app_key', KEY); return u; };

async function getJson(u, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetchWithTimeout(u, { headers: userAgentHeaders(SCRIPT) }, 120_000);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw new Error(`${u.pathname}${u.searchParams.get('page') ? ' page ' + u.searchParams.get('page') : ''}: ${e.message}`);
      await new Promise(res => setTimeout(res, 2000 * i));
    }
  }
}
async function stopPoints(mode) {
  if (mode !== 'national-rail') return (await getJson(url(`/StopPoint/Mode/${mode}`))).stopPoints ?? [];
  const out = [];
  for (let page = 1; page <= 30; page++) {
    const j = await getJson(url(`/StopPoint/Mode/${mode}`, { page }));
    out.push(...(j.stopPoints ?? []));
    if (!j.stopPoints?.length || out.length >= (j.total ?? 0)) break;
  }
  return out;
}

/** The box the bus network covers, from the per-route bounding boxes, padded. */
function networkBox() {
  const j = JSON.parse(fs.readFileSync(BBOX_PATH, 'utf8')), boxes = Object.values(j.routes ?? j.bboxes ?? j).filter(b => Array.isArray(b) && b.length === 4);
  if (boxes.length < 100) throw new Error('route-bboxes.json has too few boxes to bound the network');
  return [Math.min(...boxes.map(b => b[0])) - PAD_DEG, Math.min(...boxes.map(b => b[1])) - PAD_DEG, Math.max(...boxes.map(b => b[2])) + PAD_DEG, Math.max(...boxes.map(b => b[3])) + PAD_DEG];
}
/** "Finsbury Park Underground Station" → "Finsbury Park" */
export const cleanName = n => String(n ?? '').replace(/\s+(Underground|Rail|DLR)\s+Station$/i, '').replace(/\s+Tram\s+Stop$/i, '').replace(/\s+Station$/i, '').replace(/\s+/g, ' ').trim();

async function main() {
  const [w, s, e, n] = networkBox();
  const byKey = new Map();
  for (const mode of MODES) {
    const all = await stopPoints(mode);
    const stations = all.filter(p => STATION_TYPES.has(p.stopType) && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n);
    if (!stations.length) throw new Error(`${mode}: no stations returned`);
    for (const p of stations) {
      const name = cleanName(p.commonName);
      // the same station under another mode family: joined by TfL's hub code, else by name within about 300 m
      const key = p.hubNaptanCode || [...byKey.entries()].find(([, x]) => x.name === name && Math.abs(x.lat - p.lat) < 0.003 && Math.abs(x.lng - p.lon) < 0.004)?.[0] || p.naptanId;
      const st = byKey.get(key) ?? { id: key, name, lat: p.lat, lng: p.lon, modes: new Set(), lines: new Set(), n: 0 };
      // a station's own modes, limited to the ones this layer covers (TfL also lists "bus" there)
      for (const m of p.modes ?? []) if (MODES.includes(m)) st.modes.add(m);
      st.modes.add(mode);
      for (const g of p.lineModeGroups ?? []) if (MODES.includes(g.modeName) && g.modeName !== 'national-rail') for (const id of g.lineIdentifier ?? []) st.lines.add((p.lines ?? []).find(l => l.id === id)?.name ?? id);
      // an interchange sits at the mean of its parts; the shortest cleaned name wins ("Stratford", not "Stratford International")
      st.lat = (st.lat * st.n + p.lat) / (st.n + 1); st.lng = (st.lng * st.n + p.lon) / (st.n + 1); st.n++;
      if (name.length < st.name.length) st.name = name;
      byKey.set(key, st);
    }
    console.log(`  ${mode}: ${stations.length} stations (of ${all.length} stop points)`);
  }
  const stations = [...byKey.values()].map(x => ({
    id: x.id, name: x.name, lat: Math.round(x.lat * 1e5) / 1e5, lng: Math.round(x.lng * 1e5) / 1e5,
    modes: MODES.filter(m => x.modes.has(m)), lines: [...x.lines].sort(),
  })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (stations.length < 400) throw new Error(`only ${stations.length} stations after merging; refusing to overwrite`);

  // the timestamp only moves when the stations do, so an unchanged week makes no commit
  const body = { source: 'TfL Unified API · /StopPoint/Mode/{modes}', count: stations.length, stations };
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
  const same = prev && JSON.stringify(prev.stations) === JSON.stringify(stations);
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: same ? prev.generatedAt : new Date().toISOString(), ...body }) + '\n', 'utf8');
  console.log(`Wrote ${stations.length} stations${same ? ' (unchanged)' : ''} → ${OUT}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(err => { console.error('Fatal:', err.message, '— keeping the existing stations.json'); process.exit(1); });
