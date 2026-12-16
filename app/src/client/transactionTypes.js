// Plain-language transaction types for the three-phase entry flow. Each
// maps to one debit and one credit account from the real chart (the
// server's default chart: 1000 Cash, 1100 Receivables, 1500 Equipment,
// 2000 Payables, 2100 Loan, 3000 Capital, 4000 Sales, 5000 Rent). A type
// whose accounts are not in the live chart is hidden, never remapped.
export const TRANSACTION_TYPES = Object.freeze([
  { id: 'cash-sale', label: 'Sold something for cash', hint: 'Money came in for goods or services.', debit: '1000', credit: '4000' },
  { id: 'credit-sale', label: 'Sold something, customer pays later', hint: 'The customer now owes you.', debit: '1100', credit: '4000' },
  { id: 'customer-paid', label: 'A customer paid what they owed', hint: 'Money came in for an earlier sale.', debit: '1000', credit: '1100' },
  { id: 'owner-in', label: 'Owner put money in', hint: 'The owner added money to the business.', debit: '1000', credit: '3000' },
  { id: 'loan-in', label: 'Borrowed money', hint: 'A loan was paid into the business.', debit: '1000', credit: '2100' },
  { id: 'paid-rent', label: 'Paid rent', hint: 'Money went out for rent.', debit: '5000', credit: '1000' },
  { id: 'paid-supplier', label: 'Paid a supplier', hint: 'Money went out for a bill you owed.', debit: '2000', credit: '1000' },
  { id: 'bought-equipment', label: 'Bought equipment for cash', hint: 'Money went out for something the business keeps.', debit: '1500', credit: '1000' },
  { id: 'repaid-loan', label: 'Paid back part of a loan', hint: 'Money went out to the lender.', debit: '2100', credit: '1000' },
]);

export function availableTypes(chart) {
  const codes = new Set(chart.map((a) => a.code));
  return TRANSACTION_TYPES.filter((t) => codes.has(t.debit) && codes.has(t.credit));
}

// The draft the engine will validate: two lines, debit = credit = amount.
export function draftFor(type, { date, amountMinor, memo }) {
  if (!type) throw new Error('choose what it is');
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error('amount must be more than zero');
  return {
    date,
    memo: memo && memo.trim() ? memo.trim() : type.label,
    lines: [
      { account: type.debit, debit: amountMinor },
      { account: type.credit, credit: amountMinor },
    ],
  };
}
