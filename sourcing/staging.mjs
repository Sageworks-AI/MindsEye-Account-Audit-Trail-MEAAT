// Staging: the sourced lines plus their slot placement, written as stable
// JSON (sorted keys, lines ordered by date then pick). Staging never writes
// to the journal; posting is a later, explicit step.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256, TAGS, assignPicks } from './lines.mjs';
import { parseAmount, parseDate } from './parse.mjs';
import { compareLines, placeLines } from './slots.mjs';

export function stableStringify(value) {
  const norm = (v) => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = norm(v[k]);
      return out;
    }
    return v;
  };
  return `${JSON.stringify(norm(value), null, 2)}\n`;
}

// A hand-tagged line. The user supplies everything; nothing is inferred.
// Anything missing or unreadable still lands in `unknown`.
export function manualLine(stage, { date, amount, tag, description = '', accountCode = null, currency }) {
  const n = stage.lines.filter((l) => l.source === 'manual').length + 1;
  const unknown = [];
  const d = parseDate(date);
  if (d === null) unknown.push('date');
  const amountMinor = Number.isInteger(amount) ? amount : parseAmount(amount, stage.exponent);
  if (amountMinor === null) unknown.push('amount');
  const t = TAGS.includes(tag) ? tag : 'unknown';
  if (t === 'unknown') unknown.push('tag');
  return {
    lineId: sha256(`${stage.fileHash}:manual:${n}`).slice(0, 16),
    source: 'manual',
    file: { name: stage.file.name, sha256: stage.fileHash },
    row: null,
    date: d,
    amountMinor,
    currency: currency || stage.currency,
    tag: t,
    accountCode,
    description: String(description),
    unknown,
  };
}

// Picks are recomputed per date over file lines first (row order), then
// manual lines in the order they were added.
function relabel(lines) {
  const file = lines.filter((l) => l.source === 'file').sort((a, b) => a.row - b.row);
  const manual = lines.filter((l) => l.source === 'manual');
  return assignPicks([...file, ...manual].map(({ timeLabel, ...rest }) => rest));
}

export function buildStage({ fileName, sourced, slots }) {
  const lines = [...sourced.lines].sort(compareLines);
  return {
    version: 1,
    file: { name: fileName, sha256: sourced.fileHash },
    fileHash: sourced.fileHash,
    mapping: sourced.mapping.name,
    currency: sourced.mapping.currency,
    exponent: sourced.mapping.exponent,
    slotsInput: slots,
    lines,
    placement: placeLines(lines, slots),
  };
}

export function addManualLine(stage, entry) {
  const lines = relabel([...stage.lines, manualLine(stage, entry)]).sort(compareLines);
  return { ...stage, lines, placement: placeLines(lines, stage.slotsInput) };
}

export function writeStage(stage, outDir) {
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, `${stage.fileHash}.json`);
  writeFileSync(path, stableStringify(stage));
  return path;
}
