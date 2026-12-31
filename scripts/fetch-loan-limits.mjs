/**
 * Regenerates lib/data/ca-loan-limits.ts from the FHFA's published county files.
 *
 * The FHFA publishes one authoritative flat file per year listing the conforming
 * loan limit for every county in the country. We pull the California rows out of
 * it rather than hand-copying numbers off a mortgage broker's blog.
 *
 *   npm run data:loan-limits              # every year in ANNOUNCED
 *   node scripts/fetch-loan-limits.mjs 2026 2027   # an explicit list of years
 *
 * The output holds one table per year, because the page switches year by the
 * visitor's date (lib/limit-year.ts) and a deploy must not be needed at midnight.
 *
 * Each year needs an entry in ANNOUNCED, copied from that year's FHFA news
 * release. The parse is reconciled against it before anything is written.
 *
 * FHFA moves this file between years. Take the link from the landing page, then
 * update SOURCE_URL below if the path pattern changed again.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The national figures from each year's FHFA news release (one-unit,
 * contiguous states). The ceiling is 150% of the baseline by statute.
 *   2026: https://www.fhfa.gov/news/news-release/fhfa-announces-conforming-loan-limit-values-for-2026
 *   2027: https://www.fhfa.gov/news/news-release/fhfa-announces-conforming-loan-limit-for-2027
 */
const ANNOUNCED = {
  2026: { baseline: 832750, ceiling: 1249125 },
  2027: { baseline: 855400, ceiling: 1283100 },
};

/**
 * The year the engine's FHA annual MIP size threshold still reads. That
 * threshold is chosen elsewhere and is under review; this export keeps its
 * value exactly as it was.
 */
const LEGACY_BASELINE_YEAR = 2026;

const sourceUrl = (year) =>
  `https://www.fhfa.gov/document/d/cll/fullcountyloanlimitlist${year}_hera-based_final_flat.csv`;
const LANDING_PAGE = "https://www.fhfa.gov/data/conforming-loan-limit";

const years = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : Object.keys(ANNOUNCED).map(Number);
for (const y of years) {
  if (!ANNOUNCED[y]) throw new Error(`No ANNOUNCED entry for ${y}. Add the baseline and ceiling from FHFA's news release first.`);
}
if (!years.includes(LEGACY_BASELINE_YEAR)) throw new Error(`Years must include ${LEGACY_BASELINE_YEAR}.`);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "lib", "data", "ca-loan-limits.ts");

const QUOTE = '"';

