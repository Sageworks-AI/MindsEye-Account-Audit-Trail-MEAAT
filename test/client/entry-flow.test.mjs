import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../../server/index.mjs';
import { DEMO_ACCOUNTS } from '../../server/config.mjs';
import { TRANSACTION_TYPES, availableTypes, draftFor } from '../../app/src/client/transactionTypes.js';
import { toMinor, formatMinor } from '../../app/src/client/money.js';

test('entry flow: money text to integer thebe, never floats', () => {
  assert.equal(toMinor('250'), 25000);
  assert.equal(toMinor('1,250.50'), 125050);
  assert.equal(toMinor('P 0.5'), 50);
  for (const bad of ['', '-5', '1.234', '12,34', 'abc', '1e3']) assert.equal(toMinor(bad), null, bad);
  assert.equal(formatMinor(125050), 'P1,250.50');
});

test('entry flow: every transaction type uses real chart accounts, one debit and one credit', () => {
  const codes = new Set(DEMO_ACCOUNTS.map((a) => a.code));
  for (const t of TRANSACTION_TYPES) {
    assert.ok(codes.has(t.debit) && codes.has(t.credit), t.id);
    assert.notEqual(t.debit, t.credit);
  }
  assert.equal(availableTypes(DEMO_ACCOUNTS).length, TRANSACTION_TYPES.length);
  assert.deepEqual(availableTypes([{ code: '1000' }, { code: '4000' }]).map((t) => t.id), ['cash-sale']);
  assert.throws(() => draftFor(TRANSACTION_TYPES[0], { date: '2026-04-02', amountMinor: 0 }));
});

test('entry flow: a sale in three steps posts balanced and shows on the receipt and trial balance', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-flow-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => (await fetch(base + p)).json();
  try {
    for (const t of TRANSACTION_TYPES) {
      const draft = draftFor(t, { date: '2026-04-02', amountMinor: toMinor('250.00'), memo: '' });
      const res = await fetch(`${base}/api/entries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft) });
      assert.equal(res.status, 201, t.id);
      const { entry } = await res.json();
      const receipt = await get(`/api/cards?types=receipt&entryId=${entry.seq}`);
      assert.ok(receipt.cards[0].card.checks.every((c) => c.pass), `${t.id} receipt`);
    }
    const tb = await get('/api/cards?types=trial_balance&from=2026-04-01&to=2026-04-30');
    assert.ok(tb.cards[0].card.checks.every((c) => c.pass));
  } finally {
    await close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
