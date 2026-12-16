#!/usr/bin/env node
// Static offline check for the desktop app sources. Fails (exit 1) if any
// source file under desktop/ names an http:// or https:// URL other than
// 127.0.0.1 or localhost, or loads a remote font, stylesheet or script.
// Skips node_modules, dist, build and the binary assets. Node built-ins
// only, so it runs anywhere the repo's tests run.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = join(HERE, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git']);
// The lock file lists where npm downloads the build tools from; it is a
// build-time input, never loaded by the app.
const SKIP_FILES = new Set(['package-lock.json']);
const TEXT_EXT = /\.(mjs|cjs|js|html|css|json|ps1)$/i;
// The checker's own patterns and README prose are not code the app runs.
const SELF = relative(DESKTOP, fileURLToPath(import.meta.url));

const URL_RE = /\b(?:https?|wss?):\/\/([^\s'"`)<>/:]+)/gi;
const REMOTE_TAG_RE = /<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//gi;
const CSS_IMPORT_RE = /@import\s+(?:url\()?\s*["']?\s*(?:https?:)?\/\//gi;
const CSS_URL_RE = /url\(\s*["']?\s*(?:https?:)?\/\//gi;
const LOCAL = new Set(['127.0.0.1', 'localhost']);

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out); }
    else if (TEXT_EXT.test(name) && !SKIP_FILES.has(name)) out.push(p);
  }
  return out;
}

export function scanText(text) {
  const problems = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const m of line.matchAll(URL_RE)) {
      if (!LOCAL.has(m[1].toLowerCase())) problems.push({ line: i + 1, what: `remote URL ${m[0]}` });
    }
    for (const re of [REMOTE_TAG_RE, CSS_IMPORT_RE, CSS_URL_RE]) {
      re.lastIndex = 0;
      if (re.test(line)) problems.push({ line: i + 1, what: 'remote font, stylesheet or script' });
    }
  });
  return problems;
}

export function checkOffline(root = DESKTOP) {
  const found = [];
  for (const file of walk(root, [])) {
    const rel = relative(root, file);
    if (rel === SELF) continue;
    for (const p of scanText(readFileSync(file, 'utf8'))) found.push(`${rel.replace(/\\/g, '/')}:${p.line}: ${p.what}`);
  }
  return found;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const found = checkOffline();
  if (found.length) {
    console.error(`check-offline: ${found.length} problem(s):`);
    for (const f of found) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log('check-offline: OK (no remote URLs, fonts or scripts in desktop/)');
}
