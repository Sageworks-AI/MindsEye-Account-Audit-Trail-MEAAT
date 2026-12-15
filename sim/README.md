# sim/: simulations built on the engine

A simulation is a client of the engine: it brings its own chart of accounts and its own business rules, and posts everything through `core/` (the `Ledger`, the card builders and their checks) and `store/` (the hash-chained journal file). It never reports a number the engine's cards did not produce. The boundary check enforces this: `sim/` may import `core/` and `store/` only.

## sim/taxi: Gaborone Taxi Co. (placeholder data)

A three-car shared-taxi business in Gaborone, Botswana, simulated in pula (BWP).

| Item | Placeholder value |
| --- | --- |
| Shared-taxi fare | P10.00 per passenger, 4 seats |
| Special hire going rate | P20.00 + P6.00/km, rounded up to the next P5 |
| Locations | Bus Rank, Main Mall, Game City, Riverwalk, UB, Broadhurst, Tlokweng, Mogoditshane, Phakalane, Block 8, airport |
| Time blocks | B1 05:30 morning peak, B2 08:30, B3 12:00, B4 15:00 evening peak, B5 18:30 night |
| Demand | Friday busiest, Sunday quietest, +20% in month-end pay week, fixed public holidays at Sunday level |
| Payments | 25% of shared fares and 50% of specials by mobile money (bank), the rest cash |
| Costs | fuel P15.50/L at 8 L/100 km, driver commission 30%, rank levy P10/car/day, insurance P350/car/week, mechanic P1,200 on credit every Friday (paid the next Wednesday) |
| Funding | owner capital P150,000, vehicle loan P180,000 at 11.5% (P1,500/week principal), fleet P285,000 depreciated over 5 years |

None of these figures are official tariffs or prices.

All money is in integer thebe, and the random numbers are seeded and integer-only, so the same seed always gives the same journal, byte for byte.

### Commands

```bash
npm run taxi:week
```

Writes week 1 (2027-01-04 to 2027-01-10) to `sim/taxi/week-1/`: the time blocks, the journal, and the balance sheet, income statement and cash flow cards with their checks.

```bash
npm run taxi:verify
```

Re-simulates and byte-compares with `sim/taxi/week-1/`. This is a required row on the engine board (`Taxi simulation (BWP)`).

```bash
npm run taxi:run
```

Perpetual mode: simulates one day a second into `sim/taxi/data/journal.jsonl` (git-ignored), prints the engine status every day and the weekly statements every Sunday. Ctrl+C stops it at the end of a day; running it again continues from the next day. If the process is killed mid-day, the next start re-simulates that day and appends only the missing entries.

Options for `node sim/taxi/run.mjs run`: `--days N` (instead of `--forever`), `--tick-ms N` (0 = as fast as possible), `--data DIR`, `--seed S`, `--start YYYY-MM-DD` (a Monday; only used for a new journal).

Options for `week` and `verify`: `--start`, `--weeks N`, `--seed`, `--out DIR`.
