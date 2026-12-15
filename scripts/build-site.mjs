#!/usr/bin/env node
// Builds the static HTML site that the Deploy workflow publishes.
//
//   node scripts/build-site.mjs [--out site] [--board FILE] [--run FILE] [--weeks 12]
//
// Pages (all self-contained: inline CSS and SVG, no fonts, no CDN, no
// network, relative links only, so the site works from any sub-path):
//
//   index.html          the engine board and links
//   report.html         the acceptance report (demo/report.mjs)
//   taxi/index.html     Gaborone taxi week 1: statements (from the
//                       engine's card builders) and the time blocks
//   taxi/weeks.html     the taxi business run on for N weeks, week by week
//   taxi/week-1/*       the committed week-1 files (journal, markdown)
//   run.html            the system-run transcript (scripts/system-run.mjs)
//   sourcing.html       account sourcing on the fixture bank statement
//
// Every money figure comes from a card builder; the card's checks and hash
// are shown next to it. The build refuses to publish a failing card.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupDemo, buildReport } from '../demo/report.mjs';
import { addDays } from '../core/time.mjs';
import { simulate } from '../sim/taxi/simulate.mjs';
import { sourceFile, reportJson } from '../sourcing/index.mjs';
import { formatMinor } from '../core/money.mjs';
import { buildStatements, pula } from '../sim/taxi/statements.mjs';
import {
  LOCATIONS, ROUTES, FLEET, TIME_BLOCKS, DEFAULT_START, SHARED_FARE,
} from '../sim/taxi/config.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const CSS = `
:root { color-scheme: light dark; --fg:#1b1f24; --muted:#59636e; --bg:#ffffff; --panel:#f6f8fa;
  --line:#d1d9e0; --ok:#1a7f37; --bad:#cf222e; --accent:#0969da; }
@media (prefers-color-scheme: dark) { :root { --fg:#e6edf3; --muted:#9198a1; --bg:#0d1117;
  --panel:#151b23; --line:#3d444d; --ok:#3fb950; --bad:#f85149; --accent:#4493f8; } }
* { box-sizing: border-box; }
body { margin:0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color:var(--fg); background:var(--bg); }
header { border-bottom:1px solid var(--line); background:var(--panel); }
header .wrap { display:flex; gap:24px; align-items:baseline; flex-wrap:wrap; }
header strong { font-size:17px; }
nav a { margin-right:16px; }
.wrap { max-width:1180px; margin:0 auto; padding:16px 24px; }
a { color:var(--accent); text-decoration:none; } a:hover { text-decoration:underline; }
h1 { font-size:26px; margin:8px 0 4px; } h2 { font-size:20px; margin:32px 0 8px; }
h3 { font-size:16px; margin:20px 0 6px; }
.muted { color:var(--muted); }
table { border-collapse:collapse; margin:8px 0 16px; font-size:14px; }
th, td { border:1px solid var(--line); padding:5px 10px; text-align:left; vertical-align:top; }
th { background:var(--panel); }
td.num, th.num { text-align:right; font-variant-numeric: tabular-nums; white-space:nowrap; }
.pass { color:var(--ok); font-weight:600; } .fail { color:var(--bad); font-weight:600; }
.cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(420px,1fr)); gap:16px; }
.tiles { display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:12px; margin:12px 0; }
.tile { border:1px solid var(--line); border-radius:6px; padding:10px 12px; background:var(--panel); }
.tile b { display:block; font-size:20px; font-variant-numeric: tabular-nums; }
pre { background:var(--panel); border:1px solid var(--line); border-radius:6px; padding:12px;
  overflow:auto; font-size:13px; }
td pre { margin:0; padding:6px 8px; white-space:pre-wrap; overflow-wrap:anywhere; }
details { margin:6px 0; } summary { cursor:pointer; }
footer { border-top:1px solid var(--line); margin-top:40px; }
`;

function page({ title, depth = 0, body }) {
  const up = '../'.repeat(depth);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(title)}</title>
<link rel="icon" href="data:,">
<style>${CSS}</style>
</head>
<body>
<header><div class="wrap"><strong>MEAAT</strong>
<nav><a href="${up}index.html">Engine</a><a href="${up}taxi/index.html">Taxi week 1</a><a href="${up}taxi/weeks.html">Taxi, running on</a><a href="${up}run.html">System run</a><a href="${up}sourcing.html">Sourcing</a><a href="${up}report.html">Demo report</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap muted">Mind's Eye Account Audit Trail. Static build: every figure comes from the engine's card builders, and every card shows its checks and hash.</div></footer>
</body>
</html>
`;
}

