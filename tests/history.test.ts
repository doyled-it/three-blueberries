import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildSeries,
  crashPresets,
  currentStatus,
  defaultCrashPreset,
  evaluateWaiting,
  waitingCardNotes,
  yearsAndMonths,
  waitingPath,
  findDrawdowns,
  historicalContext,
  paymentExtremes,
} from "../lib/history.ts";
import { BEST_REFI, REFI_WINDOW, compareToCohort, incomeLadder, refinanceOpportunity } from "../lib/cohort.ts";
import {
  AFFORDABILITY_EFFORT,
  BUYING_POWER_CAVEAT,
  affordablePriceAt,
  buyingPowerSeries,
  buyingPowerVerdict,
} from "../lib/buying-power.ts";
import { DEFAULT_ANCHOR_PRICE } from "../lib/history.ts";
import { monthlyPayment } from "../lib/amortization.ts";
import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { compareRentVsBuy } from "../lib/rent-vs-buy.ts";
import type { ScenarioInput } from "../lib/types.ts";
import { DEFAULT_COUNTY, historyFor, HISTORY_LATEST_MONTH } from "../lib/data/history.ts";

const SD = historyFor(DEFAULT_COUNTY);
const SD_HISTORY = SD.rows;
const HISTORY_LATEST_INDEX = SD_HISTORY[SD_HISTORY.length - 1]![1];
const HISTORY_LATEST_RATE = SD_HISTORY[SD_HISTORY.length - 1]![2];

test("the history series is well formed and monotonic in time", () => {
  assert.ok(SD_HISTORY.length > 190, "expected 190+ quarters of data");
  for (let i = 1; i < SD_HISTORY.length; i++) {
    assert.ok(SD_HISTORY[i]![0] > SD_HISTORY[i - 1]![0], `months out of order near ${SD_HISTORY[i]![0]}`);
  }
  for (const [month, index, rate] of SD_HISTORY) {
    assert.match(month, /^\d{4}-\d{2}$/);
    assert.ok(index > 0 && index < 10_000, `implausible index ${index} at ${month}`);
    assert.ok(rate > 0 && rate < 25, `implausible rate ${rate} at ${month}`);
  }
});

test("the 2006 crash is found with the right shape", () => {
  const drops = findDrawdowns(10);
  // FHFA's expanded-data index puts the peak in 2005 Q4 where Case-Shiller put
  // it in 2006. Same event, so look for the crash rather than for a month.
  const big = drops.find((d) => d.peakMonth >= "2005-01" && d.peakMonth <= "2007-12");
  assert.ok(big, "expected a drawdown peaking in the 2005-2007 bubble");
  // It fell about 42% to a 2009 trough. Case-Shiller measured -42%, FHFA -41.9%,
  // and that agreement is why the source swap was allowed to happen.
  assert.ok(big.depthPercent < -40 && big.depthPercent > -45, `unexpected depth ${big.depthPercent}`);
  assert.equal(big.troughMonth.slice(0, 4), "2009");
  assert.ok(big.monthsPeakToTrough > 30 && big.monthsPeakToTrough < 45);
  assert.ok(big.recoveredMonth, "the 2006 peak was eventually recovered");
  // Buying that peak meant more than a decade underwater.
  assert.ok(big.monthsUnderwater! > 120, `expected 10+ years underwater, got ${big.monthsUnderwater}`);
});

test("San Diego has crashed rarely. The sample is too small to forecast from", () => {
  const drops = findDrawdowns(10);
  assert.ok(drops.length <= 3, `expected at most 3 major declines in 39 years, got ${drops.length}`);
  assert.ok(drops.length >= 2, "expected at least the 1990s and 2000s declines");
});

test("drawdowns never overlap and always run peak before trough", () => {
  const drops = findDrawdowns(10);
  for (const d of drops) {
    assert.ok(d.peakMonth < d.troughMonth, `${d.peakMonth} should precede ${d.troughMonth}`);
    assert.ok(d.depthPercent < 0);
  }
  for (let i = 1; i < drops.length; i++) {
    assert.ok(drops[i]!.peakMonth > drops[i - 1]!.troughMonth, "drawdowns should not overlap");
  }
});

