/* One table for every list in the app: sortable headers, fixed row height, and windowing so a
   2,500-row award history renders about 40 rows. Rows can be links (href) or call onRow. */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { go } from '../lib/router';

export interface Col<T> {
  key: string; label: string; num?: boolean; width?: number; title?: string; wide?: boolean;   // wide: never truncate this cell
  cell: (row: T) => ComponentChildren;
  sort?: (row: T) => string | number | null | undefined;      // omit to make the column unsortable
}
interface Props<T> {
  rows: T[]; cols: Col<T>[]; rowKey: (row: T) => string; initialSort?: [string, 1 | -1];
  href?: (row: T) => string; onRow?: (row: T) => void; active?: string | null; maxHeight?: string; empty?: string; label: string;
}
const ROW = 36, HEAD = 32, OVER = 8;

export function DataTable<T>({ rows, cols, rowKey, initialSort, href, onRow, active, maxHeight = 'calc(100dvh - 220px)', empty = 'Nothing matches.', label }: Props<T>) {
  const [sort, setSort] = useState<[string, 1 | -1] | null>(initialSort ?? null);
  const [top, setTop] = useState(0), [h, setH] = useState(800);
  const box = useRef<HTMLDivElement>(null);
  const sorted = useMemo(() => {
    const c = sort && cols.find(c => c.key === sort[0]); if(!c?.sort) return rows;
    const get = c.sort, dir = sort![1];
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      if(x == null || x === '') return y == null || y === '' ? 0 : 1;      // blanks always last
      if(y == null || y === '') return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * dir;
    });
  }, [rows, sort, cols]);
  useEffect(() => { const el = box.current; if(!el) return; setH(el.clientHeight); const ro = new ResizeObserver(() => setH(el.clientHeight)); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { box.current?.scrollTo(0, 0); setTop(0); }, [rows, sort]);

  const windowed = sorted.length > 80;
  const from = windowed ? Math.max(0, Math.floor(top / ROW) - OVER) : 0;
  const to = windowed ? Math.min(sorted.length, Math.ceil((top + h - HEAD) / ROW) + OVER) : sorted.length;
  const click = (r: T) => (e: MouseEvent) => {
    if((e.target as Element).closest('a,button')) return;
    if(onRow) onRow(r); else if(href) go(href(r));
  };
  const key = (r: T) => (e: KeyboardEvent) => { if(e.key === 'Enter'){ if(onRow) onRow(r); else if(href) go(href(r)); } };
  const flip = (c: Col<T>) => setSort(s => s && s[0] === c.key ? [c.key, s[1] === 1 ? -1 : 1] : [c.key, c.num ? -1 : 1]);

  return <div class="dt-wrap" ref={box} style={{ maxHeight }} onScroll={e => windowed && setTop((e.currentTarget as HTMLElement).scrollTop)}>
    <table class="dt" aria-label={label} aria-rowcount={sorted.length}>
      <thead><tr>{cols.map(c => <th class={c.num ? 'r' : ''} style={c.width ? { width: c.width + 'px' } : undefined} title={c.title}
        aria-sort={sort?.[0] === c.key ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}>
        {c.sort ? <button type="button" onClick={() => flip(c)}>{c.label}<span class="arrow">{sort?.[0] === c.key && sort[1] === 1 ? '▲' : '▼'}</span></button> : c.label}</th>)}</tr></thead>
      <tbody>
        {from > 0 && <tr class="spacer" aria-hidden="true"><td colSpan={cols.length} style={{ height: from * ROW + 'px' }} /></tr>}
        {sorted.slice(from, to).map(r => { const k = rowKey(r), can = !!(onRow || href);
          return <tr key={k} data-key={k} class={(can ? 'click' : '') + (active === k ? ' on' : '')} tabIndex={can ? 0 : undefined} onClick={can ? click(r) : undefined} onKeyDown={can ? key(r) : undefined}>
            {cols.map(c => <td class={(c.num ? 'r' : '') + (c.wide ? ' wide' : '')}>{c.cell(r)}</td>)}</tr>; })}
        {to < sorted.length && <tr class="spacer" aria-hidden="true"><td colSpan={cols.length} style={{ height: (sorted.length - to) * ROW + 'px' }} /></tr>}
      </tbody>
    </table>
    {!sorted.length && <div class="empty">{empty}</div>}
  </div>;
}
