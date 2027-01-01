/**
 * Decades of California housing history, per county, and what it can and cannot
 * tell you about waiting for a crash.
 *
 * The central lesson buried in this data: **price is not payment**. In San Diego
 * a buyer at the 2021 peak paid about the same monthly as a buyer at the 2006
 * peak, because rates were 2.84% instead of 6.24%. Prices and rates move against
 * each other often enough that "wait for prices to fall" and "wait for it to get
 * cheaper" are different bets. Those two figures are San Diego's, so the UI copy
 * derives the equivalent pair from whichever county is selected rather than
 * printing these.
 *
 * The second lesson: a California county has had between one and three declines
 * over 10% in its record. That is not a sample you can forecast from. Everything
 * here is history, not prediction, and the UI says so.
 */

import { balanceAfter, monthlyPayment } from "./amortization.ts";
import { MORTGAGE_DELINQUENCY } from "./data/signals.ts";
import { DEFAULT_COUNTY, HISTORY_FETCHED, historyFor, yearsBetween, type CountyHistory, type HistoryRow } from "./data/history.ts";
import type { CaCounty } from "./data/ca-loan-limits.ts";
import { LATEST_RATE_ESTIMATE, latestRateLabel, longDate, longMonth, recordPeriod, type LatestRate } from "./latest-rate.ts";
import { evaluateScenario } from "./mortgage.ts";
import { bridgeScenario, type MarketAssumptions } from "./scenario-bridge.ts";
import { compareRentVsBuy } from "./rent-vs-buy.ts";
import type { ScenarioInput } from "./types.ts";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** n rows span n-1 steps, not n. Counting rows overstated every record by a period. */
const yearsOfData = (rows: ReadonlyArray<readonly [string, ...unknown[]]>): number =>
  Math.round(yearsBetween(rows[0]![0], rows[rows.length - 1]![0]));

export interface MonthPoint {
  month: string;
  index: number;
  /** Annual rate as a decimal. */
  rate: number;
  /** Index scaled into dollars against the anchor price. */
  price: number;
  /** P&I on a standard 20%-down 30-year loan at that month's price and rate. */
  payment: number;
}

/**
 * The FHFA index is unitless, so we anchor it to a real dollar figure at
 * the most recent reading. Everything else scales from there, which lets you read
 * "what would this same house have cost in 2009" directly in dollars.
 *
 * The anchor is now per county: Zillow's typical single-family value there,
 * `zillow-zhvi` in the source registry. It used to be one hand-typed San Diego
 * median, which is part of why every county was shown San Diego's history.
 *
 * Two things follow and both matter. The dollars on the chart are a repeat-sales
 * index scaled by a typical value, so they describe ONE representative house
 * through time, not the median listing in each year. And every ratio the panel
 * reports divides the anchor out, so it is unaffected by this number. Only the
 * dollar axis and "the last time the math worked" move.
 */
export const DEFAULT_ANCHOR_PRICE = historyFor(DEFAULT_COUNTY).anchorPrice;

/**
 * Everything below reads ONE county's history. It used to read a module-level
 * San Diego constant, which is why every county in the selector was shown San
 * Diego's past. `historyFor` returns the series, its frequency, what it actually
 * measures, and the dollar anchor, so a caller never has to know whether this
 * county has a metro series or only an annual one.
 */
export function contextFor(county: CaCounty = DEFAULT_COUNTY): CountyHistory {
  return historyFor(county);
}

export function buildSeries(
  county: CaCounty = DEFAULT_COUNTY,
  anchorPrice?: number,
  downPercent = 0.2
): MonthPoint[] {
  const history = historyFor(county);
  const anchor = anchorPrice ?? history.anchorPrice;
  const latestIndex = history.rows[history.rows.length - 1]![1];
  return history.rows.map((row: HistoryRow) => {
    const [month, index, ratePercent] = row;
    const rate = ratePercent / 100;
    const price = (anchor * index) / latestIndex;
    return { month, index, rate, price, payment: monthlyPayment(price * (1 - downPercent), rate, 30) };
  });
}

const monthsBetween = (a: string, b: string): number => {
  const [ay, am] = a.split("-").map(Number) as [number, number];
  const [by, bm] = b.split("-").map(Number) as [number, number];
  return (by - ay) * 12 + (bm - am);
};

