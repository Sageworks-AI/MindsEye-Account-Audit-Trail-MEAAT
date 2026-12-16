#!/usr/bin/env node
// Regenerates docs/client/HTTP.md from real runs: boots the server on a
// free port against a fresh data folder, posts a few entries, calls every
// route and writes each request with its (shortened) response.
//   node scripts/client/gen-http-doc.mjs [--out docs/client/HTTP.md]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server/index.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

function shorten(v, depth = 0) {
  if (typeof v === 'string') return v.length > 90 ? `${v.slice(0, 87)}...` : v;
  if (Array.isArray(v)) {
    if (depth > 4) return [`... ${v.length} items`];
    const head = v.slice(0, 2).map((x) => shorten(x, depth + 1));
    return v.length > 2 ? [...head, `... ${v.length - 2} more`] : head;
  }
  if (v && typeof v === 'object') {
    if (depth > 4) return '{...}';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shorten(x, depth + 1)]));
  }
  return v;
}

export async function generate() {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-httpdoc-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const sections = [];
  async function run(title, what, method, path, body, { show = true } = {}) {
    const res = await fetch(base + path, body === undefined ? { method } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.text();
    if (!show) return data;
    const req = `${method} ${path}${body === undefined ? '' : `\ncontent-type: application/json\n\n${JSON.stringify(body, null, 2)}`}`;
    const out = typeof data === 'string' ? data.replace(/^﻿/, '').split('\r\n').slice(0, 4).join('\n') : JSON.stringify(shorten(data), null, 2);
    sections.push(`### ${title}\n\n${what}\n\n\`\`\`http\n${req}\n\`\`\`\n\nResponse \`${res.status}\` (${type.split(';')[0]}):\n\n\`\`\`${typeof data === 'string' ? 'text' : 'json'}\n${out}\n\`\`\`\n`);
    return data;
  }
  try {
    const csv = readFileSync(join(ROOT, 'test', 'client', 'fixtures', 'bank-clean.csv'), 'utf8');
    await run('GET /api/health', 'Liveness and a snapshot of the data layers.', 'GET', '/api/health');
    await run('GET /api/accounts', 'The chart of accounts (fixed in v1).', 'GET', '/api/accounts');
    await run('POST /api/entries', 'Post a balanced entry. Amounts are integer minor units.', 'POST', '/api/entries',
      { date: '2026-04-01', memo: 'Owner capital', lines: [{ account: '1000', debit: 500000 }, { account: '3000', credit: 500000 }] });
    await run('POST /api/entries (rejected)', 'The engine rejects an unbalanced entry.', 'POST', '/api/entries',
      { date: '2026-04-01', memo: 'Unbalanced', lines: [{ account: '1000', debit: 100 }, { account: '3000', credit: 90 }] });
    await run('POST /api/import/csv (preview)', 'Parse a bank statement; posts nothing.', 'POST', '/api/import/csv', { csv, mode: 'preview', counterAccount: '4000' });
    await run('POST /api/import/csv (commit)', 'Post the statement through the engine.', 'POST', '/api/import/csv', { csv, mode: 'commit', counterAccount: '4000' });
    await run('POST /api/entries/:seq/reverse', 'Reverse a mistake (never edited).', 'POST', '/api/entries/4/reverse', { date: '2026-04-06', memo: 'Wrong account' });
    await run('GET /api/head', 'The journal head.', 'GET', '/api/head');
    await run('GET /api/cards', 'Build one or more cards for a period; each carries its checks.', 'GET', '/api/cards?types=trial_balance&from=2026-04-01&to=2026-04-30');
    await run('GET /api/trace', 'Follow an amount: both sides of each entry, reversals and shared refs, with the trail checks.', 'GET', '/api/trace?seq=4');
    await run('PUT /api/trails', 'Save a trail (a view, never a journal write).', 'PUT', '/api/trails',
      { id: 'owner-capital', name: 'Owner capital', nodes: [{ id: 'n_1_0', seq: 1, lineIndex: 0, account: '1000', side: 'debit', amount: 500000, date: '2026-04-01' }], links: [] });
    await run('GET /api/trails', 'List saved trails.', 'GET', '/api/trails');
    await run('GET /api/trails/:id', 'Read a saved trail.', 'GET', '/api/trails/owner-capital');
    await run('POST /api/verify', 'Recompute the whole hash chain.', 'POST', '/api/verify', {});
    await run('GET /api/export?format=json', 'Entries exactly as the ledger holds them.', 'GET', '/api/export?format=json&from=2026-04-01&to=2026-04-03');
    await run('GET /api/export?format=csv', 'One row per line, for Excel (first rows shown).', 'GET', '/api/export?format=csv');
    await run('GET /api/export?format=bundle', 'Both files plus a manifest with sha256 hashes and the head; verify offline with `npm run client:verify-export`.', 'GET', '/api/export?format=bundle');
    const cmd = await run('POST /api/command', 'Interpret command-box text into a validated request (never posts).', 'POST', '/api/command', { text: 'open balance sheet and cash flow for 2026-04-01 to 2026-04-30' });
    await run('POST /api/plan', 'Layout plan for a request (as returned by /api/command) and a viewport in pixels.', 'POST', '/api/plan',
      { request: cmd.request, viewport: { w: 1280, h: 720 } });
    await run('GET /api/strip', 'Moving numbers for the sequence strip.', 'GET', '/api/strip?mode=read&types=cash_flow&from=2026-04-01&to=2026-04-30');
    await run('GET /api/events', 'Tail the event log.', 'GET', '/api/events?limit=2');
    await run('GET /api/events/stats', 'Counts per lane.', 'GET', '/api/events/stats?bucket=hour&minutes=60');
  } finally {
    await close();
    rmSync(dataDir, { recursive: true, force: true });
  }
  return `# MEAAT HTTP API\n\nEvery route, with a request and the response from a real run (long arrays and strings are shortened with \`...\`).\nGenerated by \`node scripts/client/gen-http-doc.mjs\`. Amounts are integer minor units (thebe). Errors are \`{ "error": message, "code": CODE }\`.\n\n\`GET /api/stream\` is a Server-Sent Events stream of the same events as \`/api/events\` and is not shown.\n\n${sections.join('\n')}`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const i = process.argv.indexOf('--out');
  const out = i > 0 ? process.argv[i + 1] : join(ROOT, 'docs', 'client', 'HTTP.md');
  writeFileSync(out, await generate());
  console.log(`http doc: wrote ${out}`);
}
