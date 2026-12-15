#!/usr/bin/env node
// MEAAT engine: one entry point that checks, seeds and boots the whole system.
//
//   node scripts/engine.mjs check   integrity board: every check, one table
//   node scripts/engine.mjs seed    post the demo ledger to a running server
//   node scripts/engine.mjs up      check, build the client, start the server,
//                                   seed an empty journal, then keep running
//
// `check` never stops at the first failure: it runs every check and prints
// one board, so a single run shows the whole state of the system. Required
// checks decide the exit code; optional ones (the C++ twins, which need
// cmake) are reported but never fail the run. In GitHub Actions the board
// is also written to the job summary.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4000);
const BASE = `http://127.0.0.1:${PORT}`;
const node = process.execPath;

function has(cmd) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  return spawnSync(probe, [cmd], { stdio: 'ignore' }).status === 0;
}

const python = ['python3', 'python'].find(has);

// [name, command, args, required]
const CHECKS = [
  ['Layer boundaries', node, ['scripts/check-boundaries.mjs'], true],
  ['Space twin', node, ['scripts/verify-space.mjs'], true],
  ['Attention twin', node, ['scripts/verify-attention.mjs'], true],
  ['Node test suites', node, ['scripts/run-tests.mjs', '--test-reporter=tap'], true],
  ['Conductor (Python)', node, ['scripts/test-conductor.mjs'], true, () => !!python || 'python not found'],
  ['Client build', node, ['node_modules/vite/bin/vite.js', 'build', '--config', 'app/vite.config.js'], true,
    () => existsSync(join(ROOT, 'node_modules/vite')) || 'run npm install first'],
  ['Demo cards', node, ['demo/demo.ledger.mjs'], true],
  ['Taxi simulation (BWP)', node, ['sim/taxi/run.mjs', 'verify'], true],
  ['C++ space twin', node, ['scripts/test-cpp.mjs'], false, () => has('cmake') || 'cmake not installed'],
  ['C++ attention twin', node, ['scripts/test-cpp-attention.mjs'], false, () => has('cmake') || 'cmake not installed'],
];

function lastLines(text, n = 3) {
  return text.trim().split('\n').filter(Boolean).slice(-n).join(' | ').slice(0, 220);
}

function runCheck([name, cmd, args, required, gate]) {
  const ready = gate ? gate() : true;
  if (ready !== true) return { name, required, status: 'skipped', note: ready, ms: 0 };
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const ms = Date.now() - t0;
  if (r.status === 0) return { name, required, status: 'pass', note: lastLines(r.stdout || '', 1), ms };
  const fails = (out.match(/^# fail (\d+)/m) || [])[1];
  const note = fails ? `${fails} failing tests` : lastLines(out);
  return { name, required, status: 'fail', note, ms };
}

function board(results) {
  const icon = { pass: 'PASS', fail: 'FAIL', skipped: 'SKIP' };
  const rows = results.map((r) =>
    `| ${r.name} | ${icon[r.status]}${r.required ? '' : ' (optional)'} | ${(r.ms / 1000).toFixed(1)}s | ${String(r.note || '').replace(/\|/g, '/')} |`);
  return ['| Check | Result | Time | Detail |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

function check() {
  console.log('MEAAT engine: running every check\n');
  const results = [];
  for (const c of CHECKS) {
    process.stdout.write(`  ${c[0]} ... `);
    const r = runCheck(c);
    console.log(r.status === 'pass' ? 'pass' : `${r.status}${r.note ? `: ${r.note}` : ''}`);
    results.push(r);
  }
  const table = board(results);
  console.log(`\n${table}\n`);
  const failedRequired = results.filter((r) => r.required && r.status === 'fail');
  const summary = failedRequired.length
    ? `**${failedRequired.length} required check(s) failing:** ${failedRequired.map((r) => r.name).join(', ')}`
    : '**All required checks pass.**';
  console.log(summary.replace(/\*\*/g, ''));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## MEAAT engine\n\n${table}\n\n${summary}\n`);
  }
  return failedRequired.length ? 1 : 0;
}

// The demo ledger, posted through the public API so seeding exercises the
// same path a person's entries take. Matches demo/demo.ledger.mjs.
const DEMO_ENTRIES = [
  { date: '2026-01-05', memo: 'Owner capital', lines: [{ account: '1000', debit: 100000 }, { account: '3000', credit: 100000 }] },
  { date: '2026-01-10', memo: 'Equipment bought for cash', lines: [{ account: '1500', debit: 30000 }, { account: '1000', credit: 30000 }] },
  { date: '2026-02-15', memo: 'Credit sale INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1100', debit: 8000 }, { account: '4000', credit: 8000 }] },
  { date: '2026-03-01', memo: 'Cash collection INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1000', debit: 8000 }, { account: '1100', credit: 8000 }] },
  { date: '2026-03-10', memo: 'Rent paid', lines: [{ account: '5000', debit: 2000 }, { account: '1000', credit: 2000 }] },
  { date: '2026-03-20', memo: 'Loan drawdown', lines: [{ account: '1000', debit: 50000 }, { account: '2100', credit: 50000 }] },
];

async function api(path, body) {
  const res = await fetch(BASE + path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${json.code || ''} ${json.message || ''}`.trim());
  return json;
}

async function waitForServer(ms = 15000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { return await api('/api/health'); } catch { await new Promise((r) => setTimeout(r, 300)); }
  }
  throw new Error(`server did not answer on ${BASE} within ${ms / 1000}s`);
}

async function seed() {
  const health = await waitForServer();
  if (health.head && health.head.seq > 0) {
    console.log(`seed: journal already has ${health.head.seq} entries, leaving it as it is`);
    return 0;
  }
  let loanSeq = null;
  for (const e of DEMO_ENTRIES) {
    const r = await api('/api/entries', e);
    const seq = r.seq ?? r.entry?.seq ?? r.head?.seq;
    if (e.memo === 'Loan drawdown') loanSeq = seq;
  }
  if (loanSeq) await api(`/api/entries/${loanSeq}/reverse`, { date: '2026-03-21', memo: 'Loan drawn in error' });
  const after = await api('/api/health');
  console.log(`seed: posted the demo ledger, head is now ${after.head.seq}`);
  return 0;
}

async function up() {
  const code = check();
  if (code !== 0) console.log('\nengine: some required checks fail; booting anyway so you can look around.\n');
  const server = spawn(node, ['server/index.mjs', '--production'], { cwd: ROOT, stdio: 'inherit', env: process.env });
  const stop = () => { server.kill('SIGTERM'); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    await seed();
    console.log(`\nengine: MEAAT is up at ${BASE} (in Codespaces, open the forwarded port ${PORT}). Ctrl+C stops it.`);
  } catch (e) {
    console.error(`engine: ${e.message}`);
  }
  await new Promise((resolve) => server.on('exit', resolve));
  return 0;
}

const cmd = process.argv[2] || 'check';
const run = { check: async () => check(), seed, up }[cmd];
if (!run) {
  console.error(`usage: node scripts/engine.mjs [check|seed|up]`);
  process.exit(2);
}
run().then((code) => process.exit(code ?? 0), (e) => { console.error(e.message); process.exit(1); });
