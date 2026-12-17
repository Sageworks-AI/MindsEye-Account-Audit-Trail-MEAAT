import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sourceFile, validateSlots, isoWeek, bucketKey, reportMarkdown, reportJson } from '../../sourcing/index.mjs';
import { checkRepository } from '../../scripts/check-boundaries.mjs';
import { loadFixtureStage } from './helpers.mjs';

test('slots: fixture places assets by month, liabilities by ISO week, all by quarter', () => {
  const s = loadFixtureStage(sourceFile);
  const [assets, liab, all] = s.placement.slots;
  assert.deepEqual(assets.buckets.map((b) => b.key), ['2026-01', '2026-02', '2026-03']);
  assert.equal(assets.buckets[0].subtotalMinor, 123450 + 98000);
  assert.deepEqual(liab.buckets.map((b) => b.key), ['2026-W03', '2026-W07', '2026-W11']);
  assert.deepEqual(all.buckets.map((b) => b.key), ['2026-Q1']);
});

test('slots: a line goes into every slot it matches; unknown lines into none', () => {
  const s = loadFixtureStage(sourceFile);
  const inSlot = (slot) => slot.buckets.flatMap((b) => b.lineIds);
  const [assets, , all] = s.placement.slots;
  for (const id of inSlot(assets)) assert.ok(inSlot(all).includes(id));
  for (const id of s.placement.unplaced) for (const sl of s.placement.slots) assert.ok(!inSlot(sl).includes(id));
  assert.equal(s.placement.unplaced.length, 3);
});

test('slots: validation caps at 7, rejects bad tags, grains and duplicate ids', () => {
  const ok = { id: 'a', tags: ['asset'], grain: 'day', from: '2026-01-01', to: '2026-01-31' };
  assert.equal(validateSlots([ok]).length, 1);
  assert.throws(() => validateSlots(Array.from({ length: 8 }, (_, i) => ({ ...ok, id: `s${i}` }))), /7/);
  assert.throws(() => validateSlots([{ ...ok, tags: ['unknown'] }]));
  assert.throws(() => validateSlots([{ ...ok, grain: 'fortnight' }]));
  assert.throws(() => validateSlots([ok, ok]), /twice/);
});

test('slots: ISO weeks start Monday and bucket keys per grain', () => {
  assert.equal(isoWeek('2026-01-01'), '2026-W01');   // Thursday
  assert.equal(isoWeek('2027-01-01'), '2026-W53');   // Friday belongs to last year
  assert.equal(isoWeek('2026-01-04'), '2026-W01');   // Sunday
  assert.equal(isoWeek('2026-01-05'), '2026-W02');   // Monday
  assert.equal(bucketKey('2026-05-09', 'quarter'), '2026-Q2');
  assert.equal(bucketKey('2026-05-09', 'year'), '2026');
});

test('slots: report shows subtotals, Unplaced and file/row/pick for every line', () => {
  const s = loadFixtureStage(sourceFile);
  const md = reportMarkdown(s);
  assert.match(md, /Subtotal 2026-01\*\* \| \| \*\*BWP 2214\.50/);
  assert.match(md, /## Unplaced \(3\)/);
  assert.match(md, /bank-statement\.csv:7#3/);
  const r = reportJson(s);
  assert.equal(r.counts.unplaced, 3);
});

test('boundary: sourcing may import only core/time and core/money', async () => {
  const root = await mkdtemp(join(tmpdir(), 'meaat-bnd-src-'));
  try {
    await mkdir(join(root, 'sourcing'), { recursive: true });
    await writeFile(join(root, 'sourcing', 'ok.mjs'), "import '../core/time.mjs';\nimport '../core/money.mjs';\nimport 'node:crypto';\n");
    assert.deepEqual(await checkRepository(root), []);
    await writeFile(join(root, 'sourcing', 'bad.mjs'), "import '../core/ledger.mjs';\nimport '../store/x.mjs';\n");
    assert.equal((await checkRepository(root)).length, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
