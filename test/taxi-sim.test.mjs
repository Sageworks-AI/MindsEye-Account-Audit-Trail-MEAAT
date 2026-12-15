// The Gaborone taxi simulation (sim/taxi): placeholder data posted through
// the engine core. These tests prove the simulation is deterministic, that
// every card it produces passes its own checks over a long run, that the
// cash flow never needs an "unclassified" bucket, that the perpetual runner
// resumes (and repairs a day cut short) without breaking the hash chain,
// and that the committed week-1 files still match the engine byte for byte.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays } from '../core/time.mjs';
import { simulate, planDay, postDay, newTaxiLedger, dayContext } from '../sim/taxi/simulate.mjs';
import { buildStatements, pula } from '../sim/taxi/statements.mjs';
import { renderWeekFiles, openPerpetual } from '../sim/taxi/run.mjs';
import { specialFare, SHARED_FARE, FLEET, TIME_BLOCKS } from '../sim/taxi/config.mjs';
import { checkRepository } from '../scripts/check-boundaries.mjs';

const START = '2027-01-04';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

function cards(st) {
  return [st.balanceSheet, st.incomeStatement, st.cashFlow, st.trialBalance];
}

test('taxi: fares follow the placeholder Botswana tariff', () => {
  assert.equal(SHARED_FARE, 1000, 'shared fare is P10.00');
  assert.equal(specialFare(6), 6000);   // P20 + 6 x P6 = P56 -> P60
  assert.equal(specialFare(15), 11000); // P20 + 15 x P6 = P110
  assert.equal(pula(1234567), 'P12,345.67');
  assert.equal(pula(-50), '-P0.50');
});

test('taxi: a day plan covers every time block and taxi, integers only', () => {
  const plan = planDay(START);
  assert.equal(plan.blocks.length, TIME_BLOCKS.length);
  for (const b of plan.blocks) {
    assert.equal(b.taxis.length, FLEET.length);
    for (const t of b.taxis) {
      for (const k of ['trips', 'pax', 'km', 'sharedFares', 'specialFares', 'cash', 'mobile']) {
        assert.ok(Number.isSafeInteger(t[k]) && t[k] >= 0, `${b.block}/${t.taxi}.${k}`);
      }
      assert.equal(t.sharedFares, t.pax * SHARED_FARE);
      assert.equal(t.cash + t.mobile, t.takings);
      assert.ok(t.pax <= t.trips * 4, 'never more than 4 passengers a trip');
    }
  }
});

test('taxi: calendar effects (Friday peak, Sunday low, pay week, holidays)', () => {
  assert.ok(dayContext('2027-01-08').factor > dayContext('2027-01-10').factor);
  assert.equal(dayContext('2027-01-26').payday, true);
  assert.equal(dayContext('2027-12-25').holiday, true);
  assert.equal(dayContext('2027-12-25').factor, dayContext('2027-01-03').factor);
});

test('taxi: same seed gives the same journal; another seed does not', () => {
  const a = simulate({ startDate: START, days: 7 }).ledger.head();
  const b = simulate({ startDate: START, days: 7 }).ledger.head();
  const c = simulate({ startDate: START, days: 7, seed: 'other' }).ledger.head();
  assert.deepEqual(a, b);
  assert.notEqual(a.hash, c.hash);
});

test('taxi: 26 weeks of cards all pass, cash never negative, nothing unclassified', () => {
  const { ledger } = simulate({ startDate: START, days: 26 * 7 });
  assert.equal(ledger.verify().ok, true);
  for (let w = 0; w < 26; w++) {
    const from = addDays(START, 7 * w);
    const st = buildStatements(ledger, { from, to: addDays(from, 6) });
    for (const c of cards(st)) assert.equal(c.ok, true, `week ${w + 1} ${c.type}`);
    assert.ok(!st.cashFlow.sections.some((s) => s.id === 'cf_unclassified'),
      `week ${w + 1}: a cash entry mixed cash-flow classes`);
  }
  const running = { '1000': 0, '1010': 0 };
  for (const e of ledger.entries()) {
    for (const l of e.lines) {
      if (l.account in running) {
        running[l.account] += l.debit - l.credit;
        assert.ok(running[l.account] >= 0, `${l.account} negative at seq ${e.seq}`);
      }
    }
  }
});

test('taxi: the mechanic invoice is accrued Friday and paid the next Wednesday', () => {
  const { ledger } = simulate({ startDate: START, days: 14 });
  const refs = ledger.entries().filter((e) => e.refs?.invoice === 'SVC-2027-01-08');
  assert.deepEqual(refs.map((e) => e.date), ['2027-01-08', '2027-01-13']);
});

test('taxi: perpetual runner resumes and finishes a day cut short', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meaat-taxi-'));
  try {
    // Run three days, appending as the engine accepts each entry.
    let p = openPerpetual(dir);
    for (let i = 0; i < 3; i++) {
      postDay(p.ledger, addDays(START, i), { startDate: p.startDate, onPost: (e) => p.journal.append(e) });
    }
    p.journal.close();
    const full = readFileSync(join(dir, 'journal.jsonl'), 'utf8');

    // Simulate a hard stop: drop the last 5 entries of day three.
    const lines = full.trimEnd().split('\n');
    writeFileSync(join(dir, 'journal.jsonl'), lines.slice(0, -5).join('\n') + '\n');
    p = openPerpetual(dir);
    assert.equal(p.repaired, 5);
    assert.equal(p.nextDate, addDays(START, 3));
    p.journal.close();
    assert.equal(readFileSync(join(dir, 'journal.jsonl'), 'utf8'), full,
      'repaired journal is byte-identical to an uninterrupted run');

    // And it matches a straight in-memory simulation of the same days.
    assert.deepEqual(openPerpetual(dir).ledger.head(),
      simulate({ startDate: START, days: 3 }).ledger.head());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('taxi: committed week-1 files match a fresh simulation', () => {
  const dir = join(ROOT, 'sim', 'taxi', 'week-1');
  const { files } = renderWeekFiles({ start: START, weeks: 1 });
  for (const [name, body] of Object.entries(files)) {
    assert.ok(existsSync(join(dir, name)), `${name} missing; run npm run taxi:week`);
    assert.equal(readFileSync(join(dir, name), 'utf8'), body, `${name} drifted; run npm run taxi:week`);
  }
});

test('taxi: week rendering refuses a start that is not a Monday', () => {
  assert.throws(() => renderWeekFiles({ start: '2027-01-05' }), /Monday/);
});

test('boundary: sim may import core and store, not view or server', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const root = await mkdtemp(join(tmpdir(), 'meaat-bnd-sim-'));
  try {
    await mkdir(join(root, 'sim', 'taxi'), { recursive: true });
    await writeFile(join(root, 'sim', 'taxi', 'ok.mjs'),
      "import '../../core/a.mjs';\nimport '../../store/b.mjs';\n");
    assert.deepEqual(await checkRepository(root), []);
    await writeFile(join(root, 'sim', 'taxi', 'bad.mjs'), "import '../../view/c.mjs';\n");
    const v = await checkRepository(root);
    assert.equal(v.length, 1);
    assert.match(v[0], /not allowed from "sim"/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('taxi: a fresh ledger has the taxi chart and no entries', () => {
  const l = newTaxiLedger();
  assert.equal(l.size, 0);
  assert.ok(l.accounts.byCode['4000'] && l.accounts.byCode['1510']);
});
