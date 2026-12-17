// POST /api/import/csv — bring a bank statement in.
//
// Body: { csv, mode: 'preview' | 'commit', counterAccount, bankAccount?,
//         mapping?, dateFormat?, importId? }
//
// preview: parses the file and returns the drafts and the per-row problems.
//          Posts nothing.
// commit:  posts each draft through the engine exactly as POST /api/entries
//          does (Ledger.post validates balance, chart, dates and the line
//          cap; then the journal append; then the entry.posted event).
//          Rows the parser could not read and drafts the engine rejected are
//          returned per row; nothing is dropped silently.
//
// Every draft carries refs { importId, csvRow }. importId defaults to a hash
// of the file, so committing the same file twice is refused (409).
import { jsonResponse, jsonError } from '../errors.mjs';
import { readJsonBody } from '../bodyLimit.mjs';
import { parseStatement } from './lib/csv.mjs';
import { toDrafts, resolveAccounts, importIdFor } from './lib/drafts.mjs';

function alreadyImported(ledger, importId) {
  return ledger.entries().some((e) => e.refs && e.refs.importId === importId);
}

export async function postImportCsv(req, res, ctx) {
  const body = await readJsonBody(req);
  if (!body.ok) return jsonError(res, body.status, body.code, body.message);
  const v = body.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return jsonError(res, 400, 'BAD_IMPORT', 'body must be a JSON object');
  const mode = v.mode ?? 'preview';
  if (mode !== 'preview' && mode !== 'commit') return jsonError(res, 400, 'BAD_IMPORT', 'mode must be "preview" or "commit"');
  if (typeof v.csv !== 'string' || v.csv.trim() === '') return jsonError(res, 400, 'BAD_IMPORT', 'csv must be the file text');

  let parsed; let accounts;
  try {
    parsed = parseStatement(v.csv, {
      mapping: v.mapping || undefined,
      dateFormat: v.dateFormat || undefined,
      exponent: ctx.ledger.currency.exponent,
    });
    accounts = resolveAccounts(ctx.ledger.accounts.list, { bankAccount: v.bankAccount, counterAccount: v.counterAccount });
  } catch (e) {
    return jsonError(res, 400, 'BAD_IMPORT', e.message);
  }
  const importId = typeof v.importId === 'string' && v.importId ? v.importId : importIdFor(v.csv);
  const drafts = toDrafts(parsed.rows, { ...accounts, importId });
  const dup = alreadyImported(ctx.ledger, importId);
  const summary = { importId, bankAccount: accounts.bank, counterAccount: accounts.counter, rows: parsed.rows.length };

  if (mode === 'preview') {
    return jsonResponse(res, 200, { mode, ...summary, alreadyImported: dup, drafts, problems: parsed.problems });
  }
  if (dup) return jsonError(res, 409, 'ALREADY_IMPORTED', `entries with refs.importId ${importId} are already in the journal`);

  const posted = []; const rejected = [];
  for (const draft of drafts) {
    let entry;
    try {
      entry = ctx.ledger.post(draft);
    } catch (e) {
      rejected.push({ row: draft.refs.csvRow, message: e.message });
      continue;
    }
    try {
      ctx.journal.append(entry);
    } catch (e) {
      return jsonError(res, 500, 'JOURNAL_WRITE_FAILED', `row ${draft.refs.csvRow}: ${e.message}`);
    }
    ctx.emit({ type: 'entry.posted', source: 'server', ref: { seq: entry.seq }, tags: ['import'] });
    posted.push({ row: draft.refs.csvRow, seq: entry.seq });
  }
  jsonResponse(res, rejected.length || parsed.problems.length ? 200 : 201, {
    mode, ...summary, posted, rejected, problems: parsed.problems, head: ctx.ledger.head(),
  });
}
