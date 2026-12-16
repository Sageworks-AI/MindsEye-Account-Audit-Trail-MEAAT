#!/usr/bin/env node
// npm run client:check: every client job locally, in the order client.yml
// runs them, then one board. Never calls scripts/engine.mjs (the engine
// check is the engine's own workflow; this is the client's).
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const JOBS = [
  ['Guard (no protected path changed)', process.execPath, ['scripts/client/guard.mjs', ...process.argv.slice(2)]],
  ['Client boundaries', process.execPath, ['scripts/client/check-client-boundaries.mjs']],
  ['Client tests', process.execPath, ['scripts/client/run-tests.mjs']],
  ['App build', npm, ['run', 'build']],
  ['Client pages build', npm, ['run', 'client:build']],
  ['Demo + landing build', npm, ['run', 'client:demo-build']],
];

const rows = [];
for (const [name, cmd, args] of JOBS) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n');
  const ok = r.status === 0;
  rows.push({ name, ok, secs: ((Date.now() - t) / 1000).toFixed(1), last: out.filter(Boolean).slice(-1)[0] || '' });
  if (!ok) console.log(out.slice(-30).join('\n'));
}
const table = ['| Job | Result | Time | Last line |', '|---|---|---:|---|',
  ...rows.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.secs}s | ${r.last.replace(/\|/g, '\\|').slice(0, 120)} |`)].join('\n');
console.log(`\nMEAAT client check\n\n${table}\n`);
const failed = rows.filter((r) => !r.ok).length;
console.log(failed ? `${failed} client job(s) failed.` : 'All client jobs pass.');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## MEAAT client check\n\n${table}\n`);
process.exit(failed ? 1 : 0);
