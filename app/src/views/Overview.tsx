import { byId, core, scope, scopeKey, scopedRoutes } from '../lib/data';
import { fDate, fGBP, fInt, fPct, shortOp } from '../lib/format';
import { href } from '../lib/router';
import { Card, Chip, Flags, Op, PageHead } from '../ui/bits';
import { HBars } from '../ui/charts';
import { MixCard, SummaryTiles } from './Summary';

export function Overview() {
  const c = core.value!, s = scope.value!, rows = scopedRoutes.value;
  const attention = (s.attention ?? []).map(id => byId.value.get(id)!).filter(Boolean).slice(0, 8);
  const upcoming = rows.filter(r => r.nx?.issue && r.nx.issue >= c.today).sort((a, b) => a.nx!.issue!.localeCompare(b.nx!.issue!)).slice(0, 8);
  const ending = rows.filter(r => r.ce && r.ce >= c.today).sort((a, b) => a.ce!.localeCompare(b.ce!)).slice(0, 8);
  const title = s.kind === 'all' ? 'London bus network' : s.name;
  return <div class="page">
    <PageHead title={title} sub={s.kind === 'all' ? `Every contracted route, as of ${fDate(c.today)}. Pick an operator or garage in the top bar to see the same pages through their eyes.`
      : s.kind === 'op' ? `${fInt(s.n)} routes from ${fInt(s.garages)} garages. Every page now shows this operator's share of the network.`
      : `Run by ${shortOp(s.op)}. Every page now shows the routes this garage runs.`} />
    {c.incoming.length > 0 && s.kind === 'all' && <div class="banner">New entrant: {c.incoming.map(i => `${i.op} starts ${i.routes.length} routes (${i.routes.join(', ')})${i.start ? ' from ' + fDate(i.start) : ''}`).join('; ')}.</div>}
    <div class="stack">
      <SummaryTiles s={s} />
      <div class="grid g2">
        <Card title="Needs attention" sub="three or more warning signs" more={['All routes', href('/routes')]} flush>
          {attention.length ? <ul class="list">{attention.map(r => <li><a class="rowlink" href={href('/routes', { peek: r.id })}><Chip id={r.id} /><span class="grow muted">{shortOp(r.op)}</span><Flags flags={r.flags} /></a></li>)}</ul>
            : <div class="empty">No route in this scope has three or more warning signs.</div>}
        </Card>
        <Card title="Next tenders" sub="by issue date" more={['Pipeline', href('/pipeline')]} flush>
          {upcoming.length ? <ul class="list">{upcoming.map(r => <li><a class="rowlink" href={href('/routes', { peek: r.id })}><Chip id={r.id} /><span class="grow">{r.from} to {r.to}</span><span class="muted num">{fDate(r.nx!.issue)}</span></a></li>)}</ul>
            : <div class="empty">No upcoming tender in TfL's programme for this scope.</div>}
        </Card>
      </div>
      <div class="grid g3">
        {s.kind === 'all'
          ? <Card title="Operators" sub="peak vehicles" more={['Compare', href('/operators')]}><HBars rows={c.ops.map(o => ({ label: shortOp(o.name), value: c.scopes['op:' + o.name]!.pvr, colour: o.colour, title: o.name }))} fmt={fInt} /></Card>
          : <Card title="Share of London"><dl class="kv">
              <dt>Routes</dt><dd>{fPct(s.n / c.scopes.all!.n * 100)}</dd><dt>Peak vehicles</dt><dd>{fPct(s.pvr / c.scopes.all!.pvr * 100)}</dd>
              <dt>Contract value</dt><dd>{fPct((s.value ?? 0) / (c.scopes.all!.value || 1) * 100)}</dd><dt>Operator</dt><dd><Op name={s.kind === 'op' ? s.name : s.op} /></dd></dl></Card>}
        <MixCard s={s} />
        <Card title="Contracts ending" sub="next 24 months" more={['Renewals', href('/renewals')]}><dl class="kv">
          <dt>Routes</dt><dd>{fInt(s.exp24)}</dd><dt>Annual value</dt><dd>{fGBP(s.renewalValue)}</dd>
          <dt>Already in TfL's programme</dt><dd>{fInt(s.exp24InProg)}</dd><dt>Crowded at peak</dt><dd>{fInt(s.crowded)}</dd><dt>Disrupted now</dt><dd>{fInt(s.disrupted)}</dd></dl></Card>
      </div>
      <Card title="Ending soonest" more={['Renewals', href('/renewals')]} flush>
        <ul class="list">{ending.map(r => <li><a class="rowlink" href={href('/routes', { peek: r.id })}><Chip id={r.id} /><span class="grow">{r.from} to {r.to}</span>{scopeKey.value === 'all' && <span class="muted">{shortOp(r.op)}</span>}<span class="num" style={{ width: '96px', textAlign: 'right' }}>{fDate(r.ce)}</span></a></li>)}</ul>
      </Card>
    </div>
  </div>;
}
