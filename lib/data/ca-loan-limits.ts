// GENERATED FILE. Do not edit by hand.
// Regenerate with: npm run data:loan-limits
//
// Source: FHFA conforming loan limits, one-unit properties, 2026, 2027.
//   https://www.fhfa.gov/data/conforming-loan-limit
//   2026: https://www.fhfa.gov/document/d/cll/fullcountyloanlimitlist2026_hera-based_final_flat.csv
//   2027: https://www.fhfa.gov/document/d/cll/fullcountyloanlimitlist2027_hera-based_final_flat.csv
// Retrieved: 2026-12-31
//
// One table per year. Which year applies is decided in lib/limit-year.ts from
// the date the page is opened, so the site needs no redeploy on 1 January.
//
// A loan above the county limit is a jumbo: different underwriting, usually a
// larger down payment, and a rate that no longer tracks the conforming market.

export const LOAN_LIMIT_YEARS = [2026, 2027] as const;
export type LoanLimitYear = (typeof LOAN_LIMIT_YEARS)[number];

/** The nationwide baseline, per year. Every CA county is at least this. */
export const CONFORMING_BASELINE_BY_YEAR: Record<LoanLimitYear, number> = {
  2026: 832750,
  2027: 855400,
};

/** The statutory high-cost ceiling (150% of baseline), per year. */
export const CONFORMING_CEILING_BY_YEAR: Record<LoanLimitYear, number> = {
  2026: 1249125,
  2027: 1283100,
};

/**
 * The 2026 baseline, unchanged. The FHA annual MIP size threshold in
 * lib/mortgage.ts still reads this one value; how that threshold is chosen is
 * being reviewed separately and was not touched when the year tables went in.
 */
export const CONFORMING_BASELINE = 832750;

export const CA_COUNTY_LOAN_LIMITS_BY_YEAR = {
  2026: {
    "Alameda": 1249125,
    "Alpine": 832750,
    "Amador": 832750,
    "Butte": 832750,
    "Calaveras": 832750,
    "Colusa": 832750,
    "Contra Costa": 1249125,
    "Del Norte": 832750,
    "El Dorado": 832750,
    "Fresno": 832750,
    "Glenn": 832750,
    "Humboldt": 832750,
    "Imperial": 832750,
    "Inyo": 832750,
    "Kern": 832750,
    "Kings": 832750,
    "Lake": 832750,
    "Lassen": 832750,
    "Los Angeles": 1249125,
    "Madera": 832750,
    "Marin": 1249125,
    "Mariposa": 832750,
    "Mendocino": 832750,
    "Merced": 832750,
    "Modoc": 832750,
    "Mono": 832750,
    "Monterey": 994750,
    "Napa": 1017750,
    "Nevada": 832750,
    "Orange": 1249125,
    "Placer": 832750,
    "Plumas": 832750,
    "Riverside": 832750,
    "Sacramento": 832750,
    "San Benito": 1249125,
    "San Bernardino": 832750,
    "San Diego": 1104000,
    "San Francisco": 1249125,
    "San Joaquin": 832750,
    "San Luis Obispo": 1000500,
    "San Mateo": 1249125,
    "Santa Barbara": 941850,
    "Santa Clara": 1249125,
    "Santa Cruz": 1249125,
    "Shasta": 832750,
    "Sierra": 832750,
    "Siskiyou": 832750,
    "Solano": 832750,
    "Sonoma": 897000,
    "Stanislaus": 832750,
    "Sutter": 832750,
    "Tehama": 832750,
    "Trinity": 832750,
    "Tulare": 832750,
    "Tuolumne": 832750,
    "Ventura": 1035000,
    "Yolo": 832750,
    "Yuba": 832750,
  },
  2027: {
    "Alameda": 1283100,
    "Alpine": 855400,
    "Amador": 855400,
    "Butte": 855400,
    "Calaveras": 855400,
    "Colusa": 855400,
    "Contra Costa": 1283100,
    "Del Norte": 855400,
    "El Dorado": 855400,
    "Fresno": 855400,
    "Glenn": 855400,
    "Humboldt": 855400,
    "Imperial": 855400,
    "Inyo": 855400,
    "Kern": 855400,
    "Kings": 855400,
    "Lake": 855400,
    "Lassen": 855400,
    "Los Angeles": 1283100,
    "Madera": 855400,
    "Marin": 1283100,
    "Mariposa": 855400,
    "Mendocino": 855400,
    "Merced": 855400,
    "Modoc": 855400,
    "Mono": 855400,
    "Monterey": 1006250,
    "Napa": 1017750,
    "Nevada": 855400,
    "Orange": 1283100,
    "Placer": 855400,
    "Plumas": 855400,
    "Riverside": 855400,
    "Sacramento": 855400,
    "San Benito": 1283100,
    "San Bernardino": 855400,
    "San Diego": 1143100,
    "San Francisco": 1283100,
    "San Joaquin": 855400,
    "San Luis Obispo": 1023500,
    "San Mateo": 1283100,
    "Santa Barbara": 1063750,
    "Santa Clara": 1283100,
    "Santa Cruz": 1283100,
    "Shasta": 855400,
    "Sierra": 855400,
    "Siskiyou": 855400,
    "Solano": 855400,
    "Sonoma": 897000,
    "Stanislaus": 855400,
    "Sutter": 855400,
    "Tehama": 855400,
    "Trinity": 855400,
    "Tulare": 855400,
    "Tuolumne": 855400,
    "Ventura": 1043050,
    "Yolo": 855400,
    "Yuba": 855400,
  },
} as const;

export type CaCounty = keyof (typeof CA_COUNTY_LOAN_LIMITS_BY_YEAR)[2026];

export const CA_COUNTIES = Object.keys(CA_COUNTY_LOAN_LIMITS_BY_YEAR[2026]) as CaCounty[];

/** Conforming ceiling for a county in a given year. Above this, you are shopping jumbo. */
export function conformingLimitFor(county: CaCounty, year: LoanLimitYear): number {
  return CA_COUNTY_LOAN_LIMITS_BY_YEAR[year][county];
}
