/* Command palette (⌘K or Ctrl K, or /). Searches pages, operators, garages and routes from the
   data already in memory, so results appear on the same frame as the keystroke. */
import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { core } from '../lib/data';
import { shortOp } from '../lib/format';
import { go, href } from '../lib/router';
import { NAV } from '../lib/nav';

export const paletteOpen = signal(false);
interface Hit { kind: string; title: string; sub?: string; to: string; ext?: boolean; key: string; rank: number }

addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element)?.tagName ?? '');
  if((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey)){ e.preventDefault(); paletteOpen.value = !paletteOpen.value; }
});

/* mounted only while open, so every opening starts from an empty query with no reset to race the first keystroke */
export const Palette = () => paletteOpen.value ? <Open /> : null;
function Open() {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0);
  const list = useRef<HTMLUListElement>(null), input = useRef<HTMLInputElement>(null), c = core.value;
  /* focus before paint, so keys typed straight after the shortcut land in the box (autofocus only works once per document) */
  useLayoutEffect(() => { input.current?.focus(); }, []);
  const index = useMemo<Hit[]>(() => {
    if(!c) return [];
    const pages = NAV.flatMap(([, items]) => items).map(([label, to, , ext]): Hit => ({ kind: 'Page', title: label, to: ext ? to : to, ext, key: label.toLowerCase(), rank: 0, sub: ext ? 'Current app' : undefined }));
    const ops = c.ops.map((o): Hit => ({ kind: 'Operator', title: o.name, sub: `${c.scopes['op:' + o.name]?.n ?? 0} routes`, to: '/operators/' + encodeURIComponent(o.name), key: (o.name + ' ' + o.code).toLowerCase(), rank: 1 }));
    const gars = c.garages.map((g): Hit => ({ kind: 'Garage', title: `${g.name} (${g.code})`, sub: shortOp(g.op), to: '/garages/' + encodeURIComponent(g.code), key: (g.name + ' ' + g.code).toLowerCase(), rank: 2 }));
    const routes = c.routes.map((r): Hit => ({ kind: 'Route', title: r.id, sub: [r.from, r.to].filter(Boolean).join(' to ') + ' · ' + shortOp(r.op), to: '/routes/' + encodeURIComponent(r.id), key: (r.id + ' ' + (r.from ?? '') + ' ' + (r.to ?? '')).toLowerCase(), rank: 3 }));
    return [...pages, ...ops, ...gars, ...routes];
  }, [c]);
  const hits = useMemo(() => {
    const n = q.trim().toLowerCase();
    if(!n) return index.filter(h => h.kind === 'Page' || h.kind === 'Operator').slice(0, 24);
    const scored: [number, Hit][] = [];
    for(const h of index){
      const t = h.title.toLowerCase();
      const s = t === n ? 0 : t.startsWith(n) ? 1 : h.key.split(/\s+/).some(w => w.startsWith(n)) ? 2 : h.key.includes(n) ? 3 : -1;
      if(s >= 0) scored.push([s * 10 + h.rank + (h.kind === 'Route' && s <= 1 ? -5 : 0) + t.length / 1000, h]);
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 30).map(x => x[1]);
  }, [q, index]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const close = () => { paletteOpen.value = false; };
  const run = (h?: Hit) => { if(!h) return; close(); if(h.ext) location.href = h.to; else go(href(h.to, { peek: null })); };
  const onKey = (e: KeyboardEvent) => {
    if(e.key === 'ArrowDown'){ e.preventDefault(); setSel(s => Math.min(hits.length - 1, s + 1)); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if(e.key === 'Enter'){ e.preventDefault(); run(hits[sel]); }
    else if(e.key === 'Escape'){ e.preventDefault(); close(); }
  };
  return <div class="pal-scrim" onMouseDown={e => { if(e.target === e.currentTarget) close(); }}>
    <div class="pal" role="dialog" aria-modal="true" aria-label="Search">
      <input ref={input} role="combobox" aria-expanded="true" aria-controls="pal-list" placeholder="Search routes, operators, garages and pages" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} onKeyDown={onKey} />
      <ul id="pal-list" role="listbox" ref={list}>
        {hits.map((h, i) => <li role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => run(h)}>
          <span class="kind">{h.kind}</span>{h.kind === 'Route' ? <span class="chip">{h.title}</span> : <b style={{ fontWeight: 500 }}>{h.title}</b>}<span class="grow muted">{h.kind === 'Route' ? h.sub : ''}</span>{h.kind !== 'Route' && h.sub && <small>{h.sub}</small>}</li>)}
        {!hits.length && <li class="empty" style={{ height: 'auto', cursor: 'default' }}>Nothing matches “{q}”.</li>}
      </ul>
      <footer><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></footer>
    </div>
  </div>;
}
