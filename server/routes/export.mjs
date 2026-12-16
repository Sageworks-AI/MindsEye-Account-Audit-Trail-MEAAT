// GET /api/export?format=json|csv|bundle&from=YYYY-MM-DD&to=YYYY-MM-DD
// Read-only: a person leaves with their own data.
//   json   the entries exactly as the ledger holds them (seq, id, prevHash,
//          date, memo, lines, refs, reverses) in the period, plus the
//          accounts and the currency.
//   csv    one row per line, ready for Excel.
//   bundle { manifest, files: { 'ledger.json', 'ledger.csv' } } with the
//          sha256 of each file and the ledger head, so anyone can verify it
//          offline (npm run client:verify-export <file>).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonResponse, jsonError } from '../errors.mjs';
import { isValidDate } from '../../core/time.mjs';
import { ledgerJson, ledgerCsv, bundle, inPeriod } from './lib/exportData.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let engineVersion = null;
function version() {
  if (engineVersion === null) {
    try { engineVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || 'unknown'; }
    catch { engineVersion = 'unknown'; }
  }
  return engineVersion;
}

export function getExport(req, res, ctx) {
  const url = new URL(req.url, 'http://localhost');
  const format = url.searchParams.get('format') || 'json';
  const from = url.searchParams.get('from') || undefined;
  const to = url.searchParams.get('to') || undefined;
  for (const [k, v] of [['from', from], ['to', to]]) {
    if (v !== undefined && !isValidDate(v)) return jsonError(res, 400, 'BAD_EXPORT', `${k} must be YYYY-MM-DD`);
  }
  if (from && to && from > to) return jsonError(res, 400, 'BAD_EXPORT', 'from is after to');
  const period = from || to ? { from: from || null, to: to || null } : null;
  const ledger = ctx.ledger;
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'json') {
    const entries = ledger.entries().filter((e) => inPeriod(e, period || {}));
    return jsonResponse(res, 200, ledgerJson(ledger, { entries, period }));
  }
  if (format === 'csv') {
    const text = ledgerCsv(ledger, ledger.entries().filter((e) => inPeriod(e, period || {})));
    res.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="meaat-ledger-${stamp}.csv"`,
      'cache-control': 'no-store',
    });
    return res.end(text);
  }
  if (format === 'bundle') {
    return jsonResponse(res, 200, bundle(ledger, { period, exportedAt: new Date().toISOString(), engineVersion: version() }));
  }
  return jsonError(res, 400, 'BAD_EXPORT', 'format must be json, csv or bundle');
}
