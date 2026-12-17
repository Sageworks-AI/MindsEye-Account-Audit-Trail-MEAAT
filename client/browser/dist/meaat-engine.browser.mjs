// MEAAT engine — browser build (format meaat-browser-engine v1)
// Engine version: 0.0.0
// Built: 2026-12-17T13:13:58.071Z
// sha256 of the body below this header: d19331a03095c41ae6d3372856b157d87355c9b68b1c48c811f7f4b05847d3cd
// Source entry: client/browser/entry.mjs
// Do not edit by hand. Rebuild with: npm run client:browser-build. Copy byte-for-byte into MEAAT-CA vendor/.
const DEFAULT_CURRENCY = Object.freeze({
  code: "BWP",
  exponent: 2,
  symbol: "P"
});
function assertMinor(amount, label = "amount") {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount)) {
    throw new Error(`${label} must be a safe integer, got ${String(amount)}`);
  }
  return amount;
}
function addMinor(a, b, label = "sum") {
  assertMinor(a, "a");
  assertMinor(b, "b");
  const r = a + b;
  if (!Number.isSafeInteger(r)) {
    throw new Error(`${label} exceeds Number.MAX_SAFE_INTEGER`);
  }
  return r;
}
function formatMinor(amount, currency = DEFAULT_CURRENCY) {
  assertMinor(amount);
  const exp = currency.exponent;
  if (!Number.isInteger(exp) || exp < 0 || exp > 6) {
    throw new Error(`bad currency exponent: ${exp}`);
  }
  if (exp === 0) return String(amount);
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const factor = 10 ** exp;
  const whole = Math.floor(abs / factor);
  const frac = abs % factor;
  return `${sign}${whole}.${String(frac).padStart(exp, "0")}`;
}
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function isValidDate(str) {
  if (typeof str !== "string") return false;
  const m = DATE_RE.exec(str);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
function validateDate(str, label = "date") {
  if (!isValidDate(str)) {
    throw new Error(`${label} is not a real calendar date in YYYY-MM-DD form: ${str}`);
  }
  return str;
}
function compareTick(a, b) {
  if (a.date < b.date) return -1;
  if (a.date > b.date) return 1;
  if (a.seq < b.seq) return -1;
  if (a.seq > b.seq) return 1;
  return 0;
}
const K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
function sha256Bytes(bytes) {
  const len = bytes.length;
  const padded = new Uint8Array(len + 9 + 63 >> 6 << 6);
  padded.set(bytes);
  padded[len] = 128;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(len / 536870912));
  view.setUint32(padded.length - 4, len << 3 >>> 0);
  const h = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => x >>> n | x << 32 - n;
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ w[i - 15] >>> 3;
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] >>> 0;
      const t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + (a & b ^ a & c ^ b & c) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}
