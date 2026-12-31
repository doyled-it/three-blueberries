/**
 * Income tax schedules, and what owning does to the bill.
 *
 * Relief from owning is the tax you would pay taking the standard deduction,
 * less the tax you pay itemising with the house. That is not the interest
 * multiplied by one rate: a large deduction can drop you through a bracket,
 * and California and the IRS disagree about what is deductible.
 *
 * Federal figures follow the same 1 January switch as the loan limits
 * (lib/limit-year.ts). California is the newest FTB schedule we could open, and
 * is labelled with its year wherever it is shown.
 *
 * Two limits take back deductions at high incomes: IRC 68 federally (2/37 of the
 * lesser of the deductions or the income above the 37% bracket) and R&TC 17077 in
 * California (the lesser of 80% of the deductions or 6% of AGI over a threshold).
 */

import { STANDARD_DEDUCTION, saltCap, type TaxYear } from "./federal-tax.ts";

export type FilingStatus = "single" | "marriedFilingJointly";

/** One earner files single; two file jointly. Everything else is out of scope. */
export function filingStatusFor(incomes: readonly number[]): FilingStatus {
  return incomes.filter((i) => i > 0).length >= 2 ? "marriedFilingJointly" : "single";
}

interface Bracket {
  /** Taxable income at which this rate starts. */
  from: number;
  rate: number;
}

function taxOn(taxable: number, brackets: readonly Bracket[]): number {
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const { from, rate } = brackets[i]!;
    const to = brackets[i + 1]?.from ?? Infinity;
    if (taxable > from) tax += (Math.min(taxable, to) - from) * rate;
  }
  return tax;
}

const FEDERAL_RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
function federal(starts: number[]): Bracket[] {
  return starts.map((from, i) => ({ from, rate: FEDERAL_RATES[i]! }));
}

/**
 * Federal brackets. 2026: IRS Rev. Proc. 2025-32, section 4.01, tables 1 and 3.
 * 2027: IRS Rev. Proc. 2026-35, section 3.01, tables 1 and 3.
 */
export const FEDERAL_BRACKETS: Record<TaxYear, Record<FilingStatus, Bracket[]>> = {
  2026: {
    single: federal([0, 12_400, 50_400, 105_700, 201_775, 256_225, 640_600]),
    marriedFilingJointly: federal([0, 24_800, 100_800, 211_400, 403_550, 512_450, 768_700]),
  },
  2027: {
    single: federal([0, 12_800, 52_025, 109_125, 208_325, 264_550, 661_375]),
    marriedFilingJointly: federal([0, 25_600, 104_050, 218_250, 416_650, 529_100, 793_650]),
  },
};

/** The California schedule year the brackets and standard deduction below come from. */
export const CALIFORNIA_SCHEDULE_YEAR = 2026;

const CA_RATES = [0.01, 0.02, 0.04, 0.06, 0.08, 0.093, 0.103, 0.113, 0.123];
function california(starts: number[]): Bracket[] {
  return starts.map((from, i) => ({ from, rate: CA_RATES[i]! }));
}

/**
 * California brackets, 2026 FTB Tax Rate Schedules X and Y. The 1% Behavioral
 * Health Services Tax on taxable income over $1,000,000 is added in californiaTax.
 */
export const CALIFORNIA_BRACKETS: Record<FilingStatus, Bracket[]> = {
  single: california([0, 11_456, 27_157, 42_861, 59_498, 75_197, 384_109, 460_927, 768_213]),
  marriedFilingJointly: california([0, 22_912, 54_314, 85_722, 118_996, 150_394, 768_218, 921_854, 1_536_426]),
};

/** California standard deduction for 2026, FTB Tax News, October 2026: $5,900 single, $11,800 joint. */
export const CALIFORNIA_STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 5_900,
  marriedFilingJointly: 11_800,
};

/**
 * AGI above which California cuts itemised deductions (R&TC 17077). FTB had not
 * printed the 2026 figures when we looked, so these are the 2025 ones from the
 * 2025 Schedule CA (540) instructions, line 29. They are not indexed here.
 */
export const CALIFORNIA_ITEMISED_LIMIT_YEAR = 2025;
export const CALIFORNIA_ITEMISED_LIMIT_AGI: Record<FilingStatus, number> = {
  single: 252_203,
  marriedFilingJointly: 504_411,
};

/** Behavioral Health Services Tax: 1% of California taxable income over $1,000,000. */
const CALIFORNIA_SURCHARGE_FROM = 1_000_000;
const CALIFORNIA_SURCHARGE_RATE = 0.01;