test("price is not payment: the 2021 peak cost about what the 2006 peak cost", () => {
  const series = buildSeries();
  const at = (m: string) => series.find((p) => p.month === m)!;
  const peak2006 = at("2006-06")!;
  const peak2021 = at("2021-09")!;

  // 2021 prices were far higher...
  assert.ok(peak2021.price > peak2006.price * 1.3, "2021 prices should be much higher than 2006");
  // ...but the payment was within 15%, because the rate was ~2.8% vs ~6.3%.
  const ratio = peak2021.payment / peak2006.payment;
  assert.ok(ratio > 0.85 && ratio < 1.15, `expected comparable payments, got ratio ${ratio.toFixed(2)}`);
});

test("payment extremes bracket today's payment sensibly", () => {
  const { cheapest, priciest, latest } = paymentExtremes();
  assert.ok(cheapest.payment < latest.payment);
  assert.ok(priciest.payment >= latest.payment);
  // The 2023 rate spike produced the worst payment in the series.
  assert.ok(priciest.month >= "2023-01", `expected the payment peak in the 2023+ era, got ${priciest.month}`);
});

test("current status reports the trailing window and decline streak", () => {
  const s = currentStatus();
  assert.equal(s.month, HISTORY_LATEST_MONTH);
  assert.equal(s.index, HISTORY_LATEST_INDEX);
  assert.equal(s.trailing12.length, 4, "a year of quarterly readings");
  assert.ok(s.percentOffRecentPeak <= 0, "cannot be above the recent peak by definition");
  assert.ok(s.consecutiveDeclines >= 0);
});

// --- The waiting question --------------------------------------------------

const waitScenario: ScenarioInput = {
  purchasePrice: 900_000,
  downPayment: { kind: "percent", value: 0.2 },
  loanType: "conventional",
  termYears: 30,
  interestRate: 0.0721,
  creditScore: 740,
  asOf: "2026-12-31",
  county: "San Diego",
  claimHomeownersExemption: true,
  hoaMonthly: 0,
  melloRoosAnnual: 0,
  household: { grossAnnualIncomes: [180_000], monthlyDebts: 0, size: 1 },
};
const waitMarket = { monthlyRent: 2_750, homeAppreciation: 0.054, rentGrowth: 0.035, investmentReturn: 0.07 };
const waiting = (crashDepthPercent: number, monthsToBottom: number, rateAtBottom: number) =>
  evaluateWaiting(waitScenario, waitMarket, { crashDepthPercent, monthsToBottom, rateAtBottom });
const ownNow = () => compareRentVsBuy(bridgeScenario(waitScenario, evaluateScenario(waitScenario), waitMarket).itemised);

test("waiting counts the ownership costs the rent-vs-buy panel counts, and principal is not one", () => {
  const r = waiting(25, 36, 0.06);
  const f = ownNow().firstYear;
  const expected = (f.interestPaid + f.carryingAndMaintenance + f.mortgageInsurance - f.taxRelief) / 12;
  assert.ok(Math.abs(r.buyNow.monthlyOwnershipCost - expected) < 0.01, `${r.buyNow.monthlyOwnershipCost} against ${expected}`);
  assert.ok(r.buyNow.monthlyOwnershipCost < r.buyNow.monthlyPayment, "the payment includes principal, the cost does not");
});

test("with nothing earned on spare cash, waiting is ahead by ownership cost minus rent plus the price fall", () => {
  const r = evaluateWaiting(waitScenario, { ...waitMarket, investmentReturn: 0 }, { crashDepthPercent: 25, monthsToBottom: 36, rateAtBottom: 0.06 });
  // Upkeep on the buy-now house follows the fall: 25% over 36 months, in a straight line.
  const fallPath = (m: number) => 900_000 - 225_000 * (Math.min(m, 36) / 36);
  const y3 = compareRentVsBuy({ ...bridgeScenario(waitScenario, evaluateScenario(waitScenario), waitMarket).itemised, homeValueAt: fallPath }).years[2]!;
  // Three years of owning (closing costs included) less three years of rent, plus the house falling 25%.
  const expected = y3.buyMoneyBurned - y3.rentMoneyBurned + 900_000 * 0.25;
  assert.ok(Math.abs(r.positionAtBottom - expected) < 1, `${r.positionAtBottom} against ${expected}`);
  assert.equal(r.rentPaidWhileWaiting, y3.rentMoneyBurned);
});

