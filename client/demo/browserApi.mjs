// The in-browser host for the demo. It answers the same /api routes the
// user door calls (same paths, same JSON shapes, same status codes as
// server/routes/*), but from a Ledger that lives in the page. Nothing leaves
// the browser: there is no server.
//
// The engine runs unchanged: core/ledger.mjs posts and hashes, core/cards
// builds the papers, server/routes/lib/* parses the CSV, traces amounts and
// writes the export. The only browser-specific part is the sha256 stand-in
// (client/demo/shims/crypto.mjs), wired in by the demo's Vite build.
//
// Works in Node too (it uses node:crypto there), which is how
// test/client/demo.test.mjs checks it.
import { Ledger } from '../../core/ledger.mjs';
import { buildCard } from '../../core/cards/index.mjs';
import { isValidDate } from '../../core/time.mjs';
import { parseStatement, parseAmount } from '../import/csv.mjs';
import { toDrafts, resolveAccounts, importIdFor } from '../import/toDrafts.mjs';
import { trace } from '../../server/routes/lib/trace.mjs';
import { ledgerJson, ledgerCsv, bundle, inPeriod } from '../../server/routes/lib/exportData.mjs';

// exportData counts bytes with Buffer.byteLength; give the browser one.
if (typeof globalThis.Buffer === 'undefined') {
  const enc = new TextEncoder();
  globalThis.Buffer = { byteLength: (s) => enc.encode(String(s)).length };
}

// The server's default chart (server/config.mjs DEMO_ACCOUNTS), copied
// rather than imported: server/config.mjs is not part of the engine's
// exported surface. test/client/demo.test.mjs fails if they drift.
export const DEMO_CHART = Object.freeze([
  Object.freeze({ code: '1000', name: 'Cash', type: 'asset', cash: true }),
  Object.freeze({ code: '1100', name: 'Receivables', type: 'asset', cf: 'operating' }),
  Object.freeze({ code: '1500', name: 'Equipment', type: 'asset', cf: 'investing' }),
  Object.freeze({ code: '2000', name: 'Payables', type: 'liability', cf: 'operating' }),
  Object.freeze({ code: '2100', name: 'Loan', type: 'liability', cf: 'financing' }),
  Object.freeze({ code: '3000', name: 'Capital', type: 'equity', cf: 'financing' }),
  Object.freeze({ code: '4000', name: 'Sales', type: 'revenue', cf: 'operating' }),
  Object.freeze({ code: '5000', name: 'Rent', type: 'expense', cf: 'operating' }),
]);

const KNOWN_CARDS = new Set(['trial_balance', 'balance_sheet', 'income_statement', 'cash_flow', 'receipt']);

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bad = (code, message) => new HttpError(400, code, message);