/** Minimal RFC 4180 parser. The FHFA file has quoted headers containing newlines. */
function parseCsv(s) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === QUOTE) {
        if (s[i + 1] === QUOTE) {
          field += QUOTE;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === QUOTE) {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "SAN LUIS OBISPO" -> "San Luis Obispo" */
function titleCase(s) {
  return s
    .toLowerCase()
    .replace(/\b[a-z]/g, (m) => m.toUpperCase())
    .replace(/\bDe\b/g, "de");
}

async function loadYear(year) {
  const url = sourceUrl(year);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`FHFA returned ${res.status} for ${url}. Check the URL on ${LANDING_PAGE}. They move this file.`);
  }
  const rows = parseCsv(await res.text());
  const header = rows[0].map((h) => h.replace(/\s+/g, " ").trim());
  const idx = (name) => {
    const i = header.indexOf(name);
    if (i === -1) throw new Error(`Column "${name}" not found. Header is: ${header.join(" | ")}`);
    return i;
  };

  const iState = idx("State");
  const iCounty = idx("County Name");
  const iOne = idx("One-Unit Limit");

  const counties = rows
    .slice(1)
    .filter((r) => r[iState] === "CA")
    .map((r) => ({
      name: titleCase(r[iCounty].replace(/\s+County$/i, "").trim()),
      oneUnit: Number(String(r[iOne]).replace(/[$,]/g, "")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (counties.length !== 58) {
    throw new Error(`${year}: expected 58 California counties, got ${counties.length}. Refusing to write a bad data file.`);
  }

  const baseline = Math.min(...counties.map((c) => c.oneUnit));
  const ceiling = Math.max(...counties.map((c) => c.oneUnit));
  const want = ANNOUNCED[year];
  const problems = [];
  if (want.ceiling !== want.baseline * 1.5) problems.push(`ANNOUNCED ${year} ceiling is not 150% of its baseline`);
  if (baseline !== want.baseline) problems.push(`lowest CA county is ${baseline}, FHFA announced a baseline of ${want.baseline}`);
  if (ceiling !== want.ceiling) problems.push(`highest CA county is ${ceiling}, FHFA announced a ceiling of ${want.ceiling}`);
  for (const c of counties) {
    if (!Number.isInteger(c.oneUnit) || c.oneUnit < want.baseline || c.oneUnit > want.ceiling) {
      problems.push(`${c.name}: ${c.oneUnit} is outside the ${want.baseline} to ${want.ceiling} band`);
    }
  }
  if (problems.length) {
    throw new Error(`${year}: the parse did not reconcile, refusing to write.\n  - ${problems.join("\n  - ")}`);
  }
  return { year, url, counties, baseline, ceiling };
}

const loaded = [];
for (const y of years) loaded.push(await loadYear(y));
loaded.sort((a, b) => a.year - b.year);

// Every year must list the same 58 names, or CaCounty would differ by year.
const names0 = loaded[0].counties.map((c) => c.name).join("|");
for (const l of loaded) {
  if (l.counties.map((c) => c.name).join("|") !== names0) throw new Error(`${l.year}: county names differ from ${loaded[0].year}`);
}

const legacy = loaded.find((l) => l.year === LEGACY_BASELINE_YEAR);
const yearList = loaded.map((l) => l.year).join(", ");
const retrieved = new Date().toISOString().slice(0, 10);

const body = `// GENERATED FILE. Do not edit by hand.
// Regenerate with: npm run data:loan-limits
//
// Source: FHFA conforming loan limits, one-unit properties, ${yearList}.
//   ${LANDING_PAGE}
${loaded.map((l) => `//   ${l.year}: ${l.url}`).join("\n")}
// Retrieved: ${retrieved}
//
// One table per year. Which year applies is decided in lib/limit-year.ts from
// the date the page is opened, so the site needs no redeploy on 1 January.
//
// A loan above the county limit is a jumbo: different underwriting, usually a
// larger down payment, and a rate that no longer tracks the conforming market.

export const LOAN_LIMIT_YEARS = [${yearList}] as const;
export type LoanLimitYear = (typeof LOAN_LIMIT_YEARS)[number];

/** The nationwide baseline, per year. Every CA county is at least this. */
export const CONFORMING_BASELINE_BY_YEAR: Record<LoanLimitYear, number> = {
${loaded.map((l) => `  ${l.year}: ${l.baseline},`).join("\n")}
};

/** The statutory high-cost ceiling (150% of baseline), per year. */
export const CONFORMING_CEILING_BY_YEAR: Record<LoanLimitYear, number> = {
${loaded.map((l) => `  ${l.year}: ${l.ceiling},`).join("\n")}
};

/**
 * The ${LEGACY_BASELINE_YEAR} baseline, unchanged. The FHA annual MIP size threshold in
 * lib/mortgage.ts still reads this one value; how that threshold is chosen is
 * being reviewed separately and was not touched when the year tables went in.
 */
export const CONFORMING_BASELINE = ${legacy.baseline};

export const CA_COUNTY_LOAN_LIMITS_BY_YEAR = {
${loaded
  .map(
    (l) => `  ${l.year}: {
${l.counties.map((c) => `    ${JSON.stringify(c.name)}: ${c.oneUnit},`).join("\n")}
  },`
  )
  .join("\n")}
} as const;

export type CaCounty = keyof (typeof CA_COUNTY_LOAN_LIMITS_BY_YEAR)[${loaded[0].year}];

export const CA_COUNTIES = Object.keys(CA_COUNTY_LOAN_LIMITS_BY_YEAR[${loaded[0].year}]) as CaCounty[];

/** Conforming ceiling for a county in a given year. Above this, you are shopping jumbo. */
export function conformingLimitFor(county: CaCounty, year: LoanLimitYear): number {
  return CA_COUNTY_LOAN_LIMITS_BY_YEAR[year][county];
}
`;

await fs.writeFile(OUT, body, "utf8");
console.log(`Wrote ${loaded.length} years x 58 CA counties to ${path.relative(root, OUT)}`);
for (const l of loaded) console.log(`  ${l.year}: baseline ${l.baseline.toLocaleString("en-US")} / ceiling ${l.ceiling.toLocaleString("en-US")}`);
