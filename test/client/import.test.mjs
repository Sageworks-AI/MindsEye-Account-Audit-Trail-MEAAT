import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server/index.mjs';
import { parseStatement, parseAmount, parseDate } from '../../client/import/csv.mjs';
import { toDrafts, resolveAccounts } from '../../client/import/toDrafts.mjs';

const FIX = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures');
const clean = readFileSync(join(FIX, 'bank-clean.csv'), 'utf8');
const bad = readFileSync(join(FIX, 'bank-bad.csv'), 'utf8');

async function withServer(fn) {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-import-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, body) => {
    const res = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return { status: res.status, json: await res.json() };
  };
  try { await fn(call); } finally { await close(); rmSync(dataDir, { recursive: true, force: true }); }
}

test('import: amounts and DD/MM/YYYY dates parse strictly', () => {
  assert.equal(parseAmount('1,250.50'), 125050);
  assert.equal(parseAmount('(150.00)'), -15000);
  assert.equal(parseAmount('P 80.00'), 8000);
  assert.equal(parseAmount('80.001'), null);
  assert.equal(parseAmount('12,34.00'), null);
  assert.equal(parseDate('02/04/2026'), '2026-04-02');
  assert.equal(parseDate('31/04/2026'), null);
  assert.equal(parseDate('2026-04-02', 'YYYY-MM-DD'), '2026-04-02');
});

test('import: clean file becomes balanced two-line drafts with source refs', () => {
  const { rows, problems } = parseStatement(clean);
  assert.equal(problems.length, 0);
  const acc = resolveAccounts([{ code: '1000', name: 'Cash', cash: true }, { code: '3000', name: 'Capital' }], { counterAccount: '3000' });
  const drafts = toDrafts(rows, { ...acc, importId: 'x' });
  assert.equal(drafts.length, 6);
  for (const d of drafts) {
    assert.equal(d.lines.length, 2);
    const dr = d.lines.reduce((s, l) => s + (l.debit || 0), 0);
    const cr = d.lines.reduce((s, l) => s + (l.credit || 0), 0);
    assert.equal(dr, cr);
    assert.ok(Number.isInteger(dr));
  }
  assert.deepEqual(drafts[3].refs, { importId: 'x', csvRow: 5 });
  assert.equal(drafts[3].memo, 'Airtime and data, Mascom');
  assert.deepEqual(drafts[2].lines, [{ account: '3000', debit: 82000 }, { account: '1000', credit: 82000 }]);
});

test('import: counter-account must be chosen; no guessing', () => {
  assert.throws(() => resolveAccounts([{ code: '1000', name: 'Cash', cash: true }], {}), /counterAccount/);
  assert.throws(() => resolveAccounts([{ code: '1000', name: 'Cash', cash: true }], { counterAccount: '9999' }), /not in the chart/);
});

test('import API: preview posts nothing; commit posts N entries; trial balance balances', async () => {
  await withServer(async (call) => {
    const pre = await call('/api/import/csv', { csv: clean, mode: 'preview', counterAccount: '3000' });
    assert.equal(pre.status, 200);
    assert.equal(pre.json.drafts.length, 6);
    assert.equal(pre.json.bankAccount, '1000');
    assert.equal((await call('/api/health')).json.head.seq, 0);

    const com = await call('/api/import/csv', { csv: clean, mode: 'commit', counterAccount: '3000' });
    assert.equal(com.status, 201);
    assert.equal(com.json.posted.length, 6);
    assert.deepEqual(com.json.rejected, []);
    assert.equal(com.json.head.seq, 6);

    const again = await call('/api/import/csv', { csv: clean, mode: 'commit', counterAccount: '3000' });
    assert.equal(again.status, 409);

    const tb = await call('/api/cards?types=trial_balance&from=2026-04-01&to=2026-04-30');
    assert.equal(tb.status, 200);
    const card = tb.json.cards[0].card;
    assert.ok(card.checks.length > 0);
    assert.ok(card.checks.every((c) => c.pass), JSON.stringify(card.checks));
    const v = await call('/api/verify', {});
    assert.equal(v.json.ok, true);
  });
});

test('import API: bad file returns a per-row problem list and engine rejections', async () => {
  await withServer(async (call) => {
    const r = await call('/api/import/csv', {
      csv: bad, mode: 'commit', counterAccount: '4000',
      mapping: { date: 'Date', description: 'Description', debit: 'Debit', credit: 'Credit' },
    });
    assert.equal(r.status, 200);
    const byRow = Object.fromEntries(r.json.problems.map((p) => [p.row, p.field]));
    assert.deepEqual(byRow, { 3: 'date', 4: 'amount', 5: 'amount' });
    assert.deepEqual(r.json.rejected.map((x) => x.row), [6]);           // zero value: the engine's rule
    assert.match(r.json.rejected[0].message, /debit or credit|zero|positive|amount/i);
    assert.deepEqual(r.json.posted.map((x) => x.row), [2, 7]);
    assert.equal(r.json.head.seq, 2);
  });
});

test('import API: missing counter-account is a clear 400', async () => {
  await withServer(async (call) => {
    const r = await call('/api/import/csv', { csv: clean, mode: 'preview' });
    assert.equal(r.status, 400);
    assert.match(r.json.message || r.json.error?.message || JSON.stringify(r.json), /counterAccount/);
  });
});
