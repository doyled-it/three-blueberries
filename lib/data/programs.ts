/**
 * Loan program rules: what each program charges you for insurance, what it
 * charges you up front, and how much debt it will let you carry.
 *
 * Every table here cites its source. Where a table is an industry estimate
 * rather than a published schedule (PMI), it is labeled as such loudly.
 */

import type { LoanType } from "../types.ts";
import type { SourceId } from "./sources.ts";

// ---------------------------------------------------------------------------
// VA funding fee, purchase loans
// Source: va-funding-fee (statutory)
// ---------------------------------------------------------------------------

/**
 * The one-time fee that funds the VA loan program. Note the cliff: at zero down,
 * subsequent use costs 3.30% against first use's 2.15%, half as much again. Put
 * 5% down and both collapse to 1.50%, so for a repeat borrower that deposit
 * more than halves the fee.
 *
 * ("More than doubles" was the old wording. It is 1.53x, not 2x. The comparison
 * that really doubles is subsequent-use zero-down against subsequent-use at 5%
 * down, which is a statement about the deposit, not about repeat use.)
 *
 * A compensable service-connected disability rating waives this entirely,
 * which is frequently worth five figures.
 */
export const VA_FUNDING_FEE = {
  firstUse: [
    { minDownPercent: 0.1, rate: 0.0125 },
    { minDownPercent: 0.05, rate: 0.015 },
    { minDownPercent: 0, rate: 0.0215 },
  ],
  subsequentUse: [
    { minDownPercent: 0.1, rate: 0.0125 },
    { minDownPercent: 0.05, rate: 0.015 },
    { minDownPercent: 0, rate: 0.033 },
  ],
} as const;