export interface Drawdown {
  peakMonth: string;
  peakIndex: number;
  troughMonth: string;
  troughIndex: number;
  /** Negative percent, e.g. -42.2 */
  depthPercent: number;
  monthsPeakToTrough: number;
  /** Month the index regained its prior peak, or null if it never has. */
  recoveredMonth: string | null;
  monthsTroughToRecovery: number | null;
  /** How long you'd have been underwater buying the peak. */
  monthsUnderwater: number | null;
  /**
   * True when the "trough" is simply the newest reading, so the decline has not
   * been shown to have bottomed. Sierra's most recent decline reported
   * "bottoming 2025-12" for a fall that is still going, which is a
   * completed-crash claim about an ongoing one.
   */
  inProgress: boolean;
}

/**
 * Every peak-to-trough decline of at least `minDepthPercent`, measured on the
 * repeat-sales index. Uses running-peak logic so overlapping dips collapse into
 * the single real drawdown rather than being double counted.
 */
export function findDrawdowns(minDepthPercent = 10, county: CaCounty = DEFAULT_COUNTY): Drawdown[] {
  const rows = historyFor(county).rows;
  const out: Drawdown[] = [];

  let peakIdx = 0;
  let troughIdx: number | null = null;

  const close = () => {
    if (troughIdx === null) return;
    const peak = rows[peakIdx]!;
    const trough = rows[troughIdx]!;
    const depth = ((trough[1] - peak[1]) / peak[1]) * 100;
    if (depth <= -minDepthPercent) {
      const recovered = rows.slice(troughIdx).find((r) => r[1] >= peak[1]) ?? null;
      const inProgress = troughIdx === rows.length - 1;
      out.push({
        peakMonth: peak[0],
        peakIndex: peak[1],
        troughMonth: trough[0],
        troughIndex: trough[1],
        depthPercent: depth,
        monthsPeakToTrough: monthsBetween(peak[0], trough[0]),
        recoveredMonth: recovered ? recovered[0] : null,
        monthsTroughToRecovery: recovered ? monthsBetween(trough[0], recovered[0]) : null,
        monthsUnderwater: recovered ? monthsBetween(peak[0], recovered[0]) : null,
        inProgress,
      });
    }
    troughIdx = null;
  };

  for (let i = 1; i < rows.length; i++) {
    if (rows[i]![1] >= rows[peakIdx]![1]) {
      close();
      peakIdx = i;
    } else if (troughIdx === null || rows[i]![1] < rows[troughIdx]![1]) {
      troughIdx = i;
    }
  }
  close();

  return out;
}

export interface CurrentStatus {
  month: string;
  index: number;
  rate: number;
  /** Highest index in the trailing window, and how far off it we are now. */
  recentPeakMonth: string;
  recentPeakIndex: number;
  percentOffRecentPeak: number;
  /**
   * Consecutive PERIODS of decline ending at the latest reading. A period is a
   * quarter or a year depending on the county, never a month. The UI called
   * these "consecutive monthly declines" on a series that has no monthly rows.
   */
  consecutiveDeclines: number;
  /** "quarterly" or "annual", so callers can name the period they are counting. */
  periodLabel: "quarterly" | "annual";
  /** Singular period noun: "quarter" or "year". */
  periodNoun: "quarter" | "year";
  /** Latest 12 months, oldest first, for a sparkline. */
  trailing12: ReadonlyArray<{ month: string; index: number; changePercent: number }>;
  /** A decline past 10% whose lowest point is the latest reading, whenever its peak was. */
  openDecline: Pick<Drawdown, "peakMonth" | "depthPercent"> | null;
}

export function currentStatus(lookbackMonths = 36, county: CaCounty = DEFAULT_COUNTY): CurrentStatus {
  const { rows, stepMonths } = historyFor(county);
  const latest = rows[rows.length - 1]!;
  // Rows are quarters or years, never months, so a window expressed in MONTHS
  // has to be converted. Slicing `lookbackMonths` rows made this a nine-year
  // lookback on a quarterly series and a 36-YEAR one on an annual county.
  const lookbackRows = Math.max(1, Math.round(lookbackMonths / stepMonths));
  const window = rows.slice(Math.max(0, rows.length - lookbackRows));

  let peak = window[0]!;
  for (const r of window) if (r[1] > peak[1]) peak = r;

  let consecutiveDeclines = 0;
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i]![1] < rows[i - 1]![1]) consecutiveDeclines++;
    else break;
  }

  const trailingRows = Math.max(2, Math.round(12 / stepMonths));
  const trailing12 = rows.slice(-trailingRows).map((r, i, arr) => {
    const prevIndex = i === 0 ? rows[rows.length - trailingRows - 1]?.[1] : arr[i - 1]![1];
    return {
      month: r[0],
      index: r[1],
      changePercent: prevIndex ? ((r[1] - prevIndex) / prevIndex) * 100 : 0,
    };
  });

  return {
    month: latest[0],
    index: latest[1],
    rate: latest[2] / 100,
    recentPeakMonth: peak[0],
    recentPeakIndex: peak[1],
    percentOffRecentPeak: ((latest[1] - peak[1]) / peak[1]) * 100,
    consecutiveDeclines,
    periodLabel: stepMonths === 12 ? "annual" : "quarterly",
    periodNoun: stepMonths === 12 ? "year" : "quarter",
    trailing12,
    openDecline: findDrawdowns(10, county).find((d) => d.inProgress) ?? null,
  };
}

