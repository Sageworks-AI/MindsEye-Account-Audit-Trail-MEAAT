#!/usr/bin/env node
// Import rules for the client layer (client/ and app/src/client/). The
// engine's own scripts/check-boundaries.mjs has no row for these areas and
// is not edited; this script enforces them instead:
//
//   client/          may import: itself, node: built-ins, the engine's
//                    exported module surface (the files listed in
//                    scripts/api-surface.mjs PUBLIC_API), and the shared
//                    client code in server/routes/lib/. No bare packages,
//                    except: client/demo/ (the in-browser demo page) may
//                    import react, react-dom and the user door's pages in
//                    app/src/client/, and the Vite configs in client/app/
//                    and client/demo/ may import vite.
//   app/src/client/  may import: itself, the rest of app/src (the app it is
//                    mounted in), react and react-dom, and the PUBLIC_API
//                    modules app/src may already reach (no core/, store/
//                    or sequencer/: the user door talks to the engine over
//                    HTTP).
//
// Never: a deep file inside core/ or store/ (or any engine file not in the
// public surface). Read-only; exits 1 with a list of violations.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_API } from '../api-surface.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CODE = /\.(mjs|cjs|js|jsx)$/;
const PUBLIC = new Set(Object.keys(PUBLIC_API));
const APP_ENGINE_AREAS = ['view/', 'resolve/', 'space/', 'attention/', 'bridge/'];

export const CLIENT_AREAS = Object.freeze({
  'client': { self: ['client/'], also: ['server/routes/lib/'], bare: [], engine: () => true },
  'app/src/client': { self: ['app/src/'], also: [], bare: ['react', 'react-dom'], engine: (p) => APP_ENGINE_AREAS.some((a) => p.startsWith(a)) },
});

function stripComments(src) {
  let out = ''; let i = 0; let q = null;
  while (i < src.length) {
    const c = src[i]; const n = src[i + 1];
    if (q) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === q) q = null;
      i++; continue;
    }
    if (c === '"' || c === "'" || c === '`') { q = c; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return out;
}

export function extractImports(source) {
  const s = stripComments(source);
  const specs = [];
  const res = [
    /\bimport\s+(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']/g,
    /\bexport\s+(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s+)?from\s+["']([^"']+)["']/g,
    /\bimport\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of res) for (const m of s.matchAll(re)) specs.push(m[1]);
  return specs;
}

function areaOf(rel) {
  if (rel.startsWith('app/src/client/')) return 'app/src/client';
  if (rel.startsWith('client/')) return 'client';
  return null;
}

// Resolve "./x" or "../x" from relPath to a repo-relative posix path.
function resolveRel(spec, relPath) {
  return posix.normalize(posix.join(posix.dirname(relPath), spec));
}

export function checkClientFile(relPath, source) {
  const areaName = areaOf(relPath);
  if (!areaName) return [];
  const area = CLIENT_AREAS[areaName];
  const out = [];
  for (const spec of extractImports(source)) {
    if (spec.startsWith('node:')) {
      if (areaName === 'app/src/client') out.push(`${relPath}: "${spec}" (Node built-ins do not run in the browser)`);
      continue;
    }
    if (spec.startsWith('.') || spec.startsWith('/')) {
      const target = resolveRel(spec, relPath);
      if (target.startsWith('..') || spec.startsWith('/')) { out.push(`${relPath}: "${spec}" escapes the repository`); continue; }
      if (area.self.some((p) => target.startsWith(p))) continue;
      if (area.also.some((p) => target.startsWith(p))) continue;
      if (relPath.startsWith('client/demo/') && target.startsWith('app/src/client/')) continue;
      if (PUBLIC.has(target) && area.engine(target)) continue;
      if (PUBLIC.has(target)) { out.push(`${relPath}: "${spec}" -> ${target}: the user door reaches the engine over HTTP, not by import`); continue; }
      out.push(`${relPath}: "${spec}" -> ${target} is not part of the engine's exported surface (scripts/api-surface.mjs)`);
      continue;
    }
    const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    if (area.bare.includes(pkg)) continue;
    if (relPath.startsWith('client/demo/') && (pkg === 'react' || pkg === 'react-dom')) continue;
    // The build configs (client/app/ and client/demo/vite.config.mjs) may use Vite.
    if (/^client\/(app|demo)\/vite\.config\.m?js$/.test(relPath) && (pkg === 'vite' || pkg === '@vitejs/plugin-react')) continue;
    out.push(`${relPath}: bare import "${spec}" is not allowed from ${areaName}/`);
  }
  return out;
}

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (CODE.test(name)) out.push(p);
  }
  return out;
}

export function checkClientRepository(root = ROOT) {
  const files = [...walk(join(root, 'client'), []), ...walk(join(root, 'app', 'src', 'client'), [])];
  const violations = [];
  for (const f of files) {
    const rel = relative(root, f).split(sep).join('/');
    violations.push(...checkClientFile(rel, readFileSync(f, 'utf8')));
  }
  return { files: files.length, violations };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { files, violations } = checkClientRepository();
  if (violations.length) {
    console.error(`client boundaries: ${violations.length} violation(s) in ${files} file(s):`);
    for (const v of violations) console.error(`  ${v}`);
    process.exit(1);
  }
  console.log(`client boundaries: OK (${files} file(s) in client/ and app/src/client/)`);
}
