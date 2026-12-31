/**
 * "Is a crash coming, and is now the worst time in history to buy?"
 *
 * ────────────────────────────────────────────────────────────────────────────
 * READ THIS FIRST. It governs how everything below may be presented.
 *
 * A California county has had two or three price declines over 10% in fifty
 * years. Two or three. Any model fitted to that is fitted to noise, and the
 * correlations computed here use overlapping forward windows, which inflates the
 * apparent sample size by roughly the window length. A reported n in the
 * hundreds is really closer to twenty independent observations.
 *
 * So: this module describes what conditions looked like before things happened.
 * It does NOT predict. Every number it produces ships with that caveat attached,
 * and `crashSignals()` returns the caveats as data so the UI cannot drop them.
 * ────────────────────────────────────────────────────────────────────────────
 */

import { monthlyPayment } from "./amortization.ts";
import { DEFAULT_COUNTY, historyFor } from "./data/history.ts";
import type { CaCounty } from "./data/ca-loan-limits.ts";
import {
  CA_MEDIAN_INCOME,
  MORTGAGE_DELINQUENCY,
  NEW_HOME_SUPPLY,
  CA_UNEMPLOYMENT,
  SIGNALS_INCOME_LAST_YEAR,
  type SignalRow,
} from "./data/signals.ts";
import { DEFAULT_ANCHOR_PRICE, SPIKE_CAVEAT, findDrawdowns } from "./history.ts";
import { AFFORDABILITY_EFFORT } from "./buying-power.ts";
import { LATEST_RATE_ESTIMATE, latestRateLabel, ratePct, recordPeriod, type LatestRate } from "./latest-rate.ts";

