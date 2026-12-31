/**
 * The one place that decides which year's loan limits apply.
 *
 * FHFA and HUD publish next year's limits in November and December, and both
 * take effect on 1 January. The site is static, so it cannot wait for a deploy
 * at midnight: the browser passes the visitor's local calendar date to the
 * engine, and this function turns that date into a year. Tests pass explicit
 * dates. Nothing in lib/ reads the clock.
 *
 * What the agencies say about the changeover:
 *   FHFA FAQ (2027): "the new CLL takes effect on January 1 of the following year."
 *   HUD press release 26-103: "effective for FHA case numbers assigned on or
 *   after January 1, 2027."
 * Both are 1 January, so one switch serves both tables.
 */

import { LOAN_LIMIT_YEARS, type LoanLimitYear } from "./data/ca-loan-limits.ts";

/** An ISO calendar date, YYYY-MM-DD. */
export type IsoDate = string;

export interface LimitYearChoice {
  /** The year whose tables apply on the date given. */
  year: LoanLimitYear;
  /** True once the date is past the last year this page has data for. */
  newerMayExist: boolean;
  /** The next year's tables, when the page has them and the date is in `year`. */
  nextYear: LoanLimitYear | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The date a year's limits take effect: 1 January. */
export function effectiveDateOf(year: LoanLimitYear): IsoDate {
  return `${year}-01-01`;
}

/**
 * Which year's limits apply on a date. A date before the first year this page
 * has uses the first year. A date after the last year uses the last year and
 * sets `newerMayExist`.
 */
export function limitYearFor(date: IsoDate): LimitYearChoice {
  if (!ISO.test(date)) throw new Error(`limitYearFor needs a YYYY-MM-DD date, got "${date}"`);
  const years = [...LOAN_LIMIT_YEARS];
  const first = years[0]!;
  const last = years[years.length - 1]!;

  let year: LoanLimitYear = first;
  for (const y of years) if (effectiveDateOf(y) <= date) year = y;

  const i = years.indexOf(year);
  return {
    year,
    newerMayExist: year === last && date > `${last}-12-31`,
    nextYear: i < years.length - 1 ? years[i + 1]! : null,
  };
}

/** The visitor's local calendar date as YYYY-MM-DD. Browser code passes this in. */
export function localIsoDate(d: Date): IsoDate {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** "1 January 2027", the form used in user-facing sentences. */
export function effectiveDateLabel(year: LoanLimitYear): string {
  return `1 January ${year}`;
}
