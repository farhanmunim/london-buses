/* Charts are plain SVG, sized by viewBox, coloured by tokens. No chart library. */
import { useEffect, useRef, useState } from 'preact/hooks';

const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function Spark({ values, w = 120, h = 28, floor }: { values: (number | null | undefined)[]; w?: number; h?: number; floor?: number }) {
  const vs = values.filter(ok); if(vs.length < 2) return null;
  const lo = Math.min(...vs, floor ?? Infinity), hi = Math.max(...vs), span = hi - lo || 1, n = values.length - 1;
  let d = '', pen = false;
  values.forEach((v, i) => { if(!ok(v)){ pen = false; return; } d += `${pen ? 'L' : 'M'}${(i / n * (w - 4) + 2).toFixed(1)} ${(h - 3 - (v - lo) / span * (h - 6)).toFixed(1)}`; pen = true; });
  return <svg class="spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true"><path d={d} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>;
}

export interface Series { name: string; colour: string; values: (number | null | undefined)[]; dashed?: boolean }
interface LineProps { labels: string[]; series: Series[]; fmt: (v: number) => string; height?: number; refLine?: { value: number; label: string }; zero?: boolean; label: string }
export function LineChart({ labels, series, fmt, height = 240, refLine, zero, label }: LineProps) {
  /* the viewBox matches the rendered width, so one unit is one pixel and text stays at its token size */
  const [W, setW] = useState(720), H = height, L = 46, R = 12, T = 10, B = 24;
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current; if(!el) return; const fit = () => setW(Math.max(280, Math.round(el.clientWidth))); fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect(); }, []);
  const all = series.flatMap(s => s.values.filter(ok)).concat(refLine ? [refLine.value] : []);
  if(!all.length) return <div class="empty" ref={box}>No data for this chart.</div>;
  let lo = zero ? 0 : Math.min(...all), hi = Math.max(...all); const pad = (hi - lo || 1) * .08; if(!zero) lo -= pad; hi += pad;
  const n = Math.max(1, labels.length - 1), x = (i: number) => L + i / n * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * i / 4);
  const every = Math.ceil(labels.length / Math.max(2, Math.floor(W / 64)));
  const path = (vals: Series['values']) => { let d = '', pen = false; vals.forEach((v, i) => { if(!ok(v)){ pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }); return d; };
  const move = (e: MouseEvent) => { const r = box.current!.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * n); setHover(Math.max(0, Math.min(labels.length - 1, i))); };
  return <div class="chart-box" ref={box} onMouseMove={move} onMouseLeave={() => setHover(null)}>
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={label}>
      {ticks.map(t => <g><line class="gridline" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} text-anchor="end">{fmt(t)}</text></g>)}
      {labels.map((l, i) => i % every === 0 ? <text x={x(i)} y={H - 6} text-anchor="middle">{l}</text> : null)}
      {refLine && <g><line x1={L} x2={W - R} y1={y(refLine.value)} y2={y(refLine.value)} stroke="var(--n9)" stroke-dasharray="3 3" /><text x={W - R} y={y(refLine.value) - 5} text-anchor="end">{refLine.label}</text></g>}
      {series.map(s => <path d={path(s.values)} fill="none" stroke={s.colour} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray={s.dashed ? '5 4' : undefined} />)}
      {hover != null && <g><line class="axis" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
        {series.map(s => ok(s.values[hover]) ? <circle cx={x(hover)} cy={y(s.values[hover] as number)} r="3.5" fill="var(--surface)" stroke={s.colour} stroke-width="2" /> : null)}</g>}
    </svg>
    {hover != null && <div class="chart-tip" style={{ left: `${x(hover) / W * 100}%`, top: `${T / H * 100}%`, transform: 'translate(-50%, 0)' }}>
      <b>{labels[hover]}</b>{series.map(s => <div><i class="dot" style={{ background: s.colour, marginRight: '6px' }} />{s.name}: {ok(s.values[hover]) ? fmt(s.values[hover] as number) : 'no data'}</div>)}</div>}
    {series.length > 1 && <div class="legend">{series.map(s => <span><i style={{ background: s.colour }} />{s.name}</span>)}</div>}
  </div>;
}

export const HBars = ({ rows, fmt, colour }: { rows: { label: string; value: number; colour?: string; title?: string }[]; fmt: (v: number) => string; colour?: string }) => {
  const max = Math.max(1, ...rows.map(r => r.value));
  return <div class="hbars">{rows.map(r => <>
    <span class="lab" title={r.title}>{r.label}</span>
    <span class="track"><i style={{ width: `${r.value / max * 100}%`, background: r.colour ?? colour }} /></span>
    <span class="val">{fmt(r.value)}</span></>)}</div>;
};
export const Mix = ({ mix }: { mix: Record<string, number> }) => <>
  <div class="mix" role="img" aria-label={`Diesel ${mix.diesel?.toFixed(0)}%, hybrid ${mix.hybrid?.toFixed(0)}%, zero emission ${mix.zero?.toFixed(0)}%`}>
    {(['zero', 'hybrid', 'diesel'] as const).map(k => <i style={{ width: `${mix[k] ?? 0}%`, background: `var(--p-${k})` }} />)}</div>
  <div class="legend">{([['zero', 'Zero emission'], ['hybrid', 'Hybrid'], ['diesel', 'Diesel']] as const).map(([k, l]) => <span><i style={{ background: `var(--p-${k})` }} />{l} {(mix[k] ?? 0).toFixed(0)}%</span>)}</div>
</>;
export const Bar = ({ value, max = 1, tone }: { value?: number | null; max?: number; tone?: 'warn' | 'bad' }) =>
  <div class={'bar ' + (tone ?? '')}><i style={{ width: `${Math.max(0, Math.min(1, (value ?? 0) / max)) * 100}%` }} /></div>;

/* a route's line drawn on its own, no tiles: enough to recognise the shape and direction */
export function RouteLine({ line, small }: { line?: [number, number][]; small?: boolean }) {
  if(!line || line.length < 2) return null;
  const W = 440, H = small ? 120 : 220, P = 12, kx = Math.cos(51.5 * Math.PI / 180);
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for(const [x, y] of line){ if(x < a) a = x; if(x > b) b = x; if(y < c) c = y; if(y > d) d = y; }
  const sx = (b - a) * kx || 1e-6, sy = d - c || 1e-6, k = Math.min((W - 2 * P) / sx, (H - 2 * P) / sy), ox = (W - sx * k) / 2, oy = (H - sy * k) / 2;
  const pt = ([x, y]: [number, number]) => [ox + (x - a) * kx * k, oy + (d - y) * k] as const;
  const s = pt(line[0]!), e = pt(line[line.length - 1]!);
  return <svg class={'route-line' + (small ? ' sm' : '')} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Route line">
    <path d={line.map((p, i) => { const [x, y] = pt(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('')} fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx={s[0]} cy={s[1]} r="4" fill="var(--surface)" stroke="currentColor" stroke-width="2" /><circle cx={e[0]} cy={e[1]} r="4.5" fill="currentColor" />
  </svg>;
}
