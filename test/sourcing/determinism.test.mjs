import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { sourceFile, writeStage, stableStringify } from '../../sourcing/index.mjs';
import { loadFixtureStage, fixture } from './helpers.mjs';

test('determinism: two runs give byte-identical staging', () => {
  const a = stableStringify(loadFixtureStage(sourceFile));
  const b = stableStringify(loadFixtureStage(sourceFile));
  assert.equal(a, b);
  assert.doesNotMatch(a, /"(createdAt|timestamp|now)"/);
});

test('determinism: lineId is sha256(fileHash:row) first 16 hex', () => {
  const s = loadFixtureStage(sourceFile);
  const fh = createHash('sha256').update(fixture('bank-statement.csv')).digest('hex');
  assert.equal(s.fileHash, fh);
  const l = s.lines.find((x) => x.row === 2);
  assert.equal(l.lineId, createHash('sha256').update(`${fh}:2`).digest('hex').slice(0, 16));
  assert.equal(new Set(s.lines.map((x) => x.lineId)).size, s.lines.length);
});

test('determinism: keys are sorted and the file is named by its hash', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meaat-src-'));
  try {
    const s = loadFixtureStage(sourceFile);
    const p = writeStage(s, dir);
    assert.equal(p, join(dir, `${s.fileHash}.json`));
    const text = readFileSync(p, 'utf8');
    const top = Object.keys(JSON.parse(text));
    assert.deepEqual(top, [...top].sort());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('determinism: the CLI writes the same bytes twice and prints 5 lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meaat-src-cli-'));
  try {
    const run = () => spawnSync(process.execPath, ['scripts/source.mjs', 'sourcing/fixtures/bank-statement.csv',
      '--mapping', 'sourcing/fixtures/mapping.bank.json', '--chart', 'sourcing/fixtures/chart.json',
      '--slots', 'sourcing/fixtures/slots.json', '--out', dir], { encoding: 'utf8' });
    const r1 = run();
    assert.equal(r1.status, 0, r1.stderr);
    assert.equal(r1.stdout.trim().split('\n').length, 5);
    const s = loadFixtureStage(sourceFile);
    const files = ['.json', '.report.json', '.report.md'].map((e) => join(dir, `${s.fileHash}${e}`));
    const first = files.map((f) => readFileSync(f));
    assert.equal(run().status, 0);
    files.forEach((f, i) => assert.ok(readFileSync(f).equals(first[i]), f));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