function badge(ok) {
  return ok ? '<span class="pass">PASS</span>' : '<span class="fail">FAIL</span>';
}

function checksTable(cards) {
  const rows = cards.flatMap((c) => c.checks.map((k) =>
    `<tr><td>${esc(c.title)}</td><td>${esc(k.name)}</td><td>${badge(k.pass)}</td><td class="muted">${esc(k.detail || '')}</td></tr>`));
  return `<table><tr><th>Card</th><th>Check</th><th>Result</th><th>Detail</th></tr>${rows.join('')}</table>`;
}

function statementTable(card) {
  const rows = [];
  for (const s of card.sections) {
    rows.push(`<tr><th colspan="2">${esc(s.label)}</th></tr>`);
    for (const r of s.rows) rows.push(`<tr><td>${esc(r.label)}</td><td class="num">${esc(pula(r.amount))}</td></tr>`);
    if (typeof s.total === 'number' && s.rows.length !== 1) {
      rows.push(`<tr><td><b>Total ${esc(s.label.toLowerCase())}</b></td><td class="num"><b>${esc(pula(s.total))}</b></td></tr>`);
    }
  }
  return `<table>${rows.join('')}</table>`;
}

function total(card, id) {
  return card.sections.find((s) => s.id === id)?.total ?? 0;
}

// ---- index -----------------------------------------------------------------

function boardRows(boardText) {
  if (!boardText) return null;
  const lines = boardText.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| ---') && !l.startsWith('| Check '));
  return lines.map((l) => l.slice(2, -2).split(' | '));
}

function indexPage({ board, run, report }) {
  const rows = boardRows(board);
  const boardHtml = rows
    ? `<table><tr><th>Check</th><th>Result</th><th>Time</th><th>Detail</th></tr>${rows.map(([n, r, t, d]) =>
      `<tr><td>${esc(n)}</td><td>${r.startsWith('PASS') ? `<span class="pass">${esc(r)}</span>` : r.startsWith('FAIL') ? `<span class="fail">${esc(r)}</span>` : esc(r)}</td><td class="num">${esc(t)}</td><td class="muted">${esc(d)}</td></tr>`).join('')}</table>`
    : '<p class="muted">No engine board was passed to this build (<code>--board</code>). The Deploy workflow always passes one.</p>';
  const runOk = run ? (run.ok ? badge(true) : badge(false)) : '<span class="muted">not run</span>';
  return page({
    title: 'MEAAT: engine',
    body: `
<h1>Mind's Eye Account Audit Trail</h1>
<p>An enclosed, offline accounting engine: an append-only, hash-chained journal; state cards (balance sheet, income statement, cash flow) that are pure functions of the journal and carry their own checks; and a split-screen client. This site is built by the Deploy workflow after the engine has been checked and the system has been booted and exercised.</p>
<div class="tiles">
<div class="tile">Engine board<b>${rows ? `${rows.filter((r) => r[1].startsWith('PASS')).length}/${rows.length} pass` : 'n/a'}</b></div>
<div class="tile">System run<b>${run ? `${run.steps.filter((s) => s.ok).length}/${run.steps.length} steps` : 'n/a'}</b>${runOk}</div>
<div class="tile">Demo report<b>${report.exitCode === 0 ? 'all checks pass' : 'FAILED'}</b></div>
<div class="tile">Taxi week 1<b>4 cards</b>all checks pass</div>
</div>
<h2>Engine board</h2>
${boardHtml}
<h2>Pages</h2>
<ul>
<li><a href="taxi/index.html">Gaborone taxi, week 1</a>: a placeholder three-car taxi business in pula, its time blocks and its statements.</li>
<li><a href="taxi/weeks.html">Gaborone taxi, running on</a>: the same business simulated week after week in perpetual mode.</li>
<li><a href="run.html">System run</a>: the production server booted, seeded, queried, restarted and verified.</li>
<li><a href="sourcing.html">Sourcing</a>: a bank statement read into tagged, time-labelled lines and sorted into slots; unknowns left for a hand tag.</li>
<li><a href="report.html">Demo report</a>: the engine's acceptance report (layout solver, impact, trail, attention, checks).</li>
</ul>`,
  });
}

