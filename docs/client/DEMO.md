# The demo

**Mma Kago's Tuck Shop** is a small stall near the taxi rank in Maun. The demo opens with
April 2026's first entries already in the books: the owner's P6,000 to start the shop, a fridge and
shelves (P3,200), the stall rent (P900), and a school's snack order on invoice TS-014 (P640, paid on
the 21st). The visitor imports the month's bank statement
([`client/demo/maun-tuck-shop-april-2026.csv`](../../client/demo/maun-tuck-shop-april-2026.csv),
7 lines of takings and one refund). Then they see the papers, trace the school's P640, and export
and verify the books.

## How it runs: in the browser (no server)

The demo is static. The engine's own modules run in the page, unchanged:

- `core/ledger.mjs` posts and hash-chains the entries.
- `core/cards` builds the papers.
- `server/routes/lib/*` parses the CSV, traces amounts and writes the export.
- `client/export/verify.mjs` checks the export.

`client/demo/browserApi.mjs` answers the same `/api/*` routes the user door calls, with the same
JSON and status codes, from a ledger held in memory. Nothing leaves the browser, and reloading starts
over.

The engine uses one Node-only piece: `node:crypto`'s sha256. The demo build swaps in a small
synchronous sha256 (`client/demo/shims/crypto.mjs`) that gives identical output. A test checks
this, and the export the demo writes verifies with the same command-line verifier.

Not in the demo (they need the server): impact cards (`focus=`), saved trails, events, the command
bar and the workspace.

| Command | What it does |
|---|---|
| `npm run client:demo-build` | Builds the landing page (`client/site/`) into `client/dist/` and the demo into `client/dist/demo/` |
| `npm run client:demo-dev` | Runs the demo with live reload on http://127.0.0.1:5175/ |

## Deploying

`.github/workflows/client-deploy.yml` builds the site, attaches it to the run as the artifact
`meaat-client-site`, and deploys it to Cloudflare Pages. It deploys only on main and only when both
repository secrets are set:

- `CLOUDFLARE_API_TOKEN`: a token with *Cloudflare Pages: Edit*.
- `CLOUDFLARE_ACCOUNT_ID`.

The project name comes from the repository variable `CLOUDFLARE_PAGES_PROJECT` (default
`meaat-demo`). The site is then at `https://<project>.pages.dev/`, with the demo at `/demo/`.
Without the secrets, the run shows a "Client deploy skipped" notice and the artifact is the
deliverable. The workflow never runs the engine check.

## The 15-second clip

Record at 1200×760, browser zoom 100%, light theme. Start on the demo's Import page.
`client/site/trace.webm` on the landing page was recorded from this script.

| Time | On screen | Action | Caption |
|---|---|---|---|
| 0–2 s | Import page, the tuck shop's statement already chosen | Click **Preview** | "A month of bank lines from a tuck shop in Maun." |
| 2–4 s | Seven balanced entries, Dr Cash / Cr Sales | Click **Import** | "Every line becomes a balanced entry." |
| 4–7 s | **Papers**: trial balance, balance sheet, income statement, cash flow | Tour step 2 | "The papers build themselves, and check themselves." |
| 7–11 s | **Trace P640.00**: the invoice on the 4th joined to the payment on the 21st, one colour across the lanes, "Reconciliation: balanced" | Tour step 3, hold | "Follow any amount, colour by colour, to where it came from." |
| 11–15 s | **Export**: VERIFIED, then *Change one amount* gives NOT VERIFIED | Click **Make the export**, **Verify it**, then **Change one amount** | "Take your books with you. Change one thebe and it shows." |

End card (1 s, optional): "SageWorks AI · MEAAT. Try it in your browser."
