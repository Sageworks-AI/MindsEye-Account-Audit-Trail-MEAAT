#!/usr/bin/env node
// Client guard: proves a client-layer change never touches the engine.
//
//   node scripts/client/guard.mjs [--base <ref>]      (default origin/main)
//
// Compares the work (commits since the merge base with <ref>, plus any
// uncommitted and untracked files) against the base and fails with a list
// if any changed path is protected or outside the client layer's allowed
// paths. Read-only: it only runs git.
//
// Rules (from the client-layer series):
//   - Protected (never changed): core/ store/ sequencer/ attention/ space/
//     bridge/ resolve/ view/ conductor/ sim/ demo/, existing files under
//     scripts/ and test/, main.yml, deploy.yml, repair-layout.yml.
//   - Allowed: client/, app/src/client/, docs/client/, test/client/,
//     scripts/client/, client.yml, client-deploy.yml, NEW files under
//     server/routes/ (including server/routes/lib/), package-lock.json.
//   - Add-only: server/router.mjs and server/index.mjs (route registration)
//     and README.md (the 'Client layer' section): lines may be added, none
//     removed or changed.
//   - package.json: only new scripts named client:* and new dependencies;
//     every existing field and script stays as it was.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PROTECTED_DIRS = Object.freeze([
  'core/', 'store/', 'sequencer/', 'attention/', 'space/', 'bridge/',
  'resolve/', 'view/', 'conductor/', 'sim/', 'demo/',
]);
export const PROTECTED_FILES = Object.freeze([
  '.github/workflows/main.yml', '.github/workflows/deploy.yml', '.github/workflows/repair-layout.yml',
]);
export const ALLOWED_DIRS = Object.freeze([
  'client/', 'app/src/client/', 'docs/client/', 'test/client/', 'scripts/client/',
]);
export const ALLOWED_FILES = Object.freeze([
  '.github/workflows/client.yml', '.github/workflows/client-deploy.yml', 'package-lock.json',
]);
export const ADD_ONLY_FILES = Object.freeze(['server/router.mjs', 'server/index.mjs', 'README.md']);

const under = (path, dirs) => dirs.some((d) => path.startsWith(d));

// changes: [{ status: 'A'|'M'|'D'|'R'|'C'|'T', path, from? }]
// numstat: { [path]: { added, removed } } for add-only files
// pkg: { before, after } parsed package.json when it changed
export function evaluate(changes, { numstat = {}, pkg = null } = {}) {
  const problems = [];
  const ok = [];
  // A rename touches both paths: it deletes the old one and adds the new.
  const paths = changes.flatMap((c) => (c.status === 'R'
    ? [{ status: 'D', path: c.from }, { status: 'A', path: c.path }]
    : c.status === 'C' ? [{ status: 'A', path: c.path }] : [c]));
  for (const { status, path } of paths) {
    if (under(path, PROTECTED_DIRS) || PROTECTED_FILES.includes(path)) {
      problems.push(`${path}: protected engine path (${status})`);
    } else if (under(path, ALLOWED_DIRS) || ALLOWED_FILES.includes(path)) {
      ok.push(path);
    } else if (path.startsWith('server/routes/')) {
      if (status === 'A') ok.push(path);
      else problems.push(`${path}: existing server route may not be changed (${status}); add a new file instead`);
    } else if (ADD_ONLY_FILES.includes(path)) {
      const n = numstat[path];
      if (status !== 'M') problems.push(`${path}: may only gain lines (got ${status})`);
      else if (!n) problems.push(`${path}: no line counts available to prove it is add-only`);
      else if (n.removed > 0) problems.push(`${path}: ${n.removed} line(s) removed or changed; only added lines are allowed`);
      else ok.push(`${path} (+${n.added} lines, 0 removed)`);
    } else if (path === 'package.json') {
      const why = checkPackageJson(pkg);
      if (why.length) problems.push(...why.map((w) => `package.json: ${w}`));
      else ok.push('package.json (client:* scripts / new dependencies only)');
    } else if (path.startsWith('scripts/') || path.startsWith('test/')) {
      problems.push(`${path}: existing scripts/ and test/ are protected; use scripts/client/ or test/client/ (${status})`);
    } else {
      problems.push(`${path}: outside the client layer's allowed paths (${status})`);
    }
  }
  return { ok, problems };
}

export function checkPackageJson(pkg) {
  if (!pkg || !pkg.before || !pkg.after) return ['could not read both versions'];
  const { before, after } = pkg;
  const out = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    if (k === 'scripts' || k === 'dependencies' || k === 'devDependencies') continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(`field "${k}" changed`);
  }
  const bs = before.scripts || {}; const as = after.scripts || {};
  for (const [name, cmd] of Object.entries(bs)) {
    if (!(name in as)) out.push(`script "${name}" removed`);
    else if (as[name] !== cmd) out.push(`script "${name}" changed`);
  }
  for (const name of Object.keys(as)) {
    if (!(name in bs) && !name.startsWith('client:')) out.push(`new script "${name}" must be named client:*`);
  }
  for (const field of ['dependencies', 'devDependencies']) {
    const b = before[field] || {}; const a = after[field] || {};
    for (const [name, v] of Object.entries(b)) {
      if (!(name in a)) out.push(`${field}.${name} removed`);
      else if (a[name] !== v) out.push(`${field}.${name} changed`);
    }
  }
  return out;
}

// ---- git -----------------------------------------------------------------------

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function collect(base) {
  const mergeBase = git(['merge-base', base, 'HEAD']).trim();
  // Diff the merge base against the working tree: commits plus uncommitted.
  const changes = git(['diff', '--name-status', '-M', mergeBase]).split('\n').filter(Boolean).map((line) => {
    const [st, a, b] = line.split('\t');
    const status = st[0];
    return status === 'R' || status === 'C' ? { status, from: a, path: b } : { status, path: a };
  });
  for (const p of git(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean)) {
    changes.push({ status: 'A', path: p });
  }
  const numstat = {};
  for (const line of git(['diff', '--numstat', mergeBase]).split('\n').filter(Boolean)) {
    const [added, removed, path] = line.split('\t');
    numstat[path] = { added: Number(added), removed: Number(removed) };
  }
  let pkg = null;
  if (changes.some((c) => c.path === 'package.json')) {
    const before = JSON.parse(git(['show', `${mergeBase}:package.json`]));
    const after = JSON.parse(readFileSync('package.json', 'utf8'));
    pkg = { before, after };
  }
  return { mergeBase, changes, numstat, pkg };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const i = process.argv.indexOf('--base');
  const base = i > 0 ? process.argv[i + 1] : (process.env.CLIENT_GUARD_BASE || 'origin/main');
  let result;
  let info;
  try {
    info = collect(base);
    result = evaluate(info.changes, info);
  } catch (e) {
    console.error(`client guard: cannot diff against ${base}: ${e.message.split('\n')[0]}`);
    process.exit(2);
  }
  console.log(`client guard: base ${base} (merge base ${info.mergeBase.slice(0, 12)}), ${info.changes.length} changed path(s)`);
  for (const p of result.ok) console.log(`  ok        ${p}`);
  for (const p of result.problems) console.log(`  PROTECTED ${p}`);
  console.log(`client guard: ${result.problems.length} protected file(s) touched`);
  process.exit(result.problems.length ? 1 : 0);
}
