/**
 * Regenerates lib/data/signals.ts from FRED.
 *
 *   npm run data:signals
 *
 * The economic series behind the "is a crash coming" panel. All from FRED's
 * public CSV endpoint, no API key.
 *
 *   MEHOINUSCAA646N  California median household income, NOMINAL, annual
 *   MSACSR           Months' supply of NEW houses, national, monthly
 *   DRSFRMACBS       Delinquency rate, single-family residential mortgages, quarterly
 *   CAUR                   California unemployment rate, monthly
 *
 * Caveats that must travel with this data (see lib/signals.ts):
 *   - MSACSR covers NEW construction only. Existing-home supply is a different,
 *     much shorter series and currently reads far lower. Do not present MSACSR as
 *     "the housing market's inventory."
 *   - Income is statewide California, not San Diego specifically, and annual.
 *   - Delinquency and supply are national; unemployment is statewide California.
 *     It used to be the San Diego MSA series, which was shown to every county as
 *     if it were theirs and fed into their correlations. Statewide is the widest
 *     claim that is true everywhere in the state.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fredSeries } from "./fred.mjs";
import { localDate } from "./local-date.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "lib", "data", "signals.ts");
const RATE_OUT = path.join(root, "lib", "data", "rate-fallback.ts");

const SERIES = {
  income: "MEHOINUSCAA646N",
  newHomeSupply: "MSACSR",
  delinquency: "DRSFRMACBS",
  caUnemployment: "CAUR",
  cpi: "CPIAUCSL",
};

const fetchSeries = async (id) => (await fredSeries(id)).map(([date, v]) => [date.slice(0, 7), v]);

const [income, supply, delinquency, unemployment, cpi] = await Promise.all(
  [SERIES.income, SERIES.newHomeSupply, SERIES.delinquency, SERIES.caUnemployment, SERIES.cpi].map(fetchSeries)
);

// Trim to the era the price index covers.
const since = (rows, from) => rows.filter(([m]) => m >= from);

const fmt = (rows) => rows.map(([m, v]) => `  [${JSON.stringify(m)}, ${v}],`).join("\n");

const body = `// GENERATED FILE. Do not edit by hand.
// Regenerate with: npm run data:signals
//
// Sources (all FRED, public CSV endpoint, no API key):
//   ${SERIES.income}  California median household income, nominal, annual
//     https://fred.stlouisfed.org/series/${SERIES.income}
//   ${SERIES.newHomeSupply}           Monthly supply of NEW houses, national
//     https://fred.stlouisfed.org/series/${SERIES.newHomeSupply}
//   ${SERIES.delinquency}       Delinquency rate on single-family residential mortgages, national
//     https://fred.stlouisfed.org/series/${SERIES.delinquency}
//   ${SERIES.caUnemployment}  California unemployment rate
//
// Retrieved: ${localDate()}
//
// READ THE CAVEATS IN lib/signals.ts BEFORE PUTTING ANY OF THIS ON SCREEN.
// In particular MSACSR is NEW CONSTRUCTION ONLY and reads far higher than the
// resale market it is routinely confused with.

export type SignalRow = readonly [string, number];

/** California median household income, nominal dollars, annual. */
export const CA_MEDIAN_INCOME: readonly SignalRow[] = [
${fmt(income)}
];

/** Months' supply of NEW houses, national, monthly. Not the resale market. */
export const NEW_HOME_SUPPLY: readonly SignalRow[] = [
${fmt(since(supply, "1987-01"))}
];

/** Delinquency rate on single-family residential mortgages, national, quarterly, percent. */
export const MORTGAGE_DELINQUENCY: readonly SignalRow[] = [
${fmt(delinquency)}
];

/** California unemployment rate, monthly, percent. */
export const CA_UNEMPLOYMENT: readonly SignalRow[] = [
${fmt(unemployment)}
];

/** Consumer price index, all urban consumers, monthly. Used to state old dollars in today's money. */
export const CPI: readonly SignalRow[] = [
${fmt(since(cpi, "1987-01"))}
];

export const CPI_LATEST = ${cpi[cpi.length - 1][1]};

export const SIGNALS_INCOME_LAST_YEAR = ${JSON.stringify(income[income.length - 1][0].slice(0, 4))};
`;

await fs.writeFile(OUT, body, "utf8");

// The rate shown when the live rate cannot be fetched: the form's starting value
// and the worker's last resort. One dated value, written here so a refresh moves it.
const [thirty, fifteen] = await Promise.all(["MORTGAGE30US", "MORTGAGE15US"].map(fredSeries));
const latest30 = thirty.at(-1);
const latest15 = fifteen.at(-1);
if (latest30[0] !== latest15[0]) throw new Error(`30-year is ${latest30[0]}, 15-year is ${latest15[0]}`);
const decimal = (pct) => Number((pct / 100).toFixed(4));
await fs.writeFile(
  RATE_OUT,
  `// GENERATED FILE. Do not edit by hand.
// Regenerate with: npm run data:signals
//
// Freddie Mac PMMS via FRED (MORTGAGE30US, MORTGAGE15US).

export const RATE_FALLBACK = {
  thirtyYear: ${decimal(latest30[1])},
  fifteenYear: ${decimal(latest15[1])},
  asOf: ${JSON.stringify(latest30[0])},
} as const;
`,
  "utf8"
);
console.log(`Wrote rate-fallback.ts: ${latest30[1]}% and ${latest15[1]}% on ${latest30[0]}`);
console.log(`Wrote signals.ts:`);
console.log(`  income ${income.length} rows (to ${income[income.length - 1][0]})`);
console.log(
  `  supply ${since(supply, "1987-01").length} rows (to ${supply[supply.length - 1][0]} = ${supply[supply.length - 1][1]})`
);
console.log(
  `  delinquency ${delinquency.length} rows (to ${delinquency[delinquency.length - 1][0]} = ${delinquency[delinquency.length - 1][1]}%)`
);
console.log(
  `  CA unemployment ${unemployment.length} rows (to ${unemployment[unemployment.length - 1][0]} = ${unemployment[unemployment.length - 1][1]}%)`
);
