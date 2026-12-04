/**
 * refresh.js — Full data refresh orchestrator
 *
 * Pipeline order (the labels keep the settled "/17" numbering; 9b, 9c, 12b and 12c were added later,
 * and 12 is unused since CPI moved out). STEPS below is the source of truth.
 *   1.  fetch-data.js                — geometry ZIP → per-route GeoJSON
 *   2.  fetch-route-destinations.js  — TfL API → data/route_destinations.json
 *   3.  fetch-route-stops.js         — TfL API → data/route_stops.json + data/stops.json
 *   4.  fetch-garages.js             — londonbusroutes.net CSV + postcodes.io → data/garages.geojson
 *   5.  fetch-frequencies.js         — TfL timetables → data/frequencies.json
 *   6.  fetch-route-details.js       — garages + details.htm → data/source/route_details.json
 *   7.  fetch-vehicle-fleet.js       — iBus + DVLA → data/source/vehicle-fleet.json (sticky cache)
 *   8.  fetch-route-vehicles.js      — TfL arrivals → data/source/route-vehicles.json (this run's snapshot)
 *   9.  fetch-tenders.js             — TfL tender award form → data/source/tenders.json (sticky cache)
 *   9b. fetch-fandom-tenders.js      — provisional awards from the community wiki
 *   9c. fetch-lots-tenders.js        — contract terms from the LOTS award bulletins
 *  10.  fetch-tender-programme.js    — TfL annual programme PDFs → data/source/tender-programme.json
 *  11.  fetch-line-status.js         — TfL status → data/api/line-status.json + route-diversions.json
 *  (CPI is not part of this run: refresh-cpi.yml fetches it from 07:00 London time on ONS release day)
 *  11b. fetch-stations.js            — TfL StopPoint → data/api/stations.json (rail stations for the map layer)
 *  12b. fetch-scheduled-mileage.js   — timetable-derived scheduled km per route
 *  12c. fetch-route-performance.js   — TfL QSI PDFs → operated mileage and reliability per period
 *  13.  build-classifications.js     — data/route_classifications.json (master per-route record)
 *  14.  build-overview.js            — simplified network overview layer
 *  15.  build-garage-locations.js    — geocode garages → data/garage-locations.json (frontend)
 *  16.  build-api.js                 — assemble the served data files (data/api/*.json)
 *  17.  audit-data.js                — data-quality gate (hard-fails on CRITICAL)
 *
 * This repo IS the data platform: GitHub Actions runs this pipeline on a
 * schedule, the validated outputs are committed, and the host serves them
 * through /api/v1 (built by build-v1.js at deploy). The app reads that API
 * through js/app/core/data.js.
 */

import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const STEPS = [
  { label: 'Step 1/17 — Route geometry',                            script: 'fetch-data.js' },
  { label: 'Step 2/17 — Route destinations (TfL API)',              script: 'fetch-route-destinations.js' },
  { label: 'Step 3/17 — Route stops (TfL API)',                     script: 'fetch-route-stops.js' },
  { label: 'Step 4/17 — Garages CSV + geocode',                     script: 'fetch-garages.js' },
  { label: 'Step 5/17 — Frequencies from timetables',               script: 'fetch-frequencies.js' },
  { label: 'Step 6/17 — Route details (vehicle/op/garage)',         script: 'fetch-route-details.js' },
  { label: 'Step 7/17 — Vehicle fleet (iBus + DVLA)',               script: 'fetch-vehicle-fleet.js' },
  { label: 'Step 8/17 — Route → vehicle observations (TfL)',        script: 'fetch-route-vehicles.js' },
  { label: 'Step 9/17 — Tender award results (TfL)',                script: 'fetch-tenders.js' },
  { label: 'Step 9b/17 — Provisional awards (fandom wiki)',         script: 'fetch-fandom-tenders.js' },
  { label: 'Step 9c/17 — Contract terms (LOTS bulletins)',          script: 'fetch-lots-tenders.js' },
  { label: 'Step 10/17 — Tender programme PDFs (TfL)',              script: 'fetch-tender-programme.js' },
  { label: 'Step 11/17 — Line status + diversions (TfL)',           script: 'fetch-line-status.js' },
  // CPI + CPA rates moved to refresh-cpi.yml: ONS publishes at 07:00 UK, long after this 03:17 UTC run, so it is checked from 07:00 London time on release day.
  // 12b/12c were built after the numbering settled; both are cached
  // (per-PDF Last-Modified / cheap timetable reads) so nightly is fine.
  { label: 'Step 11b/17 — Rail stations (TfL StopPoint)',            script: 'fetch-stations.js' },
  { label: 'Step 12b/17 — Scheduled mileage (TfL timetables)',      script: 'fetch-scheduled-mileage.js' },
  { label: 'Step 12c/17 — Route performance PDFs (TfL QSI)',        script: 'fetch-route-performance.js' },
  { label: 'Step 13/17 — Build classifications',                    script: 'build-classifications.js' },
  { label: 'Step 14/17 — Build overview + snapshot',                script: 'build-overview.js' },
  { label: 'Step 15/17 — Garage locations (frontend JSON)',         script: 'build-garage-locations.js' },
  { label: 'Step 16/17 — Build served API (data/api)',              script: 'build-api.js' },
  { label: 'Step 17/17 — Data-quality audit',                       script: 'audit-data.js' },
];

// Fetch steps are allowed to fail without aborting the whole pipeline — the
// downstream builders already merge last-known-good data, so one flaky scrape
// shouldn't wipe a week of downstream work. Build steps still hard-fail
// because they're pure transformations and should never crash.
const SOFT_FAIL = new Set([
  'fetch-data.js',
  'fetch-route-destinations.js',
  'fetch-route-stops.js',
  'fetch-garages.js',
  'fetch-frequencies.js',
  'fetch-route-details.js',
  'fetch-vehicle-fleet.js',
  'fetch-route-vehicles.js',
  'fetch-tenders.js',
  'fetch-fandom-tenders.js',
  'fetch-lots-tenders.js',
  'fetch-line-status.js',
  'fetch-stations.js',
  'fetch-scheduled-mileage.js',
  'fetch-route-performance.js',
  'fetch-tender-programme.js',
  'build-garage-locations.js',
]);

const started = Date.now();
console.log('=== London Buses — Full Data Refresh ===\n');

const failures = [];
for (const { label, script } of STEPS) {
  console.log(`\n──────────────────────────────────────`);
  console.log(label);
  console.log(`──────────────────────────────────────`);
  const stepStart = Date.now();
  try {
    execFileSync(process.execPath, [path.join(__dirname, script)], { stdio: 'inherit' });
    console.log(`  Done in ${((Date.now() - stepStart) / 1000).toFixed(1)}s`);
  } catch (err) {
    if (SOFT_FAIL.has(script)) {
      failures.push(script);
      console.warn(`  ⚠ ${script} failed — continuing with last-known-good data.`);
    } else {
      throw err;
    }
  }
}

const totalSec = ((Date.now() - started) / 1000).toFixed(0);
console.log(`\n=== Refresh complete in ${totalSec}s ===`);
if (failures.length) console.log(`Soft failures: ${failures.join(', ')}`);
