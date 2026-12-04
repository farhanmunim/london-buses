/* Theme — light mode only for now (the pre-paint stamp in index.html sets it), so there is
   no toggle here. What remains is the idle warm-up of the vector map files. */
import { isDark } from './theme.js';
import { vectorLib, vectorStyles, webglOk } from '../map/layers.js';

// Warm the lazy vector-map files while the browser is idle, so the first map
// doesn't wait on a ~300 KB download (skipped in dark mode, without WebGL, and on Save-Data).
addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(() => {
  if(isDark() || navigator.connection?.saveData || !webglOk()) return;
  vectorLib().catch(() => {}); vectorStyles().catch(() => {});
}));