const LONG_MONTHS = [
  "",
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

/** "2023-12" is a database key. Anything a reader sees says "December 2023". */
export function longMonth(month: string): string {
  const [year, m] = month.split("-");
  return LONG_MONTHS[Number(m)] ? `${LONG_MONTHS[Number(m)]} ${year}` : month;
}

/** The month of the observation `asOf` would return, so a reading can say which month it is. */
function asOfMonth(series: readonly SignalRow[], month: string): string | null {
  let best: SignalRow | null = null;
  for (const row of series) {
    if (row[0] <= month && (!best || row[0] > best[0])) best = row;
  }
  return best ? best[0] : null;
}

/** " (as of March 2026)" for a series at `month`, or "" when the series has no reading yet. */
function datedBy(series: readonly SignalRow[], month: string): string {
  const m = asOfMonth(series, month);
  return m ? ` (as of ${longMonth(m)})` : "";
}

/** Most recent observation at or before `month`. Series have different frequencies. */
function asOf(series: readonly SignalRow[], month: string): number | null {
  let best: SignalRow | null = null;
  for (const row of series) {
    if (row[0] <= month && (!best || row[0] > best[0])) best = row;
  }
  return best ? best[1] : null;
}

/**
 * The income series runs 1984 to 2024. Carry the NEAREST end outward rather than
 * always the last value: dividing a 1975 house price by a 2024 income produced a
 * 3% burden and made 1975 the best time to buy in history, which is an artefact.
 *
 * Past the end, holding income flat overstates the burden slightly, which is the
 * conservative direction.
 */
const incomeForYear = (year: string): number => {
  const exact = CA_MEDIAN_INCOME.find((r) => r[0].startsWith(year));
  if (exact) return exact[1];
  // Past the END of the series only. Holding income flat overstates the burden
  // slightly, which is the conservative direction.
  return CA_MEDIAN_INCOME[CA_MEDIAN_INCOME.length - 1]![1];
};

/**
 * The first year median income is actually measured.
 *
 * The price series now reaches back to 1975 but the income series starts in
 * 1984, and every figure on these panels is a RATIO of the two. Backfilling
 * income made a 1975 house look like 13% of income and crowned it the best time
 * to buy in history, which is an artefact of the backfill and nothing else. So
 * the affordability panels start where the income data starts. The price and
 * payment charts still show the full record, because those need no income.
 */
const INCOME_STARTS = CA_MEDIAN_INCOME[0]![0].slice(0, 4);

export interface BurdenPoint {
  month: string;
  price: number;
  rate: number;
  income: number;
  payment: number;
  /** Annual P&I as a share of median household income. */
  paymentToIncome: number;
  /** Price as a multiple of median household income. */
  priceToIncome: number;
}

/**
 * The affordability burden series: what a median household would spend on a
 * 20%-down typical home, as a share of income, for every period on record.
 *
 * This is the honest way to ask "is now the worst time ever", price alone
 * ignores rates, and rates alone ignore price.
 */
export function burdenSeries(
  county: CaCounty = DEFAULT_COUNTY,
  anchorPrice?: number,
  downPercent = 0.2
): BurdenPoint[] {
  const { rows, anchorPrice: countyAnchor } = historyFor(county);
  const anchor = anchorPrice ?? countyAnchor;
  const latestIndex = rows[rows.length - 1]![1];
  return rows
    .filter(([month]) => month.slice(0, 4) >= INCOME_STARTS)
    .map(([month, index, ratePercent]) => {
      const rate = ratePercent / 100;
      const price = (anchor * index) / latestIndex;
      const income = incomeForYear(month.slice(0, 4));
      const payment = monthlyPayment(price * (1 - downPercent), rate, 30);
      return {
        month,
        price,
        rate,
        income,
        payment,
        paymentToIncome: (payment * 12) / income,
        priceToIncome: price / income,
      };
    });
}

/**
 * Where "No, but close" starts and where "No" gives way to "No, cheaper than
 * usual". Both are OUR choice, not a published threshold, and the method page
 * says so. The share is the part of the county's own record that was cheaper.
 */
export const WORST_TIME_CLOSE = 0.85;
export const WORST_TIME_MIDDLE = 0.5;

export function worstTimeOpening(percentileWorseThan: number, isWorstOnRecord: boolean): string {
  if (isWorstOnRecord) return "Yes.";
  if (percentileWorseThan >= WORST_TIME_CLOSE) return "No, but close.";
  if (percentileWorseThan >= WORST_TIME_MIDDLE) return "No.";
  return "No, cheaper than usual.";
}

export interface WorstTimeVerdict {
  /** The record's last period, at that period's own rate. */
  latest: BurdenPoint;
  /** 1 = the single worst month on record. */
  rank: number;
  totalMonths: number;
  /** Share of months in history that were CHEAPER than the last period. */
  percentileWorseThan: number;
  /**
   * The same price and income at the latest published rate, an estimate. Null
   * when no rate was given.
   */
  atLatestRate: {
    point: BurdenPoint;
    rate: LatestRate;
    percentileWorseThan: number;
    worseThanEveryPeriod: boolean;
  } | null;
  worstEver: BurdenPoint;
  bestEver: BurdenPoint;
  medianPaymentToIncome: number;
  /** Plain-English answer to "is this the worst time in history to buy?" */
  answer: string;
}

/** The last period's price and income, at another rate. */
export function burdenAtRate(latest: BurdenPoint, rate: number, downPercent = 0.2): BurdenPoint {
  const payment = monthlyPayment(latest.price * (1 - downPercent), rate, 30);
  return {
    ...latest,
    rate,
    payment,
    paymentToIncome: (payment * 12) / latest.income,
  };
}

export function worstTimeToBuy(
  county: CaCounty = DEFAULT_COUNTY,
  anchorPrice?: number,
  latestRate?: LatestRate | null
): WorstTimeVerdict {
  const series = burdenSeries(county, anchorPrice);
  const latest = series[series.length - 1]!;
  const sorted = [...series].sort((a, b) => b.paymentToIncome - a.paymentToIncome);
  const rank = sorted.findIndex((p) => p.month === latest.month) + 1;
  const worstEver = sorted[0]!;
  const bestEver = sorted[sorted.length - 1]!;
  const median = sorted[Math.floor(sorted.length / 2)]!.paymentToIncome;

  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const cheaperShare = (v: number) => series.filter((p) => p.paymentToIncome < v).length / series.length;
  const sinceYear = series[0]!.month.slice(0, 4);
  const period = (month: string) => recordPeriod(historyFor(county).stepMonths, month);

  const live = latestRate ? burdenAtRate(latest, latestRate.rate) : null;
  const liveShare = live ? cheaperShare(live.paymentToIncome) : null;
  const liveWorst = live ? live.paymentToIncome > worstEver.paymentToIncome : false;

  // The opening is judged on the newest figure there is: the estimate at the
  // latest rate when we have one, otherwise the record's own last period.
  const share = liveShare ?? (series.length - rank) / series.length;
  const isWorst = live ? liveWorst : rank === 1;

  // The record is quarterly or annual, never monthly, and a raw "2023-12" in
  // prose is a database key rather than a date somebody reads.
  const dated =
    `In ${period(latest.month)}, at an average rate of ${ratePct(latest.rate)}, the payment on a typical home took ` +
    `${pct(latest.paymentToIncome)} of median household income, worse than ` +
    `${(((series.length - rank) / series.length) * 100).toFixed(0)}% of the record since ${sinceYear}.`;
  const estimate = live
    ? ` At ${latestRateLabel(latestRate!)}, ${LATEST_RATE_ESTIMATE}, it would take ${pct(live.paymentToIncome)}, ` +
      `${liveWorst ? "worse than every period on record" : `worse than ${(liveShare! * 100).toFixed(0)}% of the record`}.`
    : "";
  const tail = isWorst
    ? ""
    : ` The worst was ${period(worstEver.month)} at ${pct(worstEver.paymentToIncome)}, at ${ratePct(worstEver.rate)} rates. ` +
      `Typical is ${pct(median)}.`;

  const answer = `${worstTimeOpening(share, isWorst)} ${dated}${estimate}${tail}`;

  return {
    latest,
    rank,
    totalMonths: series.length,
    percentileWorseThan: (series.length - rank) / series.length,
    atLatestRate:
      live && latestRate
        ? { point: live, rate: latestRate, percentileWorseThan: liveShare!, worseThanEveryPeriod: liveWorst }
        : null,
    worstEver,
    bestEver,
    medianPaymentToIncome: median,
    answer,
  };
}

/**
 * high, typical or low against a county's own record, not up or down. A
 * direction is a prediction this site says it has not tested. The cut-offs are
 * our choice (the top and bottom quarter of the record), and the method page
 * says so.
 */
export const LEVEL_HIGH = 0.75;
export const LEVEL_LOW = 0.25;
export type Level = "high" | "typical" | "low";

/** `share` is the part of the record that read lower than now. */
export function levelFor(share: number): Level {
  return share >= LEVEL_HIGH ? "high" : share < LEVEL_LOW ? "low" : "typical";
}

const shareBelow = (values: readonly number[], v: number | null): number =>
  v === null || values.length === 0 ? 0.5 : values.filter((x) => x < v).length / values.length;

// ---------------------------------------------------------------------------
// The signal dashboard
// ---------------------------------------------------------------------------

export interface SignalReading {
  key: string;
  label: string;
  now: number | null;
  unit: string;
  /**
   * What this read at the county's OWN bubble peak. The month is in
   * `peakMonth`: it is 2006 in 40 counties and something else in the other 18,
   * so nothing may label this column "2006".
   */
  at2006Peak: number | null;
  /** What this read at the county's own bust trough. See `troughMonth`. */
  at2009Trough: number | null;
  /** Against this series' own record: high, typical or low. Not a direction. */
  level: Level;
  reading: string;
  caveat?: string;
}

/**
 * The bubble peak and the bust trough, found in each county's data rather than
 * written down as two month strings.
 *
 * Hardcoding them survived only as long as one county and one frequency. A
 * quarterly series has no "2009-05" in it at all, and Fresno did not peak in the
 * same month as San Diego. Deriving also means a data revision moves the anchor
 * instead of silently mismatching it.
 */
function extremeBetween(
  series: readonly { month: string; index: number }[],
  from: string,
  to: string,
  pick: "max" | "min"
): string {
  const window = series.filter((p) => p.month >= from && p.month <= to);
  if (window.length === 0) throw new Error(`No history between ${from} and ${to}`);
  return window.reduce((a, b) => (pick === "max" ? (b.index > a.index ? b : a) : b.index < a.index ? b : a)).month;
}

/** Highest reading of the bubble in this county, searched across the years it could be in. */
export function peakOfBubble(county: CaCounty = DEFAULT_COUNTY): string {
  return extremeBetween(
    historyFor(county).rows.map(([month, index]) => ({ month, index })),
    "2005-01",
    "2007-12",
    "max"
  );
}

/** Lowest reading of the bust that followed it. */
export function troughOfBust(county: CaCounty = DEFAULT_COUNTY): string {
  return extremeBetween(
    historyFor(county).rows.map(([month, index]) => ({ month, index })),
    "2008-01",
    "2013-12",
    "min"
  );
}

export function crashSignals(
  county: CaCounty = DEFAULT_COUNTY,
  anchorPrice?: number,
  latestRate?: LatestRate | null
): {
  readings: SignalReading[];
  /** The county's own bubble peak, for labelling the comparison column. */
  peakMonth: string;
  /** The county's own bust trough. Not 2009 in 54 of 58 counties. */
  troughMonth: string;
  summary: string;
  caveats: string[];
} {
  const series = burdenSeries(county, anchorPrice);
  const latest = series[series.length - 1]!;
  const at = (month: string) => series.find((p) => p.month === month);
  const PEAK_2006 = peakOfBubble(county);
  const TROUGH_2009 = troughOfBust(county);
  const peakYear = PEAK_2006.slice(0, 4);
  const troughYear = TROUGH_2009.slice(0, 4);

  // How many declines this county actually has. "Both declines on record" is
  // wrong in the 17 counties with one and the 16 with three.
  const declineCount = findDrawdowns(10, county).length;
  const declinePhrase =
    declineCount === 1
      ? "the one decline on record"
      : declineCount === 2
        ? "both declines on record"
        : `all ${declineCount} declines on record`;

  const nowMonth = latest.month;
  const delinqSorted = MORTGAGE_DELINQUENCY.map((r) => r[1]).sort((a, b) => a - b);
  const delinqMedian = delinqSorted[Math.floor(delinqSorted.length / 2)]!;
  const supplyNow = asOf(NEW_HOME_SUPPLY, nowMonth);
  const delinqNow = asOf(MORTGAGE_DELINQUENCY, nowMonth);
  const unempNow = asOf(CA_UNEMPLOYMENT, nowMonth);

  const readings: SignalReading[] = [
    {
      key: "paymentToIncome",
      label: "Payment vs income",
      now: latest.paymentToIncome * 100,
      unit: "% of income",
      at2006Peak: (at(PEAK_2006)?.paymentToIncome ?? 0) * 100,
      at2009Trough: (at(TROUGH_2009)?.paymentToIncome ?? 0) * 100,
      level: levelFor(shareBelow(series.map((p) => p.paymentToIncome), latest.paymentToIncome)),
      // "About what it cost at the 2006 peak" was hardcoded prose printed over
      // per-county numbers that contradicted it, and "both declines" is wrong in
      // the 17 counties with one and the 16 with three.
      reading: (() => {
        const then = (at(PEAK_2006)?.paymentToIncome ?? 0) * 100;
        const versusPeak = (nowPct: number) => {
          const gap = then > 0 ? nowPct / then - 1 : 0;
          return Math.abs(gap) < 0.05
            ? `About what it cost at the ${peakYear} peak`
            : gap > 0
              ? `${(gap * 100).toFixed(0)}% MORE than it cost at the ${peakYear} peak`
              : `${(-gap * 100).toFixed(0)}% less than it cost at the ${peakYear} peak`;
        };
        const now = latest.paymentToIncome * 100;
        const liveNow = latestRate ? burdenAtRate(latest, latestRate.rate).paymentToIncome * 100 : null;
        return (
          `${versusPeak(now)}, relative to income (as of ${longMonth(nowMonth)}, at ${ratePct(latest.rate)}). ` +
          (liveNow === null
            ? ""
            : `At ${latestRateLabel(latestRate!)}, ${LATEST_RATE_ESTIMATE}: ${liveNow.toFixed(1)}% of income, ` +
              `${versusPeak(liveNow).replace(/^A/, "a")}. `) +
          `Whether a ratio like this predicts a decline is not tested here: ${county} County has ` +
          `${declineCount === 1 ? "one decline" : `${declineCount} declines`} on record, too few to say.`
        );
      })(),
    },
    {
      key: "priceToIncome",
      label: "Price vs income",
      now: latest.priceToIncome,
      unit: "x income",
      at2006Peak: at(PEAK_2006)?.priceToIncome ?? null,
      at2009Trough: at(TROUGH_2009)?.priceToIncome ?? null,
      level: levelFor(shareBelow(series.map((p) => p.priceToIncome), latest.priceToIncome)),
      // Derived, not written down. The trough multiple was hardcoded as "~6x",
      // which was true at one anchor price and printed directly above a card
      // showing a different number at any other.
      reading: (() => {
        const peak = at(PEAK_2006)?.priceToIncome;
        const trough = at(TROUGH_2009)?.priceToIncome;
        // "Below" printed beside an identical figure (15.6x against 15.6x) reads
        // as a contradiction, so equal to one decimal is "about the same".
        const head =
          peak === undefined
            ? ""
            : latest.priceToIncome.toFixed(1) === peak.toFixed(1)
              ? `About the same as the ${peakYear} peak multiple of ${peak.toFixed(1)}x (as of ${longMonth(nowMonth)}). `
              : latest.priceToIncome > peak
                ? `Above the ${peakYear} peak multiple of ${peak.toFixed(1)}x (as of ${longMonth(nowMonth)}). `
                : `Below the ${peakYear} peak multiple of ${peak.toFixed(1)}x (as of ${longMonth(nowMonth)}). `;
        if (!trough) return head || `No comparison available for this county.`;
        const fall = 1 - trough / latest.priceToIncome;
        // A trough multiple ABOVE today's prints a negative "decline", which is
        // a rise. Say which it is.
        return (
          head +
          (fall >= 0
            ? `The ${troughYear} trough took it back to ${trough.toFixed(1)}x, which is what a ${(fall * 100).toFixed(0)}% ` +
              `decline looks like from here.`
            : `The ${troughYear} trough was ${trough.toFixed(1)}x, HIGHER than today, so getting back there would mean ` +
              `prices rising ${(-fall * 100).toFixed(0)}% relative to income, not falling.`)
        );
      })(),
    },
    {
      key: "supply",
      label: "New-home months' supply",
      now: supplyNow,
      unit: "months",
      at2006Peak: asOf(NEW_HOME_SUPPLY, PEAK_2006),
      at2009Trough: asOf(NEW_HOME_SUPPLY, TROUGH_2009),
      level: levelFor(shareBelow(NEW_HOME_SUPPLY.map((r) => r[1]), supplyNow)),
      // Both halves of this used to be asserted. "Above the 2006 peak and near
      // 2009 levels" is false against the card's own numbers in most counties,
      // and "the strongest historical link" is wrong in four.
      reading: (() => {
        const peak = asOf(NEW_HOME_SUPPLY, PEAK_2006);
        const trough = asOf(NEW_HOME_SUPPLY, TROUGH_2009);
        const vs = (label: string, then: number | null) =>
          then === null || supplyNow === null
            ? null
            : supplyNow > then * 1.05
              ? `above ${label}`
              : supplyNow < then * 0.95
                ? `below ${label}`
                : `about level with ${label}`;
        const parts = [vs(`its ${peakYear} peak reading`, peak), vs(`${troughYear}`, trough)].filter(Boolean);
        const strongest = leadingIndicators(24, county, anchorPrice).reduce((a, b) =>
          Math.abs(b.r) > Math.abs(a.r) ? b : a
        );
        return (
          (parts.length ? `${parts.join(" and ")[0]!.toUpperCase()}${parts.join(" and ").slice(1)}${datedBy(NEW_HOME_SUPPLY, nowMonth)}. ` : "") +
          (strongest.key === "supply"
            ? `Of everything here, this has the strongest historical link to what prices did next in ${county} County.`
            : `In ${county} County the strongest historical link is ${strongest.label.toLowerCase()}, not this one.`)
        );
      })(),
      caveat:
        "NEW CONSTRUCTION ONLY. Builders carry far more spec inventory than in the 1990s, so eras aren't directly comparable. Existing-home supply, the market you actually shop, is a different measure and is not in this data.",
    },
    {
      key: "delinquency",
      label: "Mortgage delinquency",
      now: delinqNow,
      unit: "%",
      at2006Peak: asOf(MORTGAGE_DELINQUENCY, PEAK_2006),
      at2009Trough: asOf(MORTGAGE_DELINQUENCY, TROUGH_2009),
      level: levelFor(shareBelow(MORTGAGE_DELINQUENCY.map((r) => r[1]), delinqNow)),
      // "Near historic lows" was asserted while 21% of the record sits lower and
      // the peak-year reading was lower still. Derive the percentile.
      reading: (() => {
        const lower = delinqNow === null ? 0 : MORTGAGE_DELINQUENCY.filter((r) => r[1] < delinqNow).length;
        const share = MORTGAGE_DELINQUENCY.length ? lower / MORTGAGE_DELINQUENCY.length : 0;
        const peak = asOf(MORTGAGE_DELINQUENCY, PEAK_2006);
        const head =
          `As of ${longMonth(asOfMonth(MORTGAGE_DELINQUENCY, nowMonth) ?? nowMonth)}, lower than ` +
          `${((1 - share) * 100).toFixed(0)}% of the record`;
        if (peak === null || delinqNow === null) return `${head}.`;
        // Calm delinquency at the last peak was followed by a fall, so calm
        // delinquency today cannot be offered as a reason it will not happen.
        if (peak < delinqNow) {
          return (
            `${head}, though the ${peakYear} peak itself read lower still at ${peak.toFixed(2)}%. Prices fell after ` +
            `that, so calm credit did not warn of the last decline.`
          );
        }
        if (peak <= delinqMedian) {
          return (
            `${head}. It read ${peak.toFixed(2)}% at the ${peakYear} peak, no higher than the median of this series, ` +
            `and prices fell anyway, so calm credit did not warn of the last decline.`
          );
        }
        return `${head}. It was already ${peak.toFixed(2)}% at the ${peakYear} peak, above the median of this series.`;
      })(),
    },
    {
      key: "unemployment",
      label: "California unemployment",
      now: unempNow,
      unit: "%",
      at2006Peak: asOf(CA_UNEMPLOYMENT, PEAK_2006),
      at2009Trough: asOf(CA_UNEMPLOYMENT, TROUGH_2009),
      level: levelFor(shareBelow(CA_UNEMPLOYMENT.map((r) => r[1]), unempNow)),
      reading: (() => {
        const peak = asOf(CA_UNEMPLOYMENT, PEAK_2006);
        const head =
          peak === null || unempNow === null
            ? ""
            : unempNow > peak * 1.1
              ? `At ${unempNow.toFixed(1)}%${datedBy(CA_UNEMPLOYMENT, nowMonth)}, higher than the ${peak.toFixed(1)}% California carried into the ${peakYear} peak. `
              : `At ${unempNow.toFixed(1)}%${datedBy(CA_UNEMPLOYMENT, nowMonth)}, no more than 10% above the ${peak.toFixed(1)}% California carried into the ${peakYear} peak. `;
        return (
          head +
          `Job losses turn a slowdown into a cascade, and decide whether you could buy a dip at all: you have to still ` +
          `be employed at the bottom. STATEWIDE California, not ${county} County.`
        );
      })(),
    },
  ];

  // Readings only, each computed for this county. It used to print "Valuation
  // says stretched; credit says stable ... a grind, not a break" everywhere,
  // which is a forecast this panel has too few declines to test.
  const payNow = latest.paymentToIncome;
  const payPeak = at(PEAK_2006)?.paymentToIncome ?? 0;
  const payLive = latestRate ? burdenAtRate(latest, latestRate.rate).paymentToIncome : null;

  // Both figures, no verdict. At the March rate San Diego sat well under its
  // peak and at the latest rate it is about level with it, so "stretched" and
  // "not stretched" each held for one figure and failed for the other.
  const valuation =
    `Valuation: payment-to-income was ${(payNow * 100).toFixed(1)}% in ${recordPeriod(historyFor(county).stepMonths, nowMonth)} (at an average rate of ${ratePct(latest.rate)}), ` +
    `against ${(payPeak * 100).toFixed(1)}% at its ${peakYear} peak` +
    (payLive === null
      ? "."
      : `. At ${latestRateLabel(latestRate!)}, ${LATEST_RATE_ESTIMATE}, it is ${(payLive * 100).toFixed(1)}%.`);

  // The income series ends before the price series does, so name the year used.
  const incomeYear = Math.min(Number(nowMonth.slice(0, 4)), Number(SIGNALS_INCOME_LAST_YEAR));

  const judgement =
    payNow > AFFORDABILITY_EFFORT
      ? ` That is above the ${AFFORDABILITY_EFFORT * 100}% rule of thumb this site uses for affordable.`
      : "";
  const share =
    `Principal and interest on a typical ${county} County home with 20% down takes ` +
    `${Math.round(payNow * 100)}% of California's median household income in ${incomeYear}.${judgement}`;

  const delinqMonth = asOfMonth(MORTGAGE_DELINQUENCY, nowMonth);
  const credit =
    delinqNow === null || delinqMonth === null
      ? `Credit: no delinquency reading is available.`
      : `Credit: national mortgage delinquency was ${delinqNow.toFixed(2)}% in ${longMonth(delinqMonth)}, ` +
        `${delinqNow <= delinqMedian ? "at or below" : "above"} the median of this series (${delinqMedian.toFixed(2)}%).`;

  const supplyMonth = asOfMonth(NEW_HOME_SUPPLY, nowMonth);
  const supplyThen = asOf(NEW_HOME_SUPPLY, PEAK_2006);
  let supply = "";
  if (supplyNow !== null && supplyMonth !== null && supplyThen !== null) {
    const reading = `${supplyNow.toFixed(1)} months in ${longMonth(supplyMonth)}`;
    const then = `${supplyThen.toFixed(1)} at the ${peakYear} peak`;
    if (supplyNow > supplyThen * 1.05) {
      supply = `National new-home supply is above its peak-year level: ${reading}, against ${then}`;
    } else {
      const lead = supplyNow < supplyThen * 0.95 ? "below" : "about level with";
      supply = `National new-home supply was ${reading}, ${lead} the ${then}`;
    }
    supply += " (new homes only, and eras are not directly comparable).";
  }

  const summary = [valuation, share, credit, supply].filter(Boolean).join(" ");

  return {
    readings,
    peakMonth: PEAK_2006,
    troughMonth: TROUGH_2009,
    summary,
    caveats: [
      `${declineCount === 1 ? "One decline" : `${declineCount} declines`} over 10% in ${county} County's whole record is the entire sample. Any "formula" fitted to it is fitted to noise, including the correlations quoted here.`,
      // The n was quoted as 449, a monthly-series figure no indicator produces
      // now that the series is quarterly or annual. Derive both numbers.
      (() => {
        const c = leadingIndicators(24, county, anchorPrice)[0];
        return c
          ? `Forward correlations use overlapping 24-month windows, inflating the apparent sample size. Treat the reported n of ${c.observations} as closer to ${c.effectiveObservations} real observations.`
          : "Forward correlations use overlapping windows, which inflates the apparent sample size.";
      })(),
      "Supply and delinquency are national; unemployment and income are STATEWIDE California, not your county. Income is annual, ending " +
        SIGNALS_INCOME_LAST_YEAR +
        ", carried forward after that, which OVERSTATES the burden since incomes kept rising.",
      SPIKE_CAVEAT,
      "Every indicator here is backward-looking. Markets turn on what has not happened yet.",
    ],
  };
}

// ---------------------------------------------------------------------------
// Does anything actually lead the market?
// ---------------------------------------------------------------------------

export interface Correlation {
  key: string;
  label: string;
  /** Pearson r against the following 24 months of price change. */
  r: number;
  /** Raw overlapping-window count. */
  observations: number;
  /** observations / windowMonths, the honest sample size. */
  effectiveObservations: number;
  strength: "strong" | "moderate" | "weak";
}

/**
 * Correlate each indicator against the NEXT 24 months of price change.
 *
 * Reported alongside `effectiveObservations` precisely so nobody quotes the
 * inflated n. See the module header.
 */
export function leadingIndicators(
  windowMonths = 24,
  county: CaCounty = DEFAULT_COUNTY,
  anchorPrice?: number
): Correlation[] {
  const series = burdenSeries(county, anchorPrice);

  const samples: Array<{ change: number; values: Record<string, number | null> }> = [];
  // The window is in MONTHS; the series is in quarters or years. Indexing the
  // array by windowMonths treated a 24-month horizon as 24 quarters, six years,
  // which silently changed which indicator looked strongest.
  const windowRows = Math.max(1, Math.round(windowMonths / historyFor(county).stepMonths));

  for (let i = 0; i + windowRows < series.length; i++) {
    const now = series[i]!;
    const later = series[i + windowRows]!;
    samples.push({
      change: (later.price - now.price) / now.price,
      values: {
        paymentToIncome: now.paymentToIncome,
        priceToIncome: now.priceToIncome,
        supply: asOf(NEW_HOME_SUPPLY, now.month),
        delinquency: asOf(MORTGAGE_DELINQUENCY, now.month),
        unemployment: asOf(CA_UNEMPLOYMENT, now.month),
        rate: now.rate,
      },
    });
  }

  const labels: Record<string, string> = {
    paymentToIncome: "Payment vs income",
    priceToIncome: "Price vs income",
    supply: "New-home months' supply",
    delinquency: "Mortgage delinquency",
    unemployment: "California unemployment",
    rate: "Mortgage rate",
  };

  return Object.keys(labels).map((key) => {
    const pts = samples.filter((s) => s.values[key] !== null && Number.isFinite(s.values[key]!));
    const n = pts.length;
    const mx = pts.reduce((a, b) => a + b.values[key]!, 0) / n;
    const my = pts.reduce((a, b) => a + b.change, 0) / n;
    let num = 0;
    let dx = 0;
    let dy = 0;
    for (const p of pts) {
      const vx = p.values[key]! - mx;
      const vy = p.change - my;
      num += vx * vy;
      dx += vx * vx;
      dy += vy * vy;
    }
    const r = dx === 0 || dy === 0 ? 0 : num / Math.sqrt(dx * dy);
    return {
      key,
      label: labels[key]!,
      r,
      observations: n,
      // Non-overlapping windows, the honest sample size. n counts ROWS, so it
      // divides by the window in rows rather than in months.
      effectiveObservations: Math.round(n / windowRows),
      strength: Math.abs(r) > 0.5 ? "strong" : Math.abs(r) > 0.3 ? "moderate" : "weak",
    };
  });
}
