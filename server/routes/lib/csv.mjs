// Bank-statement CSV parsing for the client layer's import door. Pure: no
// engine calls, no I/O. Shared by server/routes/import.mjs and re-exported
// from client/import/csv.mjs.
//
// - RFC 4180 records (quoted fields, doubled quotes, CRLF/LF, BOM).
// - Column mapping by header name (case-insensitive, exact): date,
//   description, and either amount or debit + credit.
// - Date formats: DD/MM/YYYY (default, common in Botswana), YYYY-MM-DD,
//   MM/DD/YYYY, DD-MM-YYYY.
// - Amounts become integer minor units (thebe). Accepted: 1234.50,
//   1,234.50, -80.00, (80.00), with an optional leading currency mark
//   P/BWP/R/$ and spaces. Anything else is a per-row problem, never guessed.
export const DATE_FORMATS = Object.freeze(['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD-MM-YYYY']);
export const DEFAULT_MAPPING = Object.freeze({ date: 'date', description: 'description', amount: 'amount' });

export function parseRecords(text) {
  const s = String(text).replace(/^﻿/, '');
  const records = []; let field = ''; let rec = []; let i = 0; let quoted = false; let started = false;
  const endField = () => { rec.push(field); field = ''; };
  const endRecord = () => { endField(); records.push(rec); rec = []; started = false; };
  while (i < s.length) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i++;
        if (i < s.length && s[i] !== ',' && s[i] !== '\n' && s[i] !== '\r') throw new Error(`record ${records.length + 1}: text after a closing quote`);
        continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') {
      if (field !== '') throw new Error(`record ${records.length + 1}: quote inside an unquoted field`);
      quoted = true; started = true; i++; continue;
    }
    if (c === ',') { endField(); started = true; i++; continue; }
    if (c === '\r' || c === '\n') {
      if (started || field !== '' || rec.length) endRecord(); else records.push([]);
      if (c === '\r' && s[i + 1] === '\n') i++;
      i++; continue;
    }
    field += c; started = true; i++;
  }
  if (quoted) throw new Error(`record ${records.length + 1}: unterminated quote`);
  if (started || field !== '' || rec.length) endRecord();
  return records;
}

export function parseDate(cell, format = 'DD/MM/YYYY') {
  if (!DATE_FORMATS.includes(format)) throw new Error(`dateFormat must be one of ${DATE_FORMATS.join(', ')}`);
  const t = String(cell ?? '').trim();
  let y; let m; let d; let mt;
  if (format === 'YYYY-MM-DD' && (mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) [, y, m, d] = mt;
  else if (format === 'DD/MM/YYYY' && (mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) [, d, m, y] = mt;
  else if (format === 'DD-MM-YYYY' && (mt = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t))) [, d, m, y] = mt;
  else if (format === 'MM/DD/YYYY' && (mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) [, m, d, y] = mt;
  else return null;
  const yi = Number(y); const mi = Number(m); const di = Number(d);
  if (mi < 1 || mi > 12 || di < 1) return null;
  const days = [31, (yi % 4 === 0 && yi % 100 !== 0) || yi % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mi - 1];
  if (di > days) return null;
  return `${String(yi).padStart(4, '0')}-${String(mi).padStart(2, '0')}-${String(di).padStart(2, '0')}`;
}

export function parseAmount(cell, exponent = 2) {
  let t = String(cell ?? '').trim();
  if (t === '') return null;
  let neg = false;
  const paren = /^\((.*)\)$/.exec(t);
  if (paren) { neg = true; t = paren[1].trim(); }
  if (t.startsWith('-')) { if (neg) return null; neg = true; t = t.slice(1).trim(); }
  t = t.replace(/^(?:BWP|P|R|\$)\s*/i, '');
  if (t.startsWith('-')) { if (neg) return null; neg = true; t = t.slice(1).trim(); }
  const frac = exponent > 0 ? `(?:\\.(\\d{1,${exponent}}))?` : '';
  const mt = new RegExp(`^(\\d{1,3}(?:,\\d{3})+|\\d+)${frac}$`).exec(t);
  if (!mt) return null;
  const v = Number(mt[1].replace(/,/g, '') + (mt[2] || '').padEnd(exponent, '0'));
  if (!Number.isSafeInteger(v)) return null;
  return neg ? -v : v;
}

// Returns { rows: [{ row, date, amountMinor, description, raw }], problems:
// [{ row, field, message }] }. `row` is the 1-based line of the record in
// the file (the header is row 1). Blank records are skipped.
export function parseStatement(text, { mapping = DEFAULT_MAPPING, dateFormat = 'DD/MM/YYYY', exponent = 2 } = {}) {
  const records = parseRecords(text);
  const headerIdx = records.findIndex((r) => r.some((f) => f.trim() !== ''));
  if (headerIdx < 0) throw new Error('the file is empty');
  const header = records[headerIdx].map((h) => h.trim());
  const lower = header.map((h) => h.toLowerCase());
  const col = {};
  for (const [key, name] of Object.entries(mapping)) {
    if (!name) continue;
    const i = lower.indexOf(String(name).trim().toLowerCase());
    if (i < 0) throw new Error(`column "${name}" (for ${key}) is not in the header: ${header.join(', ')}`);
    col[key] = i;
  }
  if (col.date === undefined) throw new Error('mapping.date is required');
  const split = col.debit !== undefined || col.credit !== undefined;
  if (split && (col.debit === undefined || col.credit === undefined)) throw new Error('map both debit and credit, or a single amount column');
  if (!split && col.amount === undefined) throw new Error('mapping.amount (or debit and credit) is required');

  const rows = []; const problems = [];
  for (let r = headerIdx + 1; r < records.length; r++) {
    const rec = records[r];
    const rowNo = r + 1;
    if (!rec.some((f) => f.trim() !== '')) continue;
    if (rec.length > header.length) { problems.push({ row: rowNo, field: 'row', message: `${rec.length} fields but the header has ${header.length}` }); continue; }
    const get = (k) => (col[k] === undefined ? '' : String(rec[col[k]] ?? '').trim());
    const date = parseDate(get('date'), dateFormat);
    if (!date) problems.push({ row: rowNo, field: 'date', message: `"${get('date')}" is not a ${dateFormat} date` });
    let amountMinor;
    if (split) {
      const dr = get('debit'); const cr = get('credit');
      const dv = dr === '' ? 0 : parseAmount(dr, exponent); const cv = cr === '' ? 0 : parseAmount(cr, exponent);
      if (dr === '' && cr === '') amountMinor = null;
      else if (dv === null || cv === null) amountMinor = null;
      // Bank statement convention: a debit column is money out, credit is money in.
      else amountMinor = cv - dv;
      if (amountMinor === null) problems.push({ row: rowNo, field: 'amount', message: `debit "${dr}" / credit "${cr}" is not an amount` });
    } else {
      amountMinor = parseAmount(get('amount'), exponent);
      if (amountMinor === null) problems.push({ row: rowNo, field: 'amount', message: `"${get('amount')}" is not an amount` });
    }
    rows.push({ row: rowNo, date, amountMinor, description: get('description'), ok: date !== null && amountMinor !== null });
  }
  return { header, rows, problems };
}