const encoder = new TextEncoder();
function createHash(algorithm) {
  if (algorithm !== "sha256") throw new Error(`demo crypto shim: only sha256 is available, not ${algorithm}`);
  const parts = [];
  const hash = {
    update(data) {
      parts.push(typeof data === "string" ? encoder.encode(data) : new Uint8Array(data));
      return hash;
    },
    digest(encoding) {
      if (encoding !== "hex") throw new Error("demo crypto shim: only hex digests are available");
      const total = parts.reduce((n, p) => n + p.length, 0);
      const all = new Uint8Array(total);
      let at = 0;
      for (const p of parts) {
        all.set(p, at);
        at += p.length;
      }
      return sha256Bytes(all);
    }
  };
  return hash;
}
function canonicalize(value) {
  return JSON.stringify(sortKeys(value));
}
function sortKeys(v) {
  if (v === null || typeof v === "boolean" || typeof v === "string") return v;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("canonicalize: non-finite number");
    return v;
  }
  if (v === void 0) throw new Error("canonicalize: undefined value");
  if (Array.isArray(v)) return v.map(sortKeys);
  if (typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      const val = v[k];
      if (val === void 0) continue;
      out[k] = sortKeys(val);
    }
    return out;
  }
  throw new Error(`canonicalize: unsupported type ${typeof v}`);
}
const GENESIS_HASH = "0".repeat(64);
function sha256Hex(str) {
  return createHash("sha256").update(str).digest("hex");
}
function hashEntryBody(body) {
  return sha256Hex(canonicalize(body));
}
function shortHash(value, chars = 16) {
  const s = typeof value === "string" ? value : canonicalize(value);
  return sha256Hex(s).slice(0, chars);
}
const TYPES = /* @__PURE__ */ new Set(["asset", "liability", "equity", "revenue", "expense"]);
const CF_CLASSES$1 = /* @__PURE__ */ new Set(["operating", "investing", "financing"]);
const NATURAL = {
  asset: "debit",
  liability: "credit",
  equity: "credit",
  revenue: "credit",
  expense: "debit"
};
function naturalSide(type) {
  const s = NATURAL[type];
  if (!s) throw new Error(`unknown account type: ${type}`);
  return s;
}
function naturalBalance(type, debit, credit) {
  return naturalSide(type) === "debit" ? debit - credit : credit - debit;
}
function validateAccounts(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error("accounts must be a non-empty array");
  }
  const seen = /* @__PURE__ */ new Set();
  const list = [];
  for (const acct of input) {
    if (!acct || typeof acct !== "object") {
      throw new Error("account entry must be an object");
    }
    const { code, name, type, cash, cf } = acct;
    if (typeof code !== "string" || !code) throw new Error(`bad account code: ${String(code)}`);
    if (seen.has(code)) throw new Error(`duplicate account code: ${code}`);
    seen.add(code);
    if (typeof name !== "string" || !name) throw new Error(`account ${code}: name required`);
    if (!TYPES.has(type)) throw new Error(`account ${code}: bad type "${type}"`);
    if (cash !== void 0 && typeof cash !== "boolean") {
      throw new Error(`account ${code}: cash must be boolean`);
    }
    if (cash === true && type !== "asset") {
      throw new Error(`account ${code}: cash accounts must be assets`);
    }
    if (cf !== void 0 && !CF_CLASSES$1.has(cf)) {
      throw new Error(`account ${code}: bad cf class "${cf}"`);
    }
    list.push(Object.freeze({
      code,
      name,
      type,
      cash: cash === true,
      cf: cf || void 0
    }));
  }
  list.sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  const byCode = /* @__PURE__ */ Object.create(null);
  for (const a of list) byCode[a.code] = a;
  return Object.freeze({ list: Object.freeze(list), byCode: Object.freeze(byCode) });
}
const MAX_ENTRY_LINES = 32;
function validateLine(line, byCode) {
  if (!line || typeof line !== "object") throw new Error("line must be an object");
  const { account, debit, credit } = line;
  if (typeof account !== "string" || !byCode[account]) {
    throw new Error(`unknown account: ${String(account)}`);
  }
  const hasD = debit !== void 0 && debit !== null && debit !== 0;
  const hasC = credit !== void 0 && credit !== null && credit !== 0;
  if (hasD && hasC) throw new Error(`line on ${account}: exactly one of debit/credit`);
  if (!hasD && !hasC) throw new Error(`line on ${account}: need debit or credit`);
  const amount = hasD ? debit : credit;
  assertMinor(amount, `${account} amount`);
  if (amount < 0) throw new Error(`${account}: negative amount`);
  return { account, debit: hasD ? amount : 0, credit: hasC ? amount : 0 };
}
function validateBody(body, byCode) {
  if (!body || typeof body !== "object") throw new Error("draft must be an object");
  validateDate(body.date, "date");
  if (typeof body.memo !== "string" || !body.memo) throw new Error("memo required");
  if (!Array.isArray(body.lines) || body.lines.length < 2) {
    throw new Error("at least 2 lines required");
  }
  if (body.lines.length > MAX_ENTRY_LINES) {
    throw new Error(`entry has too many lines: ${body.lines.length} > ${MAX_ENTRY_LINES}`);
  }
  const lines = body.lines.map((l) => validateLine(l, byCode));
  let debits = 0;
  let credits = 0;
  for (const l of lines) {
    debits = addMinor(debits, l.debit, "debits");
    credits = addMinor(credits, l.credit, "credits");
  }
  if (debits !== credits) {
    throw new Error(`unbalanced entry: debits=${debits} credits=${credits}`);
  }
  if (debits === 0) throw new Error("entry has zero value");
  if (body.refs !== void 0) {
    if (!body.refs || typeof body.refs !== "object" || Array.isArray(body.refs)) {
      throw new Error("refs must be a plain object");
    }
    for (const k of Object.keys(body.refs)) {
      const v = body.refs[k];
      if (!k) throw new Error("refs key must be non-empty");
      const t = typeof v;
      if (t !== "string" && t !== "number" && t !== "boolean") {
        throw new Error(`refs.${k}: unsupported value type`);
      }
    }
  }
  return {
    date: body.date,
    memo: body.memo,
    lines,
    ...body.refs !== void 0 ? { refs: { ...body.refs } } : {}
  };
}
function freezeEntry(e) {
  return Object.freeze({
    seq: e.seq,
    id: e.id,
    prevHash: e.prevHash,
    date: e.date,
    memo: e.memo,
    lines: Object.freeze(e.lines.map((l) => Object.freeze({
      account: l.account,
      debit: l.debit,
      credit: l.credit
    }))),
    ...e.reverses !== void 0 ? { reverses: e.reverses } : {},
    ...e.refs !== void 0 ? { refs: Object.freeze({ ...e.refs }) } : {}
  });
}
function hashBodyOf(body, { reverses, prevHash, seq }) {
  const hb = {
    seq,
    prevHash,
    date: body.date,
    memo: body.memo,
    lines: body.lines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit }))
  };
  if (reverses !== void 0) hb.reverses = reverses;
  if (body.refs !== void 0) hb.refs = body.refs;
  return hb;
}
class Ledger {
  #accounts;
  #currency;
  #entries = [];
  #head = { seq: 0, hash: GENESIS_HASH };
  #byId = /* @__PURE__ */ new Map();
  #reversedSeqs = /* @__PURE__ */ new Set();
  #reversalSeqs = /* @__PURE__ */ new Set();
  constructor({ accounts, currency = DEFAULT_CURRENCY } = {}) {
    this.#accounts = validateAccounts(accounts);
    this.#currency = Object.freeze({ ...currency });
  }
  get accounts() {
    return this.#accounts;
  }
  get currency() {
    return this.#currency;
  }
  get size() {
    return this.#entries.length;
  }
  head() {
    return { seq: this.#head.seq, hash: this.#head.hash };
  }
  getEntry(seq) {
    const e = this.#entries[seq - 1];
    if (!e) throw new Error(`no entry with seq ${seq}`);
    return e;
  }
  byId(id) {
    const e = this.#byId.get(id);
    if (!e) throw new Error(`no entry with id ${id}`);
    return e;
  }
  resolveRef(ref) {
    if (Number.isSafeInteger(ref) && ref >= 1) return this.getEntry(ref);
    if (typeof ref === "string" && ref.length > 0) return this.byId(ref);
    throw new Error(`cannot resolve entry reference: ${String(ref)}`);
  }
  tickOf(seq) {
    const e = this.getEntry(seq);
    return Object.freeze({ date: e.date, seq: e.seq });
  }
  entries() {
    return Object.freeze(this.#entries.slice());
  }
  post(draft) {
    if (draft && draft.reverses !== void 0) {
      throw new Error("use reverse() to post a reversal");
    }
    const body = validateBody(draft, this.#accounts.byCode);
    return this.#append(body, void 0);
  }
  reverse(seq, { date, memo } = {}) {
    if (!Number.isSafeInteger(seq) || seq < 1) throw new Error("seq must be a positive integer");
    if (this.#reversedSeqs.has(seq)) throw new Error(`entry ${seq} already reversed`);
    if (this.#reversalSeqs.has(seq)) throw new Error(`cannot reverse a reversal (entry ${seq})`);
    const original = this.getEntry(seq);
    if (typeof memo !== "string" || !memo) throw new Error("reversal memo required");
    validateDate(date, "reversal date");
    if (date < original.date) throw new Error("reversal date cannot precede the original");
    const mirrored = original.lines.map((l) => l.debit > 0 ? { account: l.account, credit: l.debit } : { account: l.account, debit: l.credit });
    const body = validateBody({ date, memo, lines: mirrored }, this.#accounts.byCode);
    const entry = this.#append(body, seq);
    this.#reversedSeqs.add(seq);
    this.#reversalSeqs.add(entry.seq);
    return entry;
  }
  #append(body, reversesSeq) {
    const seq = this.#entries.length + 1;
    const prevHash = this.#head.hash;
    const hb = hashBodyOf(body, { reverses: reversesSeq, prevHash, seq });
    const id = hashEntryBody(hb);
    const entry = freezeEntry({
      seq,
      id,
      prevHash,
      date: body.date,
      memo: body.memo,
      lines: body.lines,
      reverses: reversesSeq,
      refs: body.refs
    });
    this.#entries.push(entry);
    this.#byId.set(id, entry);
    this.#head = { seq, hash: id };
    return entry;
  }
  verify() {
    let prevHash = GENESIS_HASH;
    for (let i = 0; i < this.#entries.length; i++) {
      const e = this.#entries[i];
      const expectedSeq = i + 1;
      if (e.seq !== expectedSeq) {
        return { ok: false, firstBroken: e.seq, reason: `seq mismatch (expected ${expectedSeq})` };
      }
      if (e.prevHash !== prevHash) {
        return { ok: false, firstBroken: e.seq, reason: "prevHash mismatch" };
      }
      const hb = {
        seq: e.seq,
        prevHash: e.prevHash,
        date: e.date,
        memo: e.memo,
        lines: e.lines.map((l) => ({ account: l.account, debit: l.debit, credit: l.credit }))
      };
      if (e.reverses !== void 0) hb.reverses = e.reverses;
      if (e.refs !== void 0) hb.refs = e.refs;
      if (hashEntryBody(hb) !== e.id) {
        return { ok: false, firstBroken: e.seq, reason: "id mismatch (tampered)" };
      }
      prevHash = e.id;
    }
    return { ok: true, head: { seq: this.#head.seq, hash: this.#head.hash } };
  }
  view(opts = {}) {
    return new LedgerView(this, opts);
  }
}
class LedgerView {
  #parent;
  #asOfSeq;
  #excludeSeq;
  #overlay;
  #cached;
  constructor(parent, { asOfSeq, excludeSeq, overlay } = {}) {
    this.#parent = parent;
    if (asOfSeq !== void 0 && (!Number.isSafeInteger(asOfSeq) || asOfSeq < 0)) {
      throw new Error("asOfSeq must be a non-negative integer");
    }
    if (excludeSeq !== void 0 && (!Number.isSafeInteger(excludeSeq) || excludeSeq < 1)) {
      throw new Error("excludeSeq must be a positive integer");
    }
    this.#asOfSeq = asOfSeq;
    this.#excludeSeq = excludeSeq;
    this.#overlay = overlay || null;
  }
  get accounts() {
    return this.#parent.accounts;
  }
  get currency() {
    return this.#parent.currency;
  }
  head() {
    return this.#parent.head();
  }
  entries() {
    if (this.#cached) return this.#cached;
    const out = [];
    for (const e of this.#parent.entries()) {
      if (this.#asOfSeq !== void 0 && e.seq > this.#asOfSeq) break;
      if (this.#excludeSeq !== void 0 && e.seq === this.#excludeSeq) continue;
      out.push(e);
    }
    if (this.#overlay) {
      const syntheticSeq = (this.#asOfSeq ?? this.#parent.size) + 1;
      const lines = (this.#overlay.lines || []).map((l) => Object.freeze({
        account: l.account,
        debit: typeof l.debit === "number" ? l.debit : 0,
        credit: typeof l.credit === "number" ? l.credit : 0
      }));
      out.push(Object.freeze({
        ...this.#overlay,
        seq: syntheticSeq,
        lines: Object.freeze(lines)
      }));
    }
    this.#cached = Object.freeze(out);
    return this.#cached;
  }
  getEntry(seq) {
    const e = this.entries().find((x) => x.seq === seq);
    if (!e) throw new Error(`no entry with seq ${seq} in view`);
    return e;
  }
  byId(id) {
    const e = this.entries().find((x) => x.id === id);
    if (!e) throw new Error(`no entry with id ${id} in view`);
    return e;
  }
  exclude(seq) {
    if (this.#excludeSeq !== void 0 && this.#excludeSeq !== seq) {
      throw new Error(`view already excludes ${this.#excludeSeq}`);
    }
    return new LedgerView(this.#parent, {
      asOfSeq: this.#asOfSeq,
      excludeSeq: seq,
      overlay: this.#overlay
    });
  }
  entriesInRange(fromTick, toTick) {
    const out = [];
    for (const e of this.entries()) {
      const t = { date: e.date, seq: e.seq };
      if (compareTick(t, fromTick) < 0) continue;
      if (compareTick(t, toTick) > 0) continue;
      out.push(e);
    }
    return out;
  }
  entriesUpTo(tick) {
    const out = [];
    for (const e of this.entries()) {
      if (compareTick({ date: e.date, seq: e.seq }, tick) <= 0) out.push(e);
    }
    return out;
  }
  balancesAt(tick) {
    return this.#sumEntries(this.entriesUpTo(tick));
  }
  rangeByAccount(fromTick, toTick) {
    return this.#sumEntries(this.entriesInRange(fromTick, toTick));
  }
  #sumEntries(entries) {
    const byAccount = /* @__PURE__ */ Object.create(null);
    for (const e of entries) {
      for (const l of e.lines) {
        const acct = this.accounts.byCode[l.account];
        if (!acct) throw new Error(`unknown account on entry ${e.seq}: ${l.account}`);
        const b = byAccount[l.account] || { debit: 0, credit: 0, balance: 0 };
        b.debit = addMinor(b.debit, l.debit);
        b.credit = addMinor(b.credit, l.credit);
        b.balance = naturalBalance(acct.type, b.debit, b.credit);
        byAccount[l.account] = b;
      }
    }
    return byAccount;
  }
}
function makeCheck(name, pass, detail) {
  if (typeof name !== "string" || !name) throw new Error("check name required");
  const c = { name, pass: pass === true };
  if (detail !== void 0) c.detail = String(detail);
  return Object.freeze(c);
}
function finalize(card) {
  const ok = card.checks.every((c) => c.pass);
  const withOk = { ...card, ok };
  const hash = shortHash(withOk, 16);
  return Object.freeze({ ...withOk, hash });
}
function resolveInstantTick(period, label) {
  const asOf = period.asOf ?? period.to;
  if (!asOf) throw new Error(`${label} needs asOf or to`);
  if (typeof asOf === "string") {
    return Object.freeze({ date: asOf, seq: Number.MAX_SAFE_INTEGER });
  }
  if (!asOf.date || !Number.isSafeInteger(asOf.seq)) {
    throw new Error(`${label}: asOf tick must be { date, seq }`);
  }
  return Object.freeze({ date: asOf.date, seq: asOf.seq });
}
function resolveRange(period, label) {
  if (!period.from || !period.to) throw new Error(`${label} needs from and to`);
  return {
    fromTick: Object.freeze({ date: period.from, seq: 0 }),
    toTick: Object.freeze({ date: period.to, seq: Number.MAX_SAFE_INTEGER })
  };
}
function collectEntriesByAccount(entries) {
  const sets = /* @__PURE__ */ Object.create(null);
  for (const e of entries) {
    for (const l of e.lines) {
      (sets[l.account] = sets[l.account] || /* @__PURE__ */ new Set()).add(e.seq);
    }
  }
  const out = /* @__PURE__ */ Object.create(null);
  for (const k of Object.keys(sets)) out[k] = Object.freeze([...sets[k]].sort((a, b) => a - b));
  return out;
}
function build$4(view, period) {
  const tick = resolveInstantTick(period, "trial balance");
  const balances = view.balancesAt(tick);
  const entriesByAccount = collectEntriesByAccount(view.entriesUpTo(tick));
  const rows = [];
  let totalDebit = 0;
  let totalCredit = 0;
  for (const acct of view.accounts.list) {
    const b = balances[acct.code] || { debit: 0, credit: 0 };
    if (b.debit === 0 && b.credit === 0) continue;
    rows.push(Object.freeze({
      id: `acct_${acct.code}`,
      code: acct.code,
      label: acct.name,
      debit: b.debit,
      credit: b.credit,
      refs: Object.freeze({
        entries: entriesByAccount[acct.code] || Object.freeze([]),
        accounts: Object.freeze([acct.code])
      })
    }));
    totalDebit += b.debit;
    totalCredit += b.credit;
  }
  return finalize({
    kind: "state_card",
    version: 2,
    type: "trial_balance",
    title: "Trial Balance",
    period: { asOf: tick },
    headSeq: view.head().seq,
    currency: { ...view.currency },
    columns: [
      { key: "code", label: "Code", align: "left", format: "text" },
      { key: "label", label: "Account", align: "left", format: "text" },
      { key: "debit", label: "Debit", align: "right", format: "money" },
      { key: "credit", label: "Credit", align: "right", format: "money" }
    ],
    sections: [{
      id: "accounts",
      label: "Accounts",
      rows,
      total: { debit: totalDebit, credit: totalCredit }
    }],
    checks: [
      makeCheck(
        "trial balance debits = credits",
        totalDebit === totalCredit,
        `debits=${totalDebit} credits=${totalCredit}`
      )
    ]
  });
}
function build$3(view, period) {
  const { fromTick, toTick } = resolveRange(period, "income statement");
  const range = view.rangeByAccount(fromTick, toTick);
  const entries = view.entriesInRange(fromTick, toTick);
  const entriesByAccount = collectEntriesByAccount(entries);
  const revenueRows = [];
  const expenseRows = [];
  let revenueTotal = 0;
  let expenseTotal = 0;
  for (const acct of view.accounts.list) {
    if (acct.type !== "revenue" && acct.type !== "expense") continue;
    const b = range[acct.code] || { balance: 0, debit: 0, credit: 0 };
    const amt = b.balance || 0;
    if (amt === 0 && b.debit === 0 && b.credit === 0) continue;
    const row = Object.freeze({
      id: `acct_${acct.code}`,
      code: acct.code,
      label: acct.name,
      amount: amt,
      refs: Object.freeze({
        entries: entriesByAccount[acct.code] || Object.freeze([]),
        accounts: Object.freeze([acct.code])
      })
    });
    if (acct.type === "revenue") {
      revenueRows.push(row);
      revenueTotal += amt;
    } else {
      expenseRows.push(row);
      expenseTotal += amt;
    }
  }
  const net = revenueTotal - expenseTotal;
  const accumStart = accumEarningsAt(view.accounts.list, view.balancesAt(fromTick));
  const accumEnd = accumEarningsAt(view.accounts.list, view.balancesAt(toTick));
  const accumChange = accumEnd - accumStart;
  return finalize({
    kind: "state_card",
    version: 2,
    type: "income_statement",
    title: "Income Statement",
    period: { from: period.from, to: period.to },
    headSeq: view.head().seq,
    currency: { ...view.currency },
    columns: [
      { key: "label", label: "Account", align: "left", format: "text" },
      { key: "amount", label: "Amount", align: "right", format: "money" }
    ],
    sections: [
      { id: "revenue", label: "Revenue", rows: revenueRows, total: revenueTotal },
      { id: "expenses", label: "Expenses", rows: expenseRows, total: expenseTotal },
      {
        id: "net",
        label: "Net profit",
        rows: [Object.freeze({
          id: "net_profit",
          label: "Net profit",
          amount: net,
          refs: Object.freeze({ entries: Object.freeze([]), accounts: Object.freeze([]) })
        })],
        total: net
      }
    ],
    checks: [
      makeCheck(
        "net profit = change in accumulated earnings",
        net === accumChange,
        `net=${net} accumChange=${accumChange}`
      )
    ]
  });
}
function accumEarningsAt(accounts, balances) {
  let revenue = 0;
  let expense = 0;
  for (const acct of accounts) {
    const b = balances[acct.code];
    if (!b) continue;
    if (acct.type === "revenue") revenue += b.balance || 0;
    else if (acct.type === "expense") expense += b.balance || 0;
  }
  return revenue - expense;
}
function build$2(view, period) {
  const tick = resolveInstantTick(period, "balance sheet");
  const balances = view.balancesAt(tick);
  const visible = view.entriesUpTo(tick);
  const entriesByAccount = collectEntriesByAccount(visible);
  const assets = [];
  const liabilities = [];
  const equityAccounts = [];
  let assetsTotal = 0;
  let liabTotal = 0;
  let equityAccountsTotal = 0;
  let revenueTotal = 0;
  let expenseTotal = 0;
  for (const acct of view.accounts.list) {
    const b = balances[acct.code] || { debit: 0, credit: 0, balance: 0 };
    const amt = b.balance || 0;
    if (acct.type === "asset") {
      if (amt === 0 && b.debit === 0 && b.credit === 0) continue;
      assets.push(singleAccountRow(acct, amt, entriesByAccount));
      assetsTotal += amt;
    } else if (acct.type === "liability") {
      if (amt === 0 && b.debit === 0 && b.credit === 0) continue;
      liabilities.push(singleAccountRow(acct, amt, entriesByAccount));
      liabTotal += amt;
    } else if (acct.type === "equity") {
      if (amt === 0 && b.debit === 0 && b.credit === 0) continue;
      equityAccounts.push(singleAccountRow(acct, amt, entriesByAccount));
      equityAccountsTotal += amt;
    } else if (acct.type === "revenue") {
      revenueTotal += amt;
    } else if (acct.type === "expense") {
      expenseTotal += amt;
    }
  }
  const accumulated = revenueTotal - expenseTotal;
  const accumAccounts = view.accounts.list.filter((a) => a.type === "revenue" || a.type === "expense").map((a) => a.code);
  const accumSeqs = /* @__PURE__ */ new Set();
  for (const seq of visible.map((e) => e.seq)) {
    const e = visible.find((x) => x.seq === seq);
    if (e.lines.some((l) => accumAccounts.includes(l.account))) accumSeqs.add(seq);
  }
  const accumulatedRow = Object.freeze({
    id: "accumulated_earnings",
    label: "Accumulated earnings",
    amount: accumulated,
    refs: Object.freeze({
      entries: Object.freeze([...accumSeqs].sort((a, b) => a - b)),
      accounts: Object.freeze(accumAccounts)
    })
  });
  const equityRows = [...equityAccounts, accumulatedRow];
  const totalEquity = equityAccountsTotal + accumulated;
  return finalize({
    kind: "state_card",
    version: 2,
    type: "balance_sheet",
    title: "Balance Sheet",
    period: { asOf: tick },
    headSeq: view.head().seq,
    currency: { ...view.currency },
    columns: [
      { key: "label", label: "Account", align: "left", format: "text" },
      { key: "amount", label: "Amount", align: "right", format: "money" }
    ],
    sections: [
      { id: "assets", label: "Assets", rows: assets, total: assetsTotal },
      { id: "liabilities", label: "Liabilities", rows: liabilities, total: liabTotal },
      { id: "equity", label: "Equity", rows: equityRows, total: totalEquity }
    ],
    checks: [
      makeCheck(
        "balance sheet equation: assets = liabilities + equity",
        assetsTotal === liabTotal + totalEquity,
        `assets=${assetsTotal} L+E=${liabTotal + totalEquity}`
      )
    ]
  });
}
function singleAccountRow(acct, amount, entriesByAccount) {
  return Object.freeze({
    id: `acct_${acct.code}`,
    code: acct.code,
    label: acct.name,
    amount,
    refs: Object.freeze({
      entries: entriesByAccount[acct.code] || Object.freeze([]),
      accounts: Object.freeze([acct.code])
    })
  });
}
const CF_CLASSES = ["operating", "investing", "financing"];
const CF_LABELS = {
  operating: "Operating activities",
  investing: "Investing activities",
  financing: "Financing activities",
  unclassified: "Unclassified"
};
function build$1(view, period) {
  const { fromTick, toTick } = resolveRange(period, "cash flow");
  const openingBal = view.balancesAt(fromTick);
  const closingBal = view.balancesAt(toTick);
  const cashAccounts = view.accounts.list.filter((a) => a.cash === true);
  const cashCodes = new Set(cashAccounts.map((a) => a.code));
  const openingCash = sumCash(cashAccounts, openingBal);
  const closingCash = sumCash(cashAccounts, closingBal);
  const entries = view.entriesInRange(fromTick, toTick);
  const buckets = { operating: [], investing: [], financing: [], unclassified: [] };
  for (const e of entries) {
    const cashLines = e.lines.filter((l) => cashCodes.has(l.account));
    if (cashLines.length === 0) continue;
    let cashDelta = 0;
    for (const l of cashLines) cashDelta += l.debit - l.credit;
    const nonCashCodes = e.lines.filter((l) => !cashCodes.has(l.account)).map((l) => l.account);
    const tags = /* @__PURE__ */ new Set();
    for (const code of nonCashCodes) {
      const acct = view.accounts.byCode[code];
      if (acct && acct.cf) tags.add(acct.cf);
    }
    const cls = tags.size === 1 ? [...tags][0] : "unclassified";
    buckets[cls].push({ seq: e.seq, cashDelta, nonCashCodes });
  }
  const sections = [];
  let classSum = 0;
  for (const cls of [...CF_CLASSES, "unclassified"]) {
    const items = buckets[cls];
    if (items.length === 0) continue;
    let total = 0;
    const seqs = /* @__PURE__ */ new Set();
    const accounts = /* @__PURE__ */ new Set();
    for (const it of items) {
      total += it.cashDelta;
      seqs.add(it.seq);
      for (const c of it.nonCashCodes) accounts.add(c);
    }
    classSum += total;
    sections.push({
      id: `cf_${cls}`,
      label: CF_LABELS[cls],
      rows: [Object.freeze({
        id: `cf_${cls}_total`,
        label: `Net cash from ${CF_LABELS[cls].toLowerCase()}`,
        amount: total,
        refs: Object.freeze({
          entries: Object.freeze([...seqs].sort((a, b) => a - b)),
          accounts: Object.freeze([...accounts].sort())
        })
      })],
      total
    });
  }
  const netChange = closingCash - openingCash;
  sections.push({
    id: "cf_change",
    label: "Net change in cash",
    rows: [Object.freeze({
      id: "cf_net_change",
      label: "Net change in cash",
      amount: netChange,
      refs: Object.freeze({ entries: Object.freeze([]), accounts: Object.freeze([]) })
    })],
    total: netChange
  });
  sections.push({
    id: "cf_opening",
    label: "Cash at beginning of period",
    rows: [Object.freeze({
      id: "cf_opening_cash",
      label: "Opening cash",
      amount: openingCash,
      refs: Object.freeze({
        entries: Object.freeze([]),
        accounts: Object.freeze(cashAccounts.map((a) => a.code))
      })
    })],
    total: openingCash
  });
  sections.push({
    id: "cf_closing",
    label: "Cash at end of period",
    rows: [Object.freeze({
      id: "cf_closing_cash",
      label: "Closing cash",
      amount: closingCash,
      refs: Object.freeze({
        entries: Object.freeze([]),
        accounts: Object.freeze(cashAccounts.map((a) => a.code))
      })
    })],
    total: closingCash
  });
  return finalize({
    kind: "state_card",
    version: 2,
    type: "cash_flow",
    title: "Cash Flow Statement (direct method)",
    period: { from: period.from, to: period.to },
    headSeq: view.head().seq,
    currency: { ...view.currency },
    method: "direct",
    classification: "account cf tag",
    columns: [
      { key: "label", label: "Line", align: "left", format: "text" },
      { key: "amount", label: "Amount", align: "right", format: "money" }
    ],
    sections,
    checks: [
      makeCheck(
        "cash flow: opening + net change = closing",
        openingCash + netChange === closingCash,
        `${openingCash} + ${netChange} = ${closingCash}`
      ),
      makeCheck(
        "cash flow: sum of classified cash flows = net change",
        classSum === netChange,
        `classes=${classSum} netChange=${netChange}`
      )
    ]
  });
}
function sumCash(cashAccounts, balances) {
  let sum = 0;
  for (const a of cashAccounts) {
    const b = balances[a.code];
    if (b) sum += b.balance || 0;
  }
  return sum;
}
function build(view, period) {
  let seq;
  if (Number.isSafeInteger(period.entryId)) seq = period.entryId;
  else if (Number.isSafeInteger(period.seq)) seq = period.seq;
  else if (typeof period.entryId === "string" || typeof period.id === "string") {
    const id = period.entryId || period.id;
    const entry2 = view.byId(id);
    seq = entry2.seq;
  } else {
    throw new Error("receipt needs entryId (seq or id string)");
  }
  const entry = view.getEntry(seq);
  const rows = entry.lines.map((line, i) => {
    const acct = view.accounts.byCode[line.account];
    return Object.freeze({
      id: `line_${i}`,
      code: line.account,
      label: acct.name,
      debit: line.debit,
      credit: line.credit,
      refs: Object.freeze({
        entries: Object.freeze([entry.seq]),
        accounts: Object.freeze([line.account])
      })
    });
  });
  let dTotal = 0;
  let cTotal = 0;
  for (const l of entry.lines) {
    dTotal += l.debit;
    cTotal += l.credit;
  }
  return finalize({
    kind: "state_card",
    version: 2,
    type: "receipt",
    title: `Receipt #${entry.seq}`,
    period: { entryId: entry.seq },
    headSeq: view.head().seq,
    currency: { ...view.currency },
    columns: [
      { key: "code", label: "Code", align: "left", format: "text" },
      { key: "label", label: "Account", align: "left", format: "text" },
      { key: "debit", label: "Debit", align: "right", format: "money" },
      { key: "credit", label: "Credit", align: "right", format: "money" }
    ],
    sections: [{
      id: "lines",
      label: `Entry ${entry.seq} — ${entry.date}`,
      rows,
      total: { debit: dTotal, credit: cTotal }
    }],
    checks: [
      makeCheck("receipt: debits = credits", dTotal === cTotal, `${dTotal} vs ${cTotal}`)
    ],
    meta: {
      seq: entry.seq,
      id: entry.id,
      date: entry.date,
      memo: entry.memo,
      ...entry.reverses !== void 0 ? { reverses: entry.reverses } : {},
      ...entry.refs !== void 0 ? { refs: { ...entry.refs } } : {}
    }
  });
}
const REGISTRY = Object.freeze({
  trial_balance: { period: "instant", build: build$4, minTier: "summary" },
  balance_sheet: { period: "instant", build: build$2, minTier: "summary" },
  income_statement: { period: "range", build: build$3, minTier: "summary" },
  cash_flow: { period: "range", build: build$1, minTier: "summary" },
  receipt: { period: "entry", build, minTier: "standard" }
});
function buildCard(type, view, params) {
  const entry = REGISTRY[type];
  if (!entry) throw new Error(`unknown card type: ${type}`);
  return entry.build(view, params);
}
const DATE_FORMATS = Object.freeze(["DD/MM/YYYY", "YYYY-MM-DD", "MM/DD/YYYY", "DD-MM-YYYY"]);
const DEFAULT_MAPPING = Object.freeze({ date: "date", description: "description", amount: "amount" });
function parseRecords(text) {
  const s = String(text).replace(/^﻿/, "");
  const records = [];
  let field = "";
  let rec = [];
  let i = 0;
  let quoted = false;
  let started = false;
  const endField = () => {
    rec.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    records.push(rec);
    rec = [];
    started = false;
  };
  while (i < s.length) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        if (i < s.length && s[i] !== "," && s[i] !== "\n" && s[i] !== "\r") throw new Error(`record ${records.length + 1}: text after a closing quote`);
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      if (field !== "") throw new Error(`record ${records.length + 1}: quote inside an unquoted field`);
      quoted = true;
      started = true;
      i++;
      continue;
    }
    if (c === ",") {
      endField();
      started = true;
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      if (started || field !== "" || rec.length) endRecord();
      else records.push([]);
      if (c === "\r" && s[i + 1] === "\n") i++;
      i++;
      continue;
    }
    field += c;
    started = true;
    i++;
  }
  if (quoted) throw new Error(`record ${records.length + 1}: unterminated quote`);
  if (started || field !== "" || rec.length) endRecord();
  return records;
}
function parseDate(cell, format = "DD/MM/YYYY") {
  if (!DATE_FORMATS.includes(format)) throw new Error(`dateFormat must be one of ${DATE_FORMATS.join(", ")}`);
  const t = String(cell ?? "").trim();
  let y;
  let m;
  let d;
  let mt;
  if (format === "YYYY-MM-DD" && (mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) [, y, m, d] = mt;
  else if (format === "DD/MM/YYYY" && (mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) [, d, m, y] = mt;
  else if (format === "DD-MM-YYYY" && (mt = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t))) [, d, m, y] = mt;
  else if (format === "MM/DD/YYYY" && (mt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) [, m, d, y] = mt;
  else return null;
  const yi = Number(y);
  const mi = Number(m);
  const di = Number(d);
  if (mi < 1 || mi > 12 || di < 1) return null;
  const days = [31, yi % 4 === 0 && yi % 100 !== 0 || yi % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mi - 1];
  if (di > days) return null;
  return `${String(yi).padStart(4, "0")}-${String(mi).padStart(2, "0")}-${String(di).padStart(2, "0")}`;
}
function parseAmount(cell, exponent = 2) {
  let t = String(cell ?? "").trim();
  if (t === "") return null;
  let neg = false;
  const paren = /^\((.*)\)$/.exec(t);
  if (paren) {
    neg = true;
    t = paren[1].trim();
  }
  if (t.startsWith("-")) {
    if (neg) return null;
    neg = true;
    t = t.slice(1).trim();
  }
  t = t.replace(/^(?:BWP|P|R|\$)\s*/i, "");
  if (t.startsWith("-")) {
    if (neg) return null;
    neg = true;
    t = t.slice(1).trim();
  }
  const frac = exponent > 0 ? `(?:\\.(\\d{1,${exponent}}))?` : "";
  const mt = new RegExp(`^(\\d{1,3}(?:,\\d{3})+|\\d+)${frac}$`).exec(t);
  if (!mt) return null;
  const v = Number(mt[1].replace(/,/g, "") + (mt[2] || "").padEnd(exponent, "0"));
  if (!Number.isSafeInteger(v)) return null;
  return neg ? -v : v;
}
function parseStatement(text, { mapping = DEFAULT_MAPPING, dateFormat = "DD/MM/YYYY", exponent = 2 } = {}) {
  const records = parseRecords(text);
  const headerIdx = records.findIndex((r) => r.some((f) => f.trim() !== ""));
  if (headerIdx < 0) throw new Error("the file is empty");
  const header = records[headerIdx].map((h) => h.trim());
  const lower = header.map((h) => h.toLowerCase());
  const col = {};
  for (const [key, name] of Object.entries(mapping)) {
    if (!name) continue;
    const i = lower.indexOf(String(name).trim().toLowerCase());
    if (i < 0) throw new Error(`column "${name}" (for ${key}) is not in the header: ${header.join(", ")}`);
    col[key] = i;
  }
  if (col.date === void 0) throw new Error("mapping.date is required");
  const split = col.debit !== void 0 || col.credit !== void 0;
  if (split && (col.debit === void 0 || col.credit === void 0)) throw new Error("map both debit and credit, or a single amount column");
  if (!split && col.amount === void 0) throw new Error("mapping.amount (or debit and credit) is required");
  const rows = [];
  const problems = [];
  for (let r = headerIdx + 1; r < records.length; r++) {
    const rec = records[r];
    const rowNo = r + 1;
    if (!rec.some((f) => f.trim() !== "")) continue;
    if (rec.length > header.length) {
      problems.push({ row: rowNo, field: "row", message: `${rec.length} fields but the header has ${header.length}` });
      continue;
    }
    const get = (k) => col[k] === void 0 ? "" : String(rec[col[k]] ?? "").trim();
    const date = parseDate(get("date"), dateFormat);
    if (!date) problems.push({ row: rowNo, field: "date", message: `"${get("date")}" is not a ${dateFormat} date` });
    let amountMinor;
    if (split) {
      const dr = get("debit");
      const cr = get("credit");
      const dv = dr === "" ? 0 : parseAmount(dr, exponent);
      const cv = cr === "" ? 0 : parseAmount(cr, exponent);
      if (dr === "" && cr === "") amountMinor = null;
      else if (dv === null || cv === null) amountMinor = null;
      else amountMinor = cv - dv;
      if (amountMinor === null) problems.push({ row: rowNo, field: "amount", message: `debit "${dr}" / credit "${cr}" is not an amount` });
    } else {
      amountMinor = parseAmount(get("amount"), exponent);
      if (amountMinor === null) problems.push({ row: rowNo, field: "amount", message: `"${get("amount")}" is not an amount` });
    }
    rows.push({ row: rowNo, date, amountMinor, description: get("description"), ok: date !== null && amountMinor !== null });
  }
  return { header, rows, problems };
}
function importIdFor(text) {
  return `csv-${createHash("sha256").update(String(text)).digest("hex").slice(0, 12)}`;
}
function resolveAccounts(chart, { bankAccount, counterAccount } = {}) {
  const byCode = new Map(chart.map((a) => [a.code, a]));
  const cash = chart.filter((a) => a.cash === true);
  const bank = bankAccount ?? (cash.length === 1 ? cash[0].code : void 0);
  const list = chart.map((a) => `${a.code} ${a.name}`).join(", ");
  if (!bank) throw new Error(`choose bankAccount (no single cash account in the chart): ${list}`);
  if (!byCode.has(bank)) throw new Error(`bankAccount ${bank} is not in the chart: ${list}`);
  if (!counterAccount) throw new Error(`choose counterAccount (the chart has no suspense account): ${list}`);
  if (!byCode.has(counterAccount)) throw new Error(`counterAccount ${counterAccount} is not in the chart: ${list}`);
  if (bank === counterAccount) throw new Error("bankAccount and counterAccount must differ");
  return { bank, counter: counterAccount };
}
function toDrafts(rows, { bank, counter, importId }) {
  const drafts = [];
  for (const r of rows) {
    if (!r.ok) continue;
    const amt = Math.abs(r.amountMinor);
    const inflow = r.amountMinor >= 0;
    const lines = inflow ? [{ account: bank, debit: amt }, { account: counter, credit: amt }] : [{ account: counter, debit: amt }, { account: bank, credit: amt }];
    drafts.push({
      date: r.date,
      memo: r.description || `Bank import row ${r.row}`,
      lines,
      refs: { importId, csvRow: r.row }
    });
  }
  return drafts;
}
const BASES = /* @__PURE__ */ new Set(["same_entry", "same_account", "reversal", "same_ref", "manual"]);
const KINDS = /* @__PURE__ */ new Set(["derived", "drawn"]);
function makeNode(entry, lineIndex) {
  const line = entry.lines[lineIndex];
  if (!line) throw new Error(`no line ${lineIndex} in entry ${entry.seq}`);
  return Object.freeze({
    id: `n_${entry.seq}_${lineIndex}`,
    seq: entry.seq,
    lineIndex,
    account: line.account,
    side: line.debit > 0 ? "debit" : "credit",
    amount: line.debit > 0 ? line.debit : line.credit,
    date: entry.date
  });
}
function signedAmount(node) {
  return node.side === "debit" ? node.amount : -node.amount;
}
function createTrail({ id, name }) {
  if (!id || typeof id !== "string") throw new Error("trail id required");
  if (!name || typeof name !== "string") throw new Error("trail name required");
  return Object.freeze({ id, name, nodes: Object.freeze([]), links: Object.freeze([]) });
}
function addNode(trail, node) {
  if (trail.nodes.some((n) => n.id === node.id)) return trail;
  return Object.freeze({ ...trail, nodes: Object.freeze([...trail.nodes, node]) });
}
function addLink(trail, link) {
  if (link.from === link.to) return trail;
  if (!BASES.has(link.basis)) throw new Error(`bad basis: ${link.basis}`);
  if (!KINDS.has(link.kind)) throw new Error(`bad kind: ${link.kind}`);
  const i = trail.links.findIndex((l) => l.from === link.from && l.to === link.to);
  if (i === -1) return Object.freeze({ ...trail, links: Object.freeze([...trail.links, link]) });
  if (link.kind === "drawn" && trail.links[i].kind === "derived") {
    const links = trail.links.slice();
    links[i] = link;
    return Object.freeze({ ...trail, links: Object.freeze(links) });
  }
  return trail;
}
function setTarget(trail, target) {
  return Object.freeze({ ...trail, target });
}
function deriveSameEntryLinks(entries) {
  const links = [];
  for (const e of entries) {
    for (let i = 0; i < e.lines.length; i++) {
      for (let j = i + 1; j < e.lines.length; j++) {
        links.push({
          from: `n_${e.seq}_${i}`,
          to: `n_${e.seq}_${j}`,
          kind: "derived",
          basis: "same_entry"
        });
      }
    }
  }
  return links;
}
function deriveSameAccountLinks(entries) {
  const byAccount = /* @__PURE__ */ Object.create(null);
  for (const e of entries) {
    e.lines.forEach((line, i) => {
      (byAccount[line.account] = byAccount[line.account] || []).push({ seq: e.seq, lineIndex: i, date: e.date });
    });
  }
  const links = [];
  for (const code of Object.keys(byAccount)) {
    const list = byAccount[code].sort((a, b) => {
      const c = compareTick(
        { date: a.date, seq: a.seq },
        { date: b.date, seq: b.seq }
      );
      return c !== 0 ? c : a.lineIndex - b.lineIndex;
    });
    for (let i = 0; i + 1 < list.length; i++) {
      links.push({
        from: `n_${list[i].seq}_${list[i].lineIndex}`,
        to: `n_${list[i + 1].seq}_${list[i + 1].lineIndex}`,
        kind: "derived",
        basis: "same_account",
        note: code
      });
    }
  }
  return links;
}
function deriveReversalLinks(entries) {
  const bySeq = new Map(entries.map((e) => [e.seq, e]));
  const links = [];
  for (const e of entries) {
    if (e.reverses === void 0) continue;
    const orig = bySeq.get(e.reverses);
    if (!orig) continue;
    for (let i = 0; i < orig.lines.length; i++) {
      const ol = orig.lines[i];
      for (let j = 0; j < e.lines.length; j++) {
        const rl = e.lines[j];
        if (rl.account === ol.account && rl.debit === ol.credit && rl.credit === ol.debit) {
          links.push({
            from: `n_${orig.seq}_${i}`,
            to: `n_${e.seq}_${j}`,
            kind: "derived",
            basis: "reversal"
          });
        }
      }
    }
  }
  return links;
}
function deriveRefLinks(entries) {
  const byRef = /* @__PURE__ */ Object.create(null);
  for (const e of entries) {
    if (!e.refs) continue;
    for (const k of Object.keys(e.refs)) {
      const key = `${k}=${String(e.refs[k])}`;
      (byRef[key] = byRef[key] || []).push(e);
    }
  }
  const links = [];
  for (const key of Object.keys(byRef)) {
    const list = byRef[key].slice().sort((a, b) => compareTick(
      { date: a.date, seq: a.seq },
      { date: b.date, seq: b.seq }
    ));
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (a.lines.length === 0 || b.lines.length === 0) continue;
      links.push({
        from: `n_${a.seq}_0`,
        to: `n_${b.seq}_0`,
        kind: "derived",
        basis: "same_ref",
        note: key
      });
    }
  }
  return links;
}
function validateTrail(trail, view) {
  const checks = [];
  const ids = /* @__PURE__ */ new Set();
  let nodesReal = true;
  for (const node of trail.nodes) {
    if (ids.has(node.id)) {
      checks.push({ name: `trail: duplicate node ${node.id}`, pass: false });
      continue;
    }
    ids.add(node.id);
    try {
      const entry = view.getEntry(node.seq);
      const line = entry.lines[node.lineIndex];
      if (!line) throw new Error("no line at that index");
      if (line.account !== node.account) throw new Error("account mismatch");
      const side = line.debit > 0 ? "debit" : "credit";
      if (side !== node.side) throw new Error("side mismatch");
      const amount = line.debit > 0 ? line.debit : line.credit;
      if (amount !== node.amount) throw new Error("amount mismatch");
    } catch (e) {
      nodesReal = false;
      checks.push({
        name: `trail: node ${node.id} references a real line`,
        pass: false,
        detail: e.message
      });
    }
  }
  checks.push({ name: "trail: all nodes reference real entry lines", pass: nodesReal });
  const seen = /* @__PURE__ */ new Set();
  let noDupLinks = true;
  let allForward = true;
  for (const link of trail.links) {
    if (!ids.has(link.from) || !ids.has(link.to)) {
      noDupLinks = false;
      continue;
    }
    const key = `${link.from}->${link.to}`;
    if (seen.has(key)) noDupLinks = false;
    seen.add(key);
    const a = trail.nodes.find((n) => n.id === link.from);
    const b = trail.nodes.find((n) => n.id === link.to);
    if (a && b && compareTick(
      { date: a.date, seq: a.seq },
      { date: b.date, seq: b.seq }
    ) > 0) {
      allForward = false;
    }
  }
  checks.push({ name: "trail: no duplicate links", pass: noDupLinks });
  checks.push({ name: "trail: links run forward in (date, seq)", pass: allForward });
  if (trail.target !== void 0) {
    const outgoing = new Set(trail.links.map((l) => l.from));
    let sum = 0;
    for (const node of trail.nodes) if (!outgoing.has(node.id)) sum += signedAmount(node);
    checks.push({
      name: "trail: terminal sum reconciles to target",
      pass: sum === trail.target,
      detail: `sum=${sum} target=${trail.target}`
    });
  }
  return { ok: checks.every((c) => c.pass), checks };
}
const MAX_TRACES = 7;
const MAX_ENTRIES_PER_TRACE = 40;
const IGNORED_REFS = /* @__PURE__ */ new Set(["importId", "csvRow"]);
const LANES = Object.freeze({ asset: "Assets", liability: "Liabilities", equity: "Equity", revenue: "Income", expense: "Expenses" });
const inPeriod$1 = (e, p) => (!p.from || e.date >= p.from) && (!p.to || e.date <= p.to);
const businessRefs = (e) => Object.entries(e.refs || {}).filter(([k]) => !IGNORED_REFS.has(k)).map(([k, v]) => `${k}=${v}`);
function findSeeds(entries, { seq, line, amountMinor, period = {} }) {
  if (seq !== void 0) {
    const e = entries.find((x) => x.seq === seq);
    if (!e) throw new Error(`no entry with seq ${seq}`);
    if (line !== void 0 && !e.lines[line]) throw new Error(`entry ${seq} has no line ${line}`);
    return [{ seq, lineIndex: line ?? null }];
  }
  if (amountMinor === void 0) throw new Error("give seq (an entry) or amount");
  const seeds = [];
  for (const e of entries) {
    if (!inPeriod$1(e, period)) continue;
    const i = e.lines.findIndex((l) => (l.debit || l.credit) === amountMinor);
    if (i >= 0) seeds.push({ seq: e.seq, lineIndex: i });
  }
  return seeds;
}
function groupFor(entries, seed, period, follow) {
  const bySeq = new Map(entries.map((e) => [e.seq, e]));
  const inP = entries.filter((e) => inPeriod$1(e, period));
  const start = bySeq.get(seed.seq);
  const group = /* @__PURE__ */ new Map([[start.seq, start]]);
  const queue = [start];
  while (queue.length && group.size < MAX_ENTRIES_PER_TRACE) {
    const e = queue.shift();
    const refs = new Set(businessRefs(e));
    for (const o of inP) {
      if (group.has(o.seq)) continue;
      const linked = o.reverses === e.seq || e.reverses === o.seq || businessRefs(o).some((r) => refs.has(r));
      if (linked) {
        group.set(o.seq, o);
        queue.push(o);
      }
    }
  }
  if (follow === "account") {
    const accounts = new Set(start.lines.map((l) => l.account));
    for (const o of inP) {
      if (group.size >= MAX_ENTRIES_PER_TRACE) break;
      if (o.seq > start.seq && !group.has(o.seq) && o.lines.some((l) => accounts.has(l.account))) group.set(o.seq, o);
    }
  }
  return [...group.values()].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq);
}
function trace(ledger, { seq, line, amountMinor, from, to, follow } = {}) {
  const entries = ledger.entries();
  const period = { from: from || null, to: to || null };
  const chart = new Map(ledger.accounts.list.map((a) => [a.code, a]));
  const seeds = findSeeds(entries, { seq, line, amountMinor, period });
  const traces = seeds.slice(0, MAX_TRACES).map((seed, k) => {
    const group = groupFor(entries, seed, period, follow);
    const groupSeqs = new Set(group.map((e) => e.seq));
    let trail = createTrail({ id: `trace-${seed.seq}${seed.lineIndex === null ? "" : `-${seed.lineIndex}`}`, name: `Trace of entry ${seed.seq}` });
    for (const e of group) e.lines.forEach((_, i) => {
      trail = addNode(trail, makeNode(e, i));
    });
    const ids = new Set(trail.nodes.map((n) => n.id));
    const links = [
      ...deriveSameEntryLinks(group),
      ...deriveReversalLinks(group),
      ...deriveRefLinks(group).filter((l) => !IGNORED_REFS.has(String(l.note).split("=")[0])),
      ...follow === "account" ? deriveSameAccountLinks(group) : []
    ].filter((l) => ids.has(l.from) && ids.has(l.to));
    for (const l of links) trail = addLink(trail, l);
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
    const checks = [...entryChecks, { name: "trace balances as a whole", pass: net === 0, detail: `net ${net}` }, ...model.checks];
    const nodes = trail.nodes.map((n) => {
      const a = chart.get(n.account) || {};
      const e = group.find((x) => x.seq === n.seq);
      return { ...n, accountName: a.name || n.account, type: a.type || "unknown", lane: LANES[a.type] || "Other", memo: e.memo, reverses: e.reverses ?? null, seed: n.seq === seed.seq };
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
      status: checks.every((c) => c.pass) ? "balanced" : "unbalanced"
    };
  });
  return { period, follow: follow || "links", currency: ledger.currency, found: seeds.length, shown: traces.length, lanes: Object.values(LANES), traces };
}
const CSV_COLUMNS = Object.freeze(["seq", "date", "memo", "account_code", "account_label", "debit", "credit", "entry_id"]);
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
function inPeriod(entry, { from, to } = {}) {
  return (!from || entry.date >= from) && (!to || entry.date <= to);
}
function ledgerJson(ledger, { entries, period }) {
  return {
    format: "meaat-ledger",
    version: 1,
    currency: ledger.currency,
    accounts: ledger.accounts.list,
    period: period || null,
    entries
  };
}
function csvCell(v) {
  const s = v === void 0 || v === null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function ledgerCsv(ledger, entries) {
  const label = new Map(ledger.accounts.list.map((a) => [a.code, a.name]));
  const cur = ledger.currency;
  const rows = [CSV_COLUMNS.join(",")];
  for (const e of entries) {
    for (const l of e.lines) {
      rows.push([
        e.seq,
        e.date,
        e.memo,
        l.account,
        label.get(l.account) ?? "",
        l.debit ? formatMinor(l.debit, cur) : "",
        l.credit ? formatMinor(l.credit, cur) : "",
        e.id
      ].map(csvCell).join(","));
    }
  }
  return `\uFEFF${rows.join("\r\n")}\r
`;
}
function bundle(ledger, { period, exportedAt, engineVersion }) {
  const all = ledger.entries();
  const files = {
    // The chain proof needs every entry from GENESIS, so ledger.json always
    // holds the whole chain; the period only narrows ledger.csv.
    "ledger.json": `${JSON.stringify(ledgerJson(ledger, { entries: all, period }), null, 2)}
`,
    "ledger.csv": ledgerCsv(ledger, all.filter((e) => inPeriod(e, period || {})))
  };
  const manifest = {
    format: "meaat-export-bundle",
    version: 1,
    head: ledger.head(),
    entries: all.length,
    period: period || null,
    exportedAt,
    engineVersion,
    files: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, { sha256: sha256(t), bytes: Buffer.byteLength(t, "utf8") }]))
  };
  return { manifest, files };
}
if (typeof globalThis.Buffer === "undefined") {
  const enc = new TextEncoder();
  globalThis.Buffer = { byteLength: (s) => enc.encode(String(s)).length };
}
const DEMO_CHART = Object.freeze([
  Object.freeze({ code: "1000", name: "Cash", type: "asset", cash: true }),
  Object.freeze({ code: "1100", name: "Receivables", type: "asset", cf: "operating" }),
  Object.freeze({ code: "1500", name: "Equipment", type: "asset", cf: "investing" }),
  Object.freeze({ code: "2000", name: "Payables", type: "liability", cf: "operating" }),
  Object.freeze({ code: "2100", name: "Loan", type: "liability", cf: "financing" }),
  Object.freeze({ code: "3000", name: "Capital", type: "equity", cf: "financing" }),
  Object.freeze({ code: "4000", name: "Sales", type: "revenue", cf: "operating" }),
  Object.freeze({ code: "5000", name: "Rent", type: "expense", cf: "operating" })
]);
const KNOWN_CARDS = /* @__PURE__ */ new Set(["trial_balance", "balance_sheet", "income_statement", "cash_flow", "receipt"]);
class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const bad = (code, message) => new HttpError(400, code, message);
function createDemoApi({ chart = DEMO_CHART, seed = [], engineVersion = "browser-demo" } = {}) {
  const ledger = new Ledger({ accounts: chart });
  for (const draft of seed) ledger.post(draft);
  const routes = [
    ["GET", /^\/api\/health$/, () => [200, { ok: true, name: "meaat", version: "0.0.0", head: ledger.head(), journalSize: ledger.size, accounts: ledger.accounts.list.length, eventCount: 0, dataDir: "browser" }]],
    ["GET", /^\/api\/head$/, () => [200, ledger.head()]],
    ["GET", /^\/api\/accounts$/, () => [200, { accounts: ledger.accounts.list }]],
    ["POST", /^\/api\/entries$/, (q, body) => {
      if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("BAD_ENTRY", "body must be a JSON object");
      if (body.reverses !== void 0) throw bad("BAD_ENTRY", "use POST /api/entries/:seq/reverse to post a reversal");
      try {
        return [201, { entry: ledger.post(body) }];
      } catch (e) {
        throw bad("BAD_ENTRY", e.message);
      }
    }],
    ["POST", /^\/api\/entries\/([^/]+)\/reverse$/, (q, body, m) => {
      const seq = Number(m[1]);
      if (!Number.isSafeInteger(seq) || seq < 1) throw bad("BAD_SEQ", "seq must be a positive integer");
      const { date, memo } = body || {};
      try {
        return [201, { entry: ledger.reverse(seq, { date, memo }) }];
      } catch (e) {
        throw bad("BAD_REVERSAL", e.message);
      }
    }],
    ["GET", /^\/api\/cards$/, (q) => cards(ledger, q)],
    ["GET", /^\/api\/trace$/, (q) => [200, traceRoute(ledger, q)]],
    ["POST", /^\/api\/import\/csv$/, (q, body) => importCsv(ledger, body)],
    ["GET", /^\/api\/export$/, (q) => exportRoute(ledger, q, engineVersion)]
  ];
  function handle(method, url, body) {
    const u = new URL(url, "http://demo.local");
    for (const [m, re, fn] of routes) {
      const match = u.pathname.match(re);
      if (!match) continue;
      if (m !== method) return { status: 405, body: { error: `${method} ${u.pathname} is not allowed`, code: "METHOD_NOT_ALLOWED" } };
      try {
        const [status, out] = fn(u.searchParams, body, match);
        return { status, body: out };
      } catch (e) {
        if (e instanceof HttpError) return { status: e.status, body: { error: e.message, code: e.code } };
        return { status: 500, body: { error: e.message, code: "INTERNAL" } };
      }
    }
    return { status: 404, body: { error: `${u.pathname} is not part of the browser demo`, code: "NOT_IN_DEMO" } };
  }
  function makeFetch(next = globalThis.fetch) {
    return async (input, init = {}) => {
      const url = typeof input === "string" ? input : input.url;
      const path = new URL(url, "http://demo.local").pathname;
      if (!path.startsWith("/api/")) return next(input, init);
      const method = (init.method || "GET").toUpperCase();
      let body;
      if (init.body !== void 0) {
        try {
          body = JSON.parse(init.body);
        } catch {
          return json(400, { error: "body is not JSON", code: "BAD_JSON" });
        }
      }
      const r = handle(method, url, body);
      if (typeof r.body === "string") return new Response(r.body, { status: r.status, headers: { "content-type": "text/csv; charset=utf-8" } });
      return json(r.status, r.body);
    };
  }
  return { ledger, handle, makeFetch };
}
function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}
function cards(ledger, q) {
  const types = (q.get("types") || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!types.length) throw bad("BAD_QUERY", "types is required");
  if (types.length > 4) throw bad("BAD_QUERY", "at most 4 card types per request");
  if (q.has("focus")) throw bad("BAD_QUERY", "impact cards (focus) are not part of the browser demo");
  const params = {};
  for (const k of ["from", "to", "asOf"]) if (q.has(k)) params[k] = q.get(k);
  if (q.has("entryId")) {
    const n = Number(q.get("entryId"));
    if (!Number.isSafeInteger(n) || n < 1) throw bad("BAD_QUERY", "entryId must be a positive integer");
    params.entryId = n;
  }
  const view = ledger.view();
  const head = ledger.head();
  const out = [];
  for (const type of types) {
    if (!KNOWN_CARDS.has(type)) throw bad("BAD_QUERY", `unknown card type: ${type}`);
    let card;
    try {
      card = buildCard(type, view, params);
    } catch (e) {
      throw bad("CARD_BUILD_FAILED", `${type}: ${e.message}`);
    }
    out.push({ type, cacheKey: `${type}@${head.seq}`, cacheState: "miss", card });
  }
  return [200, { head, cards: out }];
}
function traceRoute(ledger, q) {
  const opts = {};
  if (q.has("seq")) {
    opts.seq = Number(q.get("seq"));
    if (!Number.isSafeInteger(opts.seq) || opts.seq < 1) throw bad("BAD_TRACE", "seq must be a positive integer");
  }
  if (q.has("line")) {
    opts.line = Number(q.get("line"));
    if (!Number.isSafeInteger(opts.line) || opts.line < 0) throw bad("BAD_TRACE", "line must be 0 or more");
  }
  if (q.has("amountMinor")) {
    if (!/^\d+$/.test(q.get("amountMinor"))) throw bad("BAD_TRACE", "amountMinor must be a whole number of minor units");
    opts.amountMinor = Number(q.get("amountMinor"));
  } else if (q.has("amount")) {
    const v = parseAmount(q.get("amount"), ledger.currency.exponent);
    if (v === null || v <= 0) throw bad("BAD_TRACE", "amount must be a positive amount such as 1250.50");
    opts.amountMinor = v;
  }
  for (const k of ["from", "to"]) {
    if (q.has(k)) {
      if (!isValidDate(q.get(k))) throw bad("BAD_TRACE", `${k} must be YYYY-MM-DD`);
      opts[k] = q.get(k);
    }
  }
  const follow = q.get("follow") || "links";
  if (follow !== "links" && follow !== "account") throw bad("BAD_TRACE", "follow must be links or account");
  opts.follow = follow === "account" ? "account" : void 0;
  try {
    return trace(ledger, opts);
  } catch (e) {
    throw bad("BAD_TRACE", e.message);
  }
}
function importCsv(ledger, v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad("BAD_IMPORT", "body must be a JSON object");
  const mode = v.mode ?? "preview";
  if (mode !== "preview" && mode !== "commit") throw bad("BAD_IMPORT", 'mode must be "preview" or "commit"');
  if (typeof v.csv !== "string" || v.csv.trim() === "") throw bad("BAD_IMPORT", "csv must be the file text");
  let parsed;
  let accounts;
  try {
    parsed = parseStatement(v.csv, { mapping: v.mapping || void 0, dateFormat: v.dateFormat || void 0, exponent: ledger.currency.exponent });
    accounts = resolveAccounts(ledger.accounts.list, { bankAccount: v.bankAccount, counterAccount: v.counterAccount });
  } catch (e) {
    throw bad("BAD_IMPORT", e.message);
  }
  const importId = typeof v.importId === "string" && v.importId ? v.importId : importIdFor(v.csv);
  const drafts = toDrafts(parsed.rows, { ...accounts, importId });
  const dup = ledger.entries().some((e) => e.refs && e.refs.importId === importId);
  const summary = { importId, bankAccount: accounts.bank, counterAccount: accounts.counter, rows: parsed.rows.length };
  if (mode === "preview") return [200, { mode, ...summary, alreadyImported: dup, drafts, problems: parsed.problems }];
  if (dup) throw new HttpError(409, "ALREADY_IMPORTED", `entries with refs.importId ${importId} are already in the journal`);
  const posted = [];
  const rejected = [];
  for (const draft of drafts) {
    try {
      posted.push({ row: draft.refs.csvRow, seq: ledger.post(draft).seq });
    } catch (e) {
      rejected.push({ row: draft.refs.csvRow, message: e.message });
    }
  }
  return [rejected.length || parsed.problems.length ? 200 : 201, { mode, ...summary, posted, rejected, problems: parsed.problems, head: ledger.head() }];
}
function exportRoute(ledger, q, engineVersion) {
  const format = q.get("format") || "json";
  const from = q.get("from") || void 0;
  const to = q.get("to") || void 0;
  for (const [k, v] of [["from", from], ["to", to]]) {
    if (v !== void 0 && !isValidDate(v)) throw bad("BAD_EXPORT", `${k} must be YYYY-MM-DD`);
  }
  if (from && to && from > to) throw bad("BAD_EXPORT", "from is after to");
  const period = from || to ? { from: from || null, to: to || null } : null;
  const entries = () => ledger.entries().filter((e) => inPeriod(e, period || {}));
  if (format === "json") return [200, ledgerJson(ledger, { entries: entries(), period })];
  if (format === "csv") return [200, ledgerCsv(ledger, entries())];
  if (format === "bundle") return [200, bundle(ledger, { period, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), engineVersion })];
  throw bad("BAD_EXPORT", "format must be json, csv or bundle");
}
class MeaatError extends Error {
  /** @param {number} status @param {string} code @param {string} message @param {any} body */
  constructor(status, code, message, body) {
    super(`${status} ${code}: ${message}`);
    this.name = "MeaatError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}
function meaat({ baseUrl = "http://127.0.0.1:4000", fetch: fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== "function") throw new Error("meaat: no fetch available; pass { fetch }");
  const root = String(baseUrl).replace(/\/+$/, "");
  const qs = (params = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === void 0 || v === null || v === "") continue;
      p.set(k, Array.isArray(v) ? v.join(",") : String(v));
    }
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  async function call(method, path, body, { raw = false } = {}) {
    const res = await fetchImpl(root + path, body === void 0 ? { method } : {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const type = res.headers.get("content-type") || "";
    const data = type.includes("application/json") ? await res.json() : await res.text();
    if (!res.ok) {
      const code = data && data.code || "HTTP_ERROR";
      const message = data && typeof data.error === "string" ? data.error : String(typeof data === "string" ? data : JSON.stringify(data)).slice(0, 200);
      throw new MeaatError(res.status, code, message, data);
    }
    return raw ? { status: res.status, data } : data;
  }
  return Object.freeze({
    baseUrl: root,
    /** Liveness and a snapshot of the data layers. */
    health: () => call("GET", "/api/health"),
    /** @returns {Promise<Head>} */
    head: () => call("GET", "/api/head"),
    accounts: Object.freeze({
      /** The chart of accounts. */
      list: () => call("GET", "/api/accounts")
    }),
    entries: Object.freeze({
      /** Post a balanced entry. @param {Draft} draft @returns {Promise<{ entry: Entry }>} */
      post: (draft) => call("POST", "/api/entries", draft),
      /** Reverse entry `seq` (mistakes are reversed, never edited). */
      reverse: (seq, { date, memo }) => call("POST", `/api/entries/${seq}/reverse`, { date, memo })
    }),
    cards: Object.freeze({
      /**
       * Build cards. `types` is one type or a list.
       * @param {CardType|CardType[]} types @param {CardQuery} [query]
       */
      get: (types, query = {}) => call("GET", `/api/cards${qs({ types, ...query })}`)
    }),
    trails: Object.freeze({
      list: () => call("GET", "/api/trails"),
      get: (id) => call("GET", `/api/trails/${encodeURIComponent(id)}`),
      /** Save a trail (a view, never a journal write). */
      save: (trail) => call("PUT", "/api/trails", trail),
      /**
       * Follow an amount: both sides of each entry, reversals and shared refs.
       * @param {{ seq?: number, line?: number, amount?: string, amountMinor?: number, from?: string, to?: string, follow?: 'links'|'account' }} q
       */
      trace: (q) => call("GET", `/api/trace${qs(q)}`)
    }),
    /** Recompute the whole hash chain on the server. */
    verify: () => call("POST", "/api/verify", {}),
    /** Interpret a command-box text into a validated request (never posts). */
    command: (text, context) => call("POST", "/api/command", { text, context }),
    /** Layout plan for a request and viewport. */
    plan: (body) => call("POST", "/api/plan", body),
    /** Moving numbers for the sequence strip. */
    strip: (query = {}) => call("GET", `/api/strip${qs(query)}`),
    events: Object.freeze({
      list: (query = {}) => call("GET", `/api/events${qs(query)}`),
      stats: (query = {}) => call("GET", `/api/events/stats${qs(query)}`)
    }),
    import: Object.freeze({
      /** Parse a bank CSV and return drafts + problems; posts nothing. @param {CsvImport} body */
      preview: (body) => call("POST", "/api/import/csv", { ...body, mode: "preview" }),
      /** Post a bank CSV through the engine; rejected rows come back per row. @param {CsvImport} body */
      csv: (body) => call("POST", "/api/import/csv", { ...body, mode: "commit" })
    }),
    /**
     * Export your books. 'bundle' (default) can be verified offline with
     * client/export/verify.mjs; 'json' is the raw entries; 'csv' is text.
     * @param {{ format?: 'bundle'|'json'|'csv', from?: string, to?: string }} [q]
     */
    export: ({ format = "bundle", from, to } = {}) => call("GET", `/api/export${qs({ format, from, to })}`)
  });
}
const BROWSER_ENGINE_FORMAT = "meaat-browser-engine";
const BROWSER_ENGINE_VERSION = 1;
function openEngine({ accounts, seed = [], engineVersion } = {}) {
  const api = createDemoApi({ chart: accounts, seed, engineVersion: engineVersion || "browser-engine" });
  const sdk = meaat({ baseUrl: "", fetch: api.makeFetch() });
  return { api, sdk };
}
export {
  BROWSER_ENGINE_FORMAT,
  BROWSER_ENGINE_VERSION,
  DEMO_CHART,
  MeaatError,
  createDemoApi,
  meaat,
  openEngine
};
