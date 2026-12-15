// The taxi simulator. Two steps per simulated day:
//
//   planDay(date, seed)            pure data: per time block, per taxi, how
//                                  many trips, passengers and special hires
//   postDay(ledger, date, opts)    turns the plan (plus the weekly and
//                                  start-up events) into journal entries,
//                                  posted through the engine's core Ledger
//
// Everything is deterministic: the random numbers come from a hash of
// (seed, date, block, taxi, purpose), so the same seed always yields the same
// journal, byte for byte, and a day can be re-simulated to check or repair
// it. Interest, loan repayments and depreciation read the ledger's own
// balances, so the simulation never keeps financial state outside the engine.
import { Ledger } from '../../core/ledger.mjs';
import { addDays, validateDate } from '../../core/time.mjs';
import {
  ACCOUNTS, ROUTES, FLEET, TIME_BLOCKS, SPECIAL_DESTINATIONS, specialFare,
  SHARED_FARE, SEATS, DAY_FACTOR, PAYDAY_FROM_DAY, PAYDAY_BOOST_PCT,
  FIXED_HOLIDAYS, MOBILE_SHARE_PCT, SPECIAL_MOBILE_SHARE_PCT,
  FUEL_THEBE_PER_KM, DEADHEAD_KM_PER_BLOCK, DRIVER_COMMISSION_PCT,
  RANK_LEVY_PER_CAR_DAY, INSURANCE_PER_CAR_WEEK, SERVICE_INVOICE,
  SERVICE_PAY_AFTER_DAYS, OWNER_CAPITAL, LOAN_PRINCIPAL, LOAN_RATE_BP,
  LOAN_WEEKLY_PRINCIPAL, DEPRECIATION_WEEKS, DEFAULT_SEED,
} from './config.mjs';

const ROUTE_BY_ID = Object.freeze(Object.fromEntries(ROUTES.map((r) => [r.id, r])));
const WEEKDAYS = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
const FLEET_COST = FLEET.reduce((s, t) => s + t.cost, 0);

export function newTaxiLedger() {
  return new Ledger({ accounts: ACCOUNTS });
}

// ---- deterministic integer randomness ----------------------------------

// FNV-1a over the key, then one xorshift round. Unsigned 32-bit throughout.
function hash32(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h << 13; h >>>= 0;
  h ^= h >>> 17;
  h ^= h << 5; h >>>= 0;
  return h;
}

// A stream of integers for one (seed, key) pair.
function stream(seed, key) {
  let s = hash32(`${seed}|${key}`) || 1;
  return (lo, hi) => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return lo + (s % (hi - lo + 1));
  };
}

// ---- calendar ------------------------------------------------------------