// ---- taxi week 1 -------------------------------------------------------------

function timeBlocksHtml(plans) {
  const routes = FLEET.map((t) => `<tr><td>${t.id}</td><td>${esc(t.name)}</td><td>${t.routes.map((id) => {
    const r = ROUTES.find((x) => x.id === id);
    return `${id}: ${esc(LOCATIONS[r.from])} to ${esc(LOCATIONS[r.to])} (${r.km} km)`;
  }).join('<br>')}</td></tr>`).join('');
  const blocks = TIME_BLOCKS.map((b) => `<tr><td>${b.id}</td><td>${esc(b.label)}</td><td>${b.start} to ${b.end}</td><td class="num">${b.demand}</td></tr>`).join('');
  const days = plans.map((p) => {
    let sum = 0;
    const rows = p.blocks.flatMap((b) => b.taxis.map((t) => {
      sum += t.takings;
      const sp = t.specials.map((s) => `${esc(LOCATIONS[s.to])} ${esc(pula(s.fare))}`).join(', ') || '';
      return `<tr><td>${b.block} ${b.start}</td><td>${t.taxi}</td><td>${t.route}</td><td class="num">${t.trips}</td><td class="num">${t.pax}</td><td>${sp}</td><td class="num">${t.km}</td><td class="num">${esc(pula(t.cash))}</td><td class="num">${esc(pula(t.mobile))}</td><td class="num">${esc(pula(t.takings))}</td></tr>`;
    }));
    const flags = [p.holiday && 'public holiday', p.payday && 'month-end pay week'].filter(Boolean).join(', ');
    return `<details><summary><b>${p.weekday} ${p.date}</b>: takings ${esc(pula(sum))} <span class="muted">(day factor ${p.factor}/10${flags ? `, ${flags}` : ''})</span></summary>
<table><tr><th>Block</th><th>Taxi</th><th>Route</th><th class="num">Trips</th><th class="num">Pax</th><th>Specials</th><th class="num">km</th><th class="num">Cash</th><th class="num">Mobile</th><th class="num">Takings</th></tr>${rows.join('')}</table></details>`;
  }).join('\n');
  return `<h3>Fleet and routes</h3><table><tr><th>Taxi</th><th>Vehicle</th><th>Home routes</th></tr>${routes}</table>
<h3>Time blocks (Africa/Gaborone, UTC+2)</h3><table><tr><th>Block</th><th>Name</th><th>Window</th><th class="num">Base demand (0-12)</th></tr>${blocks}</table>
<h3>Day by day</h3>${days}`;
}

