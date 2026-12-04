/* Awards, Pipeline, Renewals and Pricing: the four views that read contracts.json. */
import { useMemo, useState } from 'preact/hooks';
import { byId, contracts, core, garageBy, opColour, scope, scopeGarages, scopeKey, scopeOp, scopedRoutes, useAsync } from '../lib/data';
import { addMonths, fCpm, fDate, fGBP, fInt, fKm, shortOp } from '../lib/format';
import { query, setQuery } from '../lib/router';
import type { Award, RouteRow, Tender } from '../lib/types';
import { Card, Chip, ErrorNote, Loading, Op, PageHead, Seg, Tiles } from '../ui/bits';
import { LineChart, type Series } from '../ui/charts';
import { DataTable, type Col } from '../ui/DataTable';
import { awardCols } from './Routes';

const tok = (s: string) => s.split('/').map(x => x.trim().toUpperCase());

export function Awards() {
  const { data, error } = useAsync(contracts, []);
  const s = scope.value!, op = scopeOp.value, ids = useMemo(() => new Set(scopedRoutes.value.map(r => r.id)), [scopedRoutes.value]);
  const [q, setQ] = useState(''), [span, setSpan] = useState('5'), [only, setOnly] = useState('all');
  const c = core.value!;
  const rows = useMemo(() => {
    if(!data) return [];
    const from = span === 'all' ? '' : addMonths(c.today, -12 * +span), n = q.trim().toLowerCase();
    return data.awards.filter(a => a.date >= from
      && (s.kind === 'all' || (s.kind === 'op' ? a.op === op || a.from === op : tok(a.route).some(t => ids.has(t))))
      && (only === 'all' || (only === 'changed' ? !!a.chg : only === 'single' ? a.n === 1 : true))
      && (!n || tok(a.route).some(t => t.toLowerCase() === n) || a.route.toLowerCase().startsWith(n) || a.op.toLowerCase().includes(n) || (a.raw ?? '').toLowerCase().includes(n)));
  }, [data, q, span, only, scopeKey.value]);
  const priced = rows.filter(a => a.cpm), changed = rows.filter(a => a.chg).length, single = rows.filter(a => a.n === 1).length, bidded = rows.filter(a => a.n).length;
  const med = (() => { const v = priced.map(a => a.cpm!).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : null; })();
  return <div class="page wide">
    <PageHead title="Awards" sub={s.kind === 'all' ? 'Every contract TfL has awarded since 2003, newest first.' : s.kind === 'op' ? `Awards ${shortOp(s.name)} won, or lost as the incumbent.` : `Awards for the routes ${s.name} runs today.`} />
    {error ? <ErrorNote message={error} /> : !data ? <Loading rows={10} /> : <div class="stack">
      <Tiles items={[
        { label: 'Awards', value: fInt(rows.length), sub: span === 'all' ? 'since 2003' : `last ${span} ${span === '1' ? 'year' : 'years'}` },
        { label: 'Changed operator', value: fInt(changed), sub: rows.length ? `${(changed / rows.length * 100).toFixed(0)}%` : undefined },
        { label: 'Single bidder', value: bidded ? `${(single / bidded * 100).toFixed(0)}%` : '–', sub: `of ${fInt(bidded)} with a bid count` },
        { label: 'Median price per mile', value: fCpm(med), sub: `${fInt(priced.length)} priced awards` },
      ]} />
      <div>
        <div class="toolbar">
          <input class="input" style={{ width: '220px' }} type="search" placeholder="Route or operator" aria-label="Filter awards" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
          <Seg label="Period" value={span} onChange={setSpan} options={[['1', '1 yr'], ['5', '5 yr'], ['10', '10 yr'], ['all', 'All']]} />
          <Seg label="Show" value={only} onChange={setOnly} options={[['all', 'All'], ['changed', 'Changed operator'], ['single', 'Single bidder']]} />
          <span class="count">{fInt(rows.length)} awards</span>
        </div>
        <DataTable label="Awards" rows={rows} cols={awardCols({ route: true })} rowKey={(a: Award) => a.id} initialSort={['date', -1]} onRow={a => { const id = tok(a.route).find(t => byId.value.has(t)); if(id) setQuery({ peek: id }); }} active={null} empty="No award matches these filters." />
      </div>
    </div>}
  </div>;
}

