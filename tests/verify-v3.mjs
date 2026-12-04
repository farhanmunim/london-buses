/* /v3 — the redesigned app (source in app/, built to /v3/ by scripts/build-v1.js, which `npm test` runs first).
   Checks the shell, the scope lens, every view, deep links, the palette, the drawer and the size budgets. */
import { chromium } from 'playwright-core';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { gzipSync } from 'zlib';
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8967, O = `http://127.0.0.1:${PORT}`;
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.woff2':'font/woff2' };
const REWRITE = readFileSync(join(ROOT, '_redirects'), 'utf8').split('\n').map(l => l.trim().split(/\s+/)).filter(p => p[2] === '200' && p[0].startsWith('/v3/'));
const srv = createServer((req, res) => {             // serves like Pages: files first, then the _redirects rewrites, then 404.html
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(ROOT, u.endsWith('/') ? u + 'index.html' : u), code = 200;
  if(!(existsSync(f) && statSync(f).isFile())){
    const hit = REWRITE.find(([from]) => from.endsWith('/*') ? u.startsWith(from.slice(0, -1)) : u === from);
    if(hit) f = join(ROOT, hit[1].endsWith('/') ? hit[1] + 'index.html' : hit[1]); else { f = join(ROOT, '404.html'); code = 404; }
  }
  res.writeHead(code, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(PORT);

let pass = 0, fail = 0;
const F = (k, ok, note = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + k + (ok || !note ? '' : '  → ' + note)); ok ? pass++ : fail++; };
if(!existsSync(join(ROOT, 'v3/index.html'))){ F('the /v3 build exists (run npm install, then npm run build)', false); console.log(`${pass}/${pass + fail} v3 checks passed`); srv.close(); process.exit(1); }

const meta = JSON.parse(readFileSync(join(ROOT, 'data/api/route-meta.json'))).routes;
const nf = n => n.toLocaleString('en-GB');
const ofOp = o => Object.values(meta).filter(m => m.operator === o);
const manifest = JSON.parse(readFileSync(join(ROOT, 'v3/manifest.json')));
const core = JSON.parse(readFileSync(join(ROOT, 'v3/data', manifest.data, 'core.json')));
const all = core.scopes.all, OP = 'Stagecoach London', sc = core.scopes['op:' + OP];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' });
async function open(path, w = 1440, h = 900){
  const ctx = await browser.newContext({ viewport:{ width:w, height:h } });
  const page = await ctx.newPage(), errors = [], hosts = new Set();
  page.on('pageerror', e => errors.push(String(e.message)));
  page.on('request', r => { const u = new URL(r.url()); if(!/^(127\.0\.0\.1|localhost)$/.test(u.hostname) && u.protocol.startsWith('http')) hosts.add(u.hostname); });
  await page.route(/basemaps\.cartocdn\.com|mochi\.farhan\.app|googletagmanager|fonts\.g/, r => r.abort());
  await page.goto(O + path); await page.waitForSelector('.page h1, .map-panel');
  return { page, errors, hosts, ctx };
}
const txt = (page, sel) => page.locator(sel).first().innerText();
const tile = (page, label) => page.locator('.tile', { has: page.locator('dt', { hasText: label }) }).first().locator('dd').innerText();
const here = page => page.evaluate(() => location.pathname + location.search);

/* ── data contract ───────────────────────────────────────────────────────── */
F('core.json lists every contracted route', core.routes.length === all.n && all.n > 600, `${core.routes.length} vs ${all.n}`);
F('the operator scope matches route-meta', sc.n === ofOp(OP).length && sc.pvr === ofOp(OP).reduce((s, m) => s + (m.pvr || 0), 0), `${sc.n}/${sc.pvr}`);
F('every garage scope has a garage row', core.garages.every(g => core.scopes['gar:' + g.code]));
F('each route has a detail file', core.routes.every(r => existsSync(join(ROOT, 'v3/data', manifest.data, 'routes', r.id + '.json'))));
const gz = f => gzipSync(readFileSync(f)).length, assets = readdirSync(join(ROOT, 'v3/assets'));
const entry = /assets\/(index-[^"]+\.js)/.exec(readFileSync(join(ROOT, 'v3/index.html'), 'utf8'))?.[1];
F('first-view JavaScript is under 80 KB gzipped', entry && gz(join(ROOT, 'v3/assets', entry)) < 80e3, entry && String(gz(join(ROOT, 'v3/assets', entry))));
F('first-view data is under 100 KB gzipped', gz(join(ROOT, 'v3/data', manifest.data, 'core.json')) < 100e3);
F('the map library is a separate chunk', assets.some(a => /^maplibre-gl-.*\.js$/.test(a)) && !readFileSync(join(ROOT, 'v3/assets', entry), 'utf8').includes('maplibregl-map'));

/* ── overview and shell ──────────────────────────────────────────────────── */
{ const { page, errors, hosts, ctx } = await open('/v3/');
  F('overview shows the network route count', (await tile(page, 'Routes')).includes(nf(all.n)));
  F('overview shows the network PVR', (await tile(page, 'Peak vehicles')).includes(nf(all.pvr)));
  F('the sidebar has six groups of links', await page.locator('.nav a').count() >= 18);
  F('Overview is marked as the current page', await page.locator('.nav a[aria-current="page"]').innerText() === 'Overview');
  await page.click('.nav a:has-text("Operators")');
  F('sidebar navigation uses real paths', await here(page) === '/v3/operators');
  F('operators table has one row per operator', await page.locator('table.dt tbody tr.click').count() === core.ops.length);
  await page.click('table.dt th button:has-text("Routes")');
  F('sorting a column marks it', await page.locator('th[aria-sort]').innerText().then(t => t.includes('Routes')));
  await page.click(`table.dt tbody tr:has-text("${OP}")`);
  F('a row opens the operator page', (await here(page)) === '/v3/operators/' + encodeURIComponent(OP) && (await txt(page, '.ph h1')).includes(OP));
  await page.goBack(); F('back returns to the list', await here(page) === '/v3/operators');

  /* scope lens */
  await page.click('.scope-btn'); await page.fill('.pop input', 'stage'); await page.click('.pop li button');
  F('picking a scope puts it in the URL', (await here(page)).includes('scope=op%3AStagecoach+London'));
  await page.click('.nav a:has-text("Overview")');
  F('the scope survives navigation', (await here(page)).includes('scope=') && (await tile(page, 'Routes')).includes(nf(sc.n)));
  F('scoped overview shows the share of London', (await tile(page, 'Peak vehicles')).includes('% of London'));
  await page.click('.nav a:has-text("Routes")'); await page.waitForSelector('table.dt');
  F('routes list is filtered by scope', (await txt(page, '.toolbar .count')).startsWith(nf(sc.n) + ' of'));
  await page.click('.scope-btn'); await page.click('.pop li button:has-text("All London")');
  F('All London clears the scope', !(await here(page)).includes('scope=') && (await txt(page, '.toolbar .count')).includes('of ' + nf(all.n)));

  /* routes table, drawer, route page */
  F('long tables render a window of rows', await page.locator('table.dt tbody tr.click').count() < 120);
  await page.fill('.toolbar input[type=search]', '25');
  await page.click('table.dt tbody tr[data-key="25"]');
  await page.waitForSelector('.drawer');
  F('a row opens the peek drawer with ?peek=', (await here(page)).includes('peek=25') && (await txt(page, '.drawer header')).includes('25'));
  F('the drawer shows the operator and garage', (await txt(page, '.drawer .facts')).includes(meta['25'].garage));
  await page.waitForSelector('.drawer svg.route-line');
  F('the drawer draws the route line', true);
  await page.keyboard.press('Escape');
  F('Escape closes the drawer', await page.locator('.drawer').count() === 0 && !(await here(page)).includes('peek'));
  await page.click('table.dt tbody tr[data-key="25"]'); await page.click('.drawer a.btn.primary');
  F('Open goes to the route page', await here(page) === '/v3/routes/25' && await page.locator('.drawer').count() === 0);
  await page.waitForSelector('.card:has-text("Award history") table.dt tbody tr');
  F('route page lists the award history', await page.locator('.card:has-text("Award history") table.dt tbody tr').count() >= 1);
  F('route page charts performance', await page.locator('.card:has-text("Performance") svg.chart path').count() >= 1);
  F('route page links to the current app for stops', await page.locator('a[href="/#/route/25"]').count() === 1);

  /* palette */
  await page.keyboard.press('Control+k'); await page.waitForSelector('.pal');
  await page.keyboard.type(core.garages[0].name);
  F('palette finds a garage', (await txt(page, '.pal li[aria-selected="true"]')).includes(core.garages[0].name), await page.evaluate(() => document.querySelector('.pal input').value + ' / ' + document.querySelector('.pal ul').innerText.slice(0, 120)));
  await page.keyboard.press('Enter');
  F('Enter opens the result', await here(page) === '/v3/garages/' + encodeURIComponent(core.garages[0].code) && await page.locator('.pal').count() === 0);
  F('garage page lists its routes', await page.locator('.card:has-text("Routes") table.dt tbody tr.click').count() === core.garages[0].n);
  await page.keyboard.press('/'); await page.waitForSelector('.pal'); await page.keyboard.type('N25');
  F('palette ranks an exact route first', (await txt(page, '.pal li[aria-selected="true"] .chip')) === 'N25' || !meta.N25);
  await page.keyboard.press('Escape'); F('Escape closes the palette', await page.locator('.pal').count() === 0);

  /* theme and sidebar */
  await page.evaluate(() => localStorage.setItem('lb3-theme', 'dark'));
  await page.reload(); await page.waitForSelector('.page h1');
  F('light mode only: no theme button, a stored dark choice is ignored', await page.locator('button[aria-label="Switch theme"]').count() === 0 && await page.evaluate(() => document.documentElement.dataset.theme) === 'light');
  await page.click('button[aria-label="Collapse sidebar"]');
  F('the sidebar collapses', await page.evaluate(() => document.querySelector('.side').getBoundingClientRect().width) <= 60);
  F('no page errors across the shell flow', !errors.length, errors.join(' | '));
  F('no third-party requests', hosts.size === 0, [...hosts].join(','));
  await ctx.close(); }

/* ── every view renders its data ─────────────────────────────────────────── */
{ const { page, errors, ctx } = await open('/v3/tenders');
  await page.waitForSelector('table.dt tbody tr.click');
  await page.click('.seg[aria-label="Period"] button:has-text("All")');
  const n = +(await txt(page, '.toolbar .count')).replace(/\D/g, '');
  F('awards: the full history is listed', n > 2000, String(n));
  F('awards: only a window of rows is in the DOM', await page.locator('table.dt tbody tr.click').count() < 120);
  await page.locator('.dt-wrap').evaluate(el => { el.scrollTop = el.scrollHeight; }); await page.waitForTimeout(200);
  F('awards: scrolling reaches the oldest award', (await page.locator('table.dt tbody tr.click').last().innerText()).includes('2003'));
  await page.click('.seg[aria-label="Show"] button:has-text("Changed operator")');
  F('awards: filters narrow the list', +(await txt(page, '.toolbar .count')).replace(/\D/g, '') < n);

  await page.goto(O + '/v3/pipeline'); await page.waitForSelector('table.dt tbody tr.click');
  const open0 = +(await tile(page, 'Open tenders')).replace(/\D.*$/s, '');
  F('pipeline: open tenders are listed', open0 > 0 && await page.locator('table.dt tbody tr.click').count() > 0);
  F('pipeline: rows show operators in reach', await page.locator('.reach .tag').count() > 0);
  await page.goto(O + '/v3/pipeline?scope=' + encodeURIComponent('op:' + OP)); await page.waitForSelector('table.dt tbody tr.click');
  F('pipeline: an operator sees defend and in-reach tags', await page.locator('.tag:has-text("Defend")').count() > 0 && +(await tile(page, 'Open tenders')).replace(/\D.*$/s, '') < open0);

  await page.goto(O + '/v3/renewals'); await page.waitForSelector('.qtr div');
  F('renewals: default window matches the 24-month count', (await tile(page, 'Contracts ending')).trim() === nf(all.exp24), await tile(page, 'Contracts ending'));
  await page.click('.seg[aria-label="Horizon"] button:has-text("12")');
  F('renewals: a shorter horizon lists fewer contracts', +(await tile(page, 'Contracts ending')).replace(/\D/g, '') < all.exp24);

  await page.goto(O + '/v3/pricing'); await page.waitForSelector('svg.chart path');
  F('pricing: one line per operator plus London', await page.locator('.card svg.chart path[stroke-width="2"]').count() >= 5);
  await page.click('.seg[aria-label="Basis"] button:has-text("Real")');
  F('pricing: real terms changes the note', (await txt(page, '.ph p')).includes('CPI'));

  await page.goto(O + '/v3/fleet'); await page.waitForSelector('.hbars');
  F('fleet: bus count matches the register', (await tile(page, 'Buses')).includes(nf(all.fleet.n)));
  await page.goto(O + '/v3/performance?scope=' + encodeURIComponent('op:' + OP)); await page.waitForSelector('svg.chart path');
  F('performance: scope and London are both charted', await page.locator('.chart-box .legend span').count() === 2);
  F('performance: mileage matches the scope', (await tile(page, 'Mileage operated')).includes(sc.opPct.toFixed(1) + '%'));
  await page.goto(O + '/v3/garages'); await page.waitForSelector('table.dt tbody tr.click');
  F('garages: every garage is listed', await page.locator('table.dt tbody tr.click').count() === core.garages.length);
  await page.goto(O + '/v3/styleguide'); await page.waitForSelector('.swatches');
  F('style guide: twelve neutral swatches', await page.locator('.swatches div').count() === 12);
  await page.goto(O + '/v3/map'); await page.waitForSelector('.mapbox canvas');
  const box = await page.locator('.mapbox').boundingBox();
  F('map: the canvas fills the view', box.height > 600 && box.width > 900, JSON.stringify(box));
  await page.waitForFunction(() => !document.querySelector('.map-panel')?.innerText.includes('Loading'), null, { timeout: 15000 }).catch(() => {});
  F('map: route lines finish loading', !(await txt(page, '.map-panel')).match(/Loading|could not load/));
  F('no page errors across the views', !errors.length, errors.join(' | '));
  await ctx.close(); }

/* ── deep links ──────────────────────────────────────────────────────────── */
{ const { page, ctx } = await open('/v3/routes/25');
  F('a deep link to a route loads directly', (await txt(page, '.ph h1')).includes('25'));
  await page.goto(O + '/v3/somewhere/else'); await page.waitForSelector('.page h1');
  F('an unlisted /v3 path is handed back by 404.html', await here(page) === '/v3/somewhere/else' && (await txt(page, '.ph h1')) === 'Page not found');
  await page.goto(O + '/v3/routes/NOPE'); await page.waitForSelector('.page h1');
  F('an unknown route says so', (await txt(page, '.ph h1')) === 'Route not found');
  await page.goto(O + '/v3/?scope=op:Nobody'); await page.waitForSelector('.tile');
  F('an unknown scope falls back to All London', (await txt(page, '.scope-btn')).includes('All London'));
  await ctx.close(); }

/* ── mobile ──────────────────────────────────────────────────────────────── */
{ const { page, errors, ctx } = await open('/v3/', 390, 800);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  F('mobile: overview has no sideways scroll', !(await over()));
  F('mobile: the sidebar starts off-screen', await page.evaluate(() => document.querySelector('.side').getBoundingClientRect().right <= 0));
  await page.click('.menu-btn'); await page.waitForTimeout(300);
  F('mobile: the menu button opens it', await page.evaluate(() => document.querySelector('.side').getBoundingClientRect().left === 0));
  await page.click('.nav a:has-text("Routes")'); await page.waitForSelector('table.dt'); await page.waitForTimeout(300);
  F('mobile: choosing a page closes the menu', await page.evaluate(() => document.querySelector('.side').getBoundingClientRect().right <= 0) && await here(page) === '/v3/routes');
  F('mobile: the table scrolls inside its box, not the page', !(await over()));
  await page.click('table.dt tbody tr.click'); await page.waitForSelector('.drawer');
  F('mobile: the drawer fits the screen', await page.evaluate(() => document.querySelector('.drawer').getBoundingClientRect().width <= innerWidth));
  F('mobile: no page errors', !errors.length, errors.join(' | '));
  await ctx.close(); }

await browser.close(); srv.close();
console.log(`${pass}/${pass + fail} v3 checks passed`);
process.exit(fail ? 1 : 0);
