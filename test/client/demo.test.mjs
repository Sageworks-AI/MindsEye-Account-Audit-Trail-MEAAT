// PR-6: the in-browser demo. The browser build swaps node:crypto for
// client/demo/shims/crypto.mjs, so the first tests prove that stand-in gives
// byte-identical sha256; the rest drive the demo's /api host the way the
// page does, through import, papers, trace and export/verify.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash as nodeHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash as shimHash } from '../../client/demo/shims/crypto.mjs';
import { createDemoApi, DEMO_CHART } from '../../client/demo/browserApi.mjs';
import { SEED, BUSINESS } from '../../client/demo/seed.mjs';
import { verifyExport } from '../../client/export/verify.mjs';
import { DEMO_ACCOUNTS } from '../../server/config.mjs';
import { canonicalize } from '../../core/canonical.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const CSV = readFileSync(join(ROOT, 'client', 'demo', BUSINESS.csvName), 'utf8');
const { from, to } = BUSINESS.period;

test('sha256 stand-in matches node:crypto', () => {
  const samples = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'b'.repeat(64), 'c'.repeat(1000),
    'Mma Kago — pula P1 245,50 ✓ 🦁', canonicalize(SEED[3])];
  for (const s of samples) {
    assert.equal(shimHash('sha256').update(s, 'utf8').digest('hex'), nodeHash('sha256').update(s, 'utf8').digest('hex'), JSON.stringify(s).slice(0, 40));
  }
  const parts = shimHash('sha256').update('hello ').update('world').digest('hex');
  assert.equal(parts, nodeHash('sha256').update('hello world').digest('hex'));
  assert.throws(() => shimHash('md5'), /only sha256/);
});

test('the demo chart is the server default chart', () => {
  assert.deepEqual(DEMO_CHART, DEMO_ACCOUNTS);
});

test('seed amounts are integer thebe and the seeded books balance', () => {
  for (const e of SEED) for (const l of e.lines) assert.ok(Number.isInteger(l.debit ?? l.credit));
  const api = createDemoApi({ seed: SEED });
  assert.equal(api.ledger.head().seq, SEED.length);
  const r = api.handle('GET', `/api/cards?types=trial_balance&from=${from}&to=${to}`);
  assert.equal(r.status, 200);
  assert.ok(r.body.cards[0].card.ok);
});

test('demo flow: import, papers, trace, export, verify', () => {
  const api = createDemoApi({ seed: SEED });
  const body = { csv: CSV, counterAccount: BUSINESS.counterAccount };

  const preview = api.handle('POST', '/api/import/csv', { ...body, mode: 'preview' });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.drafts.length, 7);
  assert.deepEqual(preview.body.problems, []);
  assert.equal(api.ledger.head().seq, SEED.length, 'preview posts nothing');

  const commit = api.handle('POST', '/api/import/csv', { ...body, mode: 'commit' });
  assert.equal(commit.status, 201);
  assert.equal(commit.body.posted.length, 7);
  assert.equal(api.handle('POST', '/api/import/csv', { ...body, mode: 'commit' }).status, 409);

  const papers = api.handle('GET', `/api/cards?types=trial_balance,balance_sheet,income_statement,cash_flow&from=${from}&to=${to}`);
  assert.equal(papers.status, 200);
  for (const c of papers.body.cards) assert.ok(c.card.ok, `${c.type} checks pass`);

  const tr = api.handle('GET', '/api/trace?seq=4');
  assert.equal(tr.status, 200);
  assert.equal(tr.body.traces.length, 1);
  assert.deepEqual(tr.body.traces[0].entries, [4, 5], 'invoice and payment linked by refs.invoice');
  assert.equal(tr.body.traces[0].status, 'balanced');
  assert.ok(tr.body.traces[0].checks.every((c) => c.pass));

  const ex = api.handle('GET', '/api/export?format=bundle');
  assert.equal(ex.status, 200);
  const ok = verifyExport(ex.body);
  assert.ok(ok.ok, ok.problems.join('; '));

  const forged = JSON.parse(JSON.stringify(ex.body));
  const doc = JSON.parse(forged.files['ledger.json']);
  doc.entries.at(-1).lines[0].debit += 100;
  forged.files['ledger.json'] = JSON.stringify(doc, null, 2);
  assert.equal(verifyExport(forged).ok, false);
});

test('demo host errors look like the server', () => {
  const api = createDemoApi({ seed: SEED });
  const bad = api.handle('POST', '/api/entries', { date: '2026-04-30', memo: 'zero', lines: [{ account: '1000', debit: 0 }, { account: '4000', credit: 0 }] });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, 'BAD_ENTRY');
  assert.equal(api.handle('GET', '/api/cards?types=nope').body.code, 'BAD_QUERY');
  assert.equal(api.handle('GET', '/api/trails').status, 404);
  assert.equal(api.handle('GET', '/api/import/csv').status, 405);
  const rev = api.handle('POST', '/api/entries/3/reverse', { date: '2026-04-30', memo: 'rent was charged twice' });
  assert.equal(rev.status, 201);
  assert.equal(rev.body.entry.reverses, 3);
});

test('makeFetch answers /api from the page and passes other URLs on', async () => {
  const api = createDemoApi({ seed: SEED });
  let passed = null;
  const f = api.makeFetch(async (u) => { passed = u; return new Response('page'); });
  const head = await (await f('/api/head')).json();
  assert.equal(head.seq, SEED.length);
  const posted = await f('/api/entries', { method: 'POST', body: JSON.stringify(SEED[2]) });
  assert.equal(posted.status, 201);
  const csv = await f('/api/export?format=csv');
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.equal(await (await f('./demo.css')).text(), 'page');
  assert.equal(passed, './demo.css');
});

test('landing page has the pitch, the demo, the SDK link, the clip and what comes next', () => {
  const html = readFileSync(join(ROOT, 'client', 'site', 'index.html'), 'utf8');
  assert.match(html, /<h1>[^<]{40,}<\/h1>/);
  assert.match(html, /href="\.\/demo\/"[^>]*>Try the demo/);
  assert.match(html, /docs\/client\/SDK\.md/);
  for (const f of ['trace.webm', 'trace.png']) {
    assert.ok(html.includes(f));
    assert.ok(existsSync(join(ROOT, 'client', 'site', f)), f);
  }
  for (const item of ['VAT', 'Bank feeds', 'Users and permissions', 'Invoices', 'Payroll']) assert.ok(html.includes(item), item);
});
