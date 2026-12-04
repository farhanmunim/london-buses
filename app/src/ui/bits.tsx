/* Small shared pieces: icons, operator label, route chip, tiles, cards, flags. */
import type { ComponentChildren } from 'preact';
import { opColour } from '../lib/data';
import { FLAGS, shortOp } from '../lib/format';
import { href } from '../lib/router';
import type { Flag } from '../lib/types';

const ICONS: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9', ops: 'M4 20V10M10 20V4M16 20v-7M22 20H2', price: 'M4 18l5-6 4 3 7-9M15 6h5v5',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8.5 14 7 21l5-3 5 3-1.5-7', pipe: 'M3 5h18l-7 8v6l-4-2v-4Z', renew: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8', map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14',
  garage: 'M3 21V9l9-5 9 5v12M7 21v-8h10v8M7 17h10', fleet: 'M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11M3 12h18M7 20v-3M17 20v-3M5 17h14M8 14.5h.01M16 14.5h.01',
  stop: 'M12 21s-6-5.5-6-10a6 6 0 1 1 12 0c0 4.5-6 10-6 10ZM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', service: 'M12 8v5M12 16.5h.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  works: 'M14 6l4 4M4 20l10-10M12 4l8 8-3 3-8-8ZM4 20h6', order: 'M7 3h8l4 4v14H7ZM14 3v5h5M10 13h6M10 17h6', perf: 'M3 12h4l3-7 4 14 3-7h4',
  cpi: 'M5 5l14 14M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z', api: 'M8 8l-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5h.01',
  ext: 'M9 5h10v10M19 5 6 18', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z', side: 'M4 5h16v14H4ZM9 5v14', menu: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6 6 18', chev: 'M6 9l6 6 6-6', style: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM16.5 13v7M13 16.5h7',
};
export const Icon = ({ name, class: c }: { name: string; class?: string }) => <svg viewBox="0 0 24 24" class={c} aria-hidden="true"><path d={ICONS[name] ?? ''} /></svg>;

export const Op = ({ name, full }: { name?: string; full?: boolean }) =>
  <span class="op" title={name}><i class="dot" style={{ background: opColour(name) }} /><span>{full ? name : shortOp(name)}</span></span>;
export const OpLink = ({ name }: { name?: string }) => name ? <a class="op" href={href('/operators/' + encodeURIComponent(name))} title={name}><i class="dot" style={{ background: opColour(name) }} /><span>{shortOp(name)}</span></a> : <span>–</span>;
export const Chip = ({ id, lg }: { id: string; lg?: boolean }) => <span class={'chip' + (lg ? ' lg' : '')}>{id}</span>;
export const Flags = ({ flags }: { flags?: Flag[] }) => flags?.length
  ? <span class="tags">{flags.map(f => <span class={'tag ' + (f === 'end' || f === 'age' ? 'warn' : 'bad')} title={FLAGS[f]?.long}>{FLAGS[f]?.label}</span>)}</span> : null;

export const PageHead = ({ title, sub, crumbs, children }: { title: ComponentChildren; sub?: ComponentChildren; crumbs?: [string, string][]; children?: ComponentChildren }) => <>
  {crumbs && <nav class="crumbs" aria-label="Breadcrumb">{crumbs.map(([t, h]) => <><a href={href(h)}>{t}</a><span>/</span></>)}</nav>}
  <div class="ph"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div class="actions">{children}</div>}</div>
</>;
export const Card = ({ title, sub, more, flush, children }: { title?: string; sub?: ComponentChildren; more?: [string, string]; flush?: boolean; children: ComponentChildren }) =>
  <section class="card">
    {title && <header><h2 class="sec">{title}</h2>{sub && <p>{sub}</p>}{more && <a class="more" href={more[1]}>{more[0]} ›</a>}</header>}
    <div class={'body' + (flush ? ' flush' : '')}>{children}</div>
  </section>;
export interface TileDef { label: string; value: ComponentChildren; sub?: ComponentChildren; extra?: ComponentChildren; title?: string }
export const Tiles = ({ items }: { items: TileDef[] }) =>
  <dl class="tiles">{items.map(t => <div class="tile" title={t.title}><dt>{t.label}</dt><dd>{t.value}{t.sub && <small>{t.sub}</small>}</dd>{t.extra}</div>)}</dl>;
export const Seg = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) =>
  <div class="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
export const Loading = ({ rows = 6 }: { rows?: number }) => <div class="stack" aria-busy="true" style={{ padding: 'var(--s-16)' }}>{Array.from({ length: rows }, (_, i) => <div class="skel" style={{ width: `${90 - (i % 3) * 18}%` }} />)}</div>;
export const ErrorNote = ({ message }: { message: string }) => <div class="empty">Could not load this data ({message}). Reload to try again.</div>;