function taxiWeekPage() {
  const from = DEFAULT_START;
  const to = addDays(from, 6);
  const { ledger, plans } = simulate({ startDate: from, days: 7 });
  const st = buildStatements(ledger, { from, to });
  const cards = [st.balanceSheet, st.incomeStatement, st.cashFlow, st.trialBalance];
  let trips = 0; let pax = 0; let specials = 0;
  for (const p of plans) for (const b of p.blocks) for (const t of b.taxis) {
    trips += t.trips; pax += t.pax; specials += t.specials.length;
  }
  const html = page({
    title: 'Gaborone taxi, week 1',
    depth: 1,
    body: `
<h1>Gaborone Taxi Co. (placeholder), week 1</h1>
<p class="muted">${from} to ${to}. Three cars, shared fare ${esc(pula(SHARED_FARE))} per passenger, special hire P20.00 + P6.00/km. All figures are placeholder data posted through the MEAAT engine core in BWP; every statement below is a card built by <code>core/cards</code>, shown with its checks and hash.</p>
<div class="tiles">
<div class="tile">Passengers<b>${pax}</b>${trips} shared trips, ${specials} specials</div>
<div class="tile">Revenue<b>${esc(pula(total(st.incomeStatement, 'revenue')))}</b></div>
<div class="tile">Net profit<b>${esc(pula(total(st.incomeStatement, 'net')))}</b></div>
<div class="tile">Closing cash<b>${esc(pula(total(st.cashFlow, 'cf_closing')))}</b></div>
<div class="tile">Journal<b>${st.head.seq} entries</b>chain ${st.verify.ok ? '<span class="pass">OK</span>' : '<span class="fail">BROKEN</span>'}</div>
</div>
<h2>Statements</h2>
<div class="cards">
<div><h3>Balance sheet at ${to}</h3>${statementTable(st.balanceSheet)}</div>
<div><h3>Income statement</h3>${statementTable(st.incomeStatement)}</div>
<div><h3>Cash flow (direct method)</h3>${statementTable(st.cashFlow)}</div>
</div>
<h2>Engine checks</h2>
${checksTable(cards)}
<p class="muted">Journal head <code>${esc(st.head.hash)}</code>. Card hashes: ${cards.map((c) => `${esc(c.type)} <code>${esc(c.hash)}</code>`).join(', ')}.</p>
<h2>Time blocks (operating data)</h2>
${timeBlocksHtml(plans)}
<h2>Files</h2>
<ul>${['README.md', 'time-blocks.md', 'time-blocks.json', 'balance-sheet.md', 'income-statement.md', 'cash-flow.md', 'journal.jsonl']
    .map((f) => `<li><a href="week-1/${f}">${f}</a></li>`).join('')}</ul>`,
  });
  return { html, cards };
}

// ---- taxi running on -----------------------------------------------------------

function taxiWeeksPage(weeks) {
  const from = DEFAULT_START;
  const { ledger } = simulate({ startDate: from, days: weeks * 7 });
  const allCards = [];
  const rows = [];
  for (let w = 0; w < weeks; w++) {
    const wf = addDays(from, 7 * w);
    const wt = addDays(wf, 6);
    const st = buildStatements(ledger, { from: wf, to: wt });
    const cards = [st.balanceSheet, st.incomeStatement, st.cashFlow, st.trialBalance];
    allCards.push(...cards);
    rows.push(`<tr><td>${w + 1}</td><td>${wf} to ${wt}</td>
<td class="num">${esc(pula(total(st.incomeStatement, 'revenue')))}</td>
<td class="num">${esc(pula(total(st.incomeStatement, 'expenses')))}</td>
<td class="num">${esc(pula(total(st.incomeStatement, 'net')))}</td>
<td class="num">${esc(pula(total(st.cashFlow, 'cf_operating')))}</td>
<td class="num">${esc(pula(total(st.cashFlow, 'cf_closing')))}</td>
<td class="num">${esc(pula(total(st.balanceSheet, 'liabilities')))}</td>
<td class="num">${esc(pula(total(st.balanceSheet, 'equity')))}</td>
<td>${badge(cards.every((c) => c.ok))}</td></tr>`);
  }
  const last = buildStatements(ledger, { from: addDays(from, 7 * (weeks - 1)), to: addDays(from, 7 * weeks - 1) });
  const cumulative = buildStatements(ledger, { from, to: addDays(from, 7 * weeks - 1) });
  const html = page({
    title: 'Gaborone taxi, running on',
    depth: 1,
    body: `
<h1>Gaborone taxi, running on: ${weeks} weeks</h1>
<p class="muted">The perpetual simulator posts one day at a time into a hash-chained journal (<code>npm run taxi:run</code>). This page replays ${weeks} weeks from ${from} and builds the statements for each week. The loan is repaid weekly, the fleet depreciates weekly, the mechanic is paid five days after each Friday invoice, and month-end pay weeks run 20% busier.</p>
<div class="tiles">
<div class="tile">Journal<b>${ledger.size} entries</b>chain ${ledger.verify().ok ? '<span class="pass">OK</span>' : '<span class="fail">BROKEN</span>'}</div>
<div class="tile">Profit, ${weeks} weeks<b>${esc(pula(total(cumulative.incomeStatement, 'net')))}</b></div>
<div class="tile">Cash now<b>${esc(pula(total(last.cashFlow, 'cf_closing')))}</b></div>
<div class="tile">Loan + payables now<b>${esc(pula(total(last.balanceSheet, 'liabilities')))}</b></div>
</div>
<h2>Week by week</h2>
<table><tr><th>Week</th><th>Dates</th><th class="num">Revenue</th><th class="num">Expenses</th><th class="num">Net profit</th><th class="num">Operating cash</th><th class="num">Closing cash</th><th class="num">Liabilities</th><th class="num">Equity</th><th>Card checks</th></tr>
${rows.join('\n')}</table>
<h2>Latest week, ${addDays(from, 7 * (weeks - 1))} to ${addDays(from, 7 * weeks - 1)}</h2>
<div class="cards">
<div><h3>Balance sheet</h3>${statementTable(last.balanceSheet)}</div>
<div><h3>Cash flow (direct method)</h3>${statementTable(last.cashFlow)}</div>
</div>
<h2>Whole run, ${from} to ${addDays(from, 7 * weeks - 1)}</h2>
<div class="cards">
<div><h3>Income statement</h3>${statementTable(cumulative.incomeStatement)}</div>
<div><h3>Cash flow (direct method)</h3>${statementTable(cumulative.cashFlow)}</div>
</div>`,
  });
  allCards.push(last.balanceSheet, last.cashFlow, cumulative.incomeStatement, cumulative.cashFlow);
  return { html, cards: allCards };
}

