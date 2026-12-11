// Impact: what one journal entry did to one card.
//
// The card is built twice from the same journal: once as it stands, once
// through a view that excludes the entry. Rows are merged by id into
// before / delta / after, touched rows are marked, and checks prove the
// deltas are exactly the entry's own effect. The ledger is never mutated:
// exclusion is a read-only view (LedgerView.exclude).

import { makeCheck } from './checks.mjs';
import { finalize, resolveInstantTick, resolveRange } from './cards/_shared.mjs';

const SUPPORTED = new Set(['balance_sheet', 'income_statement', 'cash_flow']);
const CASH_CODE = '1000';

function naturalEffect(type, debit, credit) {
  return (type === 'asset' || type === 'expense') ? debit - credit : credit - debit;
}

// "Outside" means outside the window the reader asked for. For a range card
// that also means every delta is 0. A balance sheet is cumulative, so an
// entry before `from` still moves it: it is flagged outside but keeps its
// real deltas. Only an entry after the as-at date leaves a balance sheet at 0.
function periodPosition(entry, period, cardType) {
  if (cardType === 'balance_sheet') {
    const asOf = resolveInstantTick(period, 'impact');
    const after = entry.date > asOf.date;
    const before = !!period.from && entry.date < period.from;
    return { outside: after || before, zeroExpected: after };
  }
  const { fromTick, toTick } = resolveRange(period, 'impact');
  const outside = entry.date < fromTick.date || entry.date > toTick.date;
  return { outside, zeroExpected: outside };
}

function mergeRows(afterRows, beforeRows) {
  const beforeById = new Map(beforeRows.map((r) => [r.id, r]));
  const seen = new Set();
  const out = [];
  for (const r of afterRows) {
    seen.add(r.id);
    const b = beforeById.get(r.id);
    const before = b ? b.amount : 0;
    out.push(Object.freeze({ ...r, before, after: r.amount, delta: r.amount - before, touched: r.amount !== before }));
  }
  // A row that only exists without the entry (rare: the entry created it
  // with zero net) is kept so nothing silently disappears.
  for (const b of beforeRows) {
    if (seen.has(b.id)) continue;
    out.push(Object.freeze({ ...b, before: b.amount, after: 0, amount: 0, delta: -b.amount, touched: b.amount !== 0 }));
  }
  return Object.freeze(out);
}

function mergeSections(afterCard, beforeCard) {
  const beforeById = new Map(beforeCard.sections.map((s) => [s.id, s]));
  return Object.freeze(afterCard.sections.map((s) => {
    const b = beforeById.get(s.id) || { rows: [], total: 0 };
    const tb = typeof b.total === 'number' ? b.total : 0;
    const ta = typeof s.total === 'number' ? s.total : 0;
    return Object.freeze({
      ...s,
      rows: mergeRows(s.rows, b.rows),
      total: Object.freeze({ before: tb, after: ta, delta: ta - tb }),
    });
  }));
}

export function computeImpact(builder, view, period, seq) {
  if (typeof builder !== 'function') throw new Error('computeImpact: builder must be a function');
  if (!Number.isSafeInteger(seq) || seq < 1) throw new Error('computeImpact: seq must be a positive integer');

  const entry = view.getEntry(seq);
  if (!entry) throw new Error(`computeImpact: no entry ${seq}`);

  const headBefore = view.head();
  const afterCard = builder(view, period);
  if (!afterCard || !SUPPORTED.has(afterCard.type)) {
    throw new Error(`impact not supported for card type ${afterCard && afterCard.type}`);
  }
  const beforeCard = builder(view.exclude(seq), period);
  const headAfter = view.head();

  const sections = mergeSections(afterCard, beforeCard);
  const { outside: outsidePeriod, zeroExpected } = periodPosition(entry, period, afterCard.type);

  const byCode = view.accounts.byCode;
  const effect = Object.create(null);
  for (const l of entry.lines) {
    const acct = byCode[l.account];
    const type = acct ? acct.type : 'asset';
    effect[l.account] = (effect[l.account] || 0) + naturalEffect(type, l.debit || 0, l.credit || 0);
  }

  const checks = [];
  checks.push(makeCheck('impact: ledger unchanged by exclusion',
    headBefore.seq === headAfter.seq && headBefore.hash === headAfter.hash,
    `head ${headBefore.seq} before and after`));
  checks.push(makeCheck('impact: both builds pass their own checks',
    afterCard.ok && beforeCard.ok, `with=${afterCard.ok} without=${beforeCard.ok}`));

  const rows = sections.flatMap((s) => s.rows);
  if (zeroExpected) {
    const allZero = sections.every((s) => s.total.delta === 0) && rows.every((r) => r.delta === 0);
    checks.push(makeCheck('impact: entry outside period leaves every delta at 0', allZero,
      `entry ${seq} dated ${entry.date}`));
  } else if (afterCard.type === 'cash_flow') {
    const cashEffect = effect[CASH_CODE] || 0;
    const change = sections.find((s) => s.id === 'cf_change');
    const d = change ? change.total.delta : 0;
    checks.push(makeCheck('impact: cash change delta equals the entry\'s cash line', d === cashEffect,
      `delta=${d} cash line=${cashEffect}`));
  } else {
    let pass = true;
    const bad = [];
    for (const r of rows) {
      if (!r.code) continue;
      const want = effect[r.code] || 0;
      if (r.delta !== want) { pass = false; bad.push(`${r.code}:${r.delta}!=${want}`); }
    }
    checks.push(makeCheck('impact: account deltas equal the entry\'s own lines', pass,
      bad.length ? bad.join(' ') : `entry ${seq}, ${entry.lines.length} lines`));
  }

  return finalize({
    ...afterCard,
    title: `${afterCard.title} — impact of entry ${seq}`,
    sections,
    impact: Object.freeze({ entrySeq: seq, entryDate: entry.date, outsidePeriod }),
    checks: Object.freeze([...afterCard.checks, ...checks]),
  });
}
