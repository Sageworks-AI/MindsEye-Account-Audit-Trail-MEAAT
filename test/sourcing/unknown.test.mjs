import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceFile, sourceLines } from '../../sourcing/index.mjs';
import { read } from '../../sourcing/readers/csv.mjs';
import { loadFixtureStage } from './helpers.mjs';

const byRow = (stage, row) => stage.lines.find((l) => l.row === row);

test('unknown: blank amount, invalid date and untagged rows are named, not guessed', () => {
  const s = loadFixtureStage(sourceFile);
  assert.deepEqual(byRow(s, 12).unknown, ['amount']);   // blank amount
  assert.equal(byRow(s, 12).amountMinor, null);
  assert.deepEqual(byRow(s, 15).unknown, ['date']);     // 2026-02-30
  assert.equal(byRow(s, 15).date, null);
  assert.deepEqual(byRow(s, 9).unknown, ['tag']);       // no type, no code
  assert.equal(byRow(s, 9).tag, 'unknown');
});

test('unknown: a row with no type column value takes its tag from the chart only', () => {
  const s = loadFixtureStage(sourceFile);
  assert.equal(byRow(s, 4).tag, 'expense');             // code 5100 in chart
  assert.deepEqual(byRow(s, 4).unknown, []);
  assert.equal(byRow(s, 20).tag, 'equity');             // "Equity", case-insensitive
});

test('unknown: no keyword guessing; without a chart, untyped lines stay unknown', () => {
  const raw = read('Date,Description,Amount,Code,Type\n2026-01-01,Salary revenue asset,10.00,5100,\n2026-01-02,x,1.00,,cash\n');
  const mapping = { columns: { date: 'Date', amount: 'Amount', description: 'Description', accountCode: 'Code', accountType: 'Type' } };
  const { lines } = sourceLines({ fileName: 'x.csv', bytes: 'b', raw, mapping, chart: null });
  assert.deepEqual(lines.map((l) => l.tag), ['unknown', 'unknown']);
});

test('unknown: a mapped header missing from the file is an error', () => {
  const raw = read('Date,Amount\n2026-01-01,1.00\n');
  assert.throws(() => sourceLines({ fileName: 'x.csv', bytes: 'b', raw, mapping: { columns: { date: 'date', amount: 'value' } } }), /value/);
});

test('unknown: debit/credit columns give debit minus credit', () => {
  const raw = read('Date,Dr,Cr,Type\n2026-01-01,10.00,,asset\n2026-01-02,,4.00,asset\n2026-01-03,,,asset\n');
  const mapping = { columns: { date: 'Date', debit: 'Dr', credit: 'Cr', accountType: 'Type' } };
  const { lines } = sourceLines({ fileName: 'x.csv', bytes: 'b', raw, mapping });
  assert.deepEqual(lines.map((l) => l.amountMinor), [1000, -400, null]);
});
