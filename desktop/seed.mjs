// The demo books, the same entries `npm run engine:seed` posts
// (scripts/engine.mjs DEMO_ENTRIES; test/desktop.test.mjs keeps them equal),
// then the same reversal of the loan drawdown.
export const DEMO_ENTRIES = [
  { date: '2026-01-05', memo: 'Owner capital', lines: [{ account: '1000', debit: 100000 }, { account: '3000', credit: 100000 }] },
  { date: '2026-01-10', memo: 'Equipment bought for cash', lines: [{ account: '1500', debit: 30000 }, { account: '1000', credit: 30000 }] },
  { date: '2026-02-15', memo: 'Credit sale INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1100', debit: 8000 }, { account: '4000', credit: 8000 }] },
  { date: '2026-03-01', memo: 'Cash collection INV-1', refs: { invoice: 'INV-1' }, lines: [{ account: '1000', debit: 8000 }, { account: '1100', credit: 8000 }] },
  { date: '2026-03-10', memo: 'Rent paid', lines: [{ account: '5000', debit: 2000 }, { account: '1000', credit: 2000 }] },
  { date: '2026-03-20', memo: 'Loan drawdown', lines: [{ account: '1000', debit: 50000 }, { account: '2100', credit: 50000 }] },
];
export const DEMO_REVERSAL = { memo: 'Loan drawdown', body: { date: '2026-03-21', memo: 'Loan drawn in error' } };

// Posts the demo books through the embedded server's own API (loopback).
export async function seedDemo(base) {
  const post = async (path, body) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${path}: ${res.status} ${json.code || ''} ${json.message || ''}`.trim());
    return json;
  };
  let reverseSeq = null;
  for (const e of DEMO_ENTRIES) {
    const r = await post('/api/entries', e);
    const seq = r.seq ?? r.entry?.seq ?? r.head?.seq;
    if (e.memo === DEMO_REVERSAL.memo) reverseSeq = seq;
  }
  if (reverseSeq) await post(`/api/entries/${reverseSeq}/reverse`, DEMO_REVERSAL.body);
}
