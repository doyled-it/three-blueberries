/**
 * The federal tax parameters that decide whether a mortgage is subsidised.
 *
 * Every mortgage calculator that mentions the interest deduction assumes you get
 * full marginal relief on every dollar of interest. Almost nobody does. You only
 * benefit by the amount your itemised deductions exceed the standard deduction,
 * and the largest of those other deductions, state and local tax, is capped.
 *
 * The year follows the same date switch as the loan limits. These figures move
 * every year, and the SALT cap reverts to $10,000 after 2029.
 */

/** The tax years this page has figures for. */
export type TaxYear = 2026 | 2027;

/**
 * Federal standard deduction, by filing status.
 * 2026: IRS Rev. Proc. 2025-32. 2027: IRS Rev. Proc. 2026-35.
 */
export const STANDARD_DEDUCTION: Record<TaxYear, { single: number; marriedFilingJointly: number }> = {
  2026: { single: 16_100, marriedFilingJointly: 32_200 },
  2027: { single: 16_600, marriedFilingJointly: 33_200 },
};

/**
 * State and local tax deduction cap, 26 U.S.C. 164(b)(7) as added by Public Law
 * 119-21, section 70120: $40,400 for 2026, then 101% of the year before through
 * 2029, then $10,000. Above the income threshold ($505,000 for 2026, also rising
 * 1%) the cap is clawed back at 30 cents on the dollar, to a floor of $10,000.
 */
export const SALT: Record<TaxYear, { cap: number; phaseoutStart: number }> = {
  2026: { cap: 40_400, phaseoutStart: 505_000 },
  2027: { cap: 40_804, phaseoutStart: 510_050 },
};
export const SALT_PHASEOUT_RATE = 0.3;
export const SALT_FLOOR = 10_000;

/** The SALT cap actually available at a given income in a given year. */
export function saltCap(modifiedAgi: number, year: TaxYear): number {
  const { cap, phaseoutStart } = SALT[year];
  if (modifiedAgi <= phaseoutStart) return cap;
  const clawback = (modifiedAgi - phaseoutStart) * SALT_PHASEOUT_RATE;
  return Math.max(cap - clawback, SALT_FLOOR);
}

/**
 * The standard deduction the household has to clear before itemising is worth
 * anything. Two earners filing jointly get double the floor, which is why a
 * two-income household often gets less mortgage subsidy than one, not more.
 */
export function standardDeductionFor(incomes: readonly number[], year: TaxYear): number {
  const earners = incomes.filter((i) => i > 0).length;
  return earners >= 2 ? STANDARD_DEDUCTION[year].marriedFilingJointly : STANDARD_DEDUCTION[year].single;
}
