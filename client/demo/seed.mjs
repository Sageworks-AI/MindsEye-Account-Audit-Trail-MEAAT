// The sample business: Mma Kago's Tuck Shop, a small stall near the
// taxi rank in Maun. April 2026, Botswana pula (amounts in thebe).
// These entries are already in the books when the demo opens; the month's
// bank statement (maun-tuck-shop-april-2026.csv) is what the visitor imports.
export const BUSINESS = Object.freeze({
  name: "Mma Kago's Tuck Shop",
  place: 'Maun, Botswana',
  period: Object.freeze({ from: '2026-04-01', to: '2026-04-30' }),
  csvName: 'maun-tuck-shop-april-2026.csv',
  // The bank lines are all takings, so the other side of each is Sales.
  counterAccount: '4000',
  // The amount the guided tour traces: the school's order, invoiced on the
  // 4th and paid on the 21st (linked by its invoice number).
  traceAmount: '640.00',
});

export const SEED = Object.freeze([
  { date: '2026-04-01', memo: 'Owner puts in savings to start the shop', lines: [{ account: '1000', debit: 600000 }, { account: '3000', credit: 600000 }] },
  { date: '2026-04-01', memo: 'Fridge and shelves from Maun Hardware', lines: [{ account: '1500', debit: 320000 }, { account: '1000', credit: 320000 }] },
  { date: '2026-04-03', memo: 'Stall rent for April', lines: [{ account: '5000', debit: 90000 }, { account: '1000', credit: 90000 }] },
  { date: '2026-04-04', memo: 'Snack packs for the primary school sports day (invoice TS-014)', refs: { invoice: 'TS-014' }, lines: [{ account: '1100', debit: 64000 }, { account: '4000', credit: 64000 }] },
  { date: '2026-04-21', memo: 'Primary school pays invoice TS-014', refs: { invoice: 'TS-014' }, lines: [{ account: '1000', debit: 64000 }, { account: '1100', credit: 64000 }] },
]);