/** The cheapest and most expensive months to have bought, measured by payment. */
export function paymentExtremes(county: CaCounty = DEFAULT_COUNTY, anchorPrice?: number, downPercent = 0.2) {
  const series = buildSeries(county, anchorPrice, downPercent);
  let cheapest = series[0]!;
  let priciest = series[0]!;
  for (const p of series) {
    if (p.payment < cheapest.payment) cheapest = p;
    if (p.payment > priciest.payment) priciest = p;
  }
  return { cheapest, priciest, latest: series[series.length - 1]! };
}

// ---------------------------------------------------------------------------
// The actual question: is waiting worth it?
// ---------------------------------------------------------------------------

export interface WaitScenarioInput {
  /** How far prices fall, as a positive percent. 20 means a 20% drop. */
  crashDepthPercent: number;
  /** How many months until the bottom, which is also when you buy. */
  monthsToBottom: number;
  /** The rate you expect at the bottom, as a decimal. */
  rateAtBottom: number;
}

/** 123 months as "10 years 3 months". */
export function yearsAndMonths(totalMonths: number): string {
  const y = Math.floor(totalMonths / 12);
  const m = Math.round(totalMonths - y * 12);
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return [y > 0 ? part(y, "year") : "", m > 0 || y === 0 ? part(m, "month") : ""].filter(Boolean).join(" ");
}

/** What the waiting comparison totals up after the purchase, in months. */
export const WAIT_MONTHS_AFTER_PURCHASE = 60;

interface WaitPurchase {
  price: number;
  down: number;
  loan: number;
  closingCosts: number;
  /** Principal, interest, property tax, insurance and any mortgage insurance: what leaves the account. */
  monthlyPayment: number;
  /** Interest, property tax, insurance, upkeep and any HOA, less tax relief. Principal is not a cost. */
  monthlyOwnershipCost: number;
  /** First-year property tax. */
  propertyTax: number;
  /** Mortgage insurance in the first year, per month. Zero when there is none. */
  mortgageInsuranceMonthly: number;
  /** HOA dues per month, as entered. */
  hoaMonthly: number;
}

export interface WaitScenarioResult {
  buyNow: WaitPurchase;
  buyLater: WaitPurchase;
  /** Permanent annual property tax advantage from a lower Prop 13 basis. */
  propTaxSavingAnnual: number;
  /** Rent paid from today to the bottom. */
  rentPaidWhileWaiting: number;
  /** What the house loses if you buy now and prices fall as specified. */
  paperLossIfBuyingNow: number;
  /** Dollars waiting is ahead of buying now (negative means behind) when you buy at the bottom. */
  positionAtBottom: number;
  /** The same, `horizonMonths` from today. */
  positionAtHorizon: number;
  horizonMonths: number;
  /** The same comparison if prices do not fall but keep rising at the assumed appreciation, at today's rate. */
  ifPricesKeepRising: { positionAtHorizon: number; appreciation: number };
  /** Month by month, from today to the horizon. */
  path: WaitingPoint[];
  verdict: string;
  /** The return on spare cash these figures assume, per year. */
  investmentReturn: number;
  /**
   * The same two results with nothing earned on spare cash, so a reader can see how much
   * they rest on the return. Null when the return is already 0%.
   */
  atZeroReturn: { positionAtHorizon: number; ifPricesKeepRising: number } | null;
}

interface PurchaseRun {
  /** What leaves the owner's account each month, net of tax relief and second-unit rent, and the rent it replaces. */
  monthly: ReadonlyArray<{ own: number; rent: number }>;
  /** Loan balance after `m` payments. */
  balance: (m: number) => number;
  /** Deposit, closing costs and prepaid tax and insurance handed over on the day. */
  cashAtClosing: number;
  /** Returned when the house is sold, without interest. */
  escrow: number;
  /** Return on cash either path does not spend, per month. */
  monthlyReturn: number;
  purchase: WaitPurchase;
}

/**
 * `valueAt` is the house's value path when the scenario fixes it (a fall to the bottom,
 * then flat), so upkeep follows the scenario. Left out, the house appreciates.
 */