/** California itemised deductions after R&TC 17077: less the lesser of 80% of them or 6% of AGI over the threshold. */
export function californiaItemisedAfterLimit(itemised: number, agi: number, status: FilingStatus): number {
  const excess = agi - CALIFORNIA_ITEMISED_LIMIT_AGI[status];
  if (excess <= 0 || itemised <= 0) return itemised;
  return itemised - Math.min(0.8 * itemised, 0.06 * excess);
}

/**
 * Federal itemised deductions after IRC 68 as amended by Public Law 119-21 sec.
 * 70111: less 2/37 of the lesser of the deductions or the taxable income, before
 * the limit and with the deductions added back (that is AGI), above where the 37%
 * bracket begins.
 */
export function federalItemisedAfterLimit(itemised: number, agi: number, status: FilingStatus, year: TaxYear): number {
  if (itemised <= 0) return itemised;
  const top = FEDERAL_BRACKETS[year][status][6]!.from;
  const over = Math.max(agi - top, 0);
  return itemised - (2 / 37) * Math.min(itemised, over);
}

/** FTB Publication 1001: California keeps the $1,000,000 acquisition debt limit; federal is $750,000. */
export const FEDERAL_DEBT_LIMIT = 750_000;
export const CALIFORNIA_DEBT_LIMIT = 1_000_000;

export function federalTax(taxable: number, status: FilingStatus, year: TaxYear): number {
  return taxOn(Math.max(taxable, 0), FEDERAL_BRACKETS[year][status]);
}

export function californiaTax(taxable: number, status: FilingStatus): number {
  const t = Math.max(taxable, 0);
  return taxOn(t, CALIFORNIA_BRACKETS[status]) + Math.max(t - CALIFORNIA_SURCHARGE_FROM, 0) * CALIFORNIA_SURCHARGE_RATE;
}

export interface OwnerTaxInput {
  /** Wages, taken as adjusted gross income. */
  grossIncome: number;
  status: FilingStatus;
  year: TaxYear;
  loanAmount: number;
  /** All the interest paid in the year, before the debt limits. */
  mortgageInterest: number;
  /** Property tax paid in the year. */
  propertyTax: number;
}

export interface OwnerTaxRelief {
  federal: number;
  california: number;
  total: number;
  federalInterestDeducted: number;
  californiaInterestDeducted: number;
  federalSaltDeducted: number;
  /** California itemised deductions once the 6% limit has taken its part. */
  californiaItemisedAfterLimit: number;
  /** State income tax paid, once California's own relief is taken. */
  californiaTaxPaid: number;
}

/**
 * Tax saved by owning: the standard-deduction bill minus the itemised bill, for
 * California first (federal itemising needs the state tax it leaves behind)
 * and then federal.
 */
export function ownerTaxRelief(i: OwnerTaxInput): OwnerTaxRelief {
  const { grossIncome, status, year, loanAmount, mortgageInterest, propertyTax } = i;
  const share = (limit: number) => (loanAmount > 0 ? Math.min(loanAmount, limit) / loanAmount : 0);

  // California: interest and property tax. State income tax is not deductible.
  const caInterest = mortgageInterest * share(CALIFORNIA_DEBT_LIMIT);
  const caStd = CALIFORNIA_STANDARD_DEDUCTION[status];
  const caWithout = californiaTax(grossIncome - caStd, status);
  const caItemised = californiaItemisedAfterLimit(caInterest + propertyTax, grossIncome, status);
  const caWith = californiaTax(grossIncome - Math.max(caStd, caItemised), status);

  // Federal: interest, plus state income and property tax up to the SALT cap.
  const fedInterest = mortgageInterest * share(FEDERAL_DEBT_LIMIT);
  const fedStd = STANDARD_DEDUCTION[year][status];
  const cap = saltCap(grossIncome, year);
  const salt = Math.min(caWith + propertyTax, cap);
  // A renter at a high income itemises too, on state income tax alone, so the
  // house is only credited for what it adds to that.
  const limited = (d: number) => federalItemisedAfterLimit(d, grossIncome, status, year);
  const fedWithout = federalTax(grossIncome - Math.max(fedStd, limited(Math.min(caWithout, cap))), status, year);
  const fedWith = federalTax(grossIncome - Math.max(fedStd, limited(fedInterest + salt)), status, year);

  const federalRelief = fedWithout - fedWith;
  const californiaRelief = caWithout - caWith;
  return {
    federal: federalRelief,
    california: californiaRelief,
    total: federalRelief + californiaRelief,
    federalInterestDeducted: fedInterest,
    californiaInterestDeducted: caInterest,
    federalSaltDeducted: salt,
    californiaItemisedAfterLimit: caItemised,
    californiaTaxPaid: caWith,
  };
}
