// Statements for the taxi simulation, built ONLY from the engine's card
// builders (core/cards). The simulator never computes a reported number
// itself: it renders what the cards return, with their checks, hashes and
// the journal head they were built from.
import { buildCard } from '../../core/cards/index.mjs';
import { formatMinor } from '../../core/money.mjs';
import { endOfDay } from '../../core/time.mjs';
import { LOCATIONS, ROUTES, FLEET, TIME_BLOCKS, CURRENCY_NOTE } from './config.mjs';

export function pula(minor) {
  const [whole, frac] = formatMinor(Math.abs(minor)).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${minor < 0 ? '-' : ''}P${grouped}.${frac}`;
}

export function buildStatements(ledger, { from, to }) {
  const view = ledger.view();
  const asOf = endOfDay(to);
  return {
    balanceSheet: buildCard('balance_sheet', view, { asOf }),
    incomeStatement: buildCard('income_statement', view, { from, to }),
    cashFlow: buildCard('cash_flow', view, { from, to }),
    trialBalance: buildCard('trial_balance', view, { asOf }),
    verify: ledger.verify(),
    head: ledger.head(),
  };
}

function cardFooter(card) {
  const checks = card.checks.map((c) =>
    `| ${c.name} | ${c.pass ? 'PASS' : 'FAIL'} | ${c.detail || ''} |`);
  return [
    '',
    '**Engine checks**',
    '',
    '| Check | Result | Detail |',
    '| --- | --- | --- |',
    ...checks,
    '',
    `Card hash \`${card.hash}\`, built at journal head seq ${card.headSeq}.`,
  ].join('\n');
}

function sectionTable(card, { skipEmpty = false } = {}) {
  const out = ['| Line | Amount |', '| --- | ---: |'];
  for (const s of card.sections) {
    if (skipEmpty && s.rows.length === 0) continue;
    out.push(`| **${s.label}** | |`);
    for (const r of s.rows) out.push(`| ${r.label} | ${pula(r.amount)} |`);
    if (typeof s.total === 'number' && s.rows.length !== 1) {
      out.push(`| *Total ${s.label.toLowerCase()}* | **${pula(s.total)}** |`);
    }
  }
  return out.join('\n');
}

export function balanceSheetMd(card, title) {
  const by = Object.fromEntries(card.sections.map((s) => [s.id, s.total]));
  return [
    `# ${title}: Balance Sheet`,
    '',
    `As at end of ${card.period.asOf.date}. ${CURRENCY_NOTE}.`,
    '',
    sectionTable(card),
    '',
    `| Equation | Amount |`,
    '| --- | ---: |',
    `| Total assets | ${pula(by.assets)} |`,
    `| Liabilities + equity | ${pula(by.liabilities + by.equity)} |`,
    cardFooter(card),
    '',
  ].join('\n');
}

export function incomeStatementMd(card, title) {
  return [
    `# ${title}: Income Statement`,
    '',
    `Period ${card.period.from} to ${card.period.to}. ${CURRENCY_NOTE}.`,
    '',
    sectionTable(card),
    cardFooter(card),
    '',
  ].join('\n');
}

export function cashFlowMd(card, title) {
  return [
    `# ${title}: Cash Flow Statement (direct method)`,
    '',
    `Period ${card.period.from} to ${card.period.to}. Cash = cash on hand + bank & mobile money. ${CURRENCY_NOTE}.`,
    '',
    sectionTable(card),
    cardFooter(card),
    '',
  ].join('\n');
}

