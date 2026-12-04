/* Peek drawer: the gist of a route without leaving the list. Opened by ?peek=<id>. */
import { useEffect } from 'preact/hooks';
import { byId, core, routeDetail, useAsync } from '../lib/data';
import { fCpm, fDate, fGBP, fInt, fNum, fPct, titleCase } from '../lib/format';
import { href, query, setQuery } from '../lib/router';
import { Chip, Flags, Icon, Loading, OpLink } from './bits';
import { RouteLine, Spark } from './charts';

export function RouteDrawer() {
  const id = query('peek'), r = id ? byId.value.get(id) : undefined;
  const close = () => setQuery({ peek: null });
  useEffect(() => {
    if(!r) return;
    const esc = (e: KeyboardEvent) => { if(e.key === 'Escape' && !document.querySelector('.pal')) close(); };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  }, [r]);
  const { data: d } = useAsync(() => r ? routeDetail(r.id) : Promise.resolve(null), [r?.id]);
  if(!r) return null;
  const c = core.value!;
  return <>
    <div class="drawer-scrim" onClick={close} />
    <div class="drawer" role="dialog" aria-label={`Route ${r.id}`}>
      <header><Chip id={r.id} lg /><div class="t"><b>{r.from ?? '–'} to {r.to ?? '–'}</b><span class="muted">{titleCase(r.type)} route{r.km ? ` · ${r.km} km` : ''}</span></div>
        <a class="btn primary" href={href('/routes/' + encodeURIComponent(r.id), { peek: null })}>Open</a>
        <button type="button" class="btn ghost icon" aria-label="Close" onClick={close}><Icon name="x" /></button></header>
      <div class="body">
        {r.flags?.length ? <div><Flags flags={r.flags} /></div> : null}
        <dl class="facts">
          <div><dt>Operator</dt><dd><OpLink name={r.op} /></dd></div>
          <div><dt>Garage</dt><dd>{r.g ? <a class="link" href={href('/garages/' + encodeURIComponent(r.g), { peek: null })}>{r.gn} ({r.g})</a> : '–'}</dd></div>
          <div><dt>PVR</dt><dd class="num">{fInt(r.pvr)}</dd></div>
          <div><dt>Vehicle</dt><dd>{r.veh ?? '–'}</dd></div>
          <div><dt>Power</dt><dd>{titleCase(r.prop)}{r.deck ? `, ${r.deck} deck` : ''}</dd></div>
          <div><dt>Fleet age</dt><dd class="num">{r.age != null ? fNum(r.age) + ' yr' : '–'}</dd></div>
        </dl>
        {d?.line ? <RouteLine line={d.line} small /> : !d ? <Loading rows={3} /> : null}
        <section><h3>Contract</h3><dl class="kv">
          <dt>Runs</dt><dd>{fDate(r.cs)} to {fDate(r.ce)}</dd>
          <dt>Annual price</dt><dd>{fGBP(r.bid)}</dd>
          <dt>Price per mile</dt><dd>{fCpm(r.cpm)}{c.benchCpm && r.cpm ? <span class="muted"> · recent median {fCpm(c.benchCpm)}</span> : null}</dd>
          <dt>Bidders</dt><dd>{fInt(r.bids)}</dd>
          {r.nx?.issue && <><dt>Next tender issued</dt><dd>{fDate(r.nx.issue)}</dd></>}
        </dl></section>
        <section><h3>Performance, {c.period ?? 'latest period'}</h3><dl class="kv">
          <dt>Mileage operated</dt><dd class={r.opPct != null && r.opMin != null && r.opPct < r.opMin ? 'bad-t' : ''}>{fPct(r.opPct)}<span class="muted"> · minimum {fPct(r.opMin, 0)}</span></dd>
          <dt>{r.ewt ? 'Excess wait' : 'On time'}</dt><dd class={r.relOk === 0 ? 'bad-t' : ''}>{r.rel != null ? (r.ewt ? fNum(r.rel, 2) + ' min' : fPct(r.rel)) : '–'}{r.relStd != null && <span class="muted"> · standard {r.ewt ? fNum(r.relStd, 2) + ' min' : fPct(r.relStd, 0)}</span>}</dd>
          <dt>Peak load</dt><dd>{r.vc != null ? fPct(r.vc * 100, 0) + ' of capacity' : '–'}</dd>
          {r.st && <><dt>Service now</dt><dd class="warn-t">{r.st}</dd></>}
        </dl>
        {d && <div style={{ color: 'var(--a)', marginTop: 'var(--s-8)' }} title="Mileage operated, last 13 periods"><Spark values={d.op} w={440} h={40} /></div>}</section>
      </div>
    </div>
  </>;
}
