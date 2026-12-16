import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

// Async: the server under test runs in this process, so a blocking spawn
// would stop it from answering.
function run(cmd, args, opts) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, opts);
    let stdout = ''; let stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server/index.mjs';
import { meaat, MeaatError } from '../../client/sdk/index.mjs';
import { verifyExport } from '../../client/export/verify.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

async function boot() {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-sdk-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { baseUrl, dataDir, stop: async () => { await close(); rmSync(dataDir, { recursive: true, force: true }); } };
}

test('sdk: end to end against a real server', async () => {
  const s = await boot();
  try {
    const m = meaat({ baseUrl: s.baseUrl });
    assert.equal((await m.health()).ok, true);
    assert.ok((await m.accounts.list()).accounts.some((a) => a.code === '1000'));

    const { entry } = await m.entries.post({ date: '2026-04-01', memo: 'Owner capital', lines: [{ account: '1000', debit: 500000 }, { account: '3000', credit: 500000 }] });
    assert.equal(entry.seq, 1);
    await assert.rejects(() => m.entries.post({ date: '2026-04-01', memo: 'x', lines: [{ account: '1000', debit: 100 }, { account: '3000', credit: 90 }] }),
      (e) => e instanceof MeaatError && e.status === 400 && e.code === 'BAD_ENTRY' && /unbalanced/.test(e.message));

    const csv = readFileSync(join(ROOT, 'test', 'client', 'fixtures', 'bank-clean.csv'), 'utf8');
    assert.equal((await m.import.preview({ csv, counterAccount: '4000' })).drafts.length, 6);
    assert.equal((await m.import.csv({ csv, counterAccount: '4000' })).posted.length, 6);
    await m.entries.reverse(4, { date: '2026-04-06', memo: 'Wrong account' });
    assert.equal((await m.head()).seq, 8);

    const { cards } = await m.cards.get(['trial_balance', 'balance_sheet'], { from: '2026-04-01', to: '2026-04-30' });
    assert.equal(cards.length, 2);
    for (const c of cards) assert.ok(c.card.checks.every((k) => k.pass), c.type);

    const t = await m.trails.trace({ seq: 4 });
    assert.equal(t.traces[0].status, 'balanced');
    assert.deepEqual(t.traces[0].entries.sort(), [4, 8]);
    assert.ok(t.traces[0].links.some((l) => l.basis === 'reversal'));
    const byAmount = await m.trails.trace({ amount: '1,250.50', from: '2026-04-01', to: '2026-04-30' });
    assert.equal(byAmount.found, 1);

    assert.equal((await m.verify()).ok, true);
    const bundle = await m.export();
    assert.equal(verifyExport(bundle).ok, true);
    assert.match(await m.export({ format: 'csv' }), /^﻿?seq,date,memo/);
    assert.ok(Array.isArray((await m.events.list({ limit: 5 })).events));
    assert.equal((await m.command('receipt 1')).ok, true);
  } finally {
    await s.stop();
  }
});

test('sdk: the SDK.md quickstart runs copied verbatim', async () => {
  const md = readFileSync(join(ROOT, 'docs', 'client', 'SDK.md'), 'utf8');
  const code = /```js\n([\s\S]*?)```/.exec(md)[1];
  const expected = /```text\n([\s\S]*?)```/.exec(md)[1].trim().split('\n');
  const s = await boot();
  const script = join(ROOT, `quickstart.test-${process.pid}.mjs`);
  const cwd = mkdtempSync(join(tmpdir(), 'meaat-qs-'));
  try {
    writeFileSync(script, code);
    const r = await run(process.execPath, [script], { cwd, env: { ...process.env, MEAAT_URL: s.baseUrl } });
    assert.equal(r.status, 0, r.stderr);
    const got = r.stdout.trim().split('\n');
    assert.equal(got.length, expected.length);
    got.forEach((line, i) => assert.equal(line.replace(/id [0-9a-f]{12}/, 'id ID'), expected[i].replace(/id [0-9a-f]{12}/, 'id ID')));
    assert.ok(existsSync(join(cwd, 'my-books.json')));
  } finally {
    rmSync(script, { force: true });
    rmSync(cwd, { recursive: true, force: true });
    await s.stop();
  }
});

test('trace: a traced entry always shows both sides and reconciles', async () => {
  const s = await boot();
  try {
    const m = meaat({ baseUrl: s.baseUrl });
    await m.entries.post({ date: '2026-02-15', memo: 'Credit sale INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1100', debit: 8000 }, { account: '4000', credit: 8000 }] });
    await m.entries.post({ date: '2026-03-01', memo: 'Cash collection INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1000', debit: 8000 }, { account: '1100', credit: 8000 }] });
    await m.entries.post({ date: '2026-03-02', memo: 'Unrelated rent', lines: [{ account: '5000', debit: 2000 }, { account: '1000', credit: 2000 }] });
    const t = (await m.trails.trace({ seq: 1 })).traces[0];
    assert.deepEqual(t.entries, [1, 2]);
    assert.equal(t.nodes.length, 4);
    for (const seq of t.entries) {
      const sides = t.nodes.filter((n) => n.seq === seq).map((n) => n.side).sort();
      assert.deepEqual(sides, ['credit', 'debit']);
    }
    assert.ok(t.links.some((l) => l.basis === 'same_ref'));
    assert.equal(t.status, 'balanced');
    assert.ok(t.checks.some((c) => c.name === 'trail: terminal sum reconciles to target' && c.pass));
    assert.deepEqual([...new Set(t.nodes.map((n) => n.lane))].sort(), ['Assets', 'Income']);
    await assert.rejects(() => m.trails.trace({ seq: 99 }), /no entry/);
  } finally {
    await s.stop();
  }
});
