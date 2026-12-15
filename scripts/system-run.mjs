#!/usr/bin/env node
// System run: boots MEAAT the way a deployment does and proves it works.
// Every step is recorded; any failure exits non-zero, which blocks the
// deploy workflow.
//
//   1. the production client build exists (app/dist)
//   2. the production server starts on a fresh data directory
//   3. the demo ledger is seeded through the public API
//   4. the client is served at / and the API answers: head, accounts,
//      cards (all card checks must pass), and hash-chain verify
//   5. the server is stopped and restarted: the journal survives with the
//      same head hash
//   6. the taxi simulation runs four weeks in perpetual mode, then a second
//      start resumes it for another week
//
// Usage: node scripts/system-run.mjs [--out out/system-run.json] [--port 4100]
// Writes the transcript as JSON (read by scripts/build-site.mjs) and, in
// GitHub Actions, a table to the job summary.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const node = process.execPath;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const OUT = arg('out', join(ROOT, 'out', 'system-run.json'));
const PORT = Number(arg('port', 4100));
const BASE = `http://127.0.0.1:${PORT}`;
const steps = [];

async function step(name, fn) {
  const t0 = Date.now();
  let ok = false;
  let detail = '';
  try {
    detail = String((await fn()) ?? '');
    ok = true;
  } catch (e) {
    detail = e.message;
  }
  const ms = Date.now() - t0;
  steps.push({ name, ok, ms, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${ms} ms)${detail ? `\n      ${detail.split('\n').join('\n      ')}` : ''}`);
  if (!ok) throw new Error(`${name}: ${detail}`);
  return detail;
}

async function http(path, init) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init?.method || 'GET'} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  return { res, text, json: () => JSON.parse(text) };
}

function startServer(dataDir) {
  const child = spawn(node, ['server/index.mjs', '--production', '--port', String(PORT), '--data', dataDir],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  child.log = () => log;
  return child;
}

async function waitHealthy(child, ms = 15000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`server exited early (code ${child.exitCode}): ${child.log().trim()}`);
    try {
      const { json } = await http('/api/health');
      return json();
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`server did not answer within ${ms / 1000}s: ${child.log().trim()}`);
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve(child.exitCode);
    child.once('exit', (code, signal) => resolve(code ?? signal));
    child.kill('SIGTERM');
  });
}

function runNode(args, env = {}) {
  const r = spawnSync(node, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env } });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
  if (r.status !== 0) throw new Error(`node ${args.join(' ')} exited ${r.status}: ${out}`);
  return out;
}

async function main() {
  const work = mkdtempSync(join(tmpdir(), 'meaat-system-'));
  const dataDir = join(work, 'data');
  const taxiDir = join(work, 'taxi');
  let server = null;
  let taxiLog = '';
  let headBefore = null;
  try {
    await step('Production client build present (app/dist)', () => {
      if (!existsSync(join(ROOT, 'app', 'dist', 'index.html'))) {
        throw new Error('app/dist/index.html missing; run npm run build first');
      }
      return 'app/dist/index.html';
    });

    server = startServer(dataDir);
    await step(`Production server starts on ${BASE}`, async () => {
      const h = await waitHealthy(server);
      return `health: ${JSON.stringify(h).slice(0, 160)}`;
    });

    await step('Demo ledger seeded through POST /api/entries', () =>
      runNode(['scripts/engine.mjs', 'seed'], { PORT: String(PORT) }));

    await step('Client served at /', async () => {
      const { text, res } = await http('/');
      if (!text.includes('<div id="root">')) throw new Error('index.html has no root element');
      return `${res.status} ${res.headers.get('content-type')}, ${text.length} bytes`;
    });

    await step('GET /api/head and /api/accounts', async () => {
      const head = (await http('/api/head')).json();
      const accounts = (await http('/api/accounts')).json();
      const n = Array.isArray(accounts) ? accounts.length : (accounts.accounts || []).length;
      headBefore = head.head || head;
      return `head seq ${headBefore.seq} ${String(headBefore.hash).slice(0, 16)}, ${n} accounts`;
    });

    await step('GET /api/cards: balance sheet, income statement, cash flow', async () => {
      const q = 'types=balance_sheet,income_statement,cash_flow&from=2026-01-01&to=2026-03-31&asOf=2026-03-31';
      const body = (await http(`/api/cards?${q}`)).json();
      const lines = body.cards.map(({ type, card }) => `${type} ok=${card.ok} hash=${card.hash}`);
      const bad = body.cards.filter(({ card }) => !card.ok);
      if (bad.length) throw new Error(`failing card checks: ${bad.map((c) => c.type).join(', ')}`);
      return lines.join('\n');
    });

    await step('POST /api/verify: hash chain end to end', async () => {
      const v = (await http('/api/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
      if (!v.ok) throw new Error(`chain broken at ${v.firstBroken}: ${v.reason}`);
      return `ok, head seq ${v.head.seq}`;
    });

    await step('Server stops cleanly (SIGTERM)', async () => `exit ${await stopServer(server)}`);
    server = null;

    server = startServer(dataDir);
    await step('Server restarts on the same journal; head unchanged', async () => {
      await waitHealthy(server);
      const head = (await http('/api/head')).json();
      const after = head.head || head;
      if (after.seq !== headBefore.seq || after.hash !== headBefore.hash) {
        throw new Error(`head changed across restart: ${JSON.stringify(headBefore)} -> ${JSON.stringify(after)}`);
      }
      return `head seq ${after.seq} ${String(after.hash).slice(0, 16)} survived the restart`;
    });
    await stopServer(server);
    server = null;

    await step('Taxi simulation: four weeks in perpetual mode', () => {
      const out = runNode(['sim/taxi/run.mjs', 'run', '--data', taxiDir, '--days', '28', '--tick-ms', '0']);
      if (/CHECK FAILED|BROKEN/.test(out)) throw new Error(out);
      taxiLog += `${out}\n`;
      return out.split('\n').filter((l) => l.includes('week to')).map((l) => l.trim()).join('\n');
    });

    await step('Taxi simulation: a second start resumes the journal', () => {
      const out = runNode(['sim/taxi/run.mjs', 'run', '--data', taxiDir, '--days', '7', '--tick-ms', '0']);
      if (!/next day 2027-02-01/.test(out) || /CHECK FAILED|BROKEN/.test(out)) throw new Error(out);
      taxiLog += out;
      return out.split('\n').filter((l) => l.includes('week to') || l.startsWith('taxi run:')).map((l) => l.trim()).join('\n');
    });
  } catch {
    // The failing step is already recorded; fall through to the report.
  } finally {
    if (server) await stopServer(server);
    rmSync(work, { recursive: true, force: true });
  }

  const ok = steps.every((s) => s.ok);
  const result = {
    ok,
    node: process.version,
    ranAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || null,
    steps,
    taxiLog,
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log(`\nsystem run: ${ok ? 'OK' : 'FAILED'} (${steps.filter((s) => s.ok).length}/${steps.length} steps), transcript ${OUT}`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = steps.map((s) => `| ${s.name} | ${s.ok ? 'PASS' : 'FAIL'} | ${(s.ms / 1000).toFixed(1)}s | ${s.detail.split('\n')[0].replace(/\|/g, '/')} |`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `## MEAAT system run\n\n| Step | Result | Time | Detail |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n\n`);
  }
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(1); });
