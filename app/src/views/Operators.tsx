import { core } from '../lib/data';
import { fCpm, fGBP, fInt, fNum, fPct } from '../lib/format';
import { href, segs, setQuery } from '../lib/router';
import type { Garage, ScopeStats } from '../lib/types';
import { Card, Op, PageHead } from '../ui/bits';
import { Bar } from '../ui/charts';
import { DataTable, type Col } from '../ui/DataTable';
import { MixCard, RecordCard, SummaryTiles } from './Summary';

export const garageCols: Col<Garage>[] = [
  { key: 'code', label: 'Code', width: 64, cell: g => <span class="mono">{g.code}</span>, sort: g => g.code },
  { key: 'name', label: 'Garage', cell: g => g.name, sort: g => g.name },
  { key: 'op', label: 'Operator', cell: g => <Op name={g.op} />, sort: g => g.op },
  { key: 'n', label: 'Routes', num: true, cell: g => fInt(g.n), sort: g => g.n },
  { key: 'pvr', label: 'PVR', num: true, cell: g => fInt(g.pvr), sort: g => g.pvr },
  { key: 'cap', label: 'Capacity', num: true, title: 'Licensed or published vehicle capacity', cell: g => fInt(g.cap), sort: g => g.cap },
  { key: 'util', label: 'Used', num: true, cell: g => g.util != null ? fPct(g.util * 100, 0) : '–', sort: g => g.util },
  { key: 'bar', label: '', width: 120, cell: g => g.util != null ? <Bar value={g.util} tone={g.util > 1 ? 'bad' : g.util > .92 ? 'warn' : undefined} /> : null },
];

export function Operators() {
  const c = core.value!, name = segs.value[1];
  if(name) return <Operator name={name} />;
  const rows = c.ops.map(o => c.scopes['op:' + o.name]!), net = c.scopes.all!;
  const cols: Col<ScopeStats>[] = [
    { key: 'name', label: 'Operator', cell: s => <Op name={s.name} full />, sort: s => s.name },
    { key: 'n', label: 'Routes', num: true, cell: s => fInt(s.n), sort: s => s.n },
    { key: 'pvr', label: 'PVR', num: true, cell: s => fInt(s.pvr), sort: s => s.pvr },
    { key: 'share', label: 'Share', num: true, title: 'Share of London peak vehicles', cell: s => fPct(s.pvr / net.pvr * 100), sort: s => s.pvr },
    { key: 'value', label: 'Value / yr', num: true, cell: s => fGBP(s.value), sort: s => s.value },
    { key: 'cpm', label: '£ / mile', num: true, title: 'Median price per mile on current contracts', cell: s => fCpm(s.cpm), sort: s => s.cpm },
    { key: 'op', label: 'Mileage', num: true, title: 'Mileage operated, latest period', cell: s => fPct(s.opPct), sort: s => s.opPct },
    { key: 'rel', label: 'Reliable', num: true, title: 'Routes meeting their reliability standard', cell: s => fPct(s.relPassPct, 0), sort: s => s.relPassPct },
    { key: 'ze', label: 'Zero em.', num: true, cell: s => fPct(s.ze, 0), sort: s => s.ze },
    { key: 'age', label: 'Fleet age', num: true, cell: s => s.fleet?.avg != null ? fNum(s.fleet.avg) : '–', sort: s => s.fleet?.avg },
    { key: 'won', label: 'Won', num: true, title: 'Routes won from another operator, five years', cell: s => <span class="ok-t">{fInt(s.rec?.won)}</span>, sort: s => s.rec?.won },
    { key: 'lost', label: 'Lost', num: true, title: 'Routes lost, five years', cell: s => <span class="bad-t">{fInt(s.rec?.lost)}</span>, sort: s => s.rec?.lost },
  ];
  return <div class="page">
    <PageHead title="Operators" sub={`${rows.length} operator groups run London's ${fInt(net.n)} contracted routes. Select one to open its profile.`} />
    <DataTable label="Operators" rows={rows} cols={cols} rowKey={s => s.name} initialSort={['pvr', -1]} href={s => href('/operators/' + encodeURIComponent(s.name))} maxHeight="none" />
  </div>;
}

function Operator({ name }: { name: string }) {
  const c = core.value!, s = c.scopes['op:' + name];
  if(!s) return <div class="page"><PageHead title="Operator not found" crumbs={[['Operators', '/operators']]} sub={`No operator called “${name}” runs a contracted route.`} /></div>;
  const gars = c.garages.filter(g => g.op === name);
  return <div class="page">
    <PageHead title={<Op name={name} full />} crumbs={[['Operators', '/operators']]} sub={`${fInt(s.companies)} operating ${s.companies === 1 ? 'company' : 'companies'}, ${fInt(s.garages)} garages.`}>
      <button type="button" class="btn" onClick={() => setQuery({ scope: 'op:' + name })}>Use as scope</button>
      <a class="btn primary" href={href('/routes', { scope: 'op:' + name })}>View routes</a>
    </PageHead>
    <div class="stack">
      <SummaryTiles s={s} />
      <div class="grid g2"><RecordCard s={s} /><div class="stack"><MixCard s={s} />
        <Card title="Commercial"><dl class="kv"><dt>Value per peak vehicle</dt><dd>{fGBP(s.valuePerPvr)}</dd><dt>Weighted years left on contracts</dt><dd>{fNum(s.waut)}</dd>
          <dt>Single-bid awards</dt><dd>{fPct(s.singleBid, 0)}</dd><dt>Buses per peak vehicle</dt><dd>{fNum(s.spare, 2)}</dd></dl></Card></div></div>
      <Card title="Garages" sub={`${gars.length}`} flush><DataTable label="Garages" rows={gars} cols={garageCols.filter(c => c.key !== 'op')} rowKey={g => g.code} initialSort={['pvr', -1]} href={g => href('/garages/' + encodeURIComponent(g.code))} maxHeight="none" /></Card>
    </div>
  </div>;
}