// ---- system run -------------------------------------------------------------------

function runPage(run) {
  if (!run) {
    return page({ title: 'MEAAT: system run', body: '<h1>System run</h1><p class="muted">No transcript was passed to this build (<code>--run</code>). The Deploy workflow runs <code>scripts/system-run.mjs</code> before building the site.</p>' });
  }
  const rows = run.steps.map((s) => `<tr><td>${esc(s.name)}</td><td>${badge(s.ok)}</td><td class="num">${(s.ms / 1000).toFixed(2)}s</td><td><pre>${esc(s.detail)}</pre></td></tr>`).join('');
  return page({
    title: 'MEAAT: system run',
    body: `
<h1>System run</h1>
<p>The Deploy workflow boots MEAAT exactly as a deployment would, before this site is built. A failing step stops the deployment.</p>
<p class="muted">Ran ${esc(run.ranAt)} on Node ${esc(run.node)}${run.commit ? `, commit <code>${esc(run.commit.slice(0, 12))}</code>` : ''}. Result: ${badge(run.ok)} ${run.steps.filter((s) => s.ok).length}/${run.steps.length} steps.</p>
<table><tr><th>Step</th><th>Result</th><th class="num">Time</th><th>Detail</th></tr>${rows}</table>
<h2>Taxi simulator output</h2>
<pre>${esc(run.taxiLog || '')}</pre>`,
  });
}

// ---- sourcing ------------------------------------------------------------------------

