import { useMemo, useState } from 'preact/hooks';
import { core, garageBy, opCode, routeDetail, byId, scope, scopeKey, scopedRoutes, useAsync } from '../lib/data';
import { FLAGS, fCpm, fDate, fGBP, fInt, fKm, fNum, fPct, shortOp, titleCase } from '../lib/format';
import { href, query, segs, setQuery } from '../lib/router';
import type { Award, Flag, RouteRow } from '../lib/types';
import { Card, Chip, ErrorNote, Flags, Loading, Op, OpLink, PageHead, Seg } from '../ui/bits';
import { LineChart, RouteLine } from '../ui/charts';
import { DataTable, type Col } from '../ui/DataTable';

export const routeCols = (withOp: boolean): Col<RouteRow>[] => [
  { key: 'id', label: 'Route', width: 72, cell: r => <Chip id={r.id} />, sort: r => r.id },
  { key: 'ends', label: 'Between', cell: r => <span title={`${r.from} to ${r.to}`}>{r.from} to {r.to}</span>, sort: r => r.from },
  ...(withOp ? [{ key: 'op', label: 'Operator', cell: (r: RouteRow) => <Op name={r.op} />, sort: (r: RouteRow) => r.op }] : []),
  { key: 'g', label: 'Garage', cell: r => <span title={r.gn}>{r.g ?? '–'}</span>, sort: r => r.g },
  { key: 'pvr', label: 'PVR', num: true, cell: r => fInt(r.pvr), sort: r => r.pvr },
  { key: 'pc', label: 'Power', cell: r => titleCase(r.prop), sort: r => r.prop },
  { key: 'cpm', label: '£ / mile', num: true, cell: r => fCpm(r.cpm), sort: r => r.cpm },
  { key: 'opPct', label: 'Mileage', num: true, title: 'Mileage operated, latest period', cell: r => <span class={r.opPct != null && r.opMin != null && r.opPct < r.opMin - 2 ? 'bad-t' : ''}>{fPct(r.opPct)}</span>, sort: r => r.opPct },
  { key: 'vc', label: 'Peak load', num: true, cell: r => r.vc != null ? fPct(r.vc * 100, 0) : '–', sort: r => r.vc },
  { key: 'ce', label: 'Contract ends', num: true, cell: r => fDate(r.ce), sort: r => r.ce },
  { key: 'flags', label: 'Signals', cell: r => <Flags flags={r.flags} />, sort: r => r.flags?.length ? -r.flags.length : null },
];

export function Routes() {
  const id = segs.value[1];
  if(id) return <RoutePage id={id} />;
  return <RouteList />;
}
function RouteList() {
  const all = scopedRoutes.value, s = scope.value!;
  const [q, setQ] = useState(''), [pc, setPc] = useState('any'), [flag, setFlag] = useState('any');
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return all.filter(r => (pc === 'any' || r.pc === pc) && (flag === 'any' || r.flags?.includes(flag as Flag))
      && (!n || r.id.toLowerCase() === n || r.id.toLowerCase().startsWith(n) || `${r.from} ${r.to} ${r.gn} ${r.g} ${r.op} ${r.veh}`.toLowerCase().includes(n)));
  }, [all, q, pc, flag]);
  return <div class="page wide">
    <PageHead title="Routes" sub={s.kind === 'all' ? 'Every contracted route. Select a row for a quick look, or open the full page.' : `Routes run by ${s.name}.`} />
    <div class="toolbar">
      <input class="input" style={{ width: '260px' }} type="search" placeholder="Route, place, garage or vehicle" aria-label="Filter routes" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      <Seg label="Power" value={pc} onChange={setPc} options={[['any', 'All'], ['zero', 'Zero emission'], ['hybrid', 'Hybrid'], ['diesel', 'Diesel']]} />
      <select class="input" aria-label="Signal" value={flag} onChange={e => setFlag((e.target as HTMLSelectElement).value)}>
        <option value="any">Any signal</option>{Object.entries(FLAGS).map(([k, f]) => <option value={k}>{f.label}</option>)}</select>
      <span class="count">{fInt(rows.length)} of {fInt(all.length)}</span>
    </div>
    <DataTable label="Routes" rows={rows} cols={routeCols(scopeKey.value === 'all' || s.kind === 'garage')} rowKey={r => r.id} initialSort={['id', 1]} active={query('peek')} onRow={r => setQuery({ peek: r.id })} empty="No route matches these filters." />
  </div>;
}