function runPurchase(
  scenario: ScenarioInput,
  market: MarketAssumptions,
  months: number,
  valueAt?: (monthsElapsed: number) => number
): PurchaseRun {
  const bridge = bridgeScenario(scenario, evaluateScenario(scenario), market);
  const input = bridge.itemised;
  const r = compareRentVsBuy({ ...input, years: Math.ceil(months / 12) + 1, ...(valueAt ? { homeValueAt: valueAt } : {}) });
  const closing = input.closingCosts;
  const escrow = input.escrowDeposit ?? 0;
  const f = r.firstYear;
  const mi = f.mortgageInsurance;
  const pi = monthlyPayment(input.loanAmount, input.interestRate, input.termYears);
  return {
    monthly: r.monthly,
    balance: (m) => balanceAfter(input.loanAmount, input.interestRate, input.termYears, m),
    cashAtClosing: input.downPaymentAmount + closing + escrow,
    escrow,
    monthlyReturn: Math.pow(1 + input.investmentReturn, 1 / 12) - 1,
    purchase: {
      price: input.purchasePrice,
      down: input.downPaymentAmount,
      loan: input.loanAmount,
      closingCosts: closing,
      monthlyPayment: pi + input.monthlyCarryingCosts + mi / 12,
      monthlyOwnershipCost: (f.interestPaid + f.carryingAndMaintenance + mi - f.taxRelief) / 12,
      propertyTax: input.tax?.propertyTax ?? 0,
      mortgageInsuranceMonthly: mi / 12,
      hoaMonthly: scenario.hoaMonthly,
    },
  };
}

/**
 * Compare buying today against waiting for a specified downturn.
 *
 * Both purchases are run by the same code as the rent-vs-buy panel. The two paths
 * share one monthly budget, and whatever one does not spend earns the same return
 * the rent-vs-buy panel uses, so the two panels cannot disagree about who is ahead.
 *
 * "Ahead" is the difference in net worth: cash on hand, plus the house less its loan.
 * Once both paths own the same house its value cancels. Prices do not move after the
 * bottom, and upkeep follows that: the buy-now house falls linearly to the bottom and stays
 * there, the later buyer's house stays flat. The rival case is prices that keep rising at the rent-vs-buy appreciation.
 */
export function evaluateWaiting(
  scenario: ScenarioInput,
  market: MarketAssumptions,
  wait: WaitScenarioInput
): WaitScenarioResult {
  // The existing calculation, run again with a 0% return, so both figures come from one code path.
  const zero = market.investmentReturn !== 0 ? evaluateWaitingAt(scenario, { ...market, investmentReturn: 0 }, wait, null) : null;
  return evaluateWaitingAt(scenario, market, wait, zero);
}

