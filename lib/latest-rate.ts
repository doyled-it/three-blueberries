/**
 * The newest published mortgage rate, with its date.
 *
 * The county records end at their last data month (September 2026 for most
 * counties), at that month's rate. The page opens on a newer rate. Wherever a
 * sentence says "now", it gives the record's own dated figure and, beside it, an
 * estimate at this rate with price and income held at their last known values.
 * The visitor's rate slider is never an input here: it is a what-if, and these
 * sentences describe the market.
 */

export interface LatestRate {
  /** Annual rate as a fraction, for example 0.0721. */
  rate: number;
  /** The Freddie Mac survey date, ISO (2026-12-24). */
  asOf: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-24" as "December 24, 2026". Anything else is returned as given. */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || !MONTHS[Number(m[2]) - 1]) return iso;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

export const ratePct = (rate: number): string => `${(rate * 100).toFixed(2)}%`;

/** "7.21% (Freddie Mac, December 24, 2026)" */
export function latestRateLabel(l: LatestRate): string {
  return `${ratePct(l.rate)} (Freddie Mac, ${longDate(l.asOf)})`;
}

/** The standing disclosure for the second figure. */
export const LATEST_RATE_ESTIMATE =
  "with price and income held at their last known values (an estimate)";

/**
 * What a record row's label means. The county series are quarterly or annual
 * AVERAGES, labelled by their last month, so "March 2026, at 6.11%" is the
 * first-quarter average and "December 2025" for an annual county is the whole
 * of 2025. Say so instead of naming a month the figure is not from.
 */
export function recordPeriod(stepMonths: number, month: string): string {
  const [year, m] = month.split("-");
  const name = MONTHS[Number(m) - 1];
  if (stepMonths >= 12) return `${year}`;
  if (stepMonths === 3 && name) return `the quarter ending ${name} ${year}`;
  return name ? `${name} ${year}` : month;
}

/** "2023-12" is a database key. Anything a reader sees says "December 2023". */
export function longMonth(month: string): string {
  const [year, m] = month.split("-");
  const name = MONTHS[Number(m) - 1];
  return name ? `${name} ${year}` : month;
}
