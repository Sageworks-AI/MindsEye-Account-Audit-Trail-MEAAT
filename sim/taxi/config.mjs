// Placeholder business: a three-car shared-taxi operation in Gaborone,
// Botswana. Every figure below is placeholder data, chosen to look like a
// plausible small operator. None of it is an official tariff, price or rate.
//
// Units follow the engine: money is an integer in thebe (100 thebe = P1,
// currency BWP from core/money.mjs), distance is whole kilometres, and no
// float is used anywhere in the simulation.
//
// The cash flow card classifies each cash entry by the `cf` tag of its
// non-cash accounts, and an entry whose tags disagree lands in
// "Unclassified". So every non-cash account carries a cf tag, and the
// simulator never mixes classes in one entry (for example, a loan instalment
// is posted as two entries: interest, operating; principal, financing).

export const CURRENCY_NOTE = 'BWP (Botswana pula), amounts in thebe: 100 thebe = P1';

export const ACCOUNTS = Object.freeze([
  { code: '1000', name: 'Cash on hand (fares)',       type: 'asset',     cash: true },
  { code: '1010', name: 'Bank & mobile money',        type: 'asset',     cash: true },
  { code: '1500', name: 'Taxi vehicles',              type: 'asset',     cf: 'investing' },
  { code: '1510', name: 'Accumulated depreciation',   type: 'asset',     cf: 'investing' },
  { code: '2000', name: 'Payables (mechanic)',        type: 'liability', cf: 'operating' },
  { code: '2100', name: 'Vehicle finance loan',       type: 'liability', cf: 'financing' },
  { code: '3000', name: "Owner's capital",            type: 'equity',    cf: 'financing' },
  { code: '4000', name: 'Shared-taxi fares',          type: 'revenue',   cf: 'operating' },
  { code: '4100', name: 'Special hire fares',         type: 'revenue',   cf: 'operating' },
  { code: '5000', name: 'Fuel',                       type: 'expense',   cf: 'operating' },
  { code: '5100', name: 'Driver commission',          type: 'expense',   cf: 'operating' },
  { code: '5200', name: 'Rank levy',                  type: 'expense',   cf: 'operating' },
  { code: '5300', name: 'Insurance',                  type: 'expense',   cf: 'operating' },
  { code: '5400', name: 'Repairs & maintenance',      type: 'expense',   cf: 'operating' },
  { code: '5500', name: 'Loan interest',              type: 'expense',   cf: 'operating' },
  { code: '5600', name: 'Depreciation',               type: 'expense',   cf: 'operating' },
]);

// Gaborone places the routes run between (placeholder distances).
export const LOCATIONS = Object.freeze({
  RANK:  'Gaborone Bus Rank',
  MALL:  'Main Mall',
  GAME:  'Game City',
  RIVER: 'Riverwalk',
  UB:    'University of Botswana',
  BROAD: 'Broadhurst',
  TLOK:  'Tlokweng',
  MOGO:  'Mogoditshane',
  PHAK:  'Phakalane',
  BLK8:  'Block 8',
  AIR:   'Sir Seretse Khama Airport',
});

// Shared-taxi routes: flat fare per passenger, one way. `km` is one way.
export const SHARED_FARE = 1000; // P10.00 per passenger
export const SEATS = 4;

export const ROUTES = Object.freeze([
  { id: 'R1', from: 'RANK', to: 'MALL',  km: 4 },
  { id: 'R2', from: 'RANK', to: 'BROAD', km: 7 },
  { id: 'R3', from: 'MALL', to: 'UB',    km: 3 },
  { id: 'R4', from: 'RANK', to: 'GAME',  km: 6 },
  { id: 'R5', from: 'TLOK', to: 'MALL',  km: 9 },
  { id: 'R6', from: 'MOGO', to: 'RANK',  km: 12 },
]);

