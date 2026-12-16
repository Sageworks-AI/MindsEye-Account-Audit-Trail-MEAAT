#!/usr/bin/env node
// npm run client:demo-build — the in-browser demo and the landing page, as
// one static folder: client/dist/ (landing page) + client/dist/demo/ (demo).
// No server, no secrets; .github/workflows/client-deploy.yml publishes it.
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'client', 'dist');

rmSync(OUT, { recursive: true, force: true });
await build({ configFile: join(ROOT, 'client', 'demo', 'vite.config.mjs'), logLevel: 'warn' });
cpSync(join(ROOT, 'client', 'site'), OUT, { recursive: true });
for (const need of ['index.html', join('demo', 'index.html')]) {
  if (!existsSync(join(OUT, need))) { console.error(`client:demo-build: ${need} is missing`); process.exit(1); }
}
console.log(`client:demo-build: OK -> client/dist/ (${readdirSync(OUT).join(', ')})`);
