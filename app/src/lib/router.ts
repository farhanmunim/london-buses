/* Real paths under /v3/ with the History API. The query string carries view state that should
   survive a reload or a shared link: ?scope= (the lens) and ?peek= (the route drawer). */
import { computed, signal } from '@preact/signals';

export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');     // "/v3"
/* a deep link that fell through to 404.html comes back as /v3/?p=<path>: put the real address back */
{ const p = new URLSearchParams(location.search).get('p'); if(p && p.startsWith('/')) history.replaceState(null, '', BASE + p); }
const read = () => ({ path: location.pathname.slice(BASE.length).replace(/\/+$/, '') || '/', query: new URLSearchParams(location.search) });
export const loc = signal(read());
addEventListener('popstate', () => { loc.value = read(); });

const KEEP = ['scope'];                                               // carried across page changes
export function href(path: string, query: Record<string, string | null | undefined> = {}): string {
  const q = new URLSearchParams();
  for(const k of KEEP){ const v = loc.value.query.get(k); if(v) q.set(k, v); }
  for(const [k, v] of Object.entries(query)){ if(v == null || v === '') q.delete(k); else q.set(k, v); }
  const s = q.toString();
  return BASE + (path === '/' ? '/' : path) + (s ? '?' + s : '');
}
export function go(to: string, replace = false): void {
  if(to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  loc.value = read();
}
/* change query keys on the current page (null removes one) */
export function setQuery(patch: Record<string, string | null>, replace = false): void {
  const q = new URLSearchParams(location.search);
  for(const [k, v] of Object.entries(patch)){ if(v == null || v === '') q.delete(k); else q.set(k, v); }
  const s = q.toString(); go(location.pathname + (s ? '?' + s : ''), replace);
}
export const path = computed(() => loc.value.path);
export const segs = computed(() => loc.value.path.split('/').filter(Boolean).map(decodeURIComponent));
export const query = (k: string) => loc.value.query.get(k);

/* one delegated handler turns every in-app <a> into a client-side navigation */
addEventListener('click', e => {
  if(e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.('a'); if(!a || a.target || a.hasAttribute('download')) return;
  const u = new URL(a.href, location.href);
  if(u.origin !== location.origin || !(u.pathname === BASE || u.pathname.startsWith(BASE + '/'))) return;
  e.preventDefault(); go(u.pathname + u.search);
  if(!u.searchParams.has('peek')) document.querySelector('main')?.scrollTo(0, 0);
});