// Special hire (private trip) going rate: base + per km, rounded UP to the
// next P5, the way drivers quote a round number.
export const SPECIAL_BASE = 2000;     // P20.00
export const SPECIAL_PER_KM = 600;    // P6.00 per km
export const SPECIAL_ROUND_TO = 500;  // nearest P5 upward
export const SPECIAL_DESTINATIONS = Object.freeze([
  { to: 'RIVER', km: 6 },
  { to: 'BLK8',  km: 10 },
  { to: 'PHAK',  km: 14 },
  { to: 'AIR',   km: 15 },
]);

export function specialFare(km) {
  const raw = SPECIAL_BASE + SPECIAL_PER_KM * km;
  return Math.ceil(raw / SPECIAL_ROUND_TO) * SPECIAL_ROUND_TO;
}

// Fleet. Each car works two home routes.
export const FLEET = Object.freeze([
  { id: 'T1', name: 'Toyota Corolla B 123 ABC', routes: ['R1', 'R3'], cost: 9500000 },
  { id: 'T2', name: 'Toyota Corolla B 456 DEF', routes: ['R2', 'R4'], cost: 9500000 },
  { id: 'T3', name: 'Toyota Sienta B 789 GHI',  routes: ['R5', 'R6'], cost: 9500000 },
]);

// Working day in time blocks (Africa/Gaborone, CAT, UTC+2). `demand` is a
// 0..12 index: peaks are the commuter rushes to and from work.
export const TIME_BLOCKS = Object.freeze([
  { id: 'B1', label: 'Morning peak',  start: '05:30', end: '08:30', demand: 10 },
  { id: 'B2', label: 'Mid-morning',   start: '08:30', end: '12:00', demand: 5 },
  { id: 'B3', label: 'Afternoon',     start: '12:00', end: '15:00', demand: 6 },
  { id: 'B4', label: 'Evening peak',  start: '15:00', end: '18:30', demand: 10 },
  { id: 'B5', label: 'Night',         start: '18:30', end: '22:00', demand: 4 },
]);

// Day-of-week demand, out of 10 (0 = Sunday). Friday is busiest, Sunday
// quietest. Month-end (pay week, day >= 25) adds 20%. Fixed-date public
// holidays run at Sunday level (moveable feasts are not modelled).
export const DAY_FACTOR = Object.freeze([4, 10, 9, 9, 10, 12, 8]);
export const PAYDAY_FROM_DAY = 25;
export const PAYDAY_BOOST_PCT = 120;
export const FIXED_HOLIDAYS = Object.freeze([
  '01-01', '01-02', '05-01', '07-01', '09-30', '10-01', '12-25', '12-26',
]);

// Share of fares paid by mobile money / card (lands in the bank account).
export const MOBILE_SHARE_PCT = 25;
export const SPECIAL_MOBILE_SHARE_PCT = 50;

// Running costs.
export const FUEL_THEBE_PER_KM = 124;   // P15.50/L at 8 L/100 km
export const DEADHEAD_KM_PER_BLOCK = 3; // empty running between trips
export const DRIVER_COMMISSION_PCT = 30;
export const RANK_LEVY_PER_CAR_DAY = 1000;        // P10.00
export const INSURANCE_PER_CAR_WEEK = 35000;      // P350.00, paid Mondays
export const SERVICE_INVOICE = 120000;            // P1,200.00, billed Fridays
export const SERVICE_PAY_AFTER_DAYS = 5;          // settled the next Wednesday

// Financing at start-up.
export const OWNER_CAPITAL = 15000000;   // P150,000.00
export const LOAN_PRINCIPAL = 18000000;  // P180,000.00
export const LOAN_RATE_BP = 1150;        // 11.50% a year, in basis points
export const LOAN_WEEKLY_PRINCIPAL = 150000; // P1,500.00 a week
export const DEPRECIATION_WEEKS = 260;   // five years, straight line

export const DEFAULT_START = '2027-01-04'; // a Monday
export const DEFAULT_SEED = 'meaat-taxi-gaborone';