export function Pipeline() {
  const { data, error } = useAsync(contracts, []);
  const s = scope.value!, op = scopeOp.value, [km, setKm] = useState('5'), [show, setShow] = useState('open');
  const mine = useMemo(() => new Set(scopedRoutes.value.map(r => r.id)), [scopedRoutes.value]);
  const myGar = useMemo(() => s.kind === 'all' ? null : new Set(scopeGarages.value.map(g => g.code)), [scopeKey.value]);
  type Row = Tender & { r?: RouteRow; reach: { op: string; n: number; d: number; head: number }[]; defend: boolean; attack: boolean };
  const rows = useMemo<Row[]>(() => {
    if(!data) return [];
    const lim = +km * 1000;
    return data.pipeline.map((t): Row => {
      const near = (t.near ?? []).filter(([, d]) => d <= lim), m = new Map<string, { op: string; n: number; d: number; head: number }>();
      for(const [code, d] of near){ const g = garageBy.value.get(code); if(!g) continue; const x = m.get(g.op) ?? { op: g.op, n: 0, d: Infinity, head: 0 }; x.n++; x.d = Math.min(x.d, d); x.head += Math.max(0, (g.cap ?? 0) - g.pvr); m.set(g.op, x); }
      return { ...t, r: byId.value.get(t.lead), reach: [...m.values()].sort((a, b) => a.d - b.d), defend: t.ids.some(id => mine.has(id)), attack: !!myGar && near.some(([c]) => myGar.has(c)) };
    }).filter(t => (s.kind === 'all' || t.defend || t.attack) && (show === 'all' || !t.awarded));
  }, [data, km, show, scopeKey.value]);
  const cols: Col<Row>[] = [
    { key: 'route', label: 'Route', cell: t => <span class="tags"><Chip id={t.route} />{s.kind !== 'all' && <span class={'tag ' + (t.defend ? 'warn' : 'info')} title={t.defend ? 'This scope runs the route today' : 'Another operator runs it, within reach of a garage in this scope'}>{t.defend ? 'Defend' : 'In reach'}</span>}</span>, sort: t => t.route },
    { key: 'inc', label: 'Incumbent', cell: t => <Op name={t.r?.op} />, sort: t => t.r?.op },
    { key: 'pvr', label: 'PVR', num: true, cell: t => fInt(t.pvr), sort: t => t.pvr },
    { key: 'cpm', label: '£ / mile', num: true, title: 'Price per mile on the current contract', cell: t => fCpm(t.r?.cpm), sort: t => t.r?.cpm },
    { key: 'issue', label: 'Tender issued', num: true, cell: t => fDate(t.issue), sort: t => t.issue },
    { key: 'ret', label: 'Bids due', num: true, cell: t => fDate(t.ret), sort: t => t.ret },
    { key: 'start', label: 'New contract', num: true, cell: t => fDate(t.start), sort: t => t.start },
    { key: 'veh', label: 'Spec', cell: t => <span class="muted">{t.veh ?? ''}{t.ext ? ' · +2 yr' : ''}</span> },
    { key: 'reach', wide: true, label: `Operators with a garage within ${km} km`, cell: t => t.awarded ? <span class="tag ok">Awarded to {shortOp(t.awarded.op)}</span>
      : <span class="reach">{t.reach.length === 0 && <span class="muted">None</span>}{t.reach.map(x => <span class="tag" title={`${x.op}: ${x.n} ${x.n === 1 ? 'garage' : 'garages'}, nearest ${fKm(x.d)}, spare capacity ${fInt(x.head)}${x.op === t.r?.op ? ' (incumbent)' : ''}`}><i class="dot" style={{ background: opColour(x.op), marginRight: '5px' }} />{shortOp(x.op)}<b>{x.n}</b></span>)}</span>, sort: t => t.reach.length },
  ];
  const open = rows.filter(t => !t.awarded);
  return <div class="page wide">
    <PageHead title="Pipeline" sub={s.kind === 'all' ? "Every tender in TfL's programme whose contract has not started, with the operators that have a garage within reach of the route."
      : `Tenders on ${s.kind === 'op' ? shortOp(op ?? '') + "'s" : 'this garage’s'} own routes, and other operators' routes within reach of ${s.kind === 'op' ? 'its garages' : 'the garage'}.`} />
    {error ? <ErrorNote message={error} /> : !data ? <Loading rows={10} /> : <div class="stack">
      <Tiles items={[
        { label: 'Open tenders', value: fInt(open.length), sub: 'not yet awarded' },
        { label: 'Peak vehicles at stake', value: fInt(open.reduce((n, t) => n + t.pvr, 0)) },
        { label: s.kind === 'all' ? 'Awarded, not started' : 'To defend', value: fInt(s.kind === 'all' ? rows.length - open.length : open.filter(t => t.defend).length), sub: s.kind === 'all' && show !== 'all' ? 'hidden, switch to All' : undefined },
        { label: s.kind === 'all' ? 'Annual value on current terms' : 'Within reach', value: s.kind === 'all' ? fGBP(open.reduce((n, t) => n + (t.r?.bid ?? 0), 0)) : fInt(open.filter(t => !t.defend).length) },
      ]} />
      <div>
        <div class="toolbar">
          <Seg label="Reach" value={km} onChange={setKm} options={[['3', '3 km'], ['5', '5 km'], ['8', '8 km']]} />
          <Seg label="Show" value={show} onChange={setShow} options={[['open', 'Open'], ['all', 'All']]} />
          <span class="count">{fInt(rows.length)} tenders</span>
        </div>
        <DataTable label="Tender pipeline" rows={rows} cols={cols} rowKey={t => t.route + t.start} initialSort={['issue', 1]} onRow={t => setQuery({ peek: t.lead })} active={query('peek')} empty="No upcoming tender in this scope." />
      </div>
    </div>}
  </div>;
}