test("spare cash earns the rent-vs-buy return, so the two panels agree on who is ahead", () => {
  const flat = { ...waitMarket, homeAppreciation: 0 };
  const r = evaluateWaiting(waitScenario, flat, { crashDepthPercent: 0, monthsToBottom: 36, rateAtBottom: 0.0721 });
  const bridged = bridgeScenario(waitScenario, evaluateScenario(waitScenario), flat).itemised;
  const y3 = compareRentVsBuy(bridged).years[2]!;
  // The rent-vs-buy net worth gap, without the selling costs: here both paths end up owning the house.
  const expected = y3.rentNetWorth - y3.buyNetWorth - (bridged.sellingCostRate ?? 0) * y3.homeValue;
  assert.ok(Math.abs(r.positionAtBottom - expected) < 1, `${r.positionAtBottom} against ${expected}`);
  assert.match(r.verdict, /counting 7\.0% a year on money not spent/);
});

test("I3: the result carries the 0% return outcome, and the cards and verdict name the return and give it", () => {
  const set = { crashDepthPercent: 25, monthsToBottom: 36, rateAtBottom: 0.06 };
  const r = evaluateWaiting(waitScenario, waitMarket, set);
  const zero = evaluateWaiting(waitScenario, { ...waitMarket, investmentReturn: 0 }, set);
  assert.ok(r.atZeroReturn, "a visitor at 7% gets the 0% figures");
  assert.equal(r.atZeroReturn!.positionAtHorizon, zero.positionAtHorizon);
  assert.equal(r.atZeroReturn!.ifPricesKeepRising, zero.ifPricesKeepRising.positionAtHorizon);
  assert.equal(zero.atZeroReturn, null, "no repeat when the return is already 0%");

  const signed = (n: number) => `${n >= 0 ? "+" : "-"}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
  const notes = waitingCardNotes(r, set);
  assert.match(notes.fall, /It holds only if prices fall 25% over 36 months, rates reach 6\.00%, and spare cash earns 7\.0% a year\./);
  assert.ok(notes.fall.includes(`At 0% it would be ${signed(zero.positionAtHorizon)}.`), notes.fall);
  assert.match(notes.level, /spare cash earns 7\.0% a year/);
  assert.ok(notes.level.includes(`At 0% it would be ${signed(zero.ifPricesKeepRising.positionAtHorizon)}.`), notes.level);
  assert.match(r.verdict, /spare cash earning 7\.0% a year/);
  assert.ok(r.verdict.includes(signed(zero.positionAtHorizon).slice(1)), r.verdict);
  assert.ok(r.verdict.includes(signed(zero.ifPricesKeepRising.positionAtHorizon).slice(1)), r.verdict);

  const flat = waitingCardNotes(zero, set);
  assert.doesNotMatch(flat.fall, /At 0%/);
  assert.doesNotMatch(flat.level, /At 0%/);
  assert.doesNotMatch(zero.verdict, /At 0%/);
  assert.match(flat.fall, /spare cash earns 0\.0% a year/);
});

test("second-unit rent counts for the owner in the waiting comparison too", () => {
  const at = (monthlyRentalIncome: number) =>
    evaluateWaiting(
      waitScenario,
      { ...waitMarket, investmentReturn: 0, monthlyRentalIncome },
      { crashDepthPercent: 25, monthsToBottom: 36, rateAtBottom: 0.06 }
    ).positionAtBottom;
  assert.ok(Math.abs(at(0) - at(1_000) - 36_000) < 1, `${at(0)} against ${at(1_000)}`);
});

test("buying again at the bottom pays closing costs a second time, on the lower price", () => {
  const r = waiting(25, 36, 0.06);
  const later = { ...waitScenario, purchasePrice: 675_000, interestRate: 0.06 };
  const laterOwn = compareRentVsBuy(bridgeScenario(later, evaluateScenario(later), waitMarket).itemised);
  assert.ok(r.buyLater.closingCosts > 10_000);
  assert.ok(Math.abs(r.buyLater.closingCosts - laterOwn.firstYear.closingCosts) < 1);
});

test("the result names what has to be true, and what waiting costs if prices keep rising", () => {
  const r = waiting(25, 36, 0.06);
  assert.match(r.verdict, /If prices fall 25% over 36 months and rates reach 6\.00%/);
  assert.match(r.verdict, /if prices do not fall and keep rising 5\.4% a year/);
  assert.ok(Number.isFinite(r.ifPricesKeepRising.positionAtHorizon));
  assert.ok(r.ifPricesKeepRising.positionAtHorizon < r.positionAtHorizon, "rising prices make waiting worse than a fall does");
});

test("the same fall at a much higher rate at the bottom leaves waiting worse off", () => {
  assert.ok(waiting(20, 36, 0.1).positionAtHorizon < waiting(20, 36, 0.06).positionAtHorizon);
});

test("Prop 13 gives the later purchase a permanently lower property tax", () => {
  assert.ok(waiting(30, 36, 0.06).propTaxSavingAnnual > 2_000);
});

test("there is no separate savings stream and no principal in the cost of waiting", () => {
  const r = waiting(25, 36, 0.06) as unknown as Record<string, unknown>;
  assert.ok(!("monthlySavings" in r));
  assert.ok(!("equityBuiltIfBuyingNow" in r));
});

test("the waiting chart ends where the result says it does", () => {
  const months = 36;
  const r = waiting(25, months, 0.06);
  const path = waitingPath(r);
  assert.ok(Math.abs(path.find((p) => p.month === months)!.value - r.positionAtBottom) < 1);
  assert.ok(Math.abs(path[path.length - 1]!.value - r.positionAtHorizon) < 1);
  assert.equal(path[0]!.month, 0);
});

test("historical context ships its caveats alongside its numbers", () => {
  const ctx = historicalContext();
  assert.ok(ctx.yearsOfData >= 38);
  assert.ok(ctx.caveats.length >= 4);
  assert.ok(ctx.caveats.some((c) => /Price is not payment/i.test(c)));
  assert.ok(ctx.caveats.some((c) => /still have a job/i.test(c)));
  assert.ok(ctx.caveats.some((c) => /Prop 13/i.test(c)));
});

// --- Cohort comparison -----------------------------------------------------

test("an earlier buyer of the same house pays dramatically less", () => {
  const c = compareToCohort({
    currentPrice: 1_200_000,
    currentRate: 0.0666,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: "2019-06",
    refinancedRate: 0.0275,
  });
  assert.ok(c);
  assert.ok(c.priceThen < 1_200_000, "the same house cost less in 2019");
  assert.ok(c.totalAdvantage > 3_000, `expected a large monthly gap, got ${c.totalAdvantage}`);
  assert.ok(c.rateAdvantage > 0 && c.prop13Advantage > 0 && c.priceAdvantage > 0);
});

test("Minor 2: the homeowners' exemption comes off the visitor's tax and the earlier buyer's, when claimed", () => {
  const base = {
    currentPrice: 1_200_000,
    currentRate: 0.0666,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: "2019-06",
    refinancedRate: 0.0275,
  };
  const without = compareToCohort(base)!;
  const claimed = compareToCohort({ ...base, claimHomeownersExemption: true })!;
  assert.ok(Math.abs(claimed.yourPayment.propertyTax - ((1_200_000 - 7_000) * 0.0115) / 12) < 1e-6, String(claimed.yourPayment.propertyTax));
  assert.ok(Math.abs(claimed.theirPayment.propertyTax - ((without.assessedValueNow - 7_000) * 0.0115) / 12) < 1e-6);
  assert.ok(Math.abs(without.yourPayment.propertyTax - (1_200_000 * 0.0115) / 12) < 1e-6, "not claimed: unchanged");
});

test("the advantage decomposition adds up to the total", () => {
  const c = compareToCohort({
    currentPrice: 1_200_000,
    currentRate: 0.0666,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: "2015-01",
  })!;
  const summed = c.rateAdvantage + c.priceAdvantage + c.prop13Advantage;
  assert.ok(Math.abs(summed - c.totalAdvantage) < 0.01, `decomposition ${summed} != total ${c.totalAdvantage}`);
});

test("Prop 13 keeps the earlier buyer's assessed value far below market", () => {
  const c = compareToCohort({
    currentPrice: 1_200_000,
    currentRate: 0.0666,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: "2012-01",
  })!;
  assert.ok(c.assessedValueNow < 1_200_000, "their assessment lags the market");
  // 2% annual growth compounds slower than San Diego appreciated.
  assert.ok(c.assessedValueNow > c.priceThen, "but it does grow from their purchase price");
});

test("buying at the very latest month shows no advantage over yourself", () => {
  // Use the same rate the history series reports for that month, otherwise the
  // comparison is against a different rate and a gap is correct, not a bug.
  const c = compareToCohort({
    currentPrice: 1_200_000,
    currentRate: HISTORY_LATEST_RATE / 100,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: HISTORY_LATEST_MONTH,
  })!;
  assert.ok(Math.abs(c.totalAdvantage) < 1, `expected ~0 advantage, got ${c.totalAdvantage}`);
  assert.ok(Math.abs(c.assessedValueNow - 1_200_000) < 1, "a same-month buyer has no Prop 13 lag");
});

test("an unknown month returns null rather than guessing", () => {
  assert.equal(
    compareToCohort({
      currentPrice: 1_200_000,
      currentRate: 0.0666,
      downPercent: 0.2,
      propertyTaxRate: 0.0115,
      purchaseMonth: "1902-01",
    }),
    null
  );
});

test("the income ladder shows what a second earner is worth", () => {
  const ladder = incomeLadder(8_773, 0, 0.45);
  assert.equal(ladder[0]!.perEarner, ladder[0]!.totalRequired);
  assert.ok(ladder[1]!.perEarner < ladder[0]!.perEarner / 1.9, "splitting evenly roughly halves the per-person bar");
});

// --- Refinance modelling ---------------------------------------------------

test("the refinance rate is derived from the data, never hardcoded", () => {
  // Whatever the cheapest month in the window is, BEST_REFI must equal it.
  const window = SD_HISTORY.filter((r) => r[0] >= REFI_WINDOW.from && r[0] <= REFI_WINDOW.to);
  const trueMin = window.reduce((a, b) => (b[2] < a[2] ? b : a));
  assert.equal(BEST_REFI.month, trueMin[0]);
  assert.ok(Math.abs(BEST_REFI.rate - trueMin[2] / 100) < 1e-12);
  // Sanity: it should be the all-time low, under 3%.
  assert.ok(BEST_REFI.rate < 0.03, `expected a sub-3% record low, got ${BEST_REFI.rate}`);
});

test("only owners who predate the window get to refinance into it", () => {
  assert.ok(refinanceOpportunity("2003-06"), "a 2003 buyer could refinance");
  assert.ok(refinanceOpportunity("2019-06"), "a 2019 buyer could refinance");
  assert.equal(refinanceOpportunity("2023-06"), null, "a 2023 buyer missed it entirely");
  assert.equal(refinanceOpportunity(HISTORY_LATEST_MONTH), null);
});

test("REGRESSION: a refinance applies to the remaining balance, not the original loan", () => {
  // A 2003 buyer had paid down ~17 years before refinancing in late 2020.
  // Modelling the refi against the ORIGINAL loan amount overstates their payment
  // badly, which understates how much cheaper their life actually is.
  const refi = refinanceOpportunity("2003-06")!;
  const shared = { currentPrice: 1_200_000, currentRate: 0.0666, downPercent: 0.2, propertyTaxRate: 0.0115 };

  const correct = compareToCohort({
    ...shared,
    purchaseMonth: "2003-06",
    refinancedRate: refi.rate,
    refinanceMonth: refi.month,
  })!;
  // Without a refinanceMonth the function falls back to the original-loan model.
  const naive = compareToCohort({ ...shared, purchaseMonth: "2003-06", refinancedRate: refi.rate })!;

  assert.ok(
    correct.theirPayment.principalAndInterest < naive.theirPayment.principalAndInterest,
    "amortizing to the refi date must produce a smaller payment than refinancing the full original loan"
  );
  assert.ok(correct.totalAdvantage > naive.totalAdvantage, "and therefore a larger advantage");
});

test("the decomposition still sums to the total when a refinance is modelled", () => {
  const refi = refinanceOpportunity("2012-06")!;
  const c = compareToCohort({
    currentPrice: 1_200_000,
    currentRate: 0.0666,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    purchaseMonth: "2012-06",
    refinancedRate: refi.rate,
    refinanceMonth: refi.month,
  })!;
  const summed = c.rateAdvantage + c.priceAdvantage + c.prop13Advantage;
  assert.ok(Math.abs(summed - c.totalAdvantage) < 0.01, `decomposition ${summed} != total ${c.totalAdvantage}`);
  assert.equal(c.refinancedMonth, refi.month);
});

test("the advantage shrinks monotonically for more recent buyers", () => {
  const shared = { currentPrice: 1_200_000, currentRate: 0.0666, downPercent: 0.2, propertyTaxRate: 0.0115 };
  const advantages = [1995, 2003, 2012, 2019, 2023].map((y) => {
    const refi = refinanceOpportunity(`${y}-06`);
    return compareToCohort({
      ...shared,
      purchaseMonth: `${y}-06`,
      refinancedRate: refi?.rate,
      refinanceMonth: refi?.month,
    })!.totalAdvantage;
  });
  for (let i = 1; i < advantages.length; i++) {
    assert.ok(advantages[i]! < advantages[i - 1]!, `buying later should mean less advantage (index ${i})`);
  }
});

// --- Crash presets ---------------------------------------------------------

test("crash presets are derived from real drawdowns, not invented round numbers", () => {
  const presets = crashPresets();
  const drops = findDrawdowns(10);
  assert.ok(presets.length >= 3);

  for (const id of ["mild", "severe"]) {
    const p = presets.find((x) => x.id === id)!;
    const match = drops.find((d) => Math.round(Math.abs(d.depthPercent)) === p.depthPercent);
    assert.ok(match, `preset ${id} (${p.depthPercent}%) must correspond to a real decline`);
    assert.equal(p.monthsToBottom, match.monthsPeakToTrough);
  }
});

test("the default preset is the shallowest real decline, not an average of them", () => {
  const preset = defaultCrashPreset();
  const drops = findDrawdowns(10);
  const mildest = drops.reduce((a, b) => (b.depthPercent > a.depthPercent ? b : a));
  assert.equal(preset.depthPercent, Math.round(Math.abs(mildest.depthPercent)));
  // Averaging -12.5 and -41.9 would be ~27. A crash that has never happened.
  assert.notEqual(preset.depthPercent, 27);
  // The copy has to name the actual count. San Diego has three declines, so
  // "the milder of the two" was wrong here and in 33 other counties.
  assert.match(preset.basis, /milder of the two|shallowest of the \d+ declines|only decline over 10%/i);
});

test("every preset explains where its numbers came from", () => {
  for (const p of crashPresets()) {
    assert.ok(p.basis.length > 40, `preset ${p.id} needs a real explanation`);
    assert.ok(p.rateAtBottom > 0 && p.rateAtBottom < 0.2);
    assert.ok(p.monthsToBottom > 0);
  }
});

test("the severe preset reproduces the 2008 crash as it actually happened", () => {
  const severe = crashPresets().find((p) => p.id === "severe")!;
  assert.equal(severe.depthPercent, 42);
  // Rates had already fallen to the mid-4s by the 2009 trough. The crash and
  // the rate relief arrived together, which is the historically normal pattern.
  assert.ok(severe.rateAtBottom < 0.055, `expected sub-5.5% at the 2009 trough, got ${severe.rateAtBottom}`);
});

// --- Buying power: the thesis ----------------------------------------------

test("buying power holds effort constant and lets the affordable price float", () => {
  const s = buyingPowerSeries();
  for (const p of s) {
    // The affordable price must be exactly what a 30%-of-income payment buys.
    const budget = (p.income / 12) * AFFORDABILITY_EFFORT;
    const expected = affordablePriceAt(budget, p.rate);
    assert.ok(Math.abs(p.affordablePrice - expected) < 0.01, `mismatch at ${p.month}`);
  }
});

test("the affordable-price inversion round-trips through the payment formula", () => {
  // Whatever price the inversion returns, financing it must cost the budget.
  const budget = 4000;
  for (const rate of [0.03, 0.0666, 0.09]) {
    const price = affordablePriceAt(budget, rate);
    const payment = monthlyPayment(price * 0.8, rate, 30);
    assert.ok(Math.abs(payment - budget) < 0.01, `round-trip failed at ${rate}`);
  }
});

test("REGRESSION: rates move buying power as much as prices do", () => {
  // The whole thesis depends on this being a two-variable problem. Same income,
  // different rate, very different house.
  const cheap = affordablePriceAt(4000, 0.03);
  const dear = affordablePriceAt(4000, 0.08);
  assert.ok(cheap > dear * 1.5, "a 5-point rate swing should move buying power by more than half");
});

test("the record identifies when a median income stopped buying a median home", () => {
  const v = buyingPowerVerdict();
  assert.ok(v.lastAffordableMonth, "there was a window when it worked");
  // It closed after the post-crash bottom and has not reopened.
  assert.ok(v.lastAffordableMonth! > "2009-01");
  assert.ok(v.latest.purchasingRatio < 1, "it has not reopened");
});

test("buying power today is far below where the record started", () => {
  const v = buyingPowerVerdict();
  // Measured from 1984, where the income series starts, rather than from 1987.
  assert.ok(v.powerLost > 0.15, `expected a large loss, got ${v.powerLost}`);
  assert.ok(v.latest.yearsOfIncome > v.first.yearsOfIncome * 1.5, "years-of-income should have risen sharply");
  assert.ok(v.incomeNeededToday > v.latest.income, "restoring the old ratio requires more income");
});

test("the thesis copy states the relative claim, not just 'houses are expensive'", () => {
  const v = buyingPowerVerdict();
  assert.match(v.headline, /price-to-income multiple rose/i);
  // Both branches must say STATEWIDE. The falling branch dropped it, directly
  // above a panel that uses LOCAL income.
  assert.match(v.blueberries, /years of STATEWIDE median household income/i);
});

test("the buying-power caveat discloses the generous assumptions", () => {
  assert.match(BUYING_POWER_CAVEAT, /exclud(?:es|ing) tax, insurance/i);
  assert.match(BUYING_POWER_CAVEAT, /rule of thumb/i);
  assert.match(BUYING_POWER_CAVEAT, /not the most a lender would lend/i);
});

test("REGRESSION: stating old dollars in today's money leaves the ratio untouched", () => {
  // The chart can be shown either way. If the inflation adjustment moved the
  // headline findings, one of the two views would be lying.
  const nominal = buyingPowerVerdict();
  const real = buyingPowerSeries(DEFAULT_COUNTY, undefined, true);
  const nominalSeries = buyingPowerSeries(DEFAULT_COUNTY, undefined, false);

  for (let i = 0; i < real.length; i += 37) {
    assert.ok(
      Math.abs(real[i]!.purchasingRatio - nominalSeries[i]!.purchasingRatio) < 1e-9,
      `ratio drifted at ${real[i]!.month}`
    );
    assert.ok(Math.abs(real[i]!.yearsOfIncome - nominalSeries[i]!.yearsOfIncome) < 1e-9);
  }
  assert.ok(nominal.lastAffordableMonth);
});

test("old dollars really were worth more, so the adjustment does something", () => {
  const real = buyingPowerSeries(DEFAULT_COUNTY, undefined, true);
  const nominal = buyingPowerSeries(DEFAULT_COUNTY, undefined, false);
  // 1987 prices should roughly triple when restated in today's money.
  const factor = real[0]!.homePrice / nominal[0]!.homePrice;
  assert.ok(factor > 2.5 && factor < 3.5, `expected roughly 3x, got ${factor.toFixed(2)}`);
  // And the latest month should be essentially unchanged.
  assert.ok(Math.abs(real.at(-1)!.homePrice / nominal.at(-1)!.homePrice - 1) < 0.02);
});

test("REGRESSION: the caveat states the direction of its own bias correctly", () => {
  // It claimed that carrying income forward flat "if anything understates the
  // gap". It does the opposite: a flat income makes the affordable line too low,
  // so the gap comes out bigger than reality. The error survived from the first
  // commit and it flattered the argument the panel is making, which is the one
  // direction this project is not entitled to be wrong in.
  assert.match(BUYING_POWER_CAVEAT, /overstates the gap/i);
  assert.ok(!/understates the gap/i.test(BUYING_POWER_CAVEAT));

  // And prove the direction rather than trusting the sentence: a higher income
  // must produce a SMALLER shortfall, so holding income down inflates it.
  const series = buyingPowerSeries(DEFAULT_COUNTY);
  const latest = series[series.length - 1]!;
  const richerBudget = ((latest.income * 1.08) / 12) * AFFORDABILITY_EFFORT;
  const richerAffordable = affordablePriceAt(richerBudget, latest.rate);
  assert.ok(
    latest.homePrice - richerAffordable < latest.shortfall,
    "if incomes really grew, the true gap is smaller than the one shown"
  );
});

test("the caveat says each thing once", () => {
  // It stated the income source twice, once at the top and once in the middle.
  const mentions = (BUYING_POWER_CAVEAT.match(/median household income/g) ?? []).length;
  assert.equal(mentions, 1, `"median household income" appears ${mentions} times`);
});


// --- Upkeep follows the scenario's own prices -------------------------------

test("compareRentVsBuy charges upkeep on a supplied value path, and on appreciation without one", () => {
  const input = bridgeScenario(waitScenario, evaluateScenario(waitScenario), waitMarket).itemised;
  const flat = compareRentVsBuy({ ...input, years: 3, homeValueAt: () => input.purchasePrice });
  const rising = compareRentVsBuy({ ...input, years: 3 });
  const rate = input.monthlyMaintenance / input.purchasePrice;
  // Year one on a flat house is exactly the upkeep rate on the price, twelve times.
  assert.ok(Math.abs(flat.monthly[0]!.own - rising.monthly[0]!.own) < 0.01);
  const month25 = flat.monthly[24]!.own - rising.monthly[24]!.own;
  assert.ok(Math.abs(month25 + input.purchasePrice * rate * (Math.pow(1 + input.homeAppreciation, 2) - 1)) < 0.5, `${month25}`);
});

test("waiting: upkeep on the buy-now house falls with the prices, then stays flat", () => {
  // Independent check (wait_attrib.py, scenario rule, tax limits and 2026 standard deduction applied):
  // San Diego 12% fall over 63 months to 7.35%, default house, 10% return: waiting is ahead by 620,708.
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const r = evaluateWaiting(waitScenario, market, { crashDepthPercent: 12, monthsToBottom: 63, rateAtBottom: 0.0735 });
  assert.ok(Math.abs(r.positionAtHorizon - 620_708) < 6_000, `${r.positionAtHorizon}`);
});

test("waiting: with no fall, both purchases keep appreciating, as before", () => {
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const r = evaluateWaiting(waitScenario, market, { crashDepthPercent: 12, monthsToBottom: 63, rateAtBottom: 0.0735 });
  // Independent figure for the page-default no-fall case is -59,770; the scenario rule leaves it alone.
  // The page differs from the script by about 8,600 here: it prices the later buyer's insurance from the
  // risen price and steps upkeep up each year. Both are defensible when prices rise, so this only guards the scale.
  assert.ok(Math.abs(r.ifPricesKeepRising.positionAtHorizon - -59_770) < 10_000, `${r.ifPricesKeepRising.positionAtHorizon}`);
});

// --- Waiting horizon and cost note ------------------------------------------

test("the waiting horizon prints as years and months", () => {
  assert.equal(yearsAndMonths(123), "10 years 3 months");
  assert.equal(yearsAndMonths(132), "11 years");
  assert.equal(yearsAndMonths(72), "6 years");
  assert.equal(yearsAndMonths(13), "1 year 1 month");
  assert.equal(yearsAndMonths(11), "11 months");
  const r = waiting(12, 63, 0.0735);
  assert.equal(r.horizonMonths, 123);
  assert.match(r.verdict, /buying now 10 years 3 months from today/);
});

test("the waiting purchase reports the monthly mortgage insurance and HOA it charges", () => {
  const withBoth = evaluateWaiting(
    { ...waitScenario, downPayment: { kind: "percent", value: 0.05 }, hoaMonthly: 400 },
    waitMarket,
    { crashDepthPercent: 25, monthsToBottom: 36, rateAtBottom: 0.06 }
  );
  assert.ok(withBoth.buyNow.mortgageInsuranceMonthly > 0);
  assert.equal(withBoth.buyNow.hoaMonthly, 400);
  const neither = waiting(25, 36, 0.06);
  assert.equal(neither.buyNow.mortgageInsuranceMonthly, 0);
  assert.equal(neither.buyNow.hoaMonthly, 0);
});