export function sourcingPage() {
  const fx = (f) => join(ROOT, 'sourcing', 'fixtures', f);
  const json = (f) => JSON.parse(readFileSync(fx(f), 'utf8'));
  const stage = sourceFile({
    fileName: 'bank-statement.csv',
    bytes: readFileSync(fx('bank-statement.csv')),
    mapping: json('mapping.bank.json'),
    chart: json('chart.json'),
    slots: json('slots.json'),
  });
  const r = reportJson(stage);
  const amt = (m) => (m === null ? 'unknown' : `${r.currency} ${formatMinor(m, { code: r.currency, exponent: r.exponent })}`);
  const head = '<tr><th>Where</th><th>Date</th><th>Description</th><th>Tag</th><th class="num">Amount</th></tr>';
  const row = (l, extra = '') => `<tr><td><code>${esc(`${l.file}:${l.row ?? 'manual'}#${l.pick}`)}</code></td><td>${esc(l.date ?? 'unknown')}</td><td>${esc(l.description)}</td><td>${esc(l.tag)}</td><td class="num">${esc(amt(l.amountMinor))}</td>${extra}</tr>`;
  const slots = r.slots.map((sl) => `<h2>${esc(sl.name)}</h2>
<p class="muted">${esc(sl.grain)} buckets, tags ${esc(sl.tags.join(', '))}, ${esc(sl.from)} to ${esc(sl.to)}.</p>
<table>${head}${sl.buckets.map((b) => `<tr><th colspan="5">${esc(b.key)}</th></tr>${b.lines.map((l) => row(l)).join('')}<tr><td></td><td></td><td><b>Subtotal ${esc(b.key)}</b></td><td></td><td class="num"><b>${esc(amt(b.subtotalMinor))}</b></td></tr>`).join('')}</table>`).join('\n');
  const unplaced = r.unplaced.length
    ? `<table><tr><th>Where</th><th>Date</th><th>Description</th><th>Tag</th><th class="num">Amount</th><th>Unknown</th></tr>${r.unplaced.map((l) => row(l, `<td>${esc(l.unknown.join(', '))}</td>`)).join('')}</table>`
    : '<p>None.</p>';
  return page({
    title: 'Account sourcing',
    body: `<h1>Account sourcing</h1>
<p>The fixture bank statement (<code>sourcing/fixtures/bank-statement.csv</code>, sha256 <code>${esc(r.file.sha256.slice(0, 16))}</code>) read by the sourcing sub-engine. Every amount keeps its file, row and pick. Tags come only from the file's type column or the chart; nothing is guessed. This is staging: nothing is posted to the journal.</p>
<p>${r.counts.lines} lines, ${r.counts.placed} placed in a slot, <b>${r.counts.unplaced} unplaced</b>, ${r.counts.outsideSlots} outside every slot.</p>
${slots}
<h2>Unplaced (${r.unplaced.length})</h2>
<p class="muted">Lines with a field the code could not identify. Tag them by hand.</p>
${unplaced}`,
  });
}

// ---- main ---------------------------------------------------------------------------

export function buildSite({ out, board, run, weeks = 12 }) {
  const { ledger, events } = setupDemo();
  const report = buildReport({ ledger, events });
  const week = taxiWeekPage();
  const running = taxiWeeksPage(weeks);
  const failing = [...week.cards, ...running.cards].filter((c) => !c.ok);
  if (report.exitCode !== 0) throw new Error('demo report has failing checks');
  if (failing.length) throw new Error(`failing cards: ${failing.map((c) => c.type).join(', ')}`);
  if (run && !run.ok) throw new Error('system run failed; refusing to build the site');

  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'taxi'), { recursive: true });
  const files = {
    'index.html': indexPage({ board, run, report }),
    'report.html': report.html,
    'taxi/index.html': week.html,
    'taxi/weeks.html': running.html,
    'run.html': runPage(run),
    'sourcing.html': sourcingPage(),
    '.nojekyll': '',
  };
  for (const [name, body] of Object.entries(files)) writeFileSync(join(out, name), body, 'utf8');
  cpSync(join(ROOT, 'sim', 'taxi', 'week-1'), join(out, 'taxi', 'week-1'), { recursive: true });
  return Object.keys(files).filter((f) => f !== '.nojekyll');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const out = arg('out', join(ROOT, 'site'));
  const boardFile = arg('board');
  const runFile = arg('run', existsSync(join(ROOT, 'out', 'system-run.json')) ? join(ROOT, 'out', 'system-run.json') : undefined);
  try {
    const pages = buildSite({
      out,
      board: boardFile ? readFileSync(boardFile, 'utf8') : null,
      run: runFile ? JSON.parse(readFileSync(runFile, 'utf8')) : null,
      weeks: Number(arg('weeks', 12)),
    });
    console.log(`site: built ${pages.length} pages into ${out}: ${pages.join(', ')}`);
  } catch (e) {
    console.error(`site: ${e.message}`);
    process.exit(1);
  }
}
