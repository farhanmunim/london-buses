/* The headline block for a scope. Overview shows it for the current scope; operator and garage
   pages show it for theirs. */
import { core } from '../lib/data';
import { fCpm, fGBP, fInt, fNum, fPct } from '../lib/format';
import type { ScopeStats } from '../lib/types';
import { Card, Tiles } from '../ui/bits';
import { HBars, Mix, Spark } from '../ui/charts';

export function SummaryTiles({ s }: { s: ScopeStats }) {
  const net = core.value!.scopes.all!, share = s.kind === 'all' ? null : s.pvr / net.pvr * 100;
  return <Tiles items={[
    { label: 'Routes', value: fInt(s.n), sub: `${fInt(s.garages)} ${s.garages === 1 ? 'garage' : 'garages'}` },
    { label: 'Peak vehicles (PVR)', value: fInt(s.pvr), sub: share != null ? `${fPct(share)} of London` : undefined, title: 'Buses needed to run the peak timetable' },
    { label: 'Contract value', value: fGBP(s.value), sub: 'per year', title: 'Sum of the accepted annual bids on current contracts' },
    { label: 'Median price per mile', value: fCpm(s.cpm), sub: s.kind !== 'all' ? `London ${fCpm(net.cpm)}` : undefined },
    { label: 'Mileage operated', value: fPct(s.opPct), sub: s.yoy != null ? `${s.yoy >= 0 ? '+' : ''}${fNum(s.yoy, 2)} pts on last year` : undefined, extra: <Spark values={s.opSeries} /> },
    { label: 'Meeting reliability standard', value: fPct(s.relPassPct, 0), sub: `of ${fInt(s.relN)} routes` },
    { label: 'Zero emission', value: fPct(s.ze, 0), sub: 'of peak vehicles' },
    { label: 'Average fleet age', value: s.fleet?.avg != null ? fNum(s.fleet.avg) + ' yr' : s.age != null ? fNum(s.age) + ' yr' : '–', sub: s.fleet ? `${fInt(s.fleet.n)} buses` : undefined },
  ]} />;
}
export const MixCard = ({ s }: { s: ScopeStats }) => <Card title="Propulsion" sub="share of peak vehicles"><Mix mix={s.mix} /></Card>;
export function RecordCard({ s }: { s: ScopeStats }) {
  const r = s.rec; if(!r) return null;
  const rows = [...Object.entries(r.wonFrom).map(([o, n]) => ({ label: 'Won from ' + o.replace(/ London.*/, ''), value: n, colour: 'var(--ok)' })),
    ...Object.entries(r.lostTo).map(([o, n]) => ({ label: 'Lost to ' + o.replace(/ London.*/, ''), value: n, colour: 'var(--bad)' }))].sort((a, b) => b.value - a.value).slice(0, 8);
  return <Card title="Tender record" sub="awards in the last five years">
    <dl class="kv" style={{ marginBottom: 'var(--s-12)' }}>
      <dt>Retained</dt><dd>{fInt(r.retained)}</dd><dt>Won from another operator</dt><dd class="ok-t">{fInt(r.won)}</dd>
      {r.lost != null && <><dt>Lost</dt><dd class="bad-t">{fInt(r.lost)}</dd></>}
    </dl>
    {rows.length > 0 && <HBars rows={rows} fmt={fInt} />}
    {r.partial && <p class="note">Counts awards for routes this garage runs today. Losses are not attributable to a garage.</p>}
  </Card>;
}
