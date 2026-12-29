/* Tenders page + £/mile chart suite.
   Run: node tests/verify-tenders.mjs */
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
const ROOT = new URL('..', import.meta.url).pathname;
const srv = createServer((req, res) => {
  try{
    const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    res.writeHead(200, { 'content-type': { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json' }[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  }catch(e){ res.writeHead(404); res.end('nf'); }
}).listen(8909);
const tenders = JSON.parse(readFileSync(join(ROOT, 'data/api/tenders.json')));
const total = Object.values(tenders.byId).filter(a => a.awardDate).length;
const awardTotal = Object.keys(tenders.byId).length;
const progTotal = JSON.parse(readFileSync(join(ROOT, 'data/api/tender-programme.json'))).entries.length;
// LOTS contract terms: the stated term is joined to the award it describes and never produces an absurd term
const _all = Object.values(tenders.byId ?? {}), _stated = _all.filter(a => a.termYearsStated), _prov = _all.filter(a => a.provisional);
const lotsChecks = [
  [`awards carry a term stated by the LOTS bulletin (${_stated.length})`, _stated.length >= 50 && _stated.every(a => a.termSource === 'lots' && a.termYears === a.termYearsStated)],
  ['no award has a contract term outside 1–12 years', _all.every(a => a.termYears == null || (a.termYears >= 1 && a.termYears <= 12))],
  [`provisional awards mostly have a contract start and term (${_prov.filter(a => a.contractStart && a.termYears).length} of ${_prov.length})`, !_prov.length || _prov.filter(a => a.contractStart && a.termYears).length >= _prov.length * 0.8],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' });
const page = await (await browser.newContext({ viewport:{width:1280,height:900}, acceptDownloads:true })).newPage();
const FIX = join(ROOT, 'tests/fixtures/');
await page.route('**://unpkg.com/**', r => {
  const u = r.request().url();
  if(u.endsWith('leaflet-heat.js')) return r.fulfill({ contentType:'text/javascript', body: readFileSync(FIX + 'leaflet-heat.js', 'utf8') });
  if(u.endsWith('leaflet.js'))  return r.fulfill({ contentType:'text/javascript', body: readFileSync(FIX + 'leaflet.js', 'utf8') });
  if(u.endsWith('leaflet.css')) return r.fulfill({ contentType:'text/css', body: readFileSync(FIX + 'leaflet.css', 'utf8') });
  return r.abort();
});
await page.route(/cartocdn|openstreetmap\.org|fonts\.|googletagmanager|api\.tfl\.gov\.uk|atlas\.farhan\.app|\/api\/live\//, r => r.abort());
const errors = []; page.on('pageerror', e => errors.push(String(e.message)));
let pass = 0, fail = 0;
const F = (k, ok) => { console.log((ok?'PASS':'FAIL') + '  ' + k); ok?pass++:fail++; };
for(const [k, ok] of lotsChecks) F(k, ok);

/* tenders page */
await page.goto('http://127.0.0.1:8909/#/tender', { waitUntil:'load' }); await page.waitForTimeout(2500);
const t = await page.evaluate(() => ({
  count: document.getElementById('tCount')?.textContent ?? '',
  rows: document.querySelectorAll('#tBody tr').length,
  navOn: !!document.querySelector('[data-nav="tender"].on'),
}));
F('tenders page renders all awards ("' + t.count + '", ' + t.rows + ' rows shown)',
  t.count.includes(total.toLocaleString('en-GB')) && t.rows === 20 && t.navOn);

const k0 = await page.evaluate(() => [...document.querySelectorAll('#tKpis .fact')].map(f => f.textContent.replace(/\s+/g,' ').trim()));
F('KPI tiles render (' + k0.length + '): ' + (k0[0] ?? '').slice(0,40),
  k0.length === 6 && /£\d/.test(k0[0]) && /Median/.test(k0[0]) && k0.some(x => /Incumbent retained/.test(x)) && k0.some(x => /Won by lowest/.test(x)));

await page.selectOption('#top', 'Metroline'); await page.waitForTimeout(400);
const kM = await page.evaluate(() => ({
  kpis: [...document.querySelectorAll('#tKpis .fact')].map(f => f.textContent),
  clearShown: !document.getElementById('topClear').hidden,
}));
F('KPIs recompute on filter (Most awards → Metroline)', kM.kpis.some(x => /Most awards/.test(x) && /Metroline/.test(x)));
await page.click('#topClear'); await page.waitForTimeout(400);
const cleared = await page.evaluate(() => ({
  val: document.getElementById('top').value,
  hidden: document.getElementById('topClear').hidden,
  count: document.getElementById('tCount').textContent,
}));
F('operator clear button works (shown-on-filter, resets to "' + cleared.count.slice(0,12) + '")',
  kM.clearShown && cleared.val === '' && cleared.hidden && !/\(of /.test(cleared.count));

await page.fill('#tq', '24'); await page.waitForTimeout(500);
const q = await page.evaluate(() => ({
  count: document.getElementById('tCount')?.textContent ?? '',
  routes: [...document.querySelectorAll('#tBody tr td:nth-child(2)')].map(td => td.textContent.trim()),
}));
F('route search is exact ("' + q.count + '", routes: ' + [...new Set(q.routes)].slice(0,4).join(' | ') + ')',
  /\(of /.test(q.count) && q.routes.length > 0
  && q.routes.every(r => r.split(/\s+/).some(t => t === '24') || /24/.test(r) === false || r.split(/\s+/).every(t => ['24','N24'].includes(t))));

await page.fill('#tq', ''); await page.waitForTimeout(400);
await page.selectOption('#top', 'Metroline'); await page.waitForTimeout(400);
const op = await page.evaluate(() => [...document.querySelectorAll('#tBody tr td:nth-child(4)')].slice(0,20).map(td => td.childNodes[0]?.textContent ?? td.textContent));
F('operator filter (' + op.length + ' sampled)', op.length > 0 && op.every(o => o === 'Metroline'));

await page.selectOption('#top', ''); await page.waitForTimeout(300);
await page.click('th[data-sort="cpm"]'); await page.waitForTimeout(400);
const cpms = await page.evaluate(() => [...document.querySelectorAll('#tBody tr td:nth-child(7)')].slice(0,5).map(td => td.textContent));
F('sort by £/mile desc (top: ' + cpms[0] + ')', cpms.every(c => c.startsWith('£')) && parseFloat(cpms[0].slice(1)) >= parseFloat(cpms[1].slice(1)));

const [dl] = await Promise.all([ page.waitForEvent('download', { timeout: 8000 }), page.click('#tExport') ]);
const csv = readFileSync(await dl.path(), 'utf8');
F('export view downloads (' + dl.suggestedFilename() + ', ' + (csv.split('\r\n').length-1) + ' rows)',
  dl.suggestedFilename() === 'london-bus-tenders.csv' && csv.includes('cost_per_mile') && csv.split('\r\n').length - 1 === total);

/* source link on awards rows */
const srcLinks = await page.evaluate(() => [...document.querySelectorAll('#tBody tr td:last-child a')].map(a => a.getAttribute('href')));
const tflSrc  = srcLinks.find(h => /tfl\.gov\.uk/.test(h)) ?? '';
const wikiSrc = srcLinks.find(h => /fandom\.com/.test(h)) ?? '';
F('award rows link their TfL result page (' + tflSrc.slice(0, 46) + '…)', /^https:\/\/tfl\.gov\.uk\/forms\/13796\.aspx\?btID=\d+$/.test(tflSrc));
F('provisional rows link their wiki source page (' + wikiSrc.slice(0, 60) + ')',
  !wikiSrc || /^https:\/\/london-bus-routes\.fandom\.com\/wiki\/Tender_Results_\d{4}$/.test(wikiSrc));

/* previous / new operator columns (replaces the old "↺ from X" note under the operator) */
const heads = await page.evaluate(() => [...document.querySelectorAll('#tabAwards thead th')].map(th => th.textContent.replace(/ [↓↑]$/, '').trim()));
F('awards table has separate "Previous operator" and "New operator" columns, in that order',
  heads.indexOf('Previous operator') === 2 && heads.indexOf('New operator') === 3 && !heads.includes('Operator'));
const awardsReal = Object.values(tenders.byId).filter(a => a.awardDate && !a.provisional);
const tok = a => String(a.route).split('/')[0].trim();
const changed = awardsReal.find(a => a.operatorChange && a.fromOperator);
const retainedA = awardsReal.find(a => !a.operatorChange && a.fromOperator && a.fromOperator === a.operator);
const probe = async a => {
  await page.fill('#tq', tok(a)); await page.waitForTimeout(400);
  return page.evaluate(() => [...document.querySelectorAll('#tBody tr')].map(tr => {
    const td = tr.querySelectorAll('td');
    return { prev: td[2].textContent.trim(), neu: td[3].childNodes[0]?.textContent.trim() ?? '', neuTitle: td[3].getAttribute('title') ?? '', note: tr.textContent.includes('↺') };
  }));
};
let rows = await probe(changed);
F(`operator change: previous "${changed.fromOperator}" and new "${changed.operator}" sit in their own cells (route ${tok(changed)})`,
  rows.some(r => r.prev === changed.fromOperator && r.neu === changed.operator && /previously/.test(r.neuTitle)));
F('no leftover "↺ from …" note in any row', rows.every(r => !r.note));
rows = await probe(retainedA);
F(`retained re-tender: previous and new are the same name, not flagged as a change (route ${tok(retainedA)})`,
  rows.some(r => r.prev === retainedA.fromOperator && r.neu === retainedA.operator && r.neuTitle === ''));
const first = awardsReal.find(a => !a.fromOperator && a.route && a.operator);
rows = await probe(first);
F(`a route's first award shows "—" as the previous operator (route ${tok(first)})`, rows.some(r => r.prev === '—' && r.neu === first.operator));
await page.fill('#tq', changed.fromOperator.slice(0, 8)); await page.waitForTimeout(400);
const bySearch = await page.evaluate(() => [...document.querySelectorAll('#tBody tr')].slice(0, 20).map(tr => { const td = tr.querySelectorAll('td'); return td[2].textContent + '|' + td[3].textContent; }));
F(`search matches the previous operator too ("${changed.fromOperator.slice(0, 8)}" → ${bySearch.length} rows)`,
  bySearch.length > 0 && bySearch.every(t => t.toUpperCase().includes(changed.fromOperator.slice(0, 8).toUpperCase())));
await page.fill('#tq', ''); await page.waitForTimeout(400);
await page.click('th[data-sort="prevop"]'); await page.waitForTimeout(400);
const prevs = await page.evaluate(() => [...document.querySelectorAll('#tBody tr td:nth-child(3)')].slice(0, 20).map(td => td.textContent.trim().replace('—', '')));
F('sorting by previous operator orders the column A→Z', prevs.length > 1 && prevs.every((v, i) => i === 0 || prevs[i - 1].localeCompare(v) <= 0));
const [dl2] = await Promise.all([ page.waitForEvent('download', { timeout: 8000 }), page.click('#tExport') ]);
const csv2 = readFileSync(await dl2.path(), 'utf8');
const hdr = csv2.split('\r\n')[0];
F('CSV has previous_operator and new_operator columns (old from_operator column gone)',
  hdr.includes('previous_operator') && hdr.includes('new_operator') && !hdr.includes('from_operator'));

/* tabs — programme hidden until its tab is selected */
const tabs0 = await page.evaluate(() => ({
  awardsShown: !document.getElementById('tabAwards').hidden,
  progHidden: document.getElementById('tabProg').hidden,
  labelA: document.getElementById('tabA').textContent,
  labelP: document.getElementById('tabP').textContent,
}));
await page.click('#tabP'); await page.waitForTimeout(200);
const tabs1 = await page.evaluate(() => ({
  awardsHidden: document.getElementById('tabAwards').hidden,
  progShown: !document.getElementById('tabProg').hidden,
  hash: location.hash,
}));
F('tabs split awards/programme (' + tabs0.labelA + ' | ' + tabs0.labelP + ' → ' + tabs1.hash + ')',
  tabs0.awardsShown && tabs0.progHidden && tabs0.labelA.includes('Awards · ' + awardTotal.toLocaleString('en-GB')) && /Programme · 1,\d{3}/.test(tabs0.labelP)
  && tabs1.awardsHidden && tabs1.progShown && tabs1.hash === '#/tender/programme');

/* programme table */
const pr = await page.evaluate(() => ({
  rows: document.querySelectorAll('#pBody tr').length,
  count: document.getElementById('pCount')?.textContent ?? '',
  page: document.getElementById('pPage')?.textContent ?? '',
  upHighlighted: [...document.querySelectorAll('#pBody tr')].some(tr => tr.getAttribute('style')?.includes('acc-soft')),
}));
F('programme table renders paginated ("' + pr.count.trim() + '", ' + pr.rows + ' rows, ' + pr.page + ')',
  pr.rows === 20 && pr.count.includes(progTotal.toLocaleString('en-GB') + ' entries') && /upcoming/.test(pr.count)
  && new RegExp('Page 1 of ' + Math.ceil(progTotal / 20)).test(pr.page));
await page.click('#pNext'); await page.waitForTimeout(300);
const pr2 = await page.evaluate(() => document.getElementById('pPage')?.textContent ?? '');
F('programme pagination advances (' + pr2 + ')', /Page 2 of/.test(pr2));
await page.fill('#pq', '482'); await page.waitForTimeout(400);
const pr3 = await page.evaluate(() => [...document.querySelectorAll('#pBody tr td:first-child')].map(td => td.textContent.trim()));
F('programme route search exact (' + [...new Set(pr3)].join('|') + ')', pr3.length > 0 && pr3.every(r => r === '482'));

/* programme tranche search + per-row PDF source link */
await page.fill('#pq', '1032'); await page.waitForTimeout(400);
const tr1 = await page.evaluate(() => ({
  tranches: [...document.querySelectorAll('#pBody tr td:nth-child(5)')].map(td => td.textContent.trim()),
  src: document.querySelector('#pBody tr td:last-child a')?.getAttribute('href') ?? '',
}));
F('programme tranche search (' + [...new Set(tr1.tranches)].join('|') + ') + PDF link (' + tr1.src.slice(-42) + ')',
  tr1.tranches.length > 0 && tr1.tranches.every(t => t === '1032')
  && /^https:\/\/content\.tfl\.gov\.uk\/uploads\/forms\/.+\.pdf$/.test(tr1.src));
await page.fill('#pq', ''); await page.waitForTimeout(300);

/* programme operator filter — pick a real operator from the dropdown itself,
   so the check survives any operator entering or leaving the market */
const pOp = await page.evaluate(() => [...document.getElementById('pop').options].map(o => o.value).find(v => v) ?? '');
await page.selectOption('#pop', pOp); await page.waitForTimeout(400);
const pf = await page.evaluate(() => ({
  ops: [...document.querySelectorAll('#pBody tr td:nth-child(2)')].map(td => td.textContent.trim()),
  count: document.getElementById('pCount')?.textContent ?? '',
  clearShown: !document.getElementById('popClear').hidden,
}));
const pfN = parseInt((pf.count.match(/([\d,]+) entries/)?.[1] ?? '0').replace(/,/g, ''), 10);
F('programme operator filter narrows (' + pOp + ' → "' + pf.count.trim() + '", ' + pf.ops.length + ' rows)',
  pOp !== '' && pf.clearShown && pf.ops.length > 0 && pf.ops.every(o => o === pOp)
  && pfN > 0 && pfN < progTotal && pf.ops.length === Math.min(pfN, 20));
await page.click('#popClear'); await page.waitForTimeout(400);
const pcl = await page.evaluate(() => ({
  val: document.getElementById('pop').value,
  hidden: document.getElementById('popClear').hidden,
  count: document.getElementById('pCount')?.textContent ?? '',
}));
F('programme operator clear restores ("' + pcl.count.trim() + '")',
  pcl.val === '' && pcl.hidden && pcl.count.includes(progTotal.toLocaleString('en-GB') + ' entries'));

/* awards pagination (back on the awards tab) */
await page.click('#tabA'); await page.waitForTimeout(200);
await page.click('#tNext'); await page.waitForTimeout(300);
const tp2 = await page.evaluate(() => document.getElementById('tPage')?.textContent ?? '');
F('awards pagination advances (' + tp2 + ')', /Page 2 of \d+/.test(tp2) && parseInt(tp2.match(/of (\d+)/)?.[1] ?? '0', 10) === Math.ceil(total / 20));

/* deep link straight to the programme tab */
await page.goto('http://127.0.0.1:8909/#/tender/programme', { waitUntil:'load' }); await page.waitForTimeout(2500);
const deep = await page.evaluate(() => ({
  progShown: !document.getElementById('tabProg').hidden,
  awardsHidden: document.getElementById('tabAwards').hidden,
}));
F('#/tender/programme deep-links the programme tab', deep.progShown && deep.awardsHidden);

/* legacy plural slug redirects */
await page.goto('http://127.0.0.1:8909/#/tenders', { waitUntil:'load' }); await page.waitForTimeout(2500);
const legacy = await page.evaluate(() => ({ hash: location.hash, rows: document.querySelectorAll('#tBody tr').length }));
F('legacy #/tenders redirects to #/tender (' + legacy.hash + ', ' + legacy.rows + ' rows)',
  legacy.hash === '#/tender' && legacy.rows === 20);

/* upcoming-tender flag on route page */
await page.goto('http://127.0.0.1:8909/#/route/482', { waitUntil:'load' }); await page.waitForTimeout(2500);
const flag = await page.evaluate(() => [...document.querySelectorAll('.divn-note')].map(n => n.textContent).find(t => /Coming up for tender/.test(t)) ?? '');
F('route page flags upcoming tender ("' + flag.replace(/\s+/g,' ').slice(0,60) + '")', /Coming up for tender/.test(flag) && /contract starts/.test(flag));

/* route page chart */
await page.goto('http://127.0.0.1:8909/#/route/88', { waitUntil:'load' }); await page.waitForTimeout(3000);
const ch = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('#main .section-h')].find(h => /Cost per mile/.test(h.textContent))?.closest('.section');
  if(!sec) return null;
  const hits = sec.querySelectorAll('.cpm-hit');
  hits[hits.length-1]?.dispatchEvent(new PointerEvent('pointerover', { bubbles:true }));
  const tipEl = sec.querySelector('.cpm-tip');
  return {
    awards: hits.length,
    steps: sec.querySelectorAll('svg line[stroke-width="2"]').length,
    tipShown: tipEl && !tipEl.hidden,
    tip: tipEl?.textContent ?? '',
    legend: sec.textContent,
    beforeContract: [...document.querySelectorAll('#main .section-h')].findIndex(h => /Cost per mile/.test(h.textContent))
      < [...document.querySelectorAll('#main .section-h')].findIndex(h => /Current contract/.test(h.textContent)),
  };
});
F('£/mile line chart renders (' + (ch?.awards ?? 0) + ' awards, ' + (ch?.steps ?? 0) + ' segments)', !!ch && ch.awards >= 2 && ch.steps === ch.awards - 1);
F('chart sits above the award cards', !!ch?.beforeContract);
F('hover shows tooltip with £/date/operator ("' + (ch?.tip ?? '').slice(0,40) + '")', !!ch?.tipShown && /£/.test(ch?.tip ?? '') && /\d{2}\/\d{2}\/\d{4}/.test(ch?.tip ?? ''));
F('legend explains operator-change colouring', /colour change marks an operator change/.test(ch?.legend ?? ''));
F('not-CPI-indexed noted with a link to CPI-CPA', /not indexed against/.test(ch?.legend ?? '') && /CPI-CPA/.test(ch?.legend ?? ''));
F('zero page errors', errors.length === 0);
if(errors.length) console.log(errors.slice(0,4));
console.log(`\n${pass}/${pass+fail} tender checks passed`);
await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
