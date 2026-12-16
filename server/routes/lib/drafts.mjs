// Turns parsed statement rows into balanced two-line drafts between the
// bank account and a chosen counter-account. Pure. The engine (Ledger.post)
// still validates every draft when it is posted; nothing here bypasses it.
//
// Money in (positive amount): debit bank, credit counter-account.
// Money out (negative amount): debit counter-account, credit bank.
// A zero amount still becomes a draft so the engine's own rule rejects it
// and the row is reported, never dropped.
import { createHash } from 'node:crypto';

export function importIdFor(text) {
  return `csv-${createHash('sha256').update(String(text)).digest('hex').slice(0, 12)}`;
}

// The bank account defaults to the chart's cash account (cash: true). The
// counter-account has no default: the chart has no suspense account, so the
// person must choose one rather than have the code guess.
export function resolveAccounts(chart, { bankAccount, counterAccount } = {}) {
  const byCode = new Map(chart.map((a) => [a.code, a]));
  const cash = chart.filter((a) => a.cash === true);
  const bank = bankAccount ?? (cash.length === 1 ? cash[0].code : undefined);
  const list = chart.map((a) => `${a.code} ${a.name}`).join(', ');
  if (!bank) throw new Error(`choose bankAccount (no single cash account in the chart): ${list}`);
  if (!byCode.has(bank)) throw new Error(`bankAccount ${bank} is not in the chart: ${list}`);
  if (!counterAccount) throw new Error(`choose counterAccount (the chart has no suspense account): ${list}`);
  if (!byCode.has(counterAccount)) throw new Error(`counterAccount ${counterAccount} is not in the chart: ${list}`);
  if (bank === counterAccount) throw new Error('bankAccount and counterAccount must differ');
  return { bank, counter: counterAccount };
}

export function toDrafts(rows, { bank, counter, importId }) {
  const drafts = [];
  for (const r of rows) {
    if (!r.ok) continue;
    const amt = Math.abs(r.amountMinor);
    const inflow = r.amountMinor >= 0;
    const lines = inflow
      ? [{ account: bank, debit: amt }, { account: counter, credit: amt }]
      : [{ account: counter, debit: amt }, { account: bank, credit: amt }];
    drafts.push({
      date: r.date,
      memo: r.description || `Bank import row ${r.row}`,
      lines,
      refs: { importId, csvRow: r.row },
    });
  }
  return drafts;
}
