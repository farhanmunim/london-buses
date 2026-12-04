import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles/tokens.css';
import './styles/app.css';
import { render } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { useEffect } from 'preact/hooks';
import { boot, core, loadError, scope } from './lib/data';
import { NAV } from './lib/nav';
import { href, segs } from './lib/router';
import { Loading, PageHead } from './ui/bits';
import { Palette } from './ui/Palette';
import { RouteDrawer } from './ui/RouteDrawer';
import { Shell } from './ui/Shell';
import { Awards, Pipeline, Pricing, Renewals } from './views/Contracts';
import { Garages } from './views/Garages';
import { Fleet, Performance } from './views/Network';
import { Operators } from './views/Operators';
import { Overview } from './views/Overview';
import { Routes } from './views/Routes';

const MapView = lazy(() => import('./views/MapView').then(m => ({ default: m.MapView })));
const StyleGuide = lazy(() => import('./views/StyleGuide').then(m => ({ default: m.StyleGuide })));
const VIEWS: Record<string, () => preact.JSX.Element> = {
  '': Overview, operators: Operators, pricing: Pricing, tenders: Awards, pipeline: Pipeline, renewals: Renewals,
  routes: Routes, map: () => <MapView />, garages: Garages, fleet: Fleet, performance: Performance, styleguide: () => <StyleGuide />,
};
function NotFound() {
  return <div class="page"><PageHead title="Page not found" sub="That address is not part of this app." /><a class="btn primary" href={href('/')}>Go to the overview</a></div>;
}
function App() {
  const first = segs.value[0] ?? '', View = VIEWS[first] ?? NotFound;
  useEffect(() => {
    const label = NAV.flatMap(([, items]) => items).find(([, to]) => to === '/' + first)?.[0];
    const s = scope.value, where = s && s.kind !== 'all' ? ` · ${s.name}` : '';
    document.title = `${segs.value[1] && label ? `${segs.value[1]} · ` : ''}${label ?? 'Overview'}${where} · londonbuses.org`;
  }, [segs.value.join('/'), scope.value?.name]);
  if(loadError.value) return <div class="page"><PageHead title="The data did not load" sub={`${loadError.value}. Check your connection and reload.`} /><button type="button" class="btn primary" onClick={() => location.reload()}>Reload</button></div>;
  if(!core.value) return <div class="page"><Loading rows={8} /></div>;
  return <><Shell><Suspense fallback={<div class="page"><Loading rows={8} /></div>}><View /></Suspense></Shell><RouteDrawer /><Palette /></>;
}
render(<App />, document.getElementById('app')!);
void boot();