export function timeBlocksMd(plans, title) {
  const out = [
    `# ${title}: Time Blocks (placeholder operating data)`,
    '',
    'Shared taxi: flat **P10.00** per passenger, 4 seats. Special hire going rate: P20.00 + P6.00/km, rounded up to the next P5.',
    '',
    '## Time blocks (Africa/Gaborone, UTC+2)',
    '',
    '| Block | Window | Base demand (0-12) |',
    '| --- | --- | ---: |',
    ...TIME_BLOCKS.map((b) => `| ${b.id} ${b.label} | ${b.start}-${b.end} | ${b.demand} |`),
    '',
    '## Fleet and routes',
    '',
    '| Taxi | Vehicle | Home routes |',
    '| --- | --- | --- |',
    ...FLEET.map((t) => `| ${t.id} | ${t.name} | ${t.routes.map((id) => {
      const r = ROUTES.find((x) => x.id === id);
      return `${id} ${LOCATIONS[r.from]} - ${LOCATIONS[r.to]} (${r.km} km)`;
    }).join('; ')} |`),
    '',
  ];
  for (const p of plans) {
    const flags = [p.holiday && 'public holiday', p.payday && 'month-end pay week'].filter(Boolean);
    out.push(`## ${p.weekday} ${p.date} (day factor ${p.factor}/10${flags.length ? `, ${flags.join(', ')}` : ''})`, '');
    out.push('| Block | Taxi | Route | Trips | Pax | Specials | km | Cash | Mobile | Takings |');
    out.push('| --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |');
    let day = 0;
    for (const b of p.blocks) {
      for (const t of b.taxis) {
        day += t.takings;
        const sp = t.specials.map((s) => `${LOCATIONS[s.to]} ${pula(s.fare)}`).join(', ') || '-';
        out.push(`| ${b.block} ${b.start} | ${t.taxi} | ${t.route} | ${t.trips} | ${t.pax} | ${sp} | ${t.km} | ${pula(t.cash)} | ${pula(t.mobile)} | ${pula(t.takings)} |`);
      }
    }
    out.push('', `Day takings: **${pula(day)}**`, '');
  }
  return out.join('\n');
}

export function summaryMd({ title, from, to, statements, plans, files }) {
  const { balanceSheet, incomeStatement, cashFlow, trialBalance, verify, head } = statements;
  const cards = [balanceSheet, incomeStatement, cashFlow, trialBalance];
  const sec = (card, id) => card.sections.find((s) => s.id === id)?.total ?? 0;
  const net = sec(incomeStatement, 'net') || (sec(incomeStatement, 'revenue') - sec(incomeStatement, 'expenses'));
  let trips = 0; let pax = 0; let specials = 0; let km = 0;
  for (const p of plans) for (const b of p.blocks) for (const t of b.taxis) {
    trips += t.trips; pax += t.pax; specials += t.specials.length; km += t.km;
  }
  return [
    `# ${title}`,
    '',
    `Placeholder simulation of a three-car shared-taxi business in Gaborone, ${from} to ${to}, posted through the MEAAT engine core. ${CURRENCY_NOTE}.`,
    '',
    '## Engine status',
    '',
    '| Item | Value |',
    '| --- | --- |',
    `| Journal entries | ${head.seq} |`,
    `| Head hash | \`${head.hash.slice(0, 16)}\` |`,
    `| Hash chain (ledger.verify) | ${verify.ok ? 'OK' : `BROKEN at ${verify.firstBroken}`} |`,
    ...cards.map((c) => `| ${c.title} | ${c.ok ? 'all checks pass' : 'CHECK FAILED'} (hash \`${c.hash}\`) |`),
    '',
    '## Week at a glance',
    '',
    '| Measure | Value |',
    '| --- | ---: |',
    `| Shared trips | ${trips} |`,
    `| Passengers | ${pax} |`,
    `| Special hires | ${specials} |`,
    `| Kilometres | ${km} |`,
    `| Revenue | ${pula(sec(incomeStatement, 'revenue'))} |`,
    `| Expenses | ${pula(sec(incomeStatement, 'expenses'))} |`,
    `| Net profit | ${pula(net)} |`,
    `| Net change in cash | ${pula(sec(cashFlow, 'cf_change'))} |`,
    `| Closing cash | ${pula(sec(cashFlow, 'cf_closing'))} |`,
    `| Total assets | ${pula(sec(balanceSheet, 'assets'))} |`,
    '',
    '## Files',
    '',
    ...files.map(([name, what]) => `- \`${name}\`: ${what}`),
    '',
  ].join('\n');
}