export function createDemoApi({ chart = DEMO_CHART, seed = [], engineVersion = 'browser-demo' } = {}) {
  const ledger = new Ledger({ accounts: chart });
  for (const draft of seed) ledger.post(draft);

  const routes = [
    ['GET', /^\/api\/health$/, () => [200, { ok: true, name: 'meaat', version: '0.0.0', head: ledger.head(), journalSize: ledger.size, accounts: ledger.accounts.list.length, eventCount: 0, dataDir: 'browser' }]],
    ['GET', /^\/api\/head$/, () => [200, ledger.head()]],
    ['GET', /^\/api\/accounts$/, () => [200, { accounts: ledger.accounts.list }]],
    ['POST', /^\/api\/entries$/, (q, body) => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('BAD_ENTRY', 'body must be a JSON object');
      if (body.reverses !== undefined) throw bad('BAD_ENTRY', 'use POST /api/entries/:seq/reverse to post a reversal');
      try { return [201, { entry: ledger.post(body) }]; } catch (e) { throw bad('BAD_ENTRY', e.message); }
    }],
    ['POST', /^\/api\/entries\/([^/]+)\/reverse$/, (q, body, m) => {
      const seq = Number(m[1]);
      if (!Number.isSafeInteger(seq) || seq < 1) throw bad('BAD_SEQ', 'seq must be a positive integer');
      const { date, memo } = body || {};
      try { return [201, { entry: ledger.reverse(seq, { date, memo }) }]; } catch (e) { throw bad('BAD_REVERSAL', e.message); }
    }],
    ['GET', /^\/api\/cards$/, (q) => cards(ledger, q)],
    ['GET', /^\/api\/trace$/, (q) => [200, traceRoute(ledger, q)]],
    ['POST', /^\/api\/import\/csv$/, (q, body) => importCsv(ledger, body)],
    ['GET', /^\/api\/export$/, (q) => exportRoute(ledger, q, engineVersion)],
  ];

  // handle(method, url, body) -> { status, body } (body is an object, or a
  // string for the CSV export). Never throws.
  function handle(method, url, body) {
    const u = new URL(url, 'http://demo.local');
    for (const [m, re, fn] of routes) {
      const match = u.pathname.match(re);
      if (!match) continue;
      if (m !== method) return { status: 405, body: { error: `${method} ${u.pathname} is not allowed`, code: 'METHOD_NOT_ALLOWED' } };
      try {
        const [status, out] = fn(u.searchParams, body, match);
        return { status, body: out };
      } catch (e) {
        if (e instanceof HttpError) return { status: e.status, body: { error: e.message, code: e.code } };
        return { status: 500, body: { error: e.message, code: 'INTERNAL' } };
      }
    }
    return { status: 404, body: { error: `${u.pathname} is not part of the browser demo`, code: 'NOT_IN_DEMO' } };
  }

  // A fetch that answers /api/* from the page and passes anything else on.
  function makeFetch(next = globalThis.fetch) {
    return async (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url;
      const path = new URL(url, 'http://demo.local').pathname;
      if (!path.startsWith('/api/')) return next(input, init);
      const method = (init.method || 'GET').toUpperCase();
      let body;
      if (init.body !== undefined) {
        try { body = JSON.parse(init.body); } catch { return json(400, { error: 'body is not JSON', code: 'BAD_JSON' }); }
      }
      const r = handle(method, url, body);
      if (typeof r.body === 'string') return new Response(r.body, { status: r.status, headers: { 'content-type': 'text/csv; charset=utf-8' } });
      return json(r.status, r.body);
    };
  }

  return { ledger, handle, makeFetch };
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

function cards(ledger, q) {
  const types = (q.get('types') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!types.length) throw bad('BAD_QUERY', 'types is required');
  if (types.length > 4) throw bad('BAD_QUERY', 'at most 4 card types per request');
  if (q.has('focus')) throw bad('BAD_QUERY', 'impact cards (focus) are not part of the browser demo');
  const params = {};
  for (const k of ['from', 'to', 'asOf']) if (q.has(k)) params[k] = q.get(k);
  if (q.has('entryId')) {
    const n = Number(q.get('entryId'));
    if (!Number.isSafeInteger(n) || n < 1) throw bad('BAD_QUERY', 'entryId must be a positive integer');
    params.entryId = n;
  }
  const view = ledger.view();
  const head = ledger.head();
  const out = [];
  for (const type of types) {
    if (!KNOWN_CARDS.has(type)) throw bad('BAD_QUERY', `unknown card type: ${type}`);
    let card;
    try { card = buildCard(type, view, params); } catch (e) { throw bad('CARD_BUILD_FAILED', `${type}: ${e.message}`); }
    out.push({ type, cacheKey: `${type}@${head.seq}`, cacheState: 'miss', card });
  }
  return [200, { head, cards: out }];
}

