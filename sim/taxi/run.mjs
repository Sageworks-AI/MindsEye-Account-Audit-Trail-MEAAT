#!/usr/bin/env node
// Taxi simulation CLI.
//
//   node sim/taxi/run.mjs week   [--start 2027-01-04] [--weeks 1] [--out DIR]
//        Simulate whole weeks and write the files (time blocks, journal,
//        balance sheet, income statement, cash flow) to DIR.
//
//   node sim/taxi/run.mjs verify [--out DIR]
//        Re-simulate and byte-compare with the files in DIR. Exit 1 on any
//        difference, so the committed week can never drift from the engine.
//
//   node sim/taxi/run.mjs run    [--data DIR] [--days N | --forever] [--tick-ms 1000]
//        Perpetual mode. Keeps a hash-chained journal in DIR/journal.jsonl
//        (the engine's own store/journalFile), simulates one day per tick,
//        prints the engine status every day and the statements every Sunday.
//        Stop with Ctrl+C; start again and it carries on from the next day.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { addDays } from '../../core/time.mjs';
import { openJournalFile } from '../../store/journalFile.mjs';
import { ACCOUNTS, DEFAULT_START, DEFAULT_SEED } from './config.mjs';
import { simulate, postDay, newTaxiLedger, weekdayOf } from './simulate.mjs';
import {
  buildStatements, balanceSheetMd, incomeStatementMd, cashFlowMd,
  timeBlocksMd, summaryMd, pula,
} from './statements.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_OUT = join(HERE, 'week-1');
const DEFAULT_DATA = join(HERE, 'data');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[k] = true;
      else { out[k] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

function journalLines(ledger) {
  return ledger.entries().map((e) => JSON.stringify({
    seq: e.seq, id: e.id, prevHash: e.prevHash, date: e.date, memo: e.memo,
    lines: e.lines, ...(e.refs ? { refs: e.refs } : {}),
  }) + '\n').join('');
}

// Every file of a simulated span, as { name: contents }. Pure: no disk.
export function renderWeekFiles({ start = DEFAULT_START, weeks = 1, seed = DEFAULT_SEED } = {}) {
  if (weekdayOf(start) !== 1) throw new Error(`--start must be a Monday, got ${start}`);
  const days = weeks * 7;
  const { ledger, plans } = simulate({ startDate: start, days, seed });
  const from = start;
  const to = addDays(start, days - 1);
  const title = `Gaborone Taxi Co. (placeholder), ${from} to ${to}`;
  const st = buildStatements(ledger, { from, to });
  const files = [
    ['README.md', 'this summary and the engine status'],
    ['time-blocks.md', 'the placeholder operating data per day, time block and taxi'],
    ['time-blocks.json', 'the same plan as data'],
    ['balance-sheet.md', 'balance sheet card at the end of the period'],
    ['income-statement.md', 'income statement card for the period'],
    ['cash-flow.md', 'direct-method cash flow card for the period'],
    ['journal.jsonl', 'the hash-chained journal the cards were built from'],
  ];
  return {
    ledger, statements: st,
    files: {
      'README.md': summaryMd({ title, from, to, statements: st, plans, files }),
      'time-blocks.md': timeBlocksMd(plans, title),
      'time-blocks.json': JSON.stringify({ seed, from, to, days: plans }, null, 2) + '\n',
      'balance-sheet.md': balanceSheetMd(st.balanceSheet, title),
      'income-statement.md': incomeStatementMd(st.incomeStatement, title),
      'cash-flow.md': cashFlowMd(st.cashFlow, title),
      'journal.jsonl': journalLines(ledger),
    },
  };
}

function cmdWeek(o) {
  const out = o.out || DEFAULT_OUT;
  const { files, statements } = renderWeekFiles({
    start: o.start || DEFAULT_START, weeks: Number(o.weeks || 1), seed: o.seed || DEFAULT_SEED,
  });
  mkdirSync(out, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(out, name), body, 'utf8');
  console.log(`taxi: wrote ${Object.keys(files).length} files to ${relative(process.cwd(), out) || '.'}`);
  printStatus(statements);
  return allOk(statements) ? 0 : 1;
}

function cmdVerify(o) {
  const out = o.out || DEFAULT_OUT;
  const { files, statements } = renderWeekFiles({
    start: o.start || DEFAULT_START, weeks: Number(o.weeks || 1), seed: o.seed || DEFAULT_SEED,
  });
  const drift = [];
  for (const [name, body] of Object.entries(files)) {
    const p = join(out, name);
    if (!existsSync(p)) drift.push(`${name} missing`);
    else if (readFileSync(p, 'utf8') !== body) drift.push(`${name} differs`);
  }
  if (!allOk(statements)) drift.push('a card check failed');
  if (drift.length) {
    console.error(`taxi verify: FAILED (${drift.join('; ')}); run npm run taxi:week to regenerate`);
    return 1;
  }
  const h = statements.head;
  console.log(`taxi verify: OK ${Object.keys(files).length} files, ${h.seq} entries, head ${h.hash.slice(0, 12)}`);
  return 0;
}

function allOk(st) {
  return st.verify.ok && [st.balanceSheet, st.incomeStatement, st.cashFlow, st.trialBalance]
    .every((c) => c.ok);
}

function printStatus(st) {
  const cards = [st.balanceSheet, st.incomeStatement, st.cashFlow, st.trialBalance];
  console.log(`  journal ${st.head.seq} entries, head ${st.head.hash.slice(0, 12)}, chain ${st.verify.ok ? 'OK' : 'BROKEN'}`);
  for (const c of cards) console.log(`  ${c.type.padEnd(16)} ok=${c.ok ? 'yes' : 'NO'} hash=${c.hash}`);
}

// Opens the perpetual journal and finishes a day that a hard stop cut short.
// Days are deterministic, so the missing tail is re-simulated and appended;
// the entries already on disk must match the re-simulation exactly.
export function openPerpetual(dataDir, { seed = DEFAULT_SEED, start = DEFAULT_START } = {}) {
  const journal = openJournalFile(join(dataDir, 'journal.jsonl'), { accounts: ACCOUNTS });
  const ledger = journal.ledger;
  const entries = ledger.entries();
  if (entries.length === 0) return { journal, ledger, startDate: start, nextDate: start, repaired: 0 };
  const startDate = entries[0].date;
  const lastDate = entries[entries.length - 1].date;
  const before = newTaxiLedger();
  for (const e of entries) {
    if (e.date >= lastDate) break;
    before.post({ date: e.date, memo: e.memo, lines: e.lines, ...(e.refs ? { refs: e.refs } : {}) });
  }
  const { posted } = postDay(before, lastDate, { seed, startDate });
  const onDisk = entries.filter((e) => e.date === lastDate);
  for (let i = 0; i < onDisk.length; i++) {
    if (!posted[i] || posted[i].id !== onDisk[i].id) {
      throw new Error(`journal day ${lastDate} does not match the simulation at seq ${onDisk[i].seq} (different seed?)`);
    }
  }
  const missing = posted.slice(onDisk.length);
  for (const d of missing) {
    const e = ledger.post({ date: d.date, memo: d.memo, lines: d.lines, ...(d.refs ? { refs: d.refs } : {}) });
    journal.append(e);
  }
  return { journal, ledger, startDate, nextDate: addDays(lastDate, 1), repaired: missing.length };
}

function dayLine(ledger, plan, posted) {
  const takings = plan.blocks.reduce((s, b) => s + b.taxis.reduce((t, x) => t + x.takings, 0), 0);
  const v = ledger.verify();
  return `${plan.weekday} ${plan.date}  takings ${pula(takings).padStart(12)}  +${String(posted.length).padStart(2)} entries  head ${ledger.head().seq} ${ledger.head().hash.slice(0, 10)}  chain ${v.ok ? 'OK' : 'BROKEN'}`;
}

async function cmdRun(o) {
  const dataDir = o.data || DEFAULT_DATA;
  const seed = o.seed || DEFAULT_SEED;
  const tickMs = Number(o['tick-ms'] ?? 1000);
  const forever = o.forever === true;
  let remaining = forever ? Infinity : Number(o.days || 7);
  const p = openPerpetual(dataDir, { seed, start: o.start || DEFAULT_START });
  console.log(`taxi run: journal ${relative(process.cwd(), join(dataDir, 'journal.jsonl'))}, ${p.ledger.head().seq} entries, next day ${p.nextDate}${p.repaired ? `, finished an interrupted day (+${p.repaired})` : ''}`);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  let date = p.nextDate;
  let code = 0;
  while (remaining > 0 && !stopping) {
    const { plan, posted } = postDay(p.ledger, date, {
      seed, startDate: p.startDate, onPost: (e) => p.journal.append(e),
    });
    console.log(dayLine(p.ledger, plan, posted));
    if (plan.wd === 0) {
      const st = buildStatements(p.ledger, { from: addDays(date, -6), to: date });
      const net = st.incomeStatement.sections.find((s) => s.id === 'revenue').total
        - st.incomeStatement.sections.find((s) => s.id === 'expenses').total;
      const cash = st.cashFlow.sections.find((s) => s.id === 'cf_closing').total;
      const assets = st.balanceSheet.sections.find((s) => s.id === 'assets').total;
      console.log(`  week to ${date}: net profit ${pula(net)}, closing cash ${pula(cash)}, total assets ${pula(assets)}, cards ${allOk(st) ? 'all checks pass' : 'CHECK FAILED'}`);
      if (!allOk(st)) { code = 1; break; }
    }
    date = addDays(date, 1);
    remaining--;
    if (remaining > 0 && tickMs > 0 && !stopping) await new Promise((r) => setTimeout(r, tickMs));
  }
  p.journal.close();
  console.log(`taxi run: stopped at head ${p.ledger.head().seq}; run again to continue from ${date}`);
  return code;
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const o = args(process.argv.slice(2));
  const cmd = o._[0] || 'week';
  const fn = { week: cmdWeek, verify: cmdVerify, run: cmdRun }[cmd];
  if (!fn) {
    console.error('usage: node sim/taxi/run.mjs [week|verify|run] [options]');
    process.exit(2);
  }
  Promise.resolve(fn(o)).then((c) => process.exit(c ?? 0), (e) => { console.error(`taxi: ${e.message}`); process.exit(1); });
}
