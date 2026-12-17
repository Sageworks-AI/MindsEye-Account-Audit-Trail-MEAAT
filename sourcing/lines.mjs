// Turns a reader's raw rows into source lines: every amount written down
// with its time label and its tag, and every field the code could not
// identify named in `unknown`.
//
// Tags come only from an explicit account-type column or from the account
// code found in a user-supplied chart. There is no keyword guessing.
import { createHash } from 'node:crypto';
import { parseDate, parseAmount } from './parse.mjs';

export const TAGS = Object.freeze(['asset', 'liability', 'equity', 'revenue', 'expense']);
const COLUMN_KEYS = Object.freeze(['date', 'amount', 'debit', 'credit', 'description', 'accountCode', 'accountType']);

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function validateMapping(mapping) {
  if (!mapping || typeof mapping !== 'object') throw new Error('mapping must be an object');
  const cols = mapping.columns;
  if (!cols || typeof cols !== 'object') throw new Error('mapping.columns is required');
  for (const k of Object.keys(cols)) {
    if (!COLUMN_KEYS.includes(k)) throw new Error(`mapping.columns.${k}: unknown key (use ${COLUMN_KEYS.join(', ')})`);
    if (typeof cols[k] !== 'string' || !cols[k].trim()) throw new Error(`mapping.columns.${k} must name a header`);
  }
  if (!cols.date) throw new Error('mapping.columns.date is required');
  const hasAmount = !!cols.amount;
  const hasSplit = !!cols.debit && !!cols.credit;
  if (hasAmount === hasSplit) throw new Error('mapping needs either columns.amount, or both columns.debit and columns.credit');
  const exponent = mapping.exponent ?? 2;
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 6) throw new Error('mapping.exponent must be 0..6');
  return Object.freeze({
    name: mapping.name || 'unnamed',
    currency: mapping.currency || 'BWP',
    exponent,
    dateFormat: mapping.dateFormat || 'YYYY-MM-DD',
    columns: Object.freeze({ ...cols }),
  });
}

export function validateChart(chart) {
  if (chart == null) return null;
  const list = Array.isArray(chart) ? chart : chart.accounts;
  if (!Array.isArray(list)) throw new Error('chart must be an array of { code, type } or { accounts: [...] }');
  const byCode = Object.create(null);
  for (const a of list) {
    if (!a || typeof a.code !== 'string' || !a.code) throw new Error('chart: every account needs a code');
    if (!TAGS.includes(a.type)) throw new Error(`chart: account ${a.code} has bad type "${a.type}"`);
    if (byCode[a.code]) throw new Error(`chart: duplicate account code ${a.code}`);
    byCode[a.code] = a.type;
  }
  return Object.freeze(byCode);
}

// Header lookup is case-insensitive and exact (after trimming). A mapped
// column missing from the file is a configuration error, not an unknown.
function resolveColumns(header, columns) {
  const byLower = new Map(header.map((h) => [h.toLowerCase(), h]));
  const out = {};
  for (const [key, name] of Object.entries(columns)) {
    const found = byLower.get(name.trim().toLowerCase());
    if (!found) throw new Error(`column "${name}" (for ${key}) is not in the file header: ${header.join(', ')}`);
    out[key] = found;
  }
  return out;
}

// Picks: lines that share a date are numbered 1, 2, 3 in the order they are
// picked out, which is file row order for file lines. Undated lines share
// the null date and are numbered the same way.
export function assignPicks(lines) {
  const next = new Map();
  return lines.map((l) => {
    const key = l.date ?? '';
    const pick = (next.get(key) || 0) + 1;
    next.set(key, pick);
    return { ...l, timeLabel: { date: l.date, pick } };
  });
}

export function sourceLines({ fileName, bytes, raw, mapping, chart }) {
  const m = validateMapping(mapping);
  const chartByCode = validateChart(chart);
  const fileHash = sha256(bytes);
  const col = resolveColumns(raw.header, m.columns);
  const cell = (fields, key) => (col[key] ? String(fields[col[key]] ?? '').trim() : '');

  const lines = raw.rows.map(({ row, fields }) => {
    const unknown = [];
    const date = parseDate(cell(fields, 'date'), m.dateFormat);
    if (date === null) unknown.push('date');

    let amountMinor = null;
    if (col.amount) {
      amountMinor = parseAmount(cell(fields, 'amount'), m.exponent);
    } else {
      const d = cell(fields, 'debit');
      const c = cell(fields, 'credit');
      const dv = d === '' ? 0 : parseAmount(d, m.exponent);
      const cv = c === '' ? 0 : parseAmount(c, m.exponent);
      // Debit minus credit; both blank, or either unreadable, is unknown.
      amountMinor = (d === '' && c === '') || dv === null || cv === null ? null : dv - cv;
    }
    if (amountMinor === null) unknown.push('amount');

    const accountCode = cell(fields, 'accountCode') || null;
    const typeCell = cell(fields, 'accountType').toLowerCase();
    let tag = 'unknown';
    if (typeCell && TAGS.includes(typeCell)) tag = typeCell;
    else if (!typeCell && accountCode && chartByCode && chartByCode[accountCode]) tag = chartByCode[accountCode];
    if (tag === 'unknown') unknown.push('tag');

    return {
      lineId: sha256(`${fileHash}:${row}`).slice(0, 16),
      source: 'file',
      file: { name: fileName, sha256: fileHash },
      row,
      date,
      amountMinor,
      currency: m.currency,
      tag,
      accountCode,
      description: cell(fields, 'description'),
      unknown,
    };
  });
  return { fileHash, mapping: m, lines: assignPicks(lines) };
}
