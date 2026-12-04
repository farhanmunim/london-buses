/* Fleet and Performance. */
import { useState } from 'preact/hooks';
import { contracts, core, scope, scopeKey, scopeOp, scopedRoutes, useAsync } from '../lib/data';
import { fDate, fInt, fNum, fPct, shortOp } from '../lib/format';
import { query, setQuery } from '../lib/router';
import type { RouteRow } from '../lib/types';
import { Card, Chip, Loading, Op, PageHead, Seg, Tiles } from '../ui/bits';
import { HBars, LineChart, Mix } from '../ui/charts';
import { DataTable, type Col } from '../ui/DataTable';

export function Fleet() {
  const c = core.value!, s = scope.value!, f = s.fleet, op = scopeOp.value;
  const { data } = useAsync(contracts, []);
  const moves = (data?.transfers ?? []).filter(t => s.kind === 'all' || (s.kind === 'op' ? t.op === op : t.fg === s.code || t.tg === s.code)).slice(0, 60);
  if(!f) return <div class="page"><PageHead title="Fleet" sub="No vehicle register for this scope." /></div>;
  return <div class="page">
    <PageHead title="Fleet" sub={s.kind === 'garage' ? `Buses of ${shortOp(op ?? '')} seen on the routes this garage runs.` : `Every registered bus ${s.kind === 'all' ? 'working London contracts' : 'in ' + s.name + "'s fleet"}, from the vehicle register.`} />
    <div class="stack">
      <Tiles items={[
        { label: 'Buses', value: fInt(f.n), sub: s.spare ? `${fNum(s.spare, 2)} per peak vehicle` : undefined },
        { label: 'Average age', value: f.avg != null ? fNum(f.avg) + ' yr' : '–', sub: f.oldest ? `oldest from ${f.oldest}` : undefined },
        { label: 'Zero emission', value: fPct(f.ze, 0), sub: 'of registered buses' },
        { label: 'At the 14-year limit by ' + (c.year + 1), value: fInt(f.limit?.at), sub: f.limit ? `${fInt(f.limit.over)} already past it` : undefined, title: 'TfL expects buses to leave contracted service at 14 years old' },
      ]} />
      <div class="grid g2">
        <Card title="Age profile" sub="years since first registration">{f.hist && <HBars rows={f.hist.map(h => ({ label: h.label + ' yr', value: h.n }))} fmt={fInt} />}</Card>
        <Card title="Reaching 14 years" sub="buses, by year">{f.limit && <HBars rows={f.limit.rows.map(r => ({ label: r.label, value: r.n, colour: r.label.startsWith('Past') ? 'var(--bad)' : 'var(--warn)' }))} fmt={fInt} />}</Card>
        <Card title="Propulsion" sub="share of registered buses">{f.mix && <Mix mix={f.mix} />}</Card>
        <Card title="Largest makes">{f.makes && <HBars rows={f.makes.map(([m, n]) => ({ label: m.charAt(0) + m.slice(1).toLowerCase(), value: n }))} fmt={fInt} />}</Card>
      </div>
      <Card title="Recent moves between routes" sub="from live vehicle sightings" flush>
        {!data ? <Loading /> : <DataTable label="Vehicle moves" rows={moves} rowKey={t => t.reg + t.at} initialSort={['at', -1]} maxHeight="420px" empty="No recorded move in this scope."
          cols={[{ key: 'at', label: 'Seen', cell: t => fDate(t.at), sort: t => t.at }, { key: 'reg', label: 'Registration', cell: t => <span class="mono">{t.reg}</span>, sort: t => t.reg },
            { key: 'op', label: 'Operator', cell: t => <Op name={t.op} />, sort: t => t.op },
            { key: 'from', label: 'From', cell: t => <span class="tags">{(t.from ?? []).slice(0, 4).map(id => <Chip id={id} />)}<span class="muted">{t.fg}</span></span> },
            { key: 'to', label: 'To', cell: t => <span class="tags">{(t.to ?? []).slice(0, 4).map(id => <Chip id={id} />)}<span class="muted">{t.tg}</span></span> }]} />}
      </Card>
    </div>
  </div>;
}

