/* Last-known-good merge used by the destinations and frequencies fetchers (scripts/_lib/last-known-good.js):
   a route whose fetch comes back empty keeps yesterday's record. Run: node tests/verify-fetch-fallback.mjs */
import { keepLastKnown, tooThin } from '../scripts/_lib/last-known-good.js';
let pass = 0, fail = 0;
const F = (k, ok) => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + k); ok ? pass++ : fail++; };
const dest = n => ({ destination: n, qualifier: '', full: n });

{ // the 2026-12-30 case: TfL listed the school routes but returned no destinations for them
  const prev = { '25': { outbound: dest('Ilford') }, '688': { outbound: dest('Southgate'), inbound: dest('Kingsbury') } };
  const { records, restored } = keepLastKnown({ '25': { outbound: dest('Ilford Hill') } }, prev, ['25', '688']);
  F('a listed route with no fresh record keeps yesterday\'s', records['688']?.inbound.full === 'Kingsbury' && restored.join() === '688');
  F('a route that was fetched keeps today\'s record', records['25'].outbound.full === 'Ilford Hill');
}
{ const { records } = keepLastKnown({}, { '999': { outbound: dest('Nowhere') } }, ['25']);
  F('a route that should no longer be present is not brought back', !records['999']); }
{ const prev = { '25': { outbound: dest('A'), inbound: dest('B') } };
  const { records, restored } = keepLastKnown({ '25': { outbound: dest('A2') } }, prev, ['25'], ['outbound', 'inbound']);
  F('a single missing direction is restored without touching the fresh one', records['25'].outbound.full === 'A2' && records['25'].inbound.full === 'B' && restored.join() === '25'); }
{ const { records, restored } = keepLastKnown({ '1': 'high', '2': null }, { '1': 'low', '2': 'medium', '3': 'high' }, ['1', '2', '3']);
  F('plain values work too: an empty or missing band takes yesterday\'s', records['1'] === 'high' && records['2'] === 'medium' && records['3'] === 'high' && restored.join() === '2,3'); }
{ const { records, restored } = keepLastKnown({}, null, ['1']);
  F('a first run with no previous file restores nothing', Object.keys(records).length === 0 && restored.length === 0); }
F('a thin result is refused, a full one accepted', tooThin(2, 500) && tooThin(NaN, 500) && !tooThin(673, 500));

console.log(`${pass}/${pass + fail} fetch-fallback checks passed`);
process.exit(fail ? 1 : 0);