function evaluateWaitingAt(
  scenario: ScenarioInput,
  market: MarketAssumptions,
  wait: WaitScenarioInput,
  zero: WaitScenarioResult | null
): WaitScenarioResult {
  const { crashDepthPercent, monthsToBottom, rateAtBottom } = wait;
  const T = Math.max(1, Math.round(monthsToBottom));
  const horizon = T + WAIT_MONTHS_AFTER_PURCHASE;

  const position = (later: ScenarioInput, priceFall: number, falls: boolean) => {
    // In the fall case the buy-now house loses `priceFall` in a straight line to the bottom and
    // then stays put, and the later buyer's house stays put. Upkeep follows those values. In the
    // no-fall case both houses keep appreciating, which is what the rent-versus-buy panel assumes.
    const now = runPurchase(
      scenario,
      market,
      horizon,
      falls ? (m) => scenario.purchasePrice - (priceFall * Math.min(m, T)) / T : undefined
    );
    const after = runPurchase(later, market, WAIT_MONTHS_AFTER_PURCHASE, falls ? () => later.purchasePrice : undefined);
    // The waiter starts holding the cash the owner handed over, then keeps or covers the
    // difference every month, and pays the second purchase out of it.
    let cash = now.cashAtClosing;
    let rentPaid = 0;
    const at: number[] = [];
    for (let m = 0; m <= horizon; m++) {
      if (m === T + 1) cash -= after.cashAtClosing;
      if (m > 0) {
        const waiting = m <= T ? now.monthly[m - 1]!.rent : after.monthly[m - 1 - T]!.own;
        cash = cash * (1 + now.monthlyReturn) + now.monthly[m - 1]!.own - waiting;
        if (m <= T) rentPaid += waiting;
      }
      at.push(
        m <= T
          ? cash - (scenario.purchasePrice - (priceFall * m) / T - now.balance(m) + now.escrow)
          : cash + now.balance(m) - after.balance(m - T) + after.escrow - now.escrow
      );
    }
    return { now, after, at, rentPaid };
  };

  const laterScenario: ScenarioInput = {
    ...scenario,
    purchasePrice: scenario.purchasePrice * (1 - crashDepthPercent / 100),
    interestRate: rateAtBottom,
    downPayment: { kind: "percent", value: downShare(scenario) },
  };
  const fallDollars = scenario.purchasePrice - laterScenario.purchasePrice;
  const p = position(laterScenario, fallDollars, true);
  const risen = scenario.purchasePrice * Math.pow(1 + market.homeAppreciation, T / 12);
  const level = position({ ...scenario, purchasePrice: risen, downPayment: laterScenario.downPayment }, scenario.purchasePrice - risen, false);

  const path: WaitingPoint[] = p.at.map((value, month) => ({ month, value }));

  const positionAtHorizon = p.at[horizon]!;
  const levelAtHorizon = level.at[horizon]!;
  const side = (n: number) => `${money(Math.abs(n))} ${n >= 0 ? "ahead of" : "behind"}`;
  const verdict =
    `If prices fall ${crashDepthPercent}% over ${T} months and rates reach ${(rateAtBottom * 100).toFixed(2)}%, ` +
    `waiting leaves you ${side(positionAtHorizon)} buying now ${yearsAndMonths(horizon)} from today, ` +
    `counting ${(market.investmentReturn * 100).toFixed(1)}% a year on money not spent; ` +
    `if prices do not fall and keep rising ${(market.homeAppreciation * 100).toFixed(1)}% a year at today's rate, ` +
    `it leaves you ${side(levelAtHorizon)} buying now. ` +
    `The first holds only if the fall arrives at that size and on that schedule.` +
    (zero
      ? ` Both depend on spare cash earning ${(market.investmentReturn * 100).toFixed(1)}% a year. At 0% the first leaves you ` +
        `${side(zero.positionAtHorizon)} buying now and the second ${side(zero.ifPricesKeepRising.positionAtHorizon)} buying now.`
      : "");

  return {
    buyNow: p.now.purchase,
    buyLater: p.after.purchase,
    propTaxSavingAnnual: p.now.purchase.propertyTax - p.after.purchase.propertyTax,
    rentPaidWhileWaiting: p.rentPaid,
    paperLossIfBuyingNow: fallDollars,
    positionAtBottom: p.at[T]!,
    positionAtHorizon,
    horizonMonths: horizon,
    ifPricesKeepRising: { positionAtHorizon: levelAtHorizon, appreciation: market.homeAppreciation },
    path,
    verdict,
    investmentReturn: market.investmentReturn,
    atZeroReturn: zero
      ? { positionAtHorizon: zero.positionAtHorizon, ifPricesKeepRising: zero.ifPricesKeepRising.positionAtHorizon }
      : null,
  };
}

/**
 * The sentences under the two result cards. Each names the conditions the figure rests on,
 * including the return on spare cash at the visitor's own value, and gives the result at 0%
 * unless the return is already 0%.
 */
export function waitingCardNotes(
  r: WaitScenarioResult,
  wait: WaitScenarioInput
): { fall: string; level: string } {
  const signed = (n: number) => `${n >= 0 ? "+" : "-"}${money(Math.abs(n))}`;
  const earns = `spare cash earns ${(r.investmentReturn * 100).toFixed(1)}% a year`;
  const atZero = (n: number | undefined) => (r.atZeroReturn && n !== undefined ? ` At 0% it would be ${signed(n)}.` : "");
  const span = yearsAndMonths(r.horizonMonths);
  const months = Math.max(1, Math.round(wait.monthsToBottom));
  return {
    fall:
      `Waiting against buying now, ${span} from today. It holds only if prices fall ${wait.crashDepthPercent}% over ${months} months, ` +
      `rates reach ${(wait.rateAtBottom * 100).toFixed(2)}%, and ${earns}.${atZero(r.atZeroReturn?.positionAtHorizon)}`,
    level:
      `Waiting against buying now, ${span} from today. It holds only if prices rise ${(r.ifPricesKeepRising.appreciation * 100).toFixed(1)}% a year ` +
      `(the rent-vs-buy assumption), rates stay where they are, and ${earns}.${atZero(r.atZeroReturn?.ifPricesKeepRising)}`,
  };
}

function downShare(s: ScenarioInput): number {
  return s.downPayment.kind === "percent" ? s.downPayment.value : s.purchasePrice > 0 ? s.downPayment.value / s.purchasePrice : 0;
}

/** One point on the waiting chart: dollars waiting is ahead of buying now, by month from today. */
export interface WaitingPoint {
  month: number;
  value: number;
}

export function waitingPath(result: WaitScenarioResult): WaitingPoint[] {
  return result.path;
}

