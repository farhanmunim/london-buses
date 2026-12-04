/* Data access. manifest.json (revalidated) names the hash directory; everything under it is
   immutable, so a returning visitor re-downloads only what changed. */
import { computed, signal } from '@preact/signals';
import { BASE, loc } from './router';
import type { Contracts, Core, Garage, Lines, RouteDetail, RouteRow, ScopeStats } from './types';

export const core = signal<Core | null>(null);
export const loadError = signal<string | null>(null);
let dir = '';
const cache = new Map<string, Promise<unknown>>();
function file<T>(name: string): Promise<T> {
  let p = cache.get(name);
  if(!p){
    p = fetch(`${dir}/${name}`).then(r => { if(!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); });
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p as Promise<T>;
}
export async function boot(): Promise<void> {
  try{
    const m = await fetch(`${BASE}/manifest.json`, { cache: 'no-cache' }).then(r => { if(!r.ok) throw new Error('manifest: ' + r.status); return r.json(); });
    dir = `${BASE}/data/${m.data}`;
    core.value = await file<Core>('core.json');
  }catch(e){ loadError.value = e instanceof Error ? e.message : String(e); }
}
export const contracts = () => file<Contracts>('contracts.json');
export const lines = () => file<Lines>('lines.json');
export const routeDetail = (id: string) => file<RouteDetail>(`routes/${encodeURIComponent(id)}.json`);

/* ── the scope lens ──────────────────────────────────────────────────────── */
export const scopeKey = computed(() => { const k = loc.value.query.get('scope'); return k && core.value?.scopes[k] ? k : 'all'; });
export const scope = computed<ScopeStats | null>(() => core.value?.scopes[scopeKey.value] ?? null);
export const inScope = (key: string) => (r: RouteRow) => key === 'all' ? true : key.startsWith('op:') ? r.op === key.slice(3) : r.g === key.slice(4);
export const scopedRoutes = computed<RouteRow[]>(() => core.value ? core.value.routes.filter(inScope(scopeKey.value)) : []);
export const byId = computed(() => new Map((core.value?.routes ?? []).map(r => [r.id, r] as const)));
export const garageBy = computed(() => new Map((core.value?.garages ?? []).map(g => [g.code, g] as const)));
export const opColour = (name?: string) => core.value?.ops.find(o => o.name === name)?.colour ?? 'var(--n9)';
export const opCode = (name?: string) => core.value?.ops.find(o => o.name === name)?.code ?? (name ?? '').slice(0, 3).toUpperCase();
/* the operator a scope belongs to: itself for an operator, its main operator for a garage */
export const scopeOp = computed(() => { const s = scope.value; return s?.kind === 'op' ? s.name : s?.kind === 'garage' ? s.op ?? null : null; });
export const scopeGarages = computed<Garage[]>(() => {
  const k = scopeKey.value, gs = core.value?.garages ?? [];
  return k === 'all' ? gs : k.startsWith('op:') ? gs.filter(g => g.op === k.slice(3)) : gs.filter(g => g.code === k.slice(4));
});

/* a small hook for the lazy files */
import { useEffect, useState } from 'preact/hooks';
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null } {
  const [s, set] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let live = true; set({ data: null, error: null });
    load().then(d => { if(live) set({ data: d, error: null }); }, e => { if(live) set({ data: null, error: e instanceof Error ? e.message : String(e) }); });
    return () => { live = false; };
  }, deps);
  return s;
}
