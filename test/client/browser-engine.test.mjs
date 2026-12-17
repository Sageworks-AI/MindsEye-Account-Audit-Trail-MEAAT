// The one-file browser build (client/browser/). Replays the client's fixture
// books ("Maun tuck shop, April 2026") through the SDK against the in-page
// engine and checks the head hash matches the bundle the client verifies.
// The last test repeats the replay against the built file, when it exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const BUILT = join(ROOT, 'client', 'browser', 'dist', 'meaat-engine.browser.mjs');
const HEAD = { seq: 17, hash: '45080542b2ab6f376aba3a3e1c81006df2ba8ad0556db03397ac41fdd5a1ea53' };

const accounts = [
  { code: '1000', name: 'Cash', type: 'asset', cash: true },
  { code: '1010', name: 'Orange Money', type: 'asset', cash: true },
  { code: '1200', name: 'Stock', type: 'asset', cf: 'operating' },
  { code: '1500', name: 'Fridge', type: 'asset', cf: 'investing' },
  { code: '2000', name: 'Supplier owed', type: 'liability', cf: 'operating' },
  { code: '3000', name: 'Capital', type: 'equity', cf: 'financing' },
  { code: '4000', name: 'Sales', type: 'revenue', cf: 'operating' },
  { code: '5000', name: 'Cost of stock sold', type: 'expense', cf: 'operating' },
  { code: '5100', name: 'Wages', type: 'expense', cf: 'operating' },
  { code: '5200', name: 'Rent', type: 'expense', cf: 'operating' },
];

// [date, memo, item, source, debitAccount, creditAccount, amount]
const ENTRIES = [
  ['2026-04-01', 'Owner puts in capital', 'capital', 'manual', '1000', '3000', 500000],
  ['2026-04-01', 'Second-hand fridge', 'fridge', 'receipt R-001', '1500', '1000', 180000],
  ['2026-04-02', 'Bread and cold drinks on credit', 'bread', 'invoice SUP-11', '1200', '2000', 62000],
  ['2026-04-02', 'Airtime stock', 'airtime', 'receipt R-002', '1200', '1000', 40000],
  ['2026-04-05', 'Rent April', 'rent', 'receipt R-003', '5200', '1000', 75000],
  ['2026-04-06', 'Takings week 1', 'bread', 'csv row 1', '1000', '4000', 124550],
  ['2026-04-06', 'Cost of week 1 sales', 'bread', 'manual', '5000', '1200', 58000],
  ['2026-04-08', 'Orange Money - airtime and snacks', 'airtime', 'csv row 2', '1010', '4000', 38600],
  ['2026-04-10', 'Paid supplier part', 'bread', 'receipt R-004', '2000', '1000', 30000],
  ['2026-04-13', 'Takings week 2', 'bread', 'csv row 3', '1000', '4000', 141275],
  ['2026-04-13', 'Takings week 2 (second till)', 'bread', 'handwritten page 2', '1000', '4000', 141275],
  ['2026-04-15', 'Orange Money - cold drinks', 'cold drinks', 'csv row 4', '1010', '4000', 29850],
  ['2026-04-20', 'Takings week 3', 'bread', 'csv row 5', '1000', '4000', 118000],
  ['2026-04-25', 'Wages helper', 'wages', 'manual', '5100', '1000', 60000],
  ['2026-04-27', 'Takings week 4', 'bread', 'csv row 6', '1000', '4000', 153025],
  ['2026-04-29', 'Customer refund - expired bread', 'bread', 'csv row 7', '4000', '1000', 4500],
];

async function replay(mod) {
  const { sdk } = mod.openEngine({ accounts });
  for (const [date, memo, item, source, dr, cr, amount] of ENTRIES) {
    await sdk.entries.post({ date, memo, refs: { item, source }, lines: [{ account: dr, debit: amount }, { account: cr, credit: amount }] });
  }
  await sdk.entries.reverse(11, { date: '2026-04-30', memo: 'Duplicate takings removed (second till was same money)' });
  return sdk;
}

test('tuck-shop replay through the SDK gives the client head hash', async () => {
  const mod = await import('../../client/browser/entry.mjs');
  assert.equal(mod.BROWSER_ENGINE_FORMAT, 'meaat-browser-engine');
  assert.equal(mod.BROWSER_ENGINE_VERSION, 1);
  const sdk = await replay(mod);
  assert.deepEqual(await sdk.head(), HEAD);
});

test('the bundle export carries the same head and both ledger files', async () => {
  const sdk = await replay(await import('../../client/browser/entry.mjs'));
  const b = await sdk.export({ format: 'bundle' });
  assert.equal(b.manifest.format, 'meaat-export-bundle');
  assert.equal(b.manifest.head.hash, HEAD.hash);
  assert.equal(typeof b.files['ledger.json'], 'string');
  assert.equal(typeof b.files['ledger.csv'], 'string');
});

test('cards build in the browser engine', async () => {
  const sdk = await replay(await import('../../client/browser/entry.mjs'));
  const r = await sdk.cards.get(['balance_sheet'], { asOf: '2026-04-30' });
  assert.ok(Array.isArray(r.cards));
  assert.equal(r.cards.length, 1);
});

test('the browser engine keeps the engine rules: unbalanced entry is a 400', async () => {
  const { openEngine, MeaatError } = await import('../../client/browser/entry.mjs');
  const { sdk } = openEngine({ accounts });
  await assert.rejects(
    sdk.entries.post({ date: '2026-04-01', memo: 'bad', lines: [{ account: '1000', debit: 100 }, { account: '3000', credit: 99 }] }),
    (e) => e instanceof MeaatError && e.status === 400,
  );
});

test('built file: stands alone and reproduces the same head', async (t) => {
  if (!existsSync(BUILT)) { t.skip('run npm run client:browser-build first'); return; }
  const text = readFileSync(BUILT, 'utf8');
  assert.ok(text.startsWith('// MEAAT engine — browser build'), 'header first line');
  assert.ok(!text.includes('node:'), 'no node: specifiers');
  assert.ok(!/^\s*(import|export)\b[^;]*?\bfrom\s*['"]/m.test(text), 'no import/export ... from lines');
  assert.ok(!/^\s*import\s*['"]/m.test(text) && !/\bimport\(\s*['"]/.test(text), 'no other imports');
  const mod = await import(pathToFileURL(BUILT).href);
  const sdk = await replay(mod);
  assert.deepEqual(await sdk.head(), HEAD);
});