export const awardCols = (c: { route?: boolean }): Col<Award>[] => [
  { key: 'date', label: 'Awarded', cell: a => fDate(a.date), sort: a => a.date },
  ...(c.route ? [{ key: 'route', label: 'Route', cell: (a: Award) => <Chip id={a.route} />, sort: (a: Award) => a.route }] : []),
  { key: 'op', label: 'Winner', cell: a => <span title={a.raw}><Op name={a.op} /></span>, sort: a => a.op },
  { key: 'from', label: 'Previously', cell: a => a.from ? (a.chg ? <Op name={a.from} /> : <span class="muted">Retained</span>) : '–', sort: a => a.chg ? a.from : 'zz' },
  { key: 'n', label: 'Bidders', num: true, cell: a => fInt(a.n), sort: a => a.n },
  { key: 'bid', label: 'Accepted / yr', num: true, cell: a => fGBP(a.bid), sort: a => a.bid },
  { key: 'cpm', label: '£ / mile', num: true, cell: a => fCpm(a.cpm), sort: a => a.cpm },
  { key: 'range', label: 'Lowest to highest', num: true, cell: a => a.lo && a.hi ? `${fGBP(a.lo)} to ${fGBP(a.hi)}` : '–', sort: a => a.lo && a.hi ? a.hi / a.lo : null },
  { key: 'start', label: 'Starts', num: true, cell: a => fDate(a.start), sort: a => a.start },
  { key: 'tag', label: '', cell: a => <span class="tags">{a.prov && <span class="tag warn" title="Community-reported; TfL has not published the result yet">Provisional</span>}{a.joint && <span class="tag" title={a.note}>Joint bid</span>}</span> },
];

