/* Grace period for routes TfL stops listing: the rule itself (scripts/_lib/route-grace.js) and the note on the
   route page. Run: node tests/verify-route-grace.mjs */
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { computeGrace, GRACE_DAYS } from '../scripts/_lib/route-grace.js';

const ROOT = new URL('..', import.meta.url).pathname;
let pass = 0, fail = 0;
const F = (k, ok) => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + k); ok ? pass++ : fail++; };
const day = n => new Date(Date.UTC(2026, 11, 19) + n * 86_400_000).toISOString().slice(0, 10);

/* ── the rule ── */
const served = ['1', '625', '664'];
const d0 = computeGrace(['1'], served, {}, day(0));
F('a route missing from TfL\'s list is kept, dated from the first day it was missing', d0['625']?.since === day(0) && d0['664']?.since === day(0) && !d0['1']);
const d10 = computeGrace(['1'], served, d0, day(10));
F('the start date does not move on later days', d10['625'].since === day(0));
F('a route TfL lists again leaves the grace list', !computeGrace(['1', '625'], served, d10, day(11))['625']);
F(`a route is still kept on day ${GRACE_DAYS}`, !!computeGrace(['1'], served, d0, day(GRACE_DAYS))['625']);
F(`and is dropped on day ${GRACE_DAYS + 1}`, !computeGrace(['1'], served, d0, day(GRACE_DAYS + 1))['625']);
F('a route that was not served before is never added', !computeGrace(['1'], ['1'], { '999': { since: day(0) } }, day(1))['999']);
F('ids are matched whatever their case', !computeGrace(['el1'], ['EL1'], {}, day(0))['EL1']);
F('the committed state file is well formed', (() => { const s = JSON.parse(readFileSync(join(ROOT, 'data/route-unlisted.json'), 'utf8')); return s.graceDays === GRACE_DAYS && typeof s.routes === 'object'; })());

/* ── the note on the route page ── */
const srv = createServer((req, res) => {
  try{
    let u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if(u.endsWith('/')) u += 'index.html';
    res.writeHead(200, { 'content-type': { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.geojson':'application/json', '.svg':'image/svg+xml' }[extname(u)] ?? 'application/octet-stream' });
    res.end(readFileSync(join(ROOT, u)));
  }catch{ res.writeHead(404); res.end(); }
}).listen(8993);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
const open = async (unlisted) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  await page.route('**://unpkg.com/**', r => {
    const u = r.request().url(), fx = f => readFileSync(ROOT + 'tests/fixtures/' + f, 'utf8');
    if(u.endsWith('leaflet-heat.js')) return r.fulfill({ contentType: 'text/javascript', body: fx('leaflet-heat.js') });
    if(u.endsWith('leaflet.js')) return r.fulfill({ contentType: 'text/javascript', body: fx('leaflet.js') });
    if(u.endsWith('leaflet.css')) return r.fulfill({ contentType: 'text/css', body: fx('leaflet.css') });
    return r.abort();
  });
  await page.route(/cartocdn|openstreetmap\.org|fonts\.|googletagmanager|api\.tfl\.gov\.uk|mochi|openfreemap|\/api\/live\//, r => r.abort());
  if(unlisted) await page.route('**/api/v1/route-meta.json', async r => { const env = await (await r.fetch()).json(); env.data.routes['25'].unlistedSince = '2026-12-19'; r.fulfill({ json: env }); });
  await page.goto('http://127.0.0.1:8993/#/route/25', { waitUntil: 'load' }); await page.waitForSelector('.dhead .dnum', { timeout: 20000 }); await page.waitForTimeout(600);
  return page;
};
{ const page = await open(true);
  const note = await page.locator('#unlistedNote').textContent().catch(() => '');
  F('a route in its grace period says TfL is not listing it, and since when', /Not currently listed by TfL/.test(note) && /19\/12\/2026/.test(note));
  if(!note || page.errors.length) console.log('   note:', JSON.stringify(note), 'errors:', page.errors.join(' | '));
  F('the rest of the route page still renders', /25/.test(await page.locator('.dhead .dnum').textContent()) && page.errors.length === 0);
  await page.context().close(); }
{ const page = await open(false);
  F('a listed route carries no such note', await page.locator('#unlistedNote').count() === 0);
  await page.context().close(); }

await browser.close(); srv.close();
console.log(`${pass}/${pass + fail} route-grace checks passed`);
process.exit(fail ? 1 : 0);