export interface CrashPreset {
  id: string;
  label: string;
  depthPercent: number;
  monthsToBottom: number;
  rateAtBottom: number;
  basis: string;
}

/**
 * Scenario presets derived from what actually happened, not from a hunch.
 *
 * The default is deliberately the SHALLOWEST real decline rather than an average
 * of them. Averaging a 12.5% event and a 41.9% event produces a ~27% "typical
 * crash" that has never once occurred, and dressing up a two-item sample as a
 * central tendency is exactly the kind of false precision this project exists to
 * avoid. The worst case is offered as its own preset so the severe tail is one
 * click away rather than baked into the default.
 *
 * Everything here is per county and NOTHING may be hardcoded from San Diego's
 * record. Three separate strings used to be: "the milder of the two declines"
 * (at the time, 17 counties had one decline and 16 had three), "the 2008 crash was 42%" (24
 * counties fell further than the 50% this preset offers), and "74 months, twice
 * as long as 2006-09" (San Diego's own figures are 63 months and 1.6x). All of
 * them are derived now.
 */
export function crashPresets(county: CaCounty = DEFAULT_COUNTY): CrashPreset[] {
  const { rows, place } = historyFor(county);
  const drops = findDrawdowns(10, county);
  const rateAtTroughOf = (d: (typeof drops)[number]) => {
    const row = rows.find((r) => r[0] === d.troughMonth);
    return row ? row[2] / 100 : 0.05;
  };

  const sorted = [...drops].sort((a, b) => b.depthPercent - a.depthPercent);
  const mild = sorted[0]!;
  const severe = sorted[sorted.length - 1]!;
  const n = sorted.length;

  // A decline whose trough is the newest reading has not been shown to have
  // bottomed. Say "still falling" rather than announcing a bottom that has not
  // happened.
  const bottomPhrase = (d: Drawdown) =>
    d.inProgress ? `and still falling as of ${d.troughMonth}` : `bottoming ${d.troughMonth}`;

  // The longest decline on record, which is what "long stagnation" should be
  // anchored to. Not always the deepest one.
  const longest = [...drops].sort((a, b) => b.monthsPeakToTrough - a.monthsPeakToTrough)[0]!;
  const shortest = [...drops].sort((a, b) => a.monthsPeakToTrough - b.monthsPeakToTrough)[0]!;
  const stretchFactor = shortest.monthsPeakToTrough > 0 ? longest.monthsPeakToTrough / shortest.monthsPeakToTrough : 1;

  const worstDepth = Math.abs(severe.depthPercent);
  // "Worse than" has to actually be worse than this county's own record. In
  // Merced the record is 65.7%, so a flat 50% would have been the mild case.
  const tailDepth = Math.max(50, Math.ceil((worstDepth + 8) / 5) * 5);

  const declineCount =
    n === 1 ? "the only decline over 10% in the record" : n === 2 ? "the milder of the two declines on record" : `the shallowest of the ${n} declines on record`;

  const real: CrashPreset[] =
    n === 1
      ? [
          {
            id: "mild",
            label: `Repeat of ${mild.peakMonth.slice(0, 4)}`,
            depthPercent: Math.round(worstDepth),
            monthsToBottom: mild.monthsPeakToTrough,
            rateAtBottom: rateAtTroughOf(mild),
            basis: `The only decline over 10% in ${place}'s record: ${worstDepth.toFixed(1)}% over ${mild.monthsPeakToTrough} months, ${bottomPhrase(mild)}. Rates ${mild.inProgress ? "there" : "at that trough"} averaged ${(rateAtTroughOf(mild) * 100).toFixed(2)}%. One event is not a distribution: an anecdote with a date on it.`,
          },
        ]
      : [
          {
            id: "mild",
            label: `Repeat of ${mild.peakMonth.slice(0, 4)}`,
            depthPercent: Math.round(Math.abs(mild.depthPercent)),
            monthsToBottom: mild.monthsPeakToTrough,
            rateAtBottom: rateAtTroughOf(mild),
            basis: `In ${place}, ${declineCount}: ${Math.abs(mild.depthPercent).toFixed(1)}% over ${mild.monthsPeakToTrough} months, ${bottomPhrase(mild)}. Rates ${mild.inProgress ? "there" : "at that trough"} averaged ${(rateAtTroughOf(mild) * 100).toFixed(2)}%.`,
          },
          {
            id: "severe",
            label: `Repeat of ${severe.peakMonth.slice(0, 4)}`,
            depthPercent: Math.round(worstDepth),
            monthsToBottom: severe.monthsPeakToTrough,
            rateAtBottom: rateAtTroughOf(severe),
            basis: `${place}'s worst decline on record: ${worstDepth.toFixed(1)}% over ${severe.monthsPeakToTrough} months, ${bottomPhrase(severe)}. Rates had fallen to ${(rateAtTroughOf(severe) * 100).toFixed(2)}% by then. The crash and the rate relief arrived together.`,
          },
        ];

  return [
    ...real,
    {
      id: "soft",
      label: "No crash, rates ease",
      depthPercent: 0,
      monthsToBottom: 18,
      rateAtBottom: 0.055,
      basis:
        "A path with flat prices and slowly falling rates, as a mild case. It is a scenario to test against, not a forecast.",
    },
    {
      id: "stagflation",
      label: "Prices fall, rates rise",
      depthPercent: 20,
      monthsToBottom: 36,
      rateAtBottom: 0.095,
      basis:
        "The scenario that breaks the 'just wait' thesis: a real decline with no rate relief. A hypothetical, not a prediction: the early 1980s paired high rates with weak prices, though the FHFA metro series for those years contains single-quarter spikes, so treat that parallel loosely. It turns a 20% discount into almost nothing.",
    },
    {
      id: "recession",
      label: "Recession, overvalued market",
      depthPercent: 20,
      monthsToBottom: 30,
      rateAtBottom: 0.05,
      basis:
        "A recession case: a 20% decline with rates falling. Coastal California screens as overvalued on price-to-income by this site's own numbers, so this is a plausible bear case, not a fringe one.",
    },
    {
      id: "worse-than-2008",
      label: `Worse than ${severe.peakMonth.slice(0, 4)}`,
      depthPercent: tailDepth,
      monthsToBottom: 48,
      rateAtBottom: 0.04,
      basis: `Beyond anything in ${place}'s record, whose worst was ${worstDepth.toFixed(1)}% from the ${severe.peakMonth.slice(0, 4)} peak. Here because you asked for the tail, not because the data points here: it needs a shock bigger than the subprime collapse, and ${DELINQUENCY_CONTEXT}`,
    },
    {
      id: "japan",
      label: "Long stagnation",
      depthPercent: 15,
      monthsToBottom: Math.min(120, longest.monthsPeakToTrough),
      rateAtBottom: 0.045,
      basis:
        `Not a crash, a grind: prices drift down while rates ease, the way Japan after 1991 and California through the 1990s did. ` +
        (n > 1
          ? `${place}'s ${longest.peakMonth.slice(0, 4)} decline took ${longest.monthsPeakToTrough} months to bottom, ${stretchFactor.toFixed(1)}x as long as its ${shortest.peakMonth.slice(0, 4)} one.`
          : `${place}'s ${longest.peakMonth.slice(0, 4)} decline took ${longest.monthsPeakToTrough} months to bottom.`),
    },
  ];
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The newest delinquency reading, with its date. Derived from the series. */
const DELINQUENCY_CONTEXT = (() => {
  const [latestMonth, latest] = MORTGAGE_DELINQUENCY[MORTGAGE_DELINQUENCY.length - 1]!;
  const label = `${MONTH_NAMES[Number(latestMonth.slice(5, 7)) - 1]} ${latestMonth.slice(0, 4)}`;
  return `national mortgage delinquency in this site's series was ${latest.toFixed(2)}% in ${label}.`;
})();

/** Shown wherever a county's early declines are listed. */
export const SPIKE_CAVEAT =
  "Some early-1980s declines in the FHFA metro series come from single-quarter data spikes, so the earliest declines on record may look deeper than they were.";

/** The preset the UI opens on. See crashPresets() for why it's the mild one. */
export function defaultCrashPreset(county: CaCounty = DEFAULT_COUNTY): CrashPreset {
  return crashPresets(county)[0]!;
}

/**
 * What the historical record actually supports, stated as bounded claims rather
 * than a forecast. Rendered directly into the UI so the caveats travel with the
 * numbers.
 */
export function historicalContext(county: CaCounty = DEFAULT_COUNTY, latestRate?: LatestRate | null) {
  const { rows, place, stepMonths } = historyFor(county);
  const drops = findDrawdowns(10, county);
  const worst = drops.reduce((a, b) => (b.depthPercent < a.depthPercent ? b : a), drops[0]!);
  const status = currentStatus(36, county);
  const extremes = paymentExtremes(county);

  // "Price is not payment" used to quote San Diego's 2.84% and 6.24% at every
  // county. Derive it instead: the month with the highest PRICE against the
  // month with the highest PAYMENT. When those are different months, the point
  // makes itself.
  const series = buildSeries(county);
  let dearestPrice = series[0]!;
  for (const p of series) if (p.price > dearestPrice.price) dearestPrice = p;
  const dearestPayment = extremes.priciest;
  // The record ends at its last data period. At the latest published rate the
  // same house can cost more a month than any period on it, which is what the
  // "dearest time to OWN" line has to say beside the record's own answer.
  const lastPeriod = series[series.length - 1]!;
  const atLatest = latestRate ? monthlyPayment(lastPeriod.price * 0.8, latestRate.rate, 30) : null;
  const latestClause =
    atLatest === null
      ? ""
      : ` At ${latestRateLabel(latestRate!)}, ${LATEST_RATE_ESTIMATE}, the latest typical house would cost ` +
        `${money(atLatest)} a month, ${atLatest > dearestPayment.payment ? "above" : "below"} the record's dearest ` +
        `${money(dearestPayment.payment)}.`;
  // Two quarters of one year are named as quarters; "2026 ... not 2026" says nothing.
  const sameYear = dearestPrice.month.slice(0, 4) === dearestPayment.month.slice(0, 4);
  const when = (month: string) => (sameYear ? recordPeriod(stepMonths, month) : month.slice(0, 4));
  const decline = `And recessions that push prices down are also when the Fed has tended to cut rates.`;
  const priceNotPayment =
    dearestPrice.month === dearestPayment.month
      ? `Price is not payment. The rate decides as much as the sticker does. ${place}'s dearest time both to buy and ` +
        `to own in the record was ${recordPeriod(stepMonths, dearestPayment.month)}.${latestClause} ${decline}`
      : `Price is not payment. ${place}'s dearest time to BUY in the record was ${when(dearestPrice.month)} at ` +
        `${money(dearestPrice.price)}, but its dearest time to OWN in the record was ${when(dearestPayment.month)}: the same ` +
        `house at ${money(dearestPayment.price)} and ${(dearestPayment.rate * 100).toFixed(2)}%, not ` +
        `${(dearestPrice.rate * 100).toFixed(2)}%.${latestClause} ${decline}`;

  const declineCaveat =
    drops.length === 1
      ? `One decline over 10% in ${yearsOfData(rows)} years is an anecdote, not a sample. Anyone who claims to know what happens next is selling something.`
      : `${drops.length} declines over 10% in ${yearsOfData(rows)} years is not a sample you can forecast from. Anyone who claims to know what happens next is selling something.`;

  return {
    place,
    // n rows span n-1 steps. Counting the row count overstated every record by
    // one period, so "50 years" was really 49 and change.
    yearsOfData: yearsOfData(rows),
    declines: drops,
    worst,
    status,
    extremes,
    caveats: [
      declineCaveat,
      ...(drops.some((d) => d.peakMonth < "1984") ? [SPIKE_CAVEAT] : []),
      priceNotPayment,
      "You have to still have a job at the bottom. California unemployment more than doubled last time; the people who bought the dip were the ones whose income held.",
      "Credit tightens exactly when prices fall. In 2009 many lenders tightened and asked for larger down payments; FHA at 3.5% and VA at zero stayed open.",
      "In California, buying lower is permanent: Prop 13 locks your assessed value to your price and caps its growth at 2% a year (or inflation, if lower), so a cheaper entry keeps paying you back for as long as you own.",
    ],
  };
}

/** The line above the price charts: how far the series runs, and when we looked. */
export function dataThroughNote(county: CaCounty): string {
  const { rows, stepMonths } = historyFor(county);
  return (
    `County price data here runs through ${recordPeriod(stepMonths, rows[rows.length - 1]![0])}, ` +
    `the newest our source had when we last fetched it on ${longDate(HISTORY_FETCHED)}. Newer figures may differ.`
  );
}

/** What the latest reading says about whether prices are falling. */
export function fallingNote(
  status: Pick<CurrentStatus, "consecutiveDeclines" | "percentOffRecentPeak" | "month" | "openDecline">,
): string {
  const { consecutiveDeclines, percentOffRecentPeak, month, openDecline } = status;
  // The card's percentage is against a 36-month peak. A decline that began before
  // that window can be past 10% while the card shows less.
  if (openDecline && percentOffRecentPeak > -10) {
    return (
      `Counted from its peak in ${longMonth(openDecline.peakMonth)} it is down ` +
      `${Math.abs(openDecline.depthPercent).toFixed(1)}%, past the 10% this page counts as a decline.`
    );
  }
  if (percentOffRecentPeak <= -10) return "That is already past the 10% this page counts as a decline.";
  if (percentOffRecentPeak <= -1) return "Real, but short of the 10% this page counts as a decline.";
  if (consecutiveDeclines > 0) return "That is still a very small dip.";
  return `Through ${longMonth(month)}, this index was not falling.`;
}
