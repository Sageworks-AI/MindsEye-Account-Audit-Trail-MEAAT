// Builds export files from a ledger. Pure apart from the clock reading the
// caller passes in. Shared by server/routes/export.mjs.
import { createHash } from 'node:crypto';
import { formatMinor } from '../../../core/money.mjs';

export const CSV_COLUMNS = Object.freeze(['seq', 'date', 'memo', 'account_code', 'account_label', 'debit', 'credit', 'entry_id']);

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

export function inPeriod(entry, { from, to } = {}) {
  return (!from || entry.date >= from) && (!to || entry.date <= to);
}

export function ledgerJson(ledger, { entries, period }) {
  return {
    format: 'meaat-ledger',
    version: 1,
    currency: ledger.currency,
    accounts: ledger.accounts.list,
    period: period || null,
    entries,
  };
}

function csvCell(v) {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// One row per line. Amounts are written as fixed decimals in major units
// (e.g. 1250.50) from the integer minor units, so Excel opens them as
// numbers; no float arithmetic is involved. UTF-8 BOM + CRLF for Excel.
export function ledgerCsv(ledger, entries) {
  const label = new Map(ledger.accounts.list.map((a) => [a.code, a.name]));
  const cur = ledger.currency;
  const rows = [CSV_COLUMNS.join(',')];
  for (const e of entries) {
    for (const l of e.lines) {
      rows.push([
        e.seq, e.date, e.memo, l.account, label.get(l.account) ?? '',
        l.debit ? formatMinor(l.debit, cur) : '', l.credit ? formatMinor(l.credit, cur) : '', e.id,
      ].map(csvCell).join(','));
    }
  }
  return `﻿${rows.join('\r\n')}\r\n`;
}

// Folder-shaped JSON: { manifest, files: { name: text } }. The manifest
// holds the sha256 of each file's exact text, the ledger head at export
// time, the export time and the engine version.
export function bundle(ledger, { period, exportedAt, engineVersion }) {
  const all = ledger.entries();
  const files = {
    // The chain proof needs every entry from GENESIS, so ledger.json always
    // holds the whole chain; the period only narrows ledger.csv.
    'ledger.json': `${JSON.stringify(ledgerJson(ledger, { entries: all, period }), null, 2)}\n`,
    'ledger.csv': ledgerCsv(ledger, all.filter((e) => inPeriod(e, period || {}))),
  };
  const manifest = {
    format: 'meaat-export-bundle',
    version: 1,
    head: ledger.head(),
    entries: all.length,
    period: period || null,
    exportedAt,
    engineVersion,
    files: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, { sha256: sha256(t), bytes: Buffer.byteLength(t, 'utf8') }])),
  };
  return { manifest, files };
}
