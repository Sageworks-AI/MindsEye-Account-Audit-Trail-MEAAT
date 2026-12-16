// Build for the client layer's user door (pages in app/src/client/). Kept
// here, not in app/src, because the config runs in Node and app/src must
// stay browser-only. Its own Vite root, so the main
// app (app/vite.config.js, app/src/App.jsx) is not touched. Output goes to
// app/dist/client/, which the server already serves in production mode at
// /client/ (server/static.mjs serves any file under app/dist).
// Run after `npm run build`, since that build empties app/dist.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'src', 'client');

export default defineConfig({
  root: HERE,
  base: '/client/',
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    host: '127.0.0.1',
    proxy: { '/api': { target: process.env.API_TARGET || 'http://127.0.0.1:4000', ws: false } },
  },
  build: {
    outDir: join(HERE, '..', '..', 'dist', 'client'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