export function Performance() {
  const c = core.value!, s = scope.value!, net = c.scopes.all!, rows = scopedRoutes.value, [view, setView] = useState('gap');
  const gap = (r: RouteRow) => r.opPct != null && r.opMin != null ? r.opPct - r.opMin : null;
  const list = view === 'gap' ? rows.filter(r => gap(r) != null) : view === 'rel' ? rows.filter(r => r.relOk === 0) : rows.filter(r => (r.vc ?? 0) >= .8);
  const cols: Col<RouteRow>[] = [
    { key: 'id', label: 'Route', width: 72, cell: r => <Chip id={r.id} />, sort: r => r.id },
    { key: 'op', label: 'Operator', cell: r => <Op name={r.op} />, sort: r => r.op },
    { key: 'g', label: 'Garage', cell: r => <span title={r.gn}>{r.g ?? '–'}</span>, sort: r => r.g },
    { key: 'opPct', label: 'Mileage operated', num: true, cell: r => fPct(r.opPct), sort: r => r.opPct },
    { key: 'min', label: 'Minimum', num: true, cell: r => fPct(r.opMin, 0), sort: r => r.opMin },
    { key: 'gap', label: 'Gap', num: true, title: 'Points above or below the contract minimum', cell: r => { const g = gap(r); return g == null ? '–' : <span class={g < -2 ? 'bad-t' : g < 0 ? 'warn-t' : 'ok-t'}>{g >= 0 ? '+' : ''}{g.toFixed(1)}</span>; }, sort: gap },
    { key: 'rel', label: 'Reliability', num: true, title: 'Excess wait in minutes (high frequency) or % on time (low frequency)', cell: r => r.rel == null ? '–' : <span class={r.relOk === 0 ? 'bad-t' : ''}>{r.ewt ? fNum(r.rel, 2) + ' min' : fPct(r.rel)}</span>, sort: r => r.rel },
    { key: 'std', label: 'Standard', num: true, cell: r => r.relStd == null ? '–' : r.ewt ? fNum(r.relStd, 2) + ' min' : fPct(r.relStd, 0), sort: r => r.relStd },
    { key: 'vc', label: 'Peak load', num: true, cell: r => r.vc != null ? fPct(r.vc * 100, 0) : '–', sort: r => r.vc },
  ];
  return <div class="page wide">
    <PageHead title="Performance" sub={`TfL's published results for ${c.period ?? 'the latest period'}. Mileage is weighted by scheduled distance.`} />
    <div class="stack">
      <Tiles items={[
        { label: 'Mileage operated', value: fPct(s.opPct), sub: s.kind !== 'all' ? `London ${fPct(net.opPct)}` : undefined },
        { label: 'Change on last year', value: s.yoy != null ? `${s.yoy >= 0 ? '+' : ''}${fNum(s.yoy, 2)} pts` : '–' },
        { label: 'Meeting reliability standard', value: fPct(s.relPassPct, 0), sub: `of ${fInt(s.relN)} routes` },
        { label: 'Distance not run', value: s.lostKm != null ? fInt(s.lostKm) + ' km' : '–', sub: 'this period' },
      ]} />
      <Card title="Mileage operated" sub={`last ${c.last13.length} periods`}>
        <LineChart label="Mileage operated by period" labels={c.last13.map(p => p.slice(0, 3))} fmt={v => v.toFixed(1) + '%'}
          series={s.kind === 'all' ? [{ name: 'London', colour: 'var(--a)', values: net.opSeries }] : [{ name: s.kind === 'op' ? shortOp(s.name) : s.name, colour: s.colour, values: s.opSeries }, { name: 'London', colour: 'var(--n10)', values: net.opSeries, dashed: true }]} />
      </Card>
      <div>
        <div class="toolbar"><Seg label="List" value={view} onChange={setView} options={[['gap', 'Against mileage minimum'], ['rel', 'Missing reliability standard'], ['load', 'Crowded at peak']]} /><span class="count">{fInt(list.length)} routes</span></div>
        <DataTable label="Route performance" rows={list} cols={cols} rowKey={r => r.id} initialSort={view === 'load' ? ['vc', -1] : ['gap', 1]} key={view + scopeKey.value} onRow={r => setQuery({ peek: r.id })} active={query('peek')} maxHeight="70dvh" empty="No route in this scope is on this list." />
      </div>
    </div>
  </div>;
}
