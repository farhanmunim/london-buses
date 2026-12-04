/* The frame around every view: sidebar, top bar with the scope switcher, theme, palette trigger. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { core, scope, scopeKey } from '../lib/data';
import { fDate, shortOp } from '../lib/format';
import { href, path, setQuery } from '../lib/router';
import { Icon } from './bits';
import { NAV } from '../lib/nav';
import { paletteOpen } from './Palette';

const store = (k: string, v?: string) => { try{ if(v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }catch{ /* private mode */ } return null; };
const collapsed = signal(store('lb3-side') === '1');
const navOpen = signal(false);
const theme = signal<string>(document.documentElement.dataset.theme ?? '');
const isDark = () => theme.value ? theme.value === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
export const darkNow = () => isDark();
function toggleTheme(){ const t = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = t; theme.value = t; store('lb3-theme', t); }

function Sidebar() {
  const here = path.value;
  const current = (to: string) => to === '/' ? here === '/' : here === to || here.startsWith(to + '/');
  return <aside class="side" aria-label="Main">
    <a class="brand" href={href('/')}><i class="logo"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="7" /><path d="M3 12h18" /></svg></i><span>londonbuses.org</span><small>v3</small></a>
    <nav class="nav" onClick={() => { navOpen.value = false; }}>
      {NAV.map(([group, items]) => <>
        {group && <h2>{group}</h2>}
        <ul>{items.map(([label, to, icon, ext]) => <li>
          <a href={ext ? to : href(to)} aria-current={!ext && current(to) ? 'page' : undefined} title={ext ? `${label}: opens in the current app` : label}>
            <Icon name={icon} /><span>{label}</span>{ext && <Icon name="ext" class="ext" />}</a></li>)}</ul>
      </>)}
    </nav>
    <div class="side-foot">
      <button type="button" class="btn ghost icon collapse-btn" aria-label={collapsed.value ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed.value ? 'Expand sidebar' : 'Collapse sidebar'}
        onClick={() => { collapsed.value = !collapsed.value; store('lb3-side', collapsed.value ? '1' : '0'); }}><Icon name="side" /></button>
      <button type="button" class="btn ghost icon" aria-label="Switch theme" title="Switch theme" onClick={toggleTheme}><Icon name={isDark() ? 'sun' : 'moon'} /></button>
    </div>
  </aside>;
}

function ScopeSwitcher() {
  const [open, setOpen] = useState(false), [q, setQ] = useState('');
  const root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), c = core.value!, s = scope.value!;
  useEffect(() => {
    if(!open) return;
    const out = (e: MouseEvent) => { if(!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if(e.key === 'Escape') setOpen(false); };
    addEventListener('mousedown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', out); removeEventListener('keydown', esc); };
  }, [open]);
  useLayoutEffect(() => { if(open) input.current?.focus(); }, [open]);
  const pick = (k: string) => { setQuery({ scope: k === 'all' ? null : k, peek: null }); setOpen(false); setQ(''); };
  const groups = useMemo(() => {
    const n = q.trim().toLowerCase(), hit = (t: string) => !n || t.toLowerCase().includes(n);
    return {
      all: hit('All London'),
      ops: c.ops.filter(o => hit(o.name) || hit(o.code)),
      gars: c.garages.filter(g => hit(g.name) || g.code.toLowerCase() === n || (n.length > 1 && hit(g.code))).slice(0, n ? 40 : 200),
    };
  }, [q, c]);
  return <div class="pop-anchor" ref={root}>
    <button type="button" class="btn scope-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)} title="Change scope">
      <i class="dot" style={{ background: s.kind === 'all' ? 'var(--a)' : s.colour }} /><span>{s.kind === 'op' ? shortOp(s.name) : s.name}</span><Icon name="chev" /></button>
    {open && <div class="pop" role="listbox" aria-label="Scope">
      <input ref={input} placeholder="Operator or garage" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} aria-label="Find a scope" />
      <ul>
        {groups.all && <li><button type="button" class={scopeKey.value === 'all' ? 'on' : ''} onClick={() => pick('all')}><i class="dot" style={{ background: 'var(--a)' }} /><span class="grow">All London</span><small>{c.scopes.all!.n} routes</small></button></li>}
        {groups.ops.length > 0 && <h3>Operators</h3>}
        {groups.ops.map(o => <li><button type="button" class={scopeKey.value === 'op:' + o.name ? 'on' : ''} onClick={() => pick('op:' + o.name)}><i class="dot" style={{ background: o.colour }} /><span class="grow">{o.name}</span><small>{c.scopes['op:' + o.name]?.n} routes</small></button></li>)}
        {groups.gars.length > 0 && <h3>Garages</h3>}
        {groups.gars.map(g => <li><button type="button" class={scopeKey.value === 'gar:' + g.code ? 'on' : ''} onClick={() => pick('gar:' + g.code)}><span class="mono" style={{ width: '28px' }}>{g.code}</span><span class="grow">{g.name}</span><small>{shortOp(g.op)}</small></button></li>)}
        {!groups.all && !groups.ops.length && !groups.gars.length && <li class="empty">No operator or garage matches.</li>}
      </ul>
    </div>}
  </div>;
}

export function Shell({ children }: { children: ComponentChildren }) {
  const c = core.value!;
  return <div class={'app' + (collapsed.value ? ' collapsed' : '') + (navOpen.value ? ' nav-open' : '')}>
    <Sidebar />
    <div class="scrim" onClick={() => { navOpen.value = false; }} />
    <div class="main-col">
      <header class="top">
        <button type="button" class="btn ghost icon menu-btn" aria-label="Menu" onClick={() => { navOpen.value = true; }}><Icon name="menu" /></button>
        <ScopeSwitcher />
        <span class="grow" />
        <span class="muted kbd-hint" style={{ fontSize: 'var(--t-12)' }} title="When the data behind this app was last built">Data {fDate(c.asOf)}</span>
        <button type="button" class="btn" onClick={() => { paletteOpen.value = true; }} aria-label="Search"><Icon name="search" /><span class="kbd-hint">Search</span><kbd class="kbd-hint">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>
      </header>
      <main>{children}</main>
    </div>
  </div>;
}