export function Renewals() {
  const c = core.value!, s = scope.value!, [span, setSpan] = useState('24');
  const end = addMonths(c.today, +span), rows = scopedRoutes.value.filter(r => r.ce && r.ce >= c.today && r.ce <= end);
  const quarters = useMemo(() => {
    const out: { key: string; label: string; n: number; value: number }[] = [], y0 = +c.today.slice(0, 4), q0 = Math.floor((+c.today.slice(5, 7) - 1) / 3);
    for(let i = 0; i < Math.ceil(+span / 3) + 1; i++){ const y = y0 + Math.floor((q0 + i) / 4), q = (q0 + i) % 4; out.push({ key: `${y}-${q}`, label: `Q${q + 1} ${String(y).slice(2)}`, n: 0, value: 0 }); }
    for(const r of rows){ const k = `${r.ce!.slice(0, 4)}-${Math.floor((+r.ce!.slice(5, 7) - 1) / 3)}`, b = out.find(o => o.key === k); if(b){ b.n++; b.value += r.bid ?? 0; } }
    return out;
  }, [rows.length, span, scopeKey.value]);
  const max = Math.max(1, ...quarters.map(q => q.n));
  const cols: Col<RouteRow>[] = [
    { key: 'id', label: 'Route', width: 72, cell: r => <Chip id={r.id} />, sort: r => r.id },
    { key: 'ends', label: 'Between', cell: r => `${r.from} to ${r.to}`, sort: r => r.from },
    { key: 'op', label: 'Operator', cell: r => <Op name={r.op} />, sort: r => r.op },
    { key: 'g', label: 'Garage', cell: r => <span title={r.gn}>{r.g ?? '–'}</span>, sort: r => r.g },
    { key: 'pvr', label: 'PVR', num: true, cell: r => fInt(r.pvr), sort: r => r.pvr },
    { key: 'bid', label: 'Value / yr', num: true, cell: r => fGBP(r.bid), sort: r => r.bid },
    { key: 'cpm', label: '£ / mile', num: true, cell: r => fCpm(r.cpm), sort: r => r.cpm },
    { key: 'ce', label: 'Contract ends', num: true, cell: r => fDate(r.ce), sort: r => r.ce },
    { key: 'nx', label: 'Tender', cell: r => r.nx?.issue ? (r.nx.issue <= c.today ? <span class="tag info">Issued {fDate(r.nx.issue)}</span> : <span class="tag">Issues {fDate(r.nx.issue)}</span>) : <span class="tag warn" title="Not in TfL's published programme">Not scheduled</span>, sort: r => r.nx?.issue },
  ];
  return <div class="page wide">
    <PageHead title="Renewals" sub={`Contracts in ${s.kind === 'all' ? 'London' : s.name} that end within ${span} months, and whether TfL has scheduled the re-tender.`}>
      <Seg label="Horizon" value={span} onChange={setSpan} options={[['12', '12 months'], ['24', '24 months'], ['36', '36 months']]} />
    </PageHead>
    <div class="stack">
      <Tiles items={[
        { label: 'Contracts ending', value: fInt(rows.length) },
        { label: 'Peak vehicles', value: fInt(rows.reduce((n, r) => n + (r.pvr ?? 0), 0)) },
        { label: 'Annual value', value: fGBP(rows.reduce((n, r) => n + (r.bid ?? 0), 0)) },
        { label: 'Not yet scheduled', value: fInt(rows.filter(r => !r.nx?.issue).length), sub: "absent from TfL's programme" },
      ]} />
      <Card title="By quarter" sub="contracts ending">
        <div class="qtr">{quarters.map(q => <div style={{ height: `${q.n / max * 100}%` }} title={`${q.label}: ${q.n} contracts, ${fGBP(q.value)} a year`} />)}</div>
        <div class="qtr-lab">{quarters.map(q => <span>{q.label}<br /><b class="num">{q.n}</b></span>)}</div>
      </Card>
      <DataTable label="Contracts ending" rows={rows} cols={cols} rowKey={r => r.id} initialSort={['ce', 1]} onRow={r => setQuery({ peek: r.id })} active={query('peek')} empty="No contract in this scope ends in that window." maxHeight="70dvh" />
    </div>
  </div>;
}

