/* Network map. MapLibre and the route lines load only when this view opens. */
import type { ExpressionSpecification } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';
import { core, inScope, lines, scope, scopeKey } from '../lib/data';
import { fInt, shortOp } from '../lib/format';
import { setQuery } from '../lib/router';
import { Seg } from '../ui/bits';
import { darkNow } from '../ui/Shell';

const CARTO_KEY = 'cb1_2fm5_1_26615b0300555b1070348b74';     // same public basemap key as the current app
const tiles = (style: string, part: string) => [`https://basemaps.cartocdn.com/rastertiles/${style}_${part}/{z}/{x}/{y}@2x.png?key=${CARTO_KEY}`];

export function MapView() {
  const el = useRef<HTMLDivElement>(null), map = useRef<import('maplibre-gl').Map | null>(null);
  const [ready, setReady] = useState(false), [err, setErr] = useState<string | null>(null), [by, setBy] = useState<'op' | 'pc'>('op');
  const c = core.value!, s = scope.value!, key = scopeKey.value;

  useEffect(() => {
    let dead = false;
    Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'), import('maplibre-gl/dist/maplibre-gl.css'), lines()]).then(([ml, worker, , ls]) => {
      if(dead || !el.current) return;
      ml.setWorkerUrl(worker.default);                 // MapLibre 6 ships its worker as a separate file; Vite has to emit it
      const style = darkNow() ? 'dark' : 'voyager';
      const m = new ml.Map({ container: el.current, center: [-0.1, 51.5], zoom: 9.6, minZoom: 8, maxZoom: 17, attributionControl: { compact: true },
        style: { version: 8, sources: {
          base: { type: 'raster', tiles: tiles(style, 'nolabels'), tileSize: 256, attribution: '© OpenStreetMap contributors © CARTO' },
          labels: { type: 'raster', tiles: tiles(style, 'only_labels'), tileSize: 256 } },
          layers: [{ id: 'bg', type: 'background', paint: { 'background-color': darkNow() ? '#101113' : '#f2f3f5' } }, { id: 'base', type: 'raster', source: 'base' }] } });
      m.addControl(new ml.NavigationControl({ showCompass: false }), 'bottom-right');
      m.once('style.load', () => {       // not 'load': that waits for basemap tiles, and the lines should not
        const opc = Object.fromEntries(c.ops.map(o => [o.name, o.colour]));
        m.addSource('routes', { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features: c.routes.filter(r => ls[r.id]).map(r => ({ type: 'Feature', properties: { id: r.id, op: r.op, pc: r.pc, g: r.g ?? '', colour: opc[r.op] ?? '#8a909b' }, geometry: { type: 'LineString', coordinates: ls[r.id]! } })) } });
        m.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 13, 2.5, 16, 5], 'line-color': ['get', 'colour'], 'line-opacity': .75 } });
        m.addLayer({ id: 'routes-hit', type: 'line', source: 'routes', paint: { 'line-width': 12, 'line-opacity': 0 } });
        m.addSource('garages', { type: 'geojson', data: { type: 'FeatureCollection', features: c.garages.filter(g => g.lat && g.lng).map(g => ({ type: 'Feature', properties: { code: g.code, name: g.name, op: g.op, colour: opc[g.op] ?? '#8a909b' }, geometry: { type: 'Point', coordinates: [g.lng!, g.lat!] } })) } });
        m.addLayer({ id: 'garages', type: 'circle', source: 'garages', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 14, 7], 'circle-color': ['get', 'colour'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
        m.addLayer({ id: 'labels', type: 'raster', source: 'labels' });
        m.on('click', 'routes-hit', e => { const id = e.features?.[0]?.properties?.id; if(id) setQuery({ peek: String(id) }); });
        m.on('mouseenter', 'routes-hit', () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', 'routes-hit', () => { m.getCanvas().style.cursor = ''; });
        map.current = m; setReady(true);
      });
    }).catch(e => setErr(e instanceof Error ? e.message : String(e)));
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current; if(!ready || !m) return;
    const test = inScope(key), ids = c.routes.filter(test).map(r => r.id);
    const inS: ExpressionSpecification = ['in', ['get', 'id'], ['literal', ids]];
    m.setPaintProperty('routes', 'line-color', by === 'op' ? ['get', 'colour'] : ['match', ['get', 'pc'], 'zero', '#123f8c', 'hybrid', '#4f8ae6', '#a9c6f2']);
    m.setPaintProperty('routes', 'line-opacity', key === 'all' ? .75 : ['case', inS, .95, .12]);
    m.setLayoutProperty('routes', 'line-sort-key', key === 'all' ? 0 : ['case', inS, 1, 0]);
    m.setFilter('routes-hit', key === 'all' ? null : inS);
    m.setPaintProperty('garages', 'circle-opacity', key === 'all' ? 1 : ['case', key.startsWith('op:') ? ['==', ['get', 'op'], key.slice(3)] : ['==', ['get', 'code'], key.slice(4)], 1, .15]);
    m.setPaintProperty('garages', 'circle-stroke-opacity', key === 'all' ? 1 : ['case', key.startsWith('op:') ? ['==', ['get', 'op'], key.slice(3)] : ['==', ['get', 'code'], key.slice(4)], 1, .15]);
  }, [ready, key, by]);

  return <div class="page flush"><div class="map-shell">
    <div class="mapbox" ref={el} />
    <div class="map-panel">
      <div><b style={{ fontWeight: 600 }}>{s.kind === 'all' ? 'All London' : s.kind === 'op' ? shortOp(s.name) : s.name}</b><div class="muted" style={{ fontSize: 'var(--t-12)' }}>{fInt(s.n)} routes{s.kind !== 'all' ? ', the rest faded' : ''}. Select a line for details.</div></div>
      <Seg label="Colour by" value={by} onChange={setBy} options={[['op', 'Operator'], ['pc', 'Power']]} />
      <div class="legend">{by === 'op' ? c.ops.map(o => <span><i style={{ background: o.colour }} />{shortOp(o.name)}</span>)
        : [['#123f8c', 'Zero emission'], ['#4f8ae6', 'Hybrid'], ['#a9c6f2', 'Diesel']].map(([col, l]) => <span><i style={{ background: col }} />{l}</span>)}</div>
      {!ready && !err && <div class="muted" style={{ fontSize: 'var(--t-12)' }}>Loading the map.</div>}
      {err && <div class="bad-t" style={{ fontSize: 'var(--t-12)' }}>The map could not load ({err}).</div>}
    </div>
  </div></div>;
}