export function vaFundingFeeRate(downPercent: number, firstUse: boolean, disabilityExempt: boolean): number {
  if (disabilityExempt) return 0;
  const table = firstUse ? VA_FUNDING_FEE.firstUse : VA_FUNDING_FEE.subsequentUse;
  for (const tier of table) {
    if (downPercent >= tier.minDownPercent) return tier.rate;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// FHA mortgage insurance premium
// Source: hud-ml-2023-05 (published)
// ---------------------------------------------------------------------------

/** Charged once at closing, on the base loan amount. Usually financed. */
export const FHA_UPFRONT_MIP_RATE = 0.0175;

/**
 * Above this base loan the higher annual MIP rates apply. HUD Handbook 4000.1
 * Appendix 1.0 prints $726,200, and the handbook as revised on 12 August 2026
 * still does. Mortgagee Letter 2023-05 describes the threshold in its summary as
 * the national conforming loan limit, which is now higher; this follows the
 * printed table.
 */
export const FHA_MIP_LOAN_THRESHOLD = 726_200;

/**
 * Annual MIP, charged monthly. The rate depends on term, LTV, and whether the
 * base loan is above FHA_MIP_LOAN_THRESHOLD.
 *
 * The duration rule is separate from the rate and is the part that hurts:
 * put less than 10% down and you pay MIP for the entire life of the loan.
 * There is no equity threshold that removes it. The only exit is refinancing
 * out of FHA entirely.
 */
export function fhaAnnualMipRate(args: {
  baseLoanAmount: number;
  ltv: number;
  termYears: number;
}): number {
  const { baseLoanAmount, ltv, termYears } = args;
  const large = baseLoanAmount > FHA_MIP_LOAN_THRESHOLD;

  if (termYears > 15) {
    if (!large) return ltv > 0.95 ? 0.0055 : 0.005;
    return ltv > 0.95 ? 0.0075 : 0.007;
  }
  // 15-year and shorter
  if (!large) return ltv > 0.9 ? 0.004 : 0.0015;
  if (ltv > 0.9) return 0.0065;
  if (ltv > 0.78) return 0.004;
  return 0.0015;
}

/**
 * How long FHA MIP lasts, in months. `null` means the life of the loan.
 * Turns entirely on the down payment: 10% or more buys you an exit at 11 years.
 */
export function fhaMipDurationMonths(ltv: number): number | null {
  return ltv > 0.9 ? null : 11 * 12;
}

// ---------------------------------------------------------------------------
// FHA loan limits
// Source: hud-chums-fha-limits (published)
// ---------------------------------------------------------------------------
//
// The real per-county table lives in `ca-fha-limits.ts`, generated from HUD's
// own master file. It is re-exported here so callers have one place to look for
// program rules.
//
// FHA has its OWN county limits, and they are not the FHFA conforming limits
// this project already ships. The engine used to check FHA loans against the
// conforming table and, when they exceeded it, call them "a jumbo". An FHA loan
// is never a jumbo: over the FHA limit it is simply not an FHA loan.
//
// The two tables diverge badly below the ceiling because they have different
// floors. In 2026 Stanislaus had a conforming limit of $832,750 and an FHA limit
// of $545,100, so the old behaviour overstated what FHA would insure by $287,650.
// Both tables carry one set of figures per year; lib/limit-year.ts picks the year.

export {
  CA_FHA_LIMITS_BY_YEAR,
  FHA_NATIONAL_FLOOR_BY_YEAR,
  FHA_NATIONAL_CEILING_BY_YEAR,
  fhaLimitFor,
  type FhaCountyLimit,
} from "./ca-fha-limits.ts";

// ---------------------------------------------------------------------------
// Conventional PMI
// Source: pmi-rate-bands (ESTIMATE, insurer rate cards are not public)
// ---------------------------------------------------------------------------

/**
 * Representative annual PMI rates by LTV band and credit score.
 *
 * These are NOT a quote. Mortgage insurers price off proprietary rate cards
 * that lenders don't publish. The table spans 0.19% to 1.85%, which is WIDER
 * than the 0.46%-1.50% band the Urban Institute reports as typical: the cheap
 * end is a 760+ borrower a hair under 20% down, and the expensive end is a
 * sub-640 borrower at 97% LTV. Both tails are real and both sit outside what a
 * "typical" range describes, which is why this file used to claim containment it
 * did not have. Good to roughly a tenth of a point, which is enough to plan with
 * and not enough to sign with.
 *
 * The shape of the table is the real lesson: at 3% down with a 640 score you pay
 * 1.60%, against 0.19% for a 20%-adjacent borrower with a 760. Eight and a half
 * times the rate, for the same house.
 */
const PMI_BANDS: ReadonlyArray<{
  maxLtv: number;
  /** Descending credit floors, first match wins. */
  byScore: ReadonlyArray<{ minScore: number; rate: number }>;
}> = [
  {
    maxLtv: 0.85,
    byScore: [
      { minScore: 760, rate: 0.0019 },
      { minScore: 740, rate: 0.0022 },
      { minScore: 720, rate: 0.0025 },
      { minScore: 700, rate: 0.003 },
      { minScore: 680, rate: 0.0038 },
      { minScore: 660, rate: 0.0045 },
      { minScore: 640, rate: 0.0055 },
      { minScore: 0, rate: 0.0065 },
    ],
  },
  {
    maxLtv: 0.9,
    byScore: [
      { minScore: 760, rate: 0.0028 },
      { minScore: 740, rate: 0.0033 },
      { minScore: 720, rate: 0.004 },
      { minScore: 700, rate: 0.0048 },
      { minScore: 680, rate: 0.0062 },
      { minScore: 660, rate: 0.0075 },
      { minScore: 640, rate: 0.0092 },
      { minScore: 0, rate: 0.0108 },
    ],
  },
  {
    maxLtv: 0.95,
    byScore: [
      { minScore: 760, rate: 0.0041 },
      { minScore: 740, rate: 0.0047 },
      { minScore: 720, rate: 0.0058 },
      { minScore: 700, rate: 0.007 },
      { minScore: 680, rate: 0.0087 },
      { minScore: 660, rate: 0.0105 },
      { minScore: 640, rate: 0.0128 },
      { minScore: 0, rate: 0.015 },
    ],
  },
  {
    maxLtv: 1,
    byScore: [
      { minScore: 760, rate: 0.0055 },
      { minScore: 740, rate: 0.0063 },
      { minScore: 720, rate: 0.0075 },
      { minScore: 700, rate: 0.009 },
      { minScore: 680, rate: 0.011 },
      { minScore: 660, rate: 0.0132 },
      { minScore: 640, rate: 0.016 },
      { minScore: 0, rate: 0.0185 },
    ],
  },
];

/** Annual PMI rate, or 0 when LTV is at or below 80% and PMI doesn't apply. */
export function pmiAnnualRate(ltv: number, creditScore: number): number {
  if (ltv <= 0.8) return 0;
  const band = PMI_BANDS.find((b) => ltv <= b.maxLtv) ?? PMI_BANDS[PMI_BANDS.length - 1]!;
  const tier = band.byScore.find((t) => creditScore >= t.minScore) ?? band.byScore[band.byScore.length - 1]!;
  return tier.rate;
}

/**
 * LTV at which PMI terminates automatically, by law, on the original value and
 * the original amortization schedule. Source: pmi-cancellation (statutory).
 * You may request cancellation at 80%.
 */
export const PMI_AUTO_TERMINATION_LTV = 0.78;
export const PMI_REQUEST_CANCELLATION_LTV = 0.8;

// ---------------------------------------------------------------------------
// Debt-to-income ceilings
// Sources: fannie-b3-6-02, va-residual-income
// ---------------------------------------------------------------------------

/**
 * `typical` is what a lender will comfortably approve and what we use to answer
 * "how much do I need to make." `max` is the documented outer edge, reachable
 * with automated approval and compensating factors, but living there means
 * every dollar of your life is already spoken for.
 */
export const DTI_CEILINGS: Record<
  LoanType,
  { typical: number; max: number; sourceIds: readonly SourceId[]; note: string }
> = {
  conventional: {
    typical: 0.45,
    max: 0.5,
    sourceIds: ["fannie-b3-6-02"],
    note: "Desktop Underwriter allows up to 50%. Manual underwriting caps at 36%, or 45% with reserves and strong credit.",
  },
  jumbo: {
    typical: 0.4,
    max: 0.43,
    // NOT Fannie Mae. Jumbo loans are non-agency and Fannie does not buy them,
    // so its Selling Guide has nothing to say about their ratios. This entry
    // used to cite it anyway.
    sourceIds: ["jumbo-lender-overlays"],
    note: "Jumbo loans stay on the lender's own books, so they set their own rules. 43% is a common lender ceiling, no longer a Regulation Z limit, with 6-12 months of reserves typical. No published agency number here.",
  },
  fha: {
    typical: 0.45,
    max: 0.5699,
    // FHA's ratios are HUD's, from Handbook 4000.1. Fannie's Selling Guide does
    // not cover FHA loans.
    sourceIds: ["hud-4000-1-dti"],
    note: "Manually underwritten FHA loans start at a 43% limit and can reach 50% with two documented compensating factors. Automated approval can go higher; lenders quote 56.99%, which we did not find in HUD's handbook. That is an underwriting limit, not a lifestyle recommendation.",
  },
  va: {
    typical: 0.41,
    max: 0.6,
    sourceIds: ["va-residual-income"],
    note: "41% is a guideline, not a cap. VA has no hard DTI limit; it also tests residual income, the money left over each month.",
  },
};

/**
 * VA rounds the debt-to-income ratio to the nearest whole percent before comparing
 * it with its 41% standard (38 CFR 36.4340(d): 35.6% is 36%), so 41.4% meets the
 * standard and 41.5% does not. Every comparison with the 41% goes through here.
 */
export function vaRatioMeetsStandard(ratio: number): boolean {
  return Math.round(ratio * 100) <= Math.round(DTI_CEILINGS.va.typical * 100);
}

/** One decimal, except where that would print a ratio that meets the standard as 41.5%. */
export function vaRatioText(ratio: number): string {
  const oneDecimal = (ratio * 100).toFixed(1);
  if (oneDecimal === "41.5" && vaRatioMeetsStandard(ratio)) {
    return `${(Math.floor(ratio * 10_000) / 100).toFixed(2)}%`;
  }
  return `${oneDecimal}%`;
}

/** True where the printed figure is above 41 and the ratio still meets the standard. */
export function vaRatioMeetsByRounding(ratio: number): boolean {
  return vaRatioMeetsStandard(ratio) && Number((ratio * 100).toFixed(1)) > DTI_CEILINGS.va.typical * 100;
}

/**
 * What to say after "Above the N% ceiling this page assumes" for a loan that is
 * not VA. The warning and the debt-to-income card both use it, so they cannot
 * say different things about the same ratio. "Some approvals go higher" is kept
 * for ratios that no figure we found rules out.
 */
export function aboveCeilingClause(loanType: LoanType, backEndDti: number): string {
  if (!(backEndDti < 1)) return "Your debt payments are your whole income or more.";
  const max = DTI_CEILINGS[loanType].max;
  if (loanType === "conventional" && backEndDti > max) {
    return "It is also over the 50% Fannie Mae's automated underwriting allows.";
  }
  if (loanType === "fha" && backEndDti > max) {
    return "It is also above 56.99%, the highest figure we found lenders quoting for FHA.";
  }
  if (loanType === "jumbo" && backEndDti > max) {
    return "It is also over 43%, a common jumbo lender ceiling.";
  }
  return "Some approvals go higher.";
}

// ---------------------------------------------------------------------------
// VA residual income
// Source: va-residual-income (38 CFR 36.4340(e))
// ---------------------------------------------------------------------------

/**
 * Minimum monthly income that must remain AFTER the mortgage, all other debts,
 * taxes, and a utility allowance. California is in the West region, which has
 * the highest minimums in the country.
 *
 * This test is why a VA borrower can be approved at a DTI that would sink a
 * conventional application, and why a VA borrower with a big family can be
 * denied at a DTI that looks fine on paper.
 */
export const VA_RESIDUAL_INCOME_WEST = {
  /** Loan amounts of $80,000 and above, effectively every California purchase. */
  large: { 1: 491, 2: 823, 3: 990, 4: 1117, 5: 1158, additional: 80 },
  small: { 1: 425, 2: 713, 3: 859, 4: 967, 5: 1004, additional: 75 },
} as const;

export const VA_LARGE_LOAN_THRESHOLD = 80_000;

/**
 * Our estimate of monthly maintenance and utilities per square foot. 38 CFR
 * 36.4340(e) asks for a realistic figure for the property, not a rule of thumb.
 */
export const VA_UTILITY_PER_SQFT = 0.14;

export function vaResidualIncomeRequired(familySize: number, loanAmount: number): number {
  const table = loanAmount >= VA_LARGE_LOAN_THRESHOLD ? VA_RESIDUAL_INCOME_WEST.large : VA_RESIDUAL_INCOME_WEST.small;
  const size = Math.max(1, Math.floor(familySize));
  if (size <= 5) {
    return table[size as 1 | 2 | 3 | 4 | 5];
  }
  // The addition stops at a family of seven.
  return table[5] + (Math.min(size, 7) - 5) * table.additional;
}
