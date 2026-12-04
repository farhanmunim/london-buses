/* A living reference: every token and shared component, rendered from the real code. */
import { Card, Chip, Flags, Op, PageHead, Seg, Tiles } from '../ui/bits';
import { Bar, HBars, LineChart, Mix, Spark } from '../ui/charts';
import { core } from '../lib/data';

const SIZES: [string, string][] = [['28', 'Page figure'], ['20', 'Page title and tile value'], ['16', 'Palette input'], ['14', 'Section title'], ['13', 'Body and tables'], ['12', 'Labels and controls'], ['11', 'Overlines and tags']];
export function StyleGuide() {
  const c = core.value!;
  return <div class="page">
    <PageHead title="Style guide" sub="The tokens and components this app is built from. If something here looks wrong, it is wrong everywhere." />
    <div class="stack">
      <Card title="Neutrals" sub="1-2 backgrounds, 3-5 fills, 6-8 borders, 9-10 muted, 11-12 text">
        <div class="swatches">{Array.from({ length: 12 }, (_, i) => <div style={{ background: `var(--n${i + 1})`, color: i > 7 ? 'var(--n1)' : 'var(--n12)' }}>{i + 1}</div>)}</div></Card>
      <div class="grid g2">
        <Card title="Accent and brand" sub="blue acts, red identifies"><div class="tags" style={{ gap: 'var(--s-8)' }}>
          <button type="button" class="btn primary">Primary</button><button type="button" class="btn">Default</button><button type="button" class="btn ghost">Ghost</button><a class="link">Link</a><Chip id="25" /><Chip id="N25" lg /></div></Card>
        <Card title="Status"><div class="tags" style={{ gap: 'var(--s-8)' }}><span class="tag">Neutral</span><span class="tag info">Info</span><span class="tag ok">Good</span><span class="tag warn">Warning</span><span class="tag bad">Problem</span><Flags flags={['rel', 'end']} /></div></Card>
      </div>
      <Card title="Type" sub="Geist for text, Geist Mono for codes">{SIZES.map(([s, use]) => <div class="type-row"><small>{s}px</small><span style={{ fontSize: `var(--t-${s})`, fontWeight: +s >= 14 ? 600 : 400 }}>{use}</span></div>)}
        <div class="type-row"><small>mono</small><span class="mono">LK18AGZ · HO · SCL · 1,258,932</span></div></Card>
      <Card title="Spacing and radius" sub="2 4 8 12 16 24 32 48, radii 4 6 10">
        <div class="tags" style={{ alignItems: 'flex-end', gap: 'var(--s-12)' }}>{[2, 4, 8, 12, 16, 24, 32, 48].map(n => <div style={{ width: n + 'px', height: n + 'px', background: 'var(--a)', borderRadius: '2px' }} title={n + 'px'} />)}
          {[4, 6, 10].map(r => <div style={{ width: '48px', height: '32px', border: '1px solid var(--n7)', borderRadius: r + 'px' }} title={`radius ${r}px`} />)}</div></Card>
      <Tiles items={[{ label: 'Tile', value: '677', sub: 'with a note' }, { label: 'Money', value: '£3.14bn', sub: 'per year' }, { label: 'With trend', value: '96.4%', extra: <Spark values={c.scopes.all!.opSeries} /> }, { label: 'Empty', value: '–' }]} />
      <div class="grid g2">
        <Card title="Controls"><div class="toolbar" style={{ margin: 0 }}><input class="input" placeholder="Text input" aria-label="Example input" /><Seg label="Example" value="a" onChange={() => {}} options={[['a', 'One'], ['b', 'Two'], ['c', 'Three']]} /></div></Card>
        <Card title="Operators" sub="one fixed colour each"><div class="tags" style={{ gap: 'var(--s-12)' }}>{c.ops.map(o => <Op name={o.name} />)}</div></Card>
        <Card title="Bars"><HBars rows={[{ label: 'First', value: 80 }, { label: 'Second', value: 45 }, { label: 'Third', value: 12 }]} fmt={String} /><div style={{ marginTop: 'var(--s-16)', display: 'grid', gap: 'var(--s-8)' }}><Bar value={.6} /><Bar value={.95} tone="warn" /><Bar value={1} tone="bad" /></div></Card>
        <Card title="Propulsion ramp" sub="ordered, so one hue"><Mix mix={c.scopes.all!.mix} /></Card>
      </div>
      <Card title="Line chart"><LineChart label="Example chart" labels={c.last13.map(p => p.slice(0, 3))} series={[{ name: 'London', colour: 'var(--a)', values: c.scopes.all!.opSeries }]} fmt={v => v.toFixed(1) + '%'} height={200} /></Card>
    </div>
  </div>;
}
