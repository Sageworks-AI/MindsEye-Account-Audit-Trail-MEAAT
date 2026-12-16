import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server/index.mjs';
import { layoutTrace, bothSidesShown, LANES, TRACE_COLOURS, LINK_STYLES } from '../../app/src/client/traceLayout.js';

const FIX = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures');

async function withImported(fn) {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-trace-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  await post('/api/import/csv', { csv: readFileSync(join(FIX, 'bank-clean.csv'), 'utf8'), mode: 'commit', counterAccount: '4000' });
  try { await fn(base, post); } finally { await close(); rmSync(dataDir, { recursive: true, force: true }); }
}

test('trace view: an imported bank payment shows both sides through the period and reads balanced', async () => {
  await withImported(async (base) => {
    // Row 4 of the fixture: Stock purchase, -820.00 (a payment out of the bank).
    const data = await (await fetch(`${base}/api/trace?amount=820.00&from=2026-04-01&to=2026-04-30`)).json();
    assert.equal(data.traces.length, 1);
    const t = data.traces[0];
    assert.equal(t.status, 'balanced');
    assert.ok(bothSidesShown(t));
    const sides = t.steps.map((s) => `${s.side}:${s.account}`).sort();
    assert.deepEqual(sides, ['credit:1000', 'debit:4000']);
    const L = layoutTrace(t);
    const [a, b] = t.nodes.map((n) => L.pos.get(n.id));
    assert.equal(a.y, b.y, 'debit and credit of one entry sit on the same row');
    assert.notEqual(a.lane, b.lane);
    assert.ok(L.links.some((l) => l.basis === 'same_entry' && l.dash === ''));
  });
});

test('trace view: a reversal is drawn in the same trace, dashed', async () => {
  await withImported(async (base, post) => {
    await post('/api/entries/4/reverse', { date: '2026-04-10', memo: 'Booked to the wrong account' });
    const data = await (await fetch(`${base}/api/trace?seq=4`)).json();
    const t = data.traces[0];
    assert.deepEqual(t.entries.sort(), [4, 7]);
    const L = layoutTrace(t);
    const rev = L.links.filter((l) => l.basis === 'reversal');
    assert.ok(rev.length >= 1);
    for (const l of rev) assert.equal(l.dash, LINK_STYLES.reversal.dash);
    assert.equal(L.rows.length, 2);
    assert.ok(bothSidesShown(t));
    assert.equal(t.status, 'balanced');
  });
});

test('trace view: lanes, colours and labels', () => {
  assert.deepEqual(LANES, ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);
  assert.equal(new Set(TRACE_COLOURS).size, 7);
  assert.ok(Object.values(LINK_STYLES).every((s) => s.label));
  assert.equal(bothSidesShown({ nodes: [{ seq: 1, side: 'debit' }] }), false);
});
