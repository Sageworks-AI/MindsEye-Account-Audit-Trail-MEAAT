// Build for the in-browser demo (client/demo/). The engine's modules run
// unchanged; three Node built-ins are swapped for browser stand-ins:
//   node:crypto -> shims/crypto.mjs  (synchronous sha256, same hex output)
//   node:fs, node:url -> shims/node-stubs.mjs (only verify.mjs's CLI uses them)
// and process.argv is empty, so verify.mjs's command-line block never runs.
// Output: client/dist/demo/ (npm run client:demo-build adds the landing page).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

export default defineConfig({
  root: HERE,
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^node:crypto$/, replacement: join(HERE, 'shims', 'crypto.mjs') },
      { find: /^node:(fs|url)$/, replacement: join(HERE, 'shims', 'node-stubs.mjs') },
    ],
  },
  define: { 'process.argv': '[]' },
  server: { port: 5175, strictPort: true, host: '127.0.0.1', fs: { allow: [ROOT] } },
  build: {
    outDir: join(HERE, '..', 'dist', 'demo'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