export function weekdayOf(date) {
  validateDate(date);
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function dayContext(date) {
  const wd = weekdayOf(date);
  const holiday = FIXED_HOLIDAYS.includes(date.slice(5));
  const payday = Number(date.slice(8)) >= PAYDAY_FROM_DAY;
  const base = holiday ? DAY_FACTOR[0] : DAY_FACTOR[wd];
  const factor = payday ? Math.floor((base * PAYDAY_BOOST_PCT) / 100) : base;
  return Object.freeze({ date, weekday: WEEKDAYS[wd], wd, holiday, payday, factor });
}

// ---- the plan for one day (pure data) -------------------------------------

export function planDay(date, seed = DEFAULT_SEED) {
  const ctx = dayContext(date);
  const blocks = TIME_BLOCKS.map((block) => {
    // Effective demand 0..144: block demand (0..12) x day factor (0..12).
    const eff = block.demand * ctx.factor;
    const taxis = FLEET.map((taxi) => {
      const r = stream(seed, `${date}|${block.id}|${taxi.id}`);
      const route = ROUTE_BY_ID[taxi.routes[r(0, taxi.routes.length - 1)]];
      const trips = Math.max(0, Math.floor(eff / 15) + r(0, 2));
      let pax = 0;
      let mobilePax = 0;
      for (let t = 0; t < trips; t++) {
        const p = Math.min(SEATS, Math.max(1, Math.floor(eff / 30) + r(0, 2)));
        pax += p;
        for (let k = 0; k < p; k++) if (r(0, 99) < MOBILE_SHARE_PCT) mobilePax++;
      }
      const specialChance = Math.min(90, Math.floor(eff / 2) + (block.id === 'B5' ? 25 : 0));
      const specials = [];
      if (r(0, 99) < specialChance) {
        const dest = SPECIAL_DESTINATIONS[r(0, SPECIAL_DESTINATIONS.length - 1)];
        specials.push(Object.freeze({
          to: dest.to, km: dest.km, fare: specialFare(dest.km),
          mobile: r(0, 99) < SPECIAL_MOBILE_SHARE_PCT,
        }));
      }
      // A special is a one-way paid run plus the empty run back.
      const km = trips * route.km
        + specials.reduce((s, x) => s + 2 * x.km, 0)
        + DEADHEAD_KM_PER_BLOCK;
      const sharedFares = pax * SHARED_FARE;
      const specialFares = specials.reduce((s, x) => s + x.fare, 0);
      const mobile = mobilePax * SHARED_FARE
        + specials.filter((x) => x.mobile).reduce((s, x) => s + x.fare, 0);
      return Object.freeze({
        taxi: taxi.id, route: route.id, trips, pax, mobilePax,
        specials: Object.freeze(specials), km,
        sharedFares, specialFares, takings: sharedFares + specialFares,
        cash: sharedFares + specialFares - mobile, mobile,
      });
    });
    return Object.freeze({
      block: block.id, label: block.label, start: block.start, end: block.end,
      demand: eff, taxis: Object.freeze(taxis),
    });
  });
  return Object.freeze({ ...ctx, blocks: Object.freeze(blocks) });
}

// ---- posting a day through the engine --------------------------------------

function lines(pairs) {
  // Drops zero amounts: the engine refuses zero-value lines.
  return pairs.filter(([, side, amt]) => amt > 0)
    .map(([account, side, amt]) => ({ account, [side]: amt }));
}

function balanceOf(ledger, code) {
  const b = ledger.view().balancesAt({ date: '9999-12-31', seq: Number.MAX_SAFE_INTEGER })[code];
  return b ? b.balance : 0;
}

// Posts every entry for `date` and returns { plan, posted }. `startDate` is
// the first simulated day: the start-up entries go there, and supplier
// invoices are only settled if they were raised on or after it. `onPost`,
// if given, sees each entry as soon as the engine accepts it (the perpetual
// runner appends it to the journal file right there).
export function postDay(ledger, date, { seed = DEFAULT_SEED, startDate = date, onPost } = {}) {
  const plan = planDay(date, seed);
  const posted = [];
  const post = (memo, pairs, refs) => {
    const ls = lines(pairs);
    if (ls.length < 2) return null;
    const e = ledger.post({ date, memo, lines: ls, ...(refs ? { refs } : {}) });
    posted.push(e);
    if (onPost) onPost(e);
    return e;
  };

  // Start-up: capital and finance land in the bank, the bank buys the fleet.
  if (date === startDate) {
    post("Owner's capital introduced", [['1010', 'debit', OWNER_CAPITAL], ['3000', 'credit', OWNER_CAPITAL]],
      { event: 'startup' });
    post('Vehicle finance loan drawn', [['1010', 'debit', LOAN_PRINCIPAL], ['2100', 'credit', LOAN_PRINCIPAL]],
      { event: 'startup', loan: 'VF-1' });
    post(`Fleet bought: ${FLEET.map((t) => t.id).join(', ')}`,
      [['1500', 'debit', FLEET_COST], ['1010', 'credit', FLEET_COST]], { event: 'startup' });
  }

  // Monday: weekly insurance for every car, by debit order from the bank.
  if (plan.wd === 1) {
    const amt = INSURANCE_PER_CAR_WEEK * FLEET.length;
    post('Weekly fleet insurance (debit order)', [['5300', 'debit', amt], ['1010', 'credit', amt]],
      { event: 'insurance' });
  }

  // Settle the mechanic's invoice raised SERVICE_PAY_AFTER_DAYS ago.
  const invoiceDay = addDays(date, -SERVICE_PAY_AFTER_DAYS);
  if (invoiceDay >= startDate && weekdayOf(invoiceDay) === 5) {
    post(`Mechanic paid: SVC-${invoiceDay}`, [['2000', 'debit', SERVICE_INVOICE], ['1010', 'credit', SERVICE_INVOICE]],
      { invoice: `SVC-${invoiceDay}` });
  }

  // Fares: one entry per taxi per time block.
  const takingsByTaxi = Object.fromEntries(FLEET.map((t) => [t.id, 0]));
  const kmByTaxi = Object.fromEntries(FLEET.map((t) => [t.id, 0]));
  for (const b of plan.blocks) {
    for (const t of b.taxis) {
      takingsByTaxi[t.taxi] += t.takings;
      kmByTaxi[t.taxi] += t.km;
      post(`${t.taxi} ${b.label} ${b.start}-${b.end}: ${t.trips} trips, ${t.pax} pax, ${t.specials.length} special`,
        [['1000', 'debit', t.cash], ['1010', 'debit', t.mobile],
         ['4000', 'credit', t.sharedFares], ['4100', 'credit', t.specialFares]],
        { taxi: t.taxi, block: b.block, route: t.route });
    }
  }

  // End of day, per taxi: fuel and the driver's commission, from the cash.
  for (const taxi of FLEET) {
    const fuel = kmByTaxi[taxi.id] * FUEL_THEBE_PER_KM;
    post(`${taxi.id} fuel: ${kmByTaxi[taxi.id]} km`, [['5000', 'debit', fuel], ['1000', 'credit', fuel]],
      { taxi: taxi.id, event: 'fuel' });
    const commission = Math.floor((takingsByTaxi[taxi.id] * DRIVER_COMMISSION_PCT) / 100);
    post(`${taxi.id} driver commission ${DRIVER_COMMISSION_PCT}%`,
      [['5100', 'debit', commission], ['1000', 'credit', commission]],
      { taxi: taxi.id, event: 'commission' });
  }
  const levy = RANK_LEVY_PER_CAR_DAY * FLEET.length;
  post('Rank levy, all cars', [['5200', 'debit', levy], ['1000', 'credit', levy]], { event: 'levy' });

  // Friday: one car goes in for a service, billed on credit (paid next Wed).
  if (plan.wd === 5) {
    const weekNo = Math.floor(daysBetween(startDate, date) / 7);
    const car = FLEET[weekNo % FLEET.length].id;
    post(`Mechanic invoice SVC-${date}: ${car} service`,
      [['5400', 'debit', SERVICE_INVOICE], ['2000', 'credit', SERVICE_INVOICE]],
      { invoice: `SVC-${date}`, taxi: car });
  }

  // Sunday close: depreciation (non-cash), then the loan instalment, split so
  // interest is operating and principal is financing in the cash flow.
  if (plan.wd === 0) {
    const accumulated = -balanceOf(ledger, '1510');
    const dep = Math.min(Math.floor(FLEET_COST / DEPRECIATION_WEEKS), FLEET_COST - accumulated);
    post('Weekly depreciation, fleet (straight line, 5 years)',
      [['5600', 'debit', dep], ['1510', 'credit', dep]], { event: 'depreciation' });
    const loan = balanceOf(ledger, '2100');
    const interest = Math.floor((loan * LOAN_RATE_BP) / (10000 * 52));
    post('Loan interest, week', [['5500', 'debit', interest], ['1010', 'credit', interest]],
      { loan: 'VF-1', event: 'interest' });
    const principal = Math.min(LOAN_WEEKLY_PRINCIPAL, loan);
    post('Loan principal repayment', [['2100', 'debit', principal], ['1010', 'credit', principal]],
      { loan: 'VF-1', event: 'principal' });
  }

  return { plan, posted };
}

export function daysBetween(from, to) {
  const ms = (d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
  return Math.round((ms(to) - ms(from)) / 86400000);
}

// Simulates `days` consecutive days from `startDate` into a fresh ledger.
export function simulate({ startDate, days, seed = DEFAULT_SEED }) {
  const ledger = newTaxiLedger();
  const plans = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(startDate, i);
    plans.push(postDay(ledger, date, { seed, startDate }).plan);
  }
  return { ledger, plans };
}