function traceRoute(ledger, q) {
  const opts = {};
  if (q.has('seq')) {
    opts.seq = Number(q.get('seq'));
    if (!Number.isSafeInteger(opts.seq) || opts.seq < 1) throw bad('BAD_TRACE', 'seq must be a positive integer');
  }
  if (q.has('line')) {
    opts.line = Number(q.get('line'));
    if (!Number.isSafeInteger(opts.line) || opts.line < 0) throw bad('BAD_TRACE', 'line must be 0 or more');
  }
  if (q.has('amountMinor')) {
    if (!/^\d+$/.test(q.get('amountMinor'))) throw bad('BAD_TRACE', 'amountMinor must be a whole number of minor units');
    opts.amountMinor = Number(q.get('amountMinor'));
  } else if (q.has('amount')) {
    const v = parseAmount(q.get('amount'), ledger.currency.exponent);
    if (v === null || v <= 0) throw bad('BAD_TRACE', 'amount must be a positive amount such as 1250.50');
    opts.amountMinor = v;
  }
  for (const k of ['from', 'to']) {
    if (q.has(k)) {
      if (!isValidDate(q.get(k))) throw bad('BAD_TRACE', `${k} must be YYYY-MM-DD`);
      opts[k] = q.get(k);
    }
  }
  const follow = q.get('follow') || 'links';
  if (follow !== 'links' && follow !== 'account') throw bad('BAD_TRACE', 'follow must be links or account');
  opts.follow = follow === 'account' ? 'account' : undefined;
  try { return trace(ledger, opts); } catch (e) { throw bad('BAD_TRACE', e.message); }
}

function importCsv(ledger, v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('BAD_IMPORT', 'body must be a JSON object');
  const mode = v.mode ?? 'preview';
  if (mode !== 'preview' && mode !== 'commit') throw bad('BAD_IMPORT', 'mode must be "preview" or "commit"');
  if (typeof v.csv !== 'string' || v.csv.trim() === '') throw bad('BAD_IMPORT', 'csv must be the file text');
  let parsed; let accounts;
  try {
    parsed = parseStatement(v.csv, { mapping: v.mapping || undefined, dateFormat: v.dateFormat || undefined, exponent: ledger.currency.exponent });
    accounts = resolveAccounts(ledger.accounts.list, { bankAccount: v.bankAccount, counterAccount: v.counterAccount });
  } catch (e) { throw bad('BAD_IMPORT', e.message); }
  const importId = typeof v.importId === 'string' && v.importId ? v.importId : importIdFor(v.csv);
  const drafts = toDrafts(parsed.rows, { ...accounts, importId });
  const dup = ledger.entries().some((e) => e.refs && e.refs.importId === importId);
  const summary = { importId, bankAccount: accounts.bank, counterAccount: accounts.counter, rows: parsed.rows.length };
  if (mode === 'preview') return [200, { mode, ...summary, alreadyImported: dup, drafts, problems: parsed.problems }];
  if (dup) throw new HttpError(409, 'ALREADY_IMPORTED', `entries with refs.importId ${importId} are already in the journal`);
  const posted = []; const rejected = [];
  for (const draft of drafts) {
    try { posted.push({ row: draft.refs.csvRow, seq: ledger.post(draft).seq }); } catch (e) { rejected.push({ row: draft.refs.csvRow, message: e.message }); }
  }
  return [rejected.length || parsed.problems.length ? 200 : 201, { mode, ...summary, posted, rejected, problems: parsed.problems, head: ledger.head() }];
}

function exportRoute(ledger, q, engineVersion) {
  const format = q.get('format') || 'json';
  const from = q.get('from') || undefined;
  const to = q.get('to') || undefined;
  for (const [k, v] of [['from', from], ['to', to]]) {
    if (v !== undefined && !isValidDate(v)) throw bad('BAD_EXPORT', `${k} must be YYYY-MM-DD`);
  }
  if (from && to && from > to) throw bad('BAD_EXPORT', 'from is after to');
  const period = from || to ? { from: from || null, to: to || null } : null;
  const entries = () => ledger.entries().filter((e) => inPeriod(e, period || {}));
  if (format === 'json') return [200, ledgerJson(ledger, { entries: entries(), period })];
  if (format === 'csv') return [200, ledgerCsv(ledger, entries())];
  if (format === 'bundle') return [200, bundle(ledger, { period, exportedAt: new Date().toISOString(), engineVersion })];
  throw bad('BAD_EXPORT', 'format must be json, csv or bundle');
}
