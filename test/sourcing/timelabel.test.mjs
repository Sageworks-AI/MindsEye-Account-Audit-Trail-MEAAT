import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceFile, addManualLine } from '../../sourcing/index.mjs';
import { parseDate } from '../../sourcing/parse.mjs';
import { loadFixtureStage } from './helpers.mjs';

test('timelabel: three lines on one day get picks 1,2,3 in file-row order', () => {
  const stage = loadFixtureStage(sourceFile);
  const day = stage.lines.filter((l) => l.date === '2026-01-15');
  assert.deepEqual(day.map((l) => [l.row, l.timeLabel.pick]), [[5, 1], [6, 2], [7, 3]]);
  for (const l of day) assert.equal(l.timeLabel.date, '2026-01-15');
});

test('timelabel: a lone line has pick 1; lines are ordered by date then pick', () => {
  const stage = loadFixtureStage(sourceFile);
  assert.equal(stage.lines.find((l) => l.row === 2).timeLabel.pick, 1);
  const keys = stage.lines.map((l) => l.date ?? '9999');
  assert.deepEqual(keys, [...keys].sort());
});

test('timelabel: manual lines are picked after file lines on the same date', () => {
  let stage = loadFixtureStage(sourceFile);
  stage = addManualLine(stage, { date: '2026-01-15', amount: '25.00', tag: 'expense', description: 'Car wash' });
  const m = stage.lines.find((l) => l.source === 'manual');
  assert.equal(m.timeLabel.pick, 4);
  assert.equal(m.row, null);
  assert.deepEqual(m.unknown, []);
});

test('timelabel: dates parse strictly per format', () => {
  assert.equal(parseDate('2026-02-30'), null);
  assert.equal(parseDate('15/01/2026', 'DD/MM/YYYY'), '2026-01-15');
  assert.equal(parseDate('01/15/2026', 'MM/DD/YYYY'), '2026-01-15');
  assert.equal(parseDate('2026-1-5'), null);
  assert.throws(() => parseDate('2026-01-05', 'D.M.Y'));
});
