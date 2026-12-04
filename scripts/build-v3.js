/* build-v3.js — builds the /v3 app: view models first (build-v3-data.js), then the Vite bundle.
 * Reads api/v1/, so scripts/build-v1.js must have run; build-v1.js calls this at its end.
 * Run on its own with `npm run build-v3`. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function buildV3(){
  const data = spawnSync(process.execPath, [join(ROOT, 'scripts/build-v3-data.js')], { stdio:'inherit' });
  if(data.status !== 0) throw new Error('build-v3-data.js failed');
  const { build } = await import('vite');
  await build({ configFile:join(ROOT, 'app/vite.config.ts'), logLevel:'warn' });
  console.log('v3 app: built to /v3/');
}
if(import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await buildV3();
