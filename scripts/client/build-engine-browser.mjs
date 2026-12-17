#!/usr/bin/env node
// One-file browser build of the engine + SDK.
//
//   node scripts/client/build-engine-browser.mjs   (npm run client:browser-build)
//
// Bundles client/browser/entry.mjs into client/browser/dist/meaat-engine.browser.mjs
// with Vite in library mode: one ES module, unminified, no other files. The
// browser stand-ins are the same as the demo's (client/demo/vite.config.mjs):
//   node:crypto     -> client/demo/shims/crypto.mjs
//   node:fs, :url   -> client/demo/shims/node-stubs.mjs
//   process.argv    -> []
// The Vite call lives here (not in a config under client/) because the client
// boundary check allows vite imports only in client/(app|demo)/vite.config.mjs.
//
// After building it checks the file stands alone (no imports, no node:), then
// prepends a header with the sha256 of the body.
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENTRY = join(ROOT, 'client', 'browser', 'entry.mjs');
const OUT_DIR = join(ROOT, 'client', 'browser', 'dist');
const FILE = 'meaat-engine.browser.mjs';
const OUT = join(OUT_DIR, FILE);
const SHIMS = join(ROOT, 'client', 'demo', 'shims');

function fail(msg) {
  console.error(`client:browser-build: FAILED: ${msg}`);
  process.exit(1);
}

await build({
  configFile: false,
  root: ROOT,
  logLevel: 'warn',
  resolve: {
    alias: [
      { find: /^node:crypto$/, replacement: join(SHIMS, 'crypto.mjs') },
      { find: /^node:(fs|url)$/, replacement: join(SHIMS, 'node-stubs.mjs') },
    ],
  },
  define: { 'process.argv': '[]' },
  build: {
    lib: { entry: ENTRY, formats: ['es'], fileName: () => FILE },
    outDir: OUT_DIR,
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const files = readdirSync(OUT_DIR);
if (files.length !== 1 || files[0] !== FILE) fail(`expected exactly ${FILE} in ${relative(ROOT, OUT_DIR)}, got: ${files.join(', ')}`);

const body = readFileSync(OUT, 'utf8');
const problems = [];
const lineOf = (i) => body.slice(0, i).split('\n').length;
const RULES = [
  ['import from another file', /^\s*import\b[^;]*?\bfrom\s*["']/gm],
  ['bare import', /^\s*import\s*["']/gm],
  ['dynamic import', /\bimport\(\s*["']/g],
  ['export ... from', /^\s*export\b[^;]*?\bfrom\s*["']/gm],
  ['text "node:"', /node:/g],
];
for (const [what, re] of RULES) {
  for (const m of body.matchAll(re)) problems.push(`line ${lineOf(m.index)}: ${what}: ${m[0].trim().slice(0, 80)}`);
}
if (problems.length) fail(`${relative(ROOT, OUT)} does not stand alone:\n  ${problems.join('\n  ')}`);

const sha = createHash('sha256').update(body, 'utf8').digest('hex');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const header = [
  '// MEAAT engine — browser build (format meaat-browser-engine v1)',
  `// Engine version: ${version}`,
  `// Built: ${new Date().toISOString()}`,
  `// sha256 of the body below this header: ${sha}`,
  '// Source entry: client/browser/entry.mjs',
  '// Do not edit by hand. Rebuild with: npm run client:browser-build. Copy byte-for-byte into MEAAT-CA vendor/.',
].join('\n') + '\n';
const text = header + body;
writeFileSync(OUT, text);

const kb = (Buffer.byteLength(text, 'utf8') / 1024).toFixed(1);
console.log(`client:browser-build: OK -> ${relative(ROOT, OUT).split('\\').join('/')} (${kb} KB, sha256 ${sha.slice(0, 12)})`);
