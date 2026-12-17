// RFC 4180 CSV reader. Quoted fields may hold commas, doubled quotes ("")
// and line breaks; records end in CRLF or LF. A leading byte-order mark is
// dropped. The first record is the header.
//
// Reader interface (shared by every reader in sourcing/readers/):
//   read(text, options) -> { header: string[], rows: RawRow[] }
//   RawRow = { row, fields: { [headerName]: string } }
// `row` is the 1-based record number in the file (the header is record 1),
// so a field that spans two lines still counts as one row. Records whose
// fields are all empty (blank lines) are skipped but keep their number.

export const format = 'csv';

export function parseRecords(text) {
  if (typeof text !== 'string') throw new Error('csv: text must be a string');
  let s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records = [];
  let field = '';
  let record = [];
  let inQuotes = false;
  let quotedStart = 0;
  let i = 0;
  const endField = () => { record.push(field); field = ''; };
  const endRecord = () => { endField(); records.push(record); record = []; };
  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += c; i += 1; continue;
    }
    if (c === '"') {
      if (field !== '') throw new Error(`csv: stray quote in record ${records.length + 1}`);
      inQuotes = true; quotedStart = records.length + 1; i += 1; continue;
    }
    if (c === ',') { endField(); i += 1; continue; }
    if (c === '\r' && s[i + 1] === '\n') { endRecord(); i += 2; continue; }
    if (c === '\n' || c === '\r') { endRecord(); i += 1; continue; }
    field += c; i += 1;
  }
  if (inQuotes) throw new Error(`csv: unterminated quoted field starting in record ${quotedStart}`);
  if (field !== '' || record.length > 0) endRecord();
  return records;
}

export function read(text, options = {}) {
  const records = parseRecords(text);
  if (records.length === 0) throw new Error('csv: file is empty');
  const header = records[0].map((h) => h.trim());
  const rows = [];
  for (let r = 1; r < records.length; r++) {
    const cells = records[r];
    if (cells.every((c) => c.trim() === '')) continue;
    if (cells.length > header.length) {
      throw new Error(`csv: record ${r + 1} has ${cells.length} fields, header has ${header.length}`);
    }
    const fields = {};
    header.forEach((h, k) => { fields[h] = cells[k] ?? ''; });
    rows.push({ row: r + 1, fields });
  }
  return { header, rows, format, ...(options.name ? { name: options.name } : {}) };
}
