// MEAAT SDK: the developer door. Zero dependencies; uses the platform
// fetch (Node 20+, browsers, Deno, Bun). Every call goes to the engine's
// HTTP API, so the engine applies all of its own rules.
//
//   import { meaat } from './client/sdk/index.mjs';
//   const m = meaat({ baseUrl: 'http://127.0.0.1:4000' });
//   await m.entries.post({ date: '2026-04-02', memo: 'Takings',
//     lines: [{ account: '1000', debit: 25000 }, { account: '4000', credit: 25000 }] });
//
// Amounts are always integer minor units (thebe for BWP): 25000 = P250.00.

/**
 * @typedef {{ account: string, debit?: number, credit?: number }} Line
 * @typedef {{ date: string, memo: string, lines: Line[], refs?: Record<string, string|number|boolean> }} Draft
 * @typedef {{ seq: number, id: string, prevHash: string, date: string, memo: string, lines: Line[], refs?: object, reverses?: number }} Entry
 * @typedef {{ seq: number, hash: string }} Head
 * @typedef {'balance_sheet'|'income_statement'|'cash_flow'|'trial_balance'|'receipt'} CardType
 * @typedef {{ from?: string, to?: string, asOf?: string, focus?: number, entryId?: string }} CardQuery
 * @typedef {{ csv: string, counterAccount: string, bankAccount?: string, mapping?: Record<string,string>, dateFormat?: string, importId?: string }} CsvImport
 */

/** Error thrown for any non-2xx answer. `code` is the engine's error code. */
export class MeaatError extends Error {
  /** @param {number} status @param {string} code @param {string} message @param {any} body */
  constructor(status, code, message, body) {
    super(`${status} ${code}: ${message}`);
    this.name = 'MeaatError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/**
 * Create a client.
 * @param {{ baseUrl?: string, fetch?: typeof fetch }} [opts]
 */
export function meaat({ baseUrl = 'http://127.0.0.1:4000', fetch: fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('meaat: no fetch available; pass { fetch }');
  const root = String(baseUrl).replace(/\/+$/, '');

  const qs = (params = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      p.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    const s = p.toString();
    return s ? `?${s}` : '';
  };

  async function call(method, path, body, { raw = false } = {}) {
    const res = await fetchImpl(root + path, body === undefined ? { method } : {
      method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      // The engine answers errors as { error: message, code }.
      const code = (data && data.code) || 'HTTP_ERROR';
      const message = data && typeof data.error === 'string' ? data.error : String(typeof data === 'string' ? data : JSON.stringify(data)).slice(0, 200);
      throw new MeaatError(res.status, code, message, data);
    }
    return raw ? { status: res.status, data } : data;
  }

  return Object.freeze({
    baseUrl: root,
    /** Liveness and a snapshot of the data layers. */
    health: () => call('GET', '/api/health'),
    /** @returns {Promise<Head>} */
    head: () => call('GET', '/api/head'),
    accounts: Object.freeze({
      /** The chart of accounts. */
      list: () => call('GET', '/api/accounts'),
    }),
    entries: Object.freeze({
      /** Post a balanced entry. @param {Draft} draft @returns {Promise<{ entry: Entry }>} */
      post: (draft) => call('POST', '/api/entries', draft),
      /** Reverse entry `seq` (mistakes are reversed, never edited). */
      reverse: (seq, { date, memo }) => call('POST', `/api/entries/${seq}/reverse`, { date, memo }),
    }),
    cards: Object.freeze({
      /**
       * Build cards. `types` is one type or a list.
       * @param {CardType|CardType[]} types @param {CardQuery} [query]
       */
      get: (types, query = {}) => call('GET', `/api/cards${qs({ types, ...query })}`),
    }),
    trails: Object.freeze({
      list: () => call('GET', '/api/trails'),
      get: (id) => call('GET', `/api/trails/${encodeURIComponent(id)}`),
      /** Save a trail (a view, never a journal write). */
      save: (trail) => call('PUT', '/api/trails', trail),
      /**
       * Follow an amount: both sides of each entry, reversals and shared refs.
       * @param {{ seq?: number, line?: number, amount?: string, amountMinor?: number, from?: string, to?: string, follow?: 'links'|'account' }} q
       */
      trace: (q) => call('GET', `/api/trace${qs(q)}`),
    }),
    /** Recompute the whole hash chain on the server. */
    verify: () => call('POST', '/api/verify', {}),
    /** Interpret a command-box text into a validated request (never posts). */
    command: (text, context) => call('POST', '/api/command', { text, context }),
    /** Layout plan for a request and viewport. */
    plan: (body) => call('POST', '/api/plan', body),
    /** Moving numbers for the sequence strip. */
    strip: (query = {}) => call('GET', `/api/strip${qs(query)}`),
    events: Object.freeze({
      list: (query = {}) => call('GET', `/api/events${qs(query)}`),
      stats: (query = {}) => call('GET', `/api/events/stats${qs(query)}`),
    }),
    import: Object.freeze({
      /** Parse a bank CSV and return drafts + problems; posts nothing. @param {CsvImport} body */
      preview: (body) => call('POST', '/api/import/csv', { ...body, mode: 'preview' }),
      /** Post a bank CSV through the engine; rejected rows come back per row. @param {CsvImport} body */
      csv: (body) => call('POST', '/api/import/csv', { ...body, mode: 'commit' }),
    }),
    /**
     * Export your books. 'bundle' (default) can be verified offline with
     * client/export/verify.mjs; 'json' is the raw entries; 'csv' is text.
     * @param {{ format?: 'bundle'|'json'|'csv', from?: string, to?: string }} [q]
     */
    export: ({ format = 'bundle', from, to } = {}) => call('GET', `/api/export${qs({ format, from, to })}`),
  });
}

export default meaat;
