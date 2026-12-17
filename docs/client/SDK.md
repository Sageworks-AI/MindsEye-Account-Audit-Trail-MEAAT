# MEAAT SDK: five-minute quickstart

The SDK is the developer door to MEAAT: a zero-dependency client
(`client/sdk/index.mjs`) for the engine's HTTP API. Every call goes through
the engine, which keeps all its rules: entries must balance, mistakes are
reversed and never edited, and the journal is hash-chained. Amounts are always
**integer minor units** (thebe for BWP), so `25000` means P250.00.

## 1. Run the server

From the repository root (Node 20+):

```bash
npm ci
node server/index.mjs --data ./data
```

It listens on `http://127.0.0.1:4000` and keeps your books in `./data`.

## 2. Post, read, export, verify

Save this as `quickstart.mjs` in the repository root and run `node quickstart.mjs`
in a second terminal:

```js
import { writeFileSync } from 'node:fs';
import { meaat } from './client/sdk/index.mjs';
import { verifyExport } from './client/export/verify.mjs';

const m = meaat({ baseUrl: process.env.MEAAT_URL ?? 'http://127.0.0.1:4000' });

// 1. Post a balanced entry: the owner puts P5,000.00 into the business.
const { entry } = await m.entries.post({
  date: '2026-04-01',
  memo: 'Owner capital',
  lines: [
    { account: '1000', debit: 500000 },   // Cash
    { account: '3000', credit: 500000 },  // Capital
  ],
});
console.log(`posted entry ${entry.seq}, id ${entry.id.slice(0, 12)}`);

// 2. Fetch a balance sheet for April.
const { cards } = await m.cards.get('balance_sheet', { from: '2026-04-01', to: '2026-04-30' });
const sheet = cards[0].card;
console.log(`balance sheet checks pass: ${sheet.checks.every((c) => c.pass)}`);

// 3. Export everything as a verifiable bundle.
const bundle = await m.export({ format: 'bundle' });
writeFileSync('my-books.json', JSON.stringify(bundle));
console.log(`exported head seq ${bundle.manifest.head.seq}`);

// 4. Verify it offline: file hashes plus the hash chain from GENESIS.
const result = verifyExport(bundle);
console.log(result.ok ? 'export VERIFIED' : result.problems.join('\n'));
```

Expected output (the id differs):

```text
posted entry 1, id 3f6c2a91d0b4
balance sheet checks pass: true
exported head seq 1
export VERIFIED
```

You can also verify a saved export from the command line:

```bash
npm run client:verify-export my-books.json
```

## 3. What else is there

| Call | What it does |
|---|---|
| `m.health()`, `m.head()` | liveness, current journal head |
| `m.accounts.list()` | the chart of accounts |
| `m.entries.post(draft)` | post a balanced entry |
| `m.entries.reverse(seq, { date, memo })` | reverse a mistake |
| `m.cards.get(types, { from, to, asOf, focus })` | balance_sheet, income_statement, cash_flow, trial_balance, receipt |
| `m.trails.trace({ seq } or { amount, from, to })` | follow an amount: both sides, reversals, shared refs |
| `m.trails.list() / get(id) / save(trail)` | saved trails (views, never journal writes) |
| `m.import.preview({ csv, counterAccount })` | parse a bank CSV, post nothing |
| `m.import.csv({ csv, counterAccount })` | post a bank CSV through the engine |
| `m.export({ format, from, to })` | `bundle` (verifiable), `json` or `csv` |
| `m.verify()` | the server re-checks the whole chain |
| `m.command(text)`, `m.plan(body)`, `m.strip(q)`, `m.events.list(q)` | the app's own helpers |

Errors throw `MeaatError` with `status`, `code` (for example `BAD_ENTRY`) and
the engine's message. Every route with a real request and response is in
[HTTP.md](HTTP.md).
