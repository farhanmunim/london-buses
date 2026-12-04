import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

/* The app is served at /v3/. Source lives in app/, the build lands in /v3 at the repo root
   (gitignored, built on every deploy by scripts/build-v1.js). */
export default defineConfig({
  root: import.meta.dirname,
  base: '/v3/',
  plugins: [preact()],
  build: { outDir: '../v3', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
});