export function Pricing() {
  const { data, error } = useAsync(contracts, []);
  const c = core.value!, op = scopeOp.value, [basis, setBasis] = useState<'nom' | 'real'>('nom'), [who, setWho] = useState<'scope' | 'all'>('scope');
  if(error) return <div class="page"><PageHead title="Pricing" /><ErrorNote message={error} /></div>;
  if(!data) return <div class="page"><PageHead title="Pricing" /><Loading rows={10} /></div>;
  const p = data.price, labels = p.years.map(String);
  const series: Series[] = [{ name: 'London median', colour: 'var(--n11)', values: p.net[basis].map(x => x[0]), dashed: true }];
  const shown = who === 'all' || !op ? c.ops.map(o => o.name) : [op];
  for(const o of shown){ const s = p.ops[o]; if(s && s[basis].some(x => x[0] != null)) series.push({ name: shortOp(o), colour: opColour(o), values: s[basis].map(x => x[0]) }); }
  const last = p.net[basis].at(-1)?.[0], first = p.net[basis].find(x => x[0] != null)?.[0];
  return <div class="page">
    <PageHead title="Pricing" sub={`Median accepted price per mile by award year${basis === 'real' ? ', restated in today\'s money with CPI' : ''}. A year needs 10 London awards, or 4 for one operator, to show a median.`}>
      {op && <Seg label="Operators" value={who} onChange={setWho} options={[['scope', shortOp(op)], ['all', 'All operators']]} />}
      <Seg label="Basis" value={basis} onChange={setBasis} options={[['nom', 'Cash'], ['real', 'Real terms']]} />
    </PageHead>
    <div class="stack">
      <Tiles items={[
        { label: `London median, ${labels.at(-1)}`, value: fCpm(last), sub: `${fInt(p.net[basis].at(-1)?.[1])} awards` },
        { label: `Change since ${labels[p.net[basis].findIndex(x => x[0] != null)]}`, value: last && first ? `${last >= first ? '+' : ''}${((last / first - 1) * 100).toFixed(0)}%` : '–', sub: basis === 'real' ? 'after inflation' : 'cash' },
        { label: 'Recent award median', value: fCpm(c.benchCpm), sub: 'benchmark used on route pages' },
        { label: 'Current contracts median', value: fCpm(c.scopes.all!.cpm), sub: 'all live contracts' },
      ]} />
      <Card title="Price per mile by award year"><LineChart label="Median price per mile by award year" labels={labels} series={series} fmt={v => '£' + v.toFixed(2)} height={300} /></Card>
      <Card title="By year" flush>
        <DataTable label="Median price per mile by year" maxHeight="none" rowKey={r => r.y} initialSort={['y', -1]}
          rows={labels.map((y, i) => ({ y, i }))}
          cols={[{ key: 'y', label: 'Award year', cell: r => r.y, sort: r => r.y },
            { key: 'net', label: 'London median', num: true, cell: r => fCpm(p.net[basis][r.i]?.[0]), sort: r => p.net[basis][r.i]?.[0] },
            { key: 'n', label: 'Awards', num: true, cell: r => fInt(p.net[basis][r.i]?.[1]), sort: r => p.net[basis][r.i]?.[1] },
            ...shown.slice(0, 8).map(o => ({ key: o, label: shortOp(o), num: true, cell: (r: { y: string; i: number }) => fCpm(p.ops[o]?.[basis][r.i]?.[0]), sort: (r: { y: string; i: number }) => p.ops[o]?.[basis][r.i]?.[0] }))]} />
      </Card>
    </div>
  </div>;
}
