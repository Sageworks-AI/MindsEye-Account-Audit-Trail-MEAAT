import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server/index.mjs';
import { verifyExport } from '../../client/export/verify.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const clean = readFileSync(join(ROOT, 'test', 'client', 'fixtures', 'bank-clean.csv'), 'utf8');

async function withBooks(fn) {
  const dataDir = mkdtempSync(join(tmpdir(), 'meaat-export-'));
  const { server, close } = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  await post('/api/import/csv', { csv: clean, mode: 'commit', counterAccount: '4000' });
  await post('/api/entries/3/reverse', { date: '2026-04-06', memo: 'Stock purchase booked to the wrong account' });
  try { await fn(base, dataDir); } finally { await close(); rmSync(dataDir, { recursive: true, force: true }); }
}

test('export: bundle round trip verifies offline, including the CLI', async () => {
  await withBooks(async (base, dir) => {
    const res = await fetch(`${base}/api/export?format=bundle`);
    assert.equal(res.status, 200);
    const doc = await res.json();
    assert.equal(doc.manifest.head.seq, 7);
    assert.ok(doc.manifest.exportedAt && doc.manifest.engineVersion);
    const r = verifyExport(doc);
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true);
    const f = join(dir, 'export.json');
    writeFileSync(f, JSON.stringify(doc));
    const cli = spawnSync(process.execPath, [join(ROOT, 'client', 'export', 'verify.mjs'), f], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stdout + cli.stderr);
    assert.match(cli.stdout, /VERIFIED/);
  });
});

test('export: tampering with one amount is caught', async () => {
  await withBooks(async (base) => {
    const doc = await (await fetch(`${base}/api/export?format=bundle`)).json();
    // Change the amount inside ledger.json and fix up its manifest hash so
    // only the chain can catch it.
    const ledger = JSON.parse(doc.files['ledger.json']);
    ledger.entries[1].lines[0].debit += 100;
    ledger.entries[1].lines[1].credit += 100;
    const forged = structuredClone(doc);
    forged.files['ledger.json'] = `${JSON.stringify(ledger, null, 2)}\n`;
    const r1 = verifyExport(forged);
    assert.equal(r1.ok, false);
    assert.ok(r1.problems.some((p) => /sha256/.test(p)));
    assert.ok(r1.problems.some((p) => /seq 2: id does not match/.test(p)));
    // Changing only the CSV breaks its file hash.
    const csvForged = structuredClone(doc);
    csvForged.files['ledger.csv'] = csvForged.files['ledger.csv'].replace('1250.50', '1350.50');
    const r2 = verifyExport(csvForged);
    assert.equal(r2.ok, false);
    assert.ok(r2.problems.some((p) => /ledger\.csv: sha256/.test(p)));
  });
});

test('export: JSON holds ledger entries as-is; CSV opens one row per line; period filters', async () => {
  await withBooks(async (base) => {
    const j = await (await fetch(`${base}/api/export?format=json`)).json();
    assert.equal(j.entries.length, 7);
    for (const k of ['seq', 'id', 'prevHash', 'date', 'memo', 'lines']) assert.ok(k in j.entries[0], k);
    assert.equal(j.entries[6].reverses, 3);
    assert.deepEqual(j.entries[0].refs.csvRow, 2);
    assert.equal(j.currency.code, 'BWP');
    assert.ok(j.accounts.length > 0);
    assert.equal(verifyExport(j).ok, true);

    const res = await fetch(`${base}/api/export?format=csv`);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    const text = await res.text();
    const lines = text.replace(/^﻿/, '').trim().split('\r\n');
    assert.equal(lines[0], 'seq,date,memo,account_code,account_label,debit,credit,entry_id');
    assert.equal(lines.length, 1 + 14);
    assert.ok(lines.some((l) => l.includes('"Airtime and data, Mascom"')));
    assert.ok(lines.some((l) => l.includes(',1250.50,')));

    const p = await (await fetch(`${base}/api/export?format=json&from=2026-04-09&to=2026-04-15`)).json();
    assert.deepEqual(p.entries.map((e) => e.seq), [4, 5]);
    assert.equal(verifyExport(p).ok, true);
    assert.equal((await fetch(`${base}/api/export?format=xml`)).status, 400);
    assert.equal((await fetch(`${base}/api/export?from=2026-02-30`)).status, 400);
  });
});
