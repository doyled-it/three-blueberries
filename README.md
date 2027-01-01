# Three Blueberries

What a California house actually costs, itemised and sourced. No lead capture, no
email gate, no lender trying to sell you anything.

Named for the meme where boomers bought a house with a firm handshake and three
blueberries.

Live at **[blueberries.doyled-it.com](https://blueberries.doyled-it.com)**.

## The idea

A mortgage calculator run as a lead form wants to sell you a loan. This one has
no form to fill in. It counts Mello-Roos, shows what the California FAIR Plan
charges, warns about the supplemental tax bill (which it does not model), says
when FHA mortgage insurance lasts the whole loan, and separates what a lender
counts from what actually leaves your bank account.

So the engine returns **two totals**, and the gap between them is the product:

- **Lender total.** Principal, interest, tax, insurance, mortgage insurance, HOA,
  Mello-Roos. What underwriting counts.
- **True total.** All of that plus the maintenance reserve. What actually leaves
  your account.

Every line carries a plain-English sentence explaining how the number was reached
and a citation to the agency that sets it. Anything estimated says so, in the UI,
not in a comment.

Beyond the payment it answers the questions a payment figure does not: can you
actually buy it, should you, what happens if you wait for a crash, why everyone
else seems to manage, and why it is this hard. It also ships a housing forecaster
that does not work, displayed underneath its own track record, on purpose.

Everything follows the county you pick, including up to fifty years of that county's own
price history. The sharpest thing it found: **the better a California county pays,
the less affordable its housing** (r = +0.74, 2025 income data). The counties that
pay the most are also the ones where a home costs the most multiples of income.
This is a one-year comparison of 58 counties, not proof of cause.

## Running it

```
npm install
npm test          # the whole suite, node:test, no framework
npm run dev       # eleventy on :8080 (no /api, the rate fetch falls back)
npm run typecheck
npm run build
node scripts/demo.ts   # worked scenarios in the terminal, the fastest sanity check
```

Node 24 (see `.nvmrc`) runs the TypeScript tests directly via type stripping. There is no test
build step and no test framework dependency.

The offline model training is Python, managed with [uv](https://docs.astral.sh/uv/):

```
uv run pytest -q   # the leakage suite
npm run train
```

## Deploying

A Cloudflare Worker with static assets, built by Workers Builds on every push to
`main`.

First-time setup, once:

```
npx wrangler login
npx wrangler kv namespace create CACHE     # paste the id into wrangler.toml
npx wrangler secret put FRED_API_KEY       # free: https://fredaccount.stlouisfed.org/apikeys
```

Without `FRED_API_KEY` the site still works; the rate field falls back to its last
known value and says so out loud rather than presenting a stale number as current.

Secrets never go in `wrangler.toml`.

## Data

Every constant traces to an entry in `lib/data/sources.ts` with a real `asOf`
date and an honest `kind`. Several data files are generated rather than typed:

```
npm run data:loan-limits   # FHFA conforming limits, 2026 and 2027, each November adds a year
npm run data:insurance     # California FAIR Plan by county, quarterly
npm run data:history       # FHFA by county + Zillow anchors + Census income
npm run data:fha-limits    # HUD's FHA county limits, 2026 and 2027, each December adds a year
npm run data:fonts         # the two typefaces, so nothing loads from Google
npm run data:signals       # FRED: income, supply, delinquency, unemployment, CPI, fallback mortgage rate
npm run data:panel         # 20 metros, for the forecaster
```

Each generator refuses to write its file if the parse does not reconcile against
the source. A silent partial parse is worse than a failed run.

Loan limits are kept for two years. The page picks the year from the visitor's own
date (`lib/limit-year.ts`): 2026 limits through 31 December 2026, 2027 limits from
1 January 2027, with no redeploy. After 2027 it keeps the 2027 limits and says newer
limits may exist.

### Refreshing the data

Run these in order. Each one reads its primary source, and a run that cannot
reconcile stops without writing.

1. Edit the dated constants the sources need: `SAIPE_YEAR` in `scripts/fetch_history.py`
   (Census publishes each December), and `AS_OF` and the two report URLs in
   `scripts/fetch_fair_plan.py` (cfpnet.com, quarterly; the links are on its
   Key Statistics and Data page).
2. `npm run data:history && npm run data:signals && npm run data:insurance && npm run data:panel`
3. `npm run train && npm run train:test`. The forecaster is rerun unchanged and scored
   on the new quarters. If its results get worse, the page says so.
4. `npm run build && npm test && npm run typecheck`. `tests/data-vintage.test.ts` pins the
   period each series reaches, so it fails until you move the pins. Treat each failure
   as a prompt to reread the sentence that depends on it.
5. Check by hand what no script reads: the dated sources in `lib/instruments.ts`,
   the AB 1482 caps (`lib/data/ca-rent-cap.ts`), and `asOf` in `lib/data/sources.ts`.

Four of the forecaster's metros (Tampa, Washington, Atlanta, Cleveland) stop at 2024Q4:
FHFA redrew those areas under new codes (45294, 47764, 12054, 17410). The panel has not
adopted them, because a new boundary is a different series from the one the model was
validated on. Change that as its own piece of work, not as part of a refresh.

The year-dependent limits and tax tables have their own generators
(`data:loan-limits`, `data:fha-limits`).

See `CLAUDE.md` for the full design notes, the hard-won decisions, and the bugs
that must never come back.

## Licence

**GNU Affero General Public License v3.0 with the Commons Clause.** See [`LICENSE`](LICENSE).

This is source-available, not open source. You may read, run, change and share the code. The
Commons Clause takes away the right to sell it, which includes charging for hosting or support
for a product or service whose value comes mostly from this software.

Plain GPL would not have been enough. Almost nobody distributes a web app; they
run it on a server and hand you HTML, and plain GPL says nothing about that. AGPL
does: **if you run a modified version of this where other people can reach it,
you have to publish your changes under the same licence.**

So: fork it, learn from it, run it, sell nothing on it. But a version of this
with a lead-capture form bolted on has to ship its source too, and then everyone
can see the form.

### The data is not mine to license

The licence covers the code in this repository. It does not and cannot cover the
data files, which come from other people and carry their own terms:

| Data | Source | Terms |
| --- | --- | --- |
| Conforming loan limits (2026, 2027) | FHFA | US government work, public domain |
| Mortgage rates | Freddie Mac PMMS via FRED | free to use with attribution |
| FAIR Plan by county | California FAIR Plan | published public statistics |
| Housing units | California Dept of Finance | US state government work |
| House price history | FHFA (metro + county) | US government work, public domain |
| Price anchors | Zillow ZHVI | free, non-commercial, attribution |
| County incomes | Census SAIPE | US government work, public domain |
| FHA county limits (2026, 2027) | HUD CHUMS | US government work, public domain |
| Fraunces, IBM Plex Mono | Undercase Type, IBM | SIL Open Font License 1.1 |
| Forecaster panel | FHFA all-transactions HPI via FRED | US government work, public domain |

`data/panel.json` is the offline training input for the forecaster and is never
displayed. It holds FHFA's quarterly all-transactions house price index for 20
metros, joined to national controls. FHFA's index is a US government work, so the
whole panel can live in a public repo with no one's permission, the same as
everything the reader actually sees. An earlier version trained on S&P Case-Shiller,
which S&P prohibits redistributing; that dependency is gone.