function RoutePage({ id }: { id: string }) {
  const c = core.value!, r = byId.value.get(id);
  const { data: d, error } = useAsync(() => r ? routeDetail(r.id) : Promise.reject(new Error('unknown route')), [id]);
  const [metric, setMetric] = useState<'op' | 'rel'>('op');
  if(!r) return <div class="page"><PageHead title="Route not found" crumbs={[['Routes', '/routes']]} sub={`There is no contracted route “${id}”.`} /></div>;
  const gar = r.g ? garageBy.value.get(r.g) : undefined;
  return <div class="page">
    <PageHead crumbs={[['Routes', '/routes']]} title={<span class="route-head"><Chip id={r.id} lg />{r.from ?? '–'} to {r.to ?? '–'}</span>}
      sub={<>{titleCase(r.type)} route{r.km ? `, ${r.km} km` : ''}. Run by {r.op}{gar ? ` from ${gar.name} garage` : ''}.</>}>
      <a class="btn" href={`/#/route/${encodeURIComponent(r.id)}`} title="Stops, timetable and live buses are in the current app">Stops and live buses</a>
    </PageHead>
    <div class="stack">
      {r.flags?.length ? <div><Flags flags={r.flags} /></div> : null}
      <div class="grid g21">
        <Card title="Route">
          <dl class="facts" style={{ marginBottom: 'var(--s-16)' }}>
            <div><dt>Operator</dt><dd><OpLink name={r.op} /> <span class="muted mono">{opCode(r.op)}</span></dd></div>
            <div><dt>Garage</dt><dd>{r.g ? <a class="link" href={href('/garages/' + encodeURIComponent(r.g))}>{r.gn} ({r.g})</a> : '–'}</dd></div>
            <div><dt>Peak vehicles</dt><dd class="num">{fInt(r.pvr)}{d?.tvr ? <span class="muted"> of {d.tvr} allocated</span> : null}</dd></div>
            <div><dt>Vehicle</dt><dd>{r.veh ?? '–'}</dd></div>
            <div><dt>Power</dt><dd>{titleCase(r.prop)}{r.deck ? `, ${r.deck} deck` : ''}</dd></div>
            <div><dt>Fleet age</dt><dd class="num">{r.age != null ? fNum(r.age) + ' yr' : '–'}</dd></div>
            <div><dt>Weekday distance</dt><dd class="num">{d?.dk?.weekday ? fInt(d.dk.weekday) + ' km' : '–'}</dd></div>
            <div><dt>Operating company</dt><dd>{d?.company ?? '–'}</dd></div>
          </dl>
          {d ? <RouteLine line={d.line} /> : error ? <ErrorNote message={error} /> : <Loading rows={4} />}
        </Card>
        <div class="stack">
          <Card title="Contract"><dl class="kv">
            <dt>Runs</dt><dd>{fDate(r.cs)} to {fDate(r.ce)}</dd><dt>Annual price</dt><dd>{fGBP(r.bid)}</dd>
            <dt>Price per mile</dt><dd>{fCpm(r.cpm)}</dd><dt>Recent London median</dt><dd>{fCpm(c.benchCpm)}</dd><dt>Bidders</dt><dd>{fInt(r.bids)}</dd></dl></Card>
          <Card title="Next tender">{d?.next ? <dl class="kv">
            <dt>Issued</dt><dd>{fDate(d.next.issue)}</dd><dt>Bids due</dt><dd>{fDate(d.next.ret)}</dd><dt>Award expected</dt><dd>{d.next.est ?? '–'}</dd>
            <dt>New contract starts</dt><dd>{fDate(d.next.start)}</dd><dt>Vehicle type</dt><dd>{d.next.veh ?? '–'}</dd></dl>
            : <p class="muted">{d ? "Not in TfL's published tender programme yet." : 'Loading.'}</p>}</Card>
          <Card title="Crowding">{d?.crowd ? <dl class="kv">
            <dt>Busiest point</dt><dd>{fPct((d.crowd.vc ?? 0) * 100, 0)} of capacity</dd><dt>Where</dt><dd>{titleCase(d.crowd.stop?.toLowerCase())}</dd><dt>When</dt><dd>{d.crowd.day} {d.crowd.time}</dd></dl>
            : <p class="muted">{d ? 'No crowding survey for this route.' : 'Loading.'}</p>}</Card>
        </div>
      </div>
      <Card title="Performance" sub={`last ${c.last13.length} four-week periods`}>
        <div class="toolbar"><Seg label="Measure" value={metric} onChange={setMetric} options={[['op', 'Mileage operated'], ['rel', r.ewt ? 'Excess wait time' : 'On time']]} /></div>
        {d ? metric === 'op'
          ? <LineChart label="Mileage operated by period" labels={d.periods.map(p => p.slice(0, 3))} series={[{ name: 'Mileage operated', colour: 'var(--a)', values: d.op }]} fmt={v => v.toFixed(1) + '%'} refLine={r.opMin != null ? { value: r.opMin, label: `Minimum ${r.opMin}%` } : undefined} />
          : <LineChart label="Reliability by period" labels={d.periods.map(p => p.slice(0, 3))} series={[{ name: d.relMetric ?? 'Reliability', colour: 'var(--a)', values: d.rel }]} fmt={v => r.ewt ? v.toFixed(2) : v.toFixed(1) + '%'} refLine={r.relStd != null ? { value: r.relStd, label: `Standard ${r.relStd}` } : undefined} />
          : <Loading />}
      </Card>
      <Card title="Award history" sub={d?.hist ? `${d.hist.length} awards on record` : undefined} flush>
        {d ? <DataTable label="Award history" rows={d.hist ?? []} cols={awardCols({})} rowKey={a => a.id} maxHeight="none" empty="No award on record for this route." /> : <Loading />}
      </Card>
      <div class="grid g2">
        <Card title="Garages within reach" sub="distance from the route line" flush>
          {d ? d.near?.length ? <ul class="list">{d.near.slice(0, 10).map(([code, m]) => { const g = garageBy.value.get(code); return <li><a class="rowlink" href={href('/garages/' + encodeURIComponent(code))}>
            <span class="mono" style={{ width: '28px' }}>{code}</span><span class="grow">{g?.name ?? code}{code === r.g && <span class="tag info" style={{ marginLeft: '8px' }}>Runs it today</span>}</span><span class="muted">{shortOp(g?.op)}</span><span class="num" style={{ width: '56px', textAlign: 'right' }}>{fKm(m)}</span></a></li>; })}</ul>
            : <div class="empty">No garage within 8 km of this route.</div> : <Loading />}
        </Card>
        <Card title="Street works on the route" sub={d?.works ? `${d.works.length} active` : undefined} flush>
          {d ? d.works?.length ? <ul class="list">{d.works.slice(0, 8).map(w => <li title={w.text}><span class={'tag ' + (w.closure ? 'bad' : w.sev === 'Moderate' || w.sev === 'Serious' ? 'warn' : '')}>{w.closure ? 'Closure' : w.sev ?? 'Works'}</span><span class="grow">{w.where}</span><span class="muted num">until {fDate(w.end)}</span></li>)}</ul>
            : <div class="empty">No street works recorded on this route right now.</div> : <Loading />}
        </Card>
      </div>
    </div>
  </div>;
}
