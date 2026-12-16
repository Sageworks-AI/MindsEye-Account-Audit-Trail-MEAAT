#!/usr/bin/env node
// Verify a MEAAT export offline: npm run client:verify-export <file>
//
// For a bundle ({ manifest, files }):
//   1. each file's sha256 matches the manifest,
//   2. ledger.json re-hashes from GENESIS: every entry's id is recomputed
//      from its body, every prevHash links to the entry before, seq runs
//      1..N, and the last id equals manifest.head.hash at seq head.seq,
//   3. every ledger.csv row matches a line of ledger.json.
// For a plain JSON export (GET /api/export?format=json) only step 2 runs;
// an export that starts after seq 1 (a period) is checked link by link
// from its first entry and reported as partial.
// Uses only the engine's exported hash and money helpers.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENESIS_HASH, hashEntryBody, sha256Hex } from '../../core/hash.mjs';
import { formatMinor } from '../../core/money.mjs';
import { parseRecords } from '../../server/routes/lib/csv.mjs';

function bodyOf(e) {
  const hb = {
    seq: e.seq, prevHash: e.prevHash, date: e.date, memo: e.memo,
    lines: e.lines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit })),
  };
  if (e.reverses !== undefined) hb.reverses = e.reverses;
  if (e.refs !== undefined) hb.refs = e.refs;
  return hb;
}

export function verifyChain(entries) {
  if (!Array.isArray(entries)) return { ok: false, reason: 'entries is not a list' };
  if (entries.length === 0) return { ok: true, partial: false, head: { seq: 0, hash: GENESIS_HASH } };
  const partial = entries[0].seq !== 1;
  let prev = partial ? entries[0].prevHash : GENESIS_HASH;
  let seq = entries[0].seq;
  for (const e of entries) {
    if (e.seq !== seq) return { ok: false, seq: e.seq, reason: `seq ${e.seq} out of order (expected ${seq})` };
    if (e.prevHash !== prev) return { ok: false, seq: e.seq, reason: 'prevHash does not link to the entry before' };
    if (hashEntryBody(bodyOf(e)) !== e.id) return { ok: false, seq: e.seq, reason: 'id does not match the entry body (tampered)' };
    prev = e.id; seq++;
  }
  const last = entries[entries.length - 1];
  return { ok: true, partial, from: entries[0].seq, head: { seq: last.seq, hash: last.id } };
}

export function verifyExport(doc) {
  const problems = [];
  const facts = [];
  if (doc && doc.manifest && doc.files) {
    const { manifest, files } = doc;
    for (const [name, meta] of Object.entries(manifest.files || {})) {
      if (typeof files[name] !== 'string') { problems.push(`${name}: missing from the bundle`); continue; }
      const h = sha256Hex(files[name]);
      if (h !== meta.sha256) problems.push(`${name}: sha256 ${h.slice(0, 16)}… does not match the manifest ${String(meta.sha256).slice(0, 16)}…`);
      else facts.push(`${name}: sha256 matches`);
    }
    let ledger;
    try { ledger = JSON.parse(files['ledger.json']); } catch (e) { problems.push(`ledger.json: not JSON (${e.message})`); }
    if (ledger) {
      const chain = verifyChain(ledger.entries);
      if (!chain.ok) problems.push(`chain broken at seq ${chain.seq}: ${chain.reason}`);
      else if (chain.partial) problems.push('ledger.json does not start at seq 1, so it cannot be checked from GENESIS');
      else if (chain.head.seq !== manifest.head.seq || chain.head.hash !== manifest.head.hash) {
        problems.push(`chain head ${chain.head.seq}/${chain.head.hash.slice(0, 12)} does not match the manifest head ${manifest.head.seq}/${String(manifest.head.hash).slice(0, 12)}`);
      } else facts.push(`chain from GENESIS to seq ${chain.head.seq} matches the manifest head ${chain.head.hash.slice(0, 16)}…`);
      if (typeof files['ledger.csv'] === 'string') {
        const csvProblems = checkCsv(files['ledger.csv'], ledger);
        problems.push(...csvProblems);
        if (!csvProblems.length) facts.push('ledger.csv rows match ledger.json lines');
      }
    }
    return { ok: problems.length === 0, kind: 'bundle', facts, problems };
  }
  if (doc && Array.isArray(doc.entries)) {
    const chain = verifyChain(doc.entries);
    if (!chain.ok) problems.push(`chain broken at seq ${chain.seq}: ${chain.reason}`);
    else facts.push(chain.partial
      ? `entries ${chain.from}..${chain.head.seq} link and re-hash (partial: starts after GENESIS)`
      : `chain from GENESIS to seq ${chain.head.seq}, head ${chain.head.hash.slice(0, 16)}…`);
    return { ok: problems.length === 0, kind: 'ledger', facts, problems };
  }
  return { ok: false, kind: 'unknown', facts, problems: ['not a MEAAT export (expected a bundle or a JSON export)'] };
}

function checkCsv(text, ledger) {
  const out = [];
  const recs = parseRecords(text).filter((r) => r.some((f) => f !== ''));
  const [head, ...rows] = recs;
  const col = Object.fromEntries((head || []).map((h, i) => [h, i]));
  const bySeq = new Map(ledger.entries.map((e) => [e.seq, e]));
  const used = new Map();
  rows.forEach((r, i) => {
    const seq = Number(r[col.seq]);
    const e = bySeq.get(seq);
    if (!e) { out.push(`ledger.csv row ${i + 2}: seq ${r[col.seq]} is not in ledger.json`); return; }
    const k = used.get(seq) || 0; used.set(seq, k + 1);
    const l = e.lines[k];
    const cur = ledger.currency;
    const want = [e.date, e.memo, l && l.account, l && l.debit ? formatMinor(l.debit, cur) : '', l && l.credit ? formatMinor(l.credit, cur) : '', e.id];
    const got = [r[col.date], r[col.memo], r[col.account_code], r[col.debit], r[col.credit], r[col.entry_id]];
    if (!l || want.some((w, j) => w !== got[j])) out.push(`ledger.csv row ${i + 2}: does not match seq ${seq} line ${k + 1}`);
  });
  return out;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const file = process.argv[2];
  if (!file) { console.error('usage: npm run client:verify-export <export.json>'); process.exit(2); }
  let doc;
  try { doc = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`verify-export: cannot read ${file}: ${e.message}`); process.exit(2); }
  const r = verifyExport(doc);
  for (const f of r.facts) console.log(`  ok    ${f}`);
  for (const p of r.problems) console.log(`  FAIL  ${p}`);
  console.log(r.ok ? `verify-export: VERIFIED (${r.kind})` : `verify-export: NOT VERIFIED (${r.problems.length} problem(s))`);
  process.exit(r.ok ? 0 : 1);
}
