import { core, scopeGarages, scopeKey } from '../lib/data';
import { fInt, fPct, shortOp } from '../lib/format';
import { href, segs, setQuery } from '../lib/router';
import { Card, PageHead } from '../ui/bits';
import { DataTable } from '../ui/DataTable';
import { garageCols } from './Operators';
import { routeCols } from './Routes';
import { MixCard, RecordCard, SummaryTiles } from './Summary';

export function Garages() {
  const c = core.value!, code = segs.value[1];
  if(code) return <GaragePage code={code} />;
  const rows = scopeGarages.value;
  return <div class="page">
    <PageHead title="Garages" sub={`${rows.length} garages${scopeKey.value === 'all' ? '' : ' in this scope'}, with the peak vehicles they run against their capacity. Capacity is published for some garages only.`} />
    <DataTable label="Garages" rows={rows} cols={garageCols} rowKey={g => g.code} initialSort={['pvr', -1]} href={g => href('/garages/' + encodeURIComponent(g.code))} maxHeight="none" />
    <p class="note">{fInt(c.garages.filter(g => g.cap).length)} of {fInt(c.garages.length)} garages have a known capacity.</p>
  </div>;
}
function GaragePage({ code }: { code: string }) {
  const c = core.value!, g = c.garages.find(g => g.code === code), s = c.scopes['gar:' + code];
  if(!g || !s) return <div class="page"><PageHead title="Garage not found" crumbs={[['Garages', '/garages']]} sub={`No garage with the code “${code}” runs a contracted route.`} /></div>;
  const routes = c.routes.filter(r => r.g === code);
  return <div class="page">
    <PageHead crumbs={[['Garages', '/garages']]} title={<>{g.name} <span class="muted mono">{g.code}</span></>} sub={<>{g.company ?? g.op}{g.postcode ? `, ${g.postcode}` : ''}.{g.cap ? ` ${fInt(g.pvr)} of ${fInt(g.cap)} spaces used (${fPct((g.util ?? 0) * 100, 0)}).` : ''}</>}>
      <a class="btn" href={href('/operators/' + encodeURIComponent(g.op))}>{shortOp(g.op)}</a>
      <button type="button" class="btn primary" onClick={() => setQuery({ scope: 'gar:' + code })}>Use as scope</button>
    </PageHead>
    <div class="stack">
      <SummaryTiles s={s} />
      <div class="grid g2"><RecordCard s={s} /><MixCard s={s} /></div>
      <Card title="Routes" sub={`${routes.length}`} flush><DataTable label="Routes at this garage" rows={routes} cols={routeCols(false).filter(c => c.key !== 'g')} rowKey={r => r.id} initialSort={['pvr', -1]} href={r => href('/routes/' + encodeURIComponent(r.id))} maxHeight="none" /></Card>
    </div>
  </div>;
}
