// Reader registry. Every reader exports `format` and
// `read(text, options) -> { header, rows: [{ row, fields }] }` (see csv.mjs).
// XML and PDF readers plug in here later without other changes.
import * as csv from './csv.mjs';

export const READERS = Object.freeze({ csv });

export function readerFor(fileName) {
  const ext = String(fileName).toLowerCase().split('.').pop();
  const reader = READERS[ext];
  if (!reader) throw new Error(`no reader for ".${ext}" files (have: ${Object.keys(READERS).join(', ')})`);
  return reader;
}
