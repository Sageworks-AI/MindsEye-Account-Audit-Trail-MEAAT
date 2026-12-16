// Follow an amount through the ledger. Pure: reads entries, builds a trail
// with the engine's own trail model (core/trail.mjs), never writes.
//
// A trace starts from one entry (by seq) or from every line in a period
// whose amount equals the one asked for (each seed is its own trace, at
// most MAX_TRACES). Each trace holds:
//   - the seed entry, with BOTH sides (every line of the entry),
//   - the entries linked to it by a reversal (either direction),
//   - the entries that share a business reference with it (refs such as an
//     invoice number; import bookkeeping refs importId/csvRow are ignored),
//   - with follow=account, the later entries in the period on the seed's
//     accounts (both sides again),
// all limited to the period. Double entry is always visible: an entry is
// either in a trace with every line, or not at all.
//
// Checks: every entry in the trace balances (debits = credits), the trace
// as a whole balances, and the engine's validateTrail passes with target =
// the signed sum of the terminal lines read back from the ledger itself.
import { makeNode, createTrail, addNode, addLink, setTarget, signedAmount, validateTrail,
  deriveSameEntryLinks, deriveReversalLinks, deriveRefLinks, deriveSameAccountLinks } from '../../../core/trail.mjs';

export const MAX_TRACES = 7;
export const MAX_ENTRIES_PER_TRACE = 40;
const IGNORED_REFS = new Set(['importId', 'csvRow']);
export const LANES = Object.freeze({ asset: 'Assets', liability: 'Liabilities', equity: 'Equity', revenue: 'Income', expense: 'Expenses' });

const inPeriod = (e, p) => (!p.from || e.date >= p.from) && (!p.to || e.date <= p.to);
const businessRefs = (e) => Object.entries(e.refs || {}).filter(([k]) => !IGNORED_REFS.has(k)).map(([k, v]) => `${k}=${v}`);

export function findSeeds(entries, { seq, line, amountMinor, period = {} }) {
  if (seq !== undefined) {
    const e = entries.find((x) => x.seq === seq);
    if (!e) throw new Error(`no entry with seq ${seq}`);
    if (line !== undefined && !e.lines[line]) throw new Error(`entry ${seq} has no line ${line}`);
    return [{ seq, lineIndex: line ?? null }];
  }
  if (amountMinor === undefined) throw new Error('give seq (an entry) or amount');
  const seeds = [];
  for (const e of entries) {
    if (!inPeriod(e, period)) continue;
    const i = e.lines.findIndex((l) => (l.debit || l.credit) === amountMinor);
    if (i >= 0) seeds.push({ seq: e.seq, lineIndex: i });
  }
  return seeds;
}

function groupFor(entries, seed, period, follow) {
  const bySeq = new Map(entries.map((e) => [e.seq, e]));
  const inP = entries.filter((e) => inPeriod(e, period));
  const start = bySeq.get(seed.seq);
  const group = new Map([[start.seq, start]]);
  const queue = [start];
  while (queue.length && group.size < MAX_ENTRIES_PER_TRACE) {
    const e = queue.shift();
    const refs = new Set(businessRefs(e));
    for (const o of inP) {
      if (group.has(o.seq)) continue;
      const linked = o.reverses === e.seq || e.reverses === o.seq || businessRefs(o).some((r) => refs.has(r));
      if (linked) { group.set(o.seq, o); queue.push(o); }
    }
  }
  if (follow === 'account') {
    const accounts = new Set(start.lines.map((l) => l.account));
    for (const o of inP) {
      if (group.size >= MAX_ENTRIES_PER_TRACE) break;
      if (o.seq > start.seq && !group.has(o.seq) && o.lines.some((l) => accounts.has(l.account))) group.set(o.seq, o);
    }
  }
  return [...group.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq));
}

export function trace(ledger, { seq, line, amountMinor, from, to, follow } = {}) {
  const entries = ledger.entries();
  const period = { from: from || null, to: to || null };
  const chart = new Map(ledger.accounts.list.map((a) => [a.code, a]));
  const seeds = findSeeds(entries, { seq, line, amountMinor, period });
  const traces = seeds.slice(0, MAX_TRACES).map((seed, k) => {
    const group = groupFor(entries, seed, period, follow);
    const groupSeqs = new Set(group.map((e) => e.seq));
    let trail = createTrail({ id: `trace-${seed.seq}${seed.lineIndex === null ? '' : `-${seed.lineIndex}`}`, name: `Trace of entry ${seed.seq}` });
    for (const e of group) e.lines.forEach((_, i) => { trail = addNode(trail, makeNode(e, i)); });
    const ids = new Set(trail.nodes.map((n) => n.id));
    const links = [
      ...deriveSameEntryLinks(group), ...deriveReversalLinks(group),
      ...deriveRefLinks(group).filter((l) => !IGNORED_REFS.has(String(l.note).split('=')[0])),
      ...(follow === 'account' ? deriveSameAccountLinks(group) : []),
    ].filter((l) => ids.has(l.from) && ids.has(l.to));
    for (const l of links) trail = addLink(trail, l);
    // Target from the ledger itself (not from the nodes): the signed sum of
    // the terminal lines, read back through ledger.getEntry.
    const outgoing = new Set(trail.links.map((l) => l.from));
    let target = 0;
    for (const n of trail.nodes) {
      if (outgoing.has(n.id)) continue;
      const ln = ledger.getEntry(n.seq).lines[n.lineIndex];
      target += ln.debit > 0 ? ln.debit : -ln.credit;
    }
    trail = setTarget(trail, target);
    const model = validateTrail(trail, ledger);
    const entryChecks = group.map((e) => {
      const s = e.lines.reduce((acc, l) => acc + (l.debit || 0) - (l.credit || 0), 0);
      return { name: `entry ${e.seq} balances (debits = credits)`, pass: s === 0, detail: `net ${s}` };
    });
    const net = trail.nodes.reduce((acc, n) => acc + signedAmount(n), 0);
    const checks = [...entryChecks, { name: 'trace balances as a whole', pass: net === 0, detail: `net ${net}` }, ...model.checks];
    const nodes = trail.nodes.map((n) => {
      const a = chart.get(n.account) || {};
      const e = group.find((x) => x.seq === n.seq);
      return { ...n, accountName: a.name || n.account, type: a.type || 'unknown', lane: LANES[a.type] || 'Other', memo: e.memo, reverses: e.reverses ?? null, seed: n.seq === seed.seq };
    });
    return {
      id: trail.id,
      index: k,
      seed,
      entries: [...groupSeqs],
      nodes,
      links: trail.links,
      steps: nodes.map((n) => ({ date: n.date, seq: n.seq, memo: n.memo, account: n.account, accountName: n.accountName, side: n.side, amountMinor: n.amount })),
      target,
      checks,
      status: checks.every((c) => c.pass) ? 'balanced' : 'unbalanced',
    };
  });
  return { period, follow: follow || 'links', currency: ledger.currency, found: seeds.length, shown: traces.length, lanes: Object.values(LANES), traces };
}
