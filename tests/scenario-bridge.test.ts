import { test } from "node:test";
import assert from "node:assert/strict";

import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { atPrice, compareRentVsBuy, decide, maxPriceForHoldPeriod } from "../lib/rent-vs-buy.ts";
import type { LoanType, ScenarioInput } from "../lib/types.ts";

/**
 * These tests exist because 206 green tests once coexisted with a page that
 * declared the same house a pass and a fail in two cards a few inches apart.
 * Everything was pinned except the join between the itemised panel and the
 * sweeps, which is where all four of the contradictions actually lived.
 */

const MARKET = {
  monthlyRent: 2_750,
  homeAppreciation: 0.054,
  rentGrowth: 0.035,
  investmentReturn: 0.07,
};

function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return {
    purchasePrice: 900_000,
    downPayment: { kind: "amount", value: 180_000 },
    loanType: "conventional",
    termYears: 30,
    interestRate: 0.0666,
    creditScore: 740,
    asOf: "2026-12-31",
    county: "San Diego",
    claimHomeownersExemption: true,
    hoaMonthly: 0,
    melloRoosAnnual: 0,
    household: { grossAnnualIncomes: [205_000], monthlyDebts: 0, size: 1 },
    ...overrides,
  } as ScenarioInput;
}

/** Every loan type, and deposits either side of every mortgage-insurance band. */
const CASES: Array<{ label: string; input: ScenarioInput }> = [
  { label: "conventional 20% down", input: input() },
  { label: "conventional 3.5% down", input: input({ downPayment: { kind: "amount", value: 31_500 } }) },
  { label: "conventional 10% down", input: input({ downPayment: { kind: "amount", value: 90_000 } }) },
  {
    label: "FHA 3.5% down, MI for life",
    input: input({
      loanType: "fha" as LoanType,
      downPayment: { kind: "amount", value: 31_500 },
      fha: { financeUpfrontMip: true },
    }),
  },
  {
    label: "VA zero down, financed funding fee",
    input: input({
      loanType: "va" as LoanType,
      downPayment: { kind: "amount", value: 0 },
      va: { firstUse: true, disabilityExempt: false, financeFundingFee: true },
    }),
  },
  {
    label: "with HOA and Mello-Roos",
    input: input({ hoaMonthly: 450, melloRoosAnnual: 3_600 }),
  },
];

for (const c of CASES) {
  test(`REGRESSION: the sweep and the itemised panel agree at the user's own price, ${c.label}`, () => {
    const result = evaluateScenario(c.input);
    const bridge = bridgeScenario(c.input, result, MARKET);

    const itemised = compareRentVsBuy(bridge.itemised);
    const swept = atPrice(
      bridge.base,
      bridge.costs,
      c.input.purchasePrice,
      bridge.downPercent,
      bridge.closingCostRate
    );

    assert.equal(
      swept.breakevenYear,
      itemised.breakevenYear,
      `breakeven disagrees: sweep ${swept.breakevenYear}, panel ${itemised.breakevenYear}`
    );
    for (const y of [1, 5, 10, 30]) {
      const a = itemised.years[y - 1]!;
      const b = swept.years[y - 1]!;
      assert.ok(
        Math.abs(a.buyNetWorth - b.buyNetWorth) < 1,
        `year ${y} net worth disagrees by ${Math.round(a.buyNetWorth - b.buyNetWorth)}`
      );
      assert.ok(
        Math.abs(a.buyMoneyBurned - b.buyMoneyBurned) < 1,
        `year ${y} burn disagrees by ${Math.round(a.buyMoneyBurned - b.buyMoneyBurned)}`
      );
    }
  });
}

test("REGRESSION: the sweep amortizes the financed VA funding fee, like the panel does", () => {
  const va = CASES.find((c) => c.label.startsWith("VA"))!.input;
  const result = evaluateScenario(va);
  const bridge = bridgeScenario(va, result, MARKET);

  assert.ok(result.loan.financedUpfrontFee > 0, "the fixture must actually finance a fee");
  assert.ok((bridge.costs.financedFeeRate ?? 0) > 0, "the sweep must know about it");
  assert.equal(bridge.itemised.loanAmount, result.loan.totalLoanAmount);
});

test("REGRESSION: the sweep uses the real closing costs, not a flat 2.5%", () => {
  const scenario = input();
  const result = evaluateScenario(scenario);
  const bridge = bridgeScenario(scenario, result, MARKET);

  // Impound seeding pushes real cash-to-close above the flat rate the sweeps
  // used to assume, and that gap is worth years of breakeven on its own.
  const rate = bridge.closingCostRate + bridge.costs.escrowRate!;
  assert.ok(rate > 0.025, `expected more than 2.5%, got ${rate}`);
  assert.equal(
    bridge.itemised.closingCosts + bridge.itemised.escrowDeposit!,
    result.cashToClose.total - result.loan.downPaymentAmount
  );
});

test("REGRESSION: mortgage insurance reaches the rent-vs-buy panel", () => {
  const fha = CASES.find((c) => c.label.startsWith("FHA"))!.input;
  const result = evaluateScenario(fha);
  const bridge = bridgeScenario(fha, result, MARKET);

  assert.ok((bridge.itemised.monthlyMortgageInsurance ?? 0) > 0, "FHA at 3.5% down pays MI");
  assert.equal(bridge.itemised.mortgageInsuranceEndsMonth, null, "under 10% down it never terminates");

  // And leaving it out flatters buying, which is the direction that matters.
  const withMi = compareRentVsBuy(bridge.itemised);
  const withoutMi = compareRentVsBuy({ ...bridge.itemised, monthlyMortgageInsurance: 0 });
  assert.ok(
    (withoutMi.breakevenYear ?? 99) < (withMi.breakevenYear ?? 99),
    "omitting MI must make buying look better, which is why it mattered"
  );
});

test("VA has no mortgage insurance at any deposit", () => {
  const va = CASES.find((c) => c.label.startsWith("VA"))!.input;
  const bridge = bridgeScenario(va, evaluateScenario(va), MARKET);
  assert.equal(bridge.itemised.monthlyMortgageInsurance, 0);
  assert.equal(bridge.costs.mortgageInsuranceRate, 0);
});

test("the bridge names the filing status from the earners and the tax year from the date", () => {
  const single = input({ household: { grossAnnualIncomes: [180_000], monthlyDebts: 0, size: 1 } });
  const joint = input({ household: { grossAnnualIncomes: [90_000, 90_000], monthlyDebts: 0, size: 2 } });
  const a = bridgeScenario(single, evaluateScenario(single), MARKET);
  const b = bridgeScenario(joint, evaluateScenario(joint), MARKET);
  assert.equal(a.base.tax?.status, "single");
  assert.equal(b.base.tax?.status, "marriedFilingJointly");
  assert.equal(a.base.tax?.year, 2026);
  assert.equal(a.base.tax?.grossIncome, 180_000);

  const next = input({ asOf: "2027-01-01" });
  assert.equal(bridgeScenario(next, evaluateScenario(next), MARKET).base.tax?.year, 2027);
});

test("there is no hidden rate: relief comes from the schedules and the sweep agrees with the panel", () => {
  const scenario = input({ household: { grossAnnualIncomes: [180_000], monthlyDebts: 0, size: 1 } });
  const result = evaluateScenario(scenario);
  const bridge = bridgeScenario(scenario, result, MARKET);
  assert.ok(!("marginalTaxRate" in bridge.base), "no flat rate may remain in the base");
  const swept = atPrice(bridge.base, bridge.costs, scenario.purchasePrice, bridge.downPercent, bridge.closingCostRate);
  const itemised = compareRentVsBuy(bridge.itemised);
  assert.ok(Math.abs(swept.firstYear.taxRelief - itemised.firstYear.taxRelief) < 1);
  // A flat 40% of the interest was the old answer. The relief includes what property tax adds
  // above the standard deduction, and is still under a flat 40% of the interest.
  assert.ok(itemised.firstYear.taxRelief < 0.4 * itemised.firstYear.interestPaid);
  assert.ok(itemised.firstYear.taxRelief > 0);
});

test("REGRESSION: second-unit income reaches the sweeps, not only the verdict", () => {
  // It used to be attached inside the decide() call alone, so the ceiling card,
  // the levers and every chart modelled $0 while the verdict beside them counted it.
  const scenario = input();
  const result = evaluateScenario(scenario);

  const without = bridgeScenario(scenario, result, MARKET);
  const with2k = bridgeScenario(scenario, result, { ...MARKET, monthlyRentalIncome: 2_000 });

  assert.equal(without.base.monthlyRentalIncome, 0);
  assert.equal(with2k.base.monthlyRentalIncome, 2_000);

  const ceilingWithout = maxPriceForHoldPeriod(
    without.base,
    without.costs,
    10,
    without.downPercent,
    without.closingCostRate
  );
  const ceilingWith = maxPriceForHoldPeriod(with2k.base, with2k.costs, 10, with2k.downPercent, with2k.closingCostRate);
  assert.ok(
    (ceilingWith ?? 0) > (ceilingWithout ?? 0),
    "income you actually collect must raise what you can justify paying"
  );

  // And the decision panel has to agree with the ceiling card beside it.
  const d = decide({
    base: with2k.base,
    costs: with2k.costs,
    price: scenario.purchasePrice,
    holdYears: 10,
    downPercent: with2k.downPercent,
    closingCostRate: with2k.closingCostRate,
  });
  assert.equal(d.priceNeeded, ceilingWith);
});

test("relief uses the property tax the cost breakdown charges, with the homeowners' exemption when claimed", () => {
  for (const claim of [true, false]) {
    const scenario = input({ claimHomeownersExemption: claim });
    const result = evaluateScenario(scenario);
    const bridge = bridgeScenario(scenario, result, MARKET);
    const charged = result.lines.find((l) => l.key === "propertyTax")!.annual;
    assert.ok(Math.abs((bridge.base.tax?.propertyTax ?? 0) - charged) < 0.01, `claim ${claim}: ${bridge.base.tax?.propertyTax} vs ${charged}`);
    // The sweep at the user's own price agrees with the itemised panel to the dollar.
    const swept = atPrice(bridge.base, bridge.costs, scenario.purchasePrice, bridge.downPercent, bridge.closingCostRate);
    const itemised = compareRentVsBuy(bridge.itemised);
    assert.ok(Math.abs(swept.firstYear.taxRelief - itemised.firstYear.taxRelief) < 1);
  }
});

test("a $700,000 single earner on the default house no longer sees owning lead, once both high-income limits apply", () => {
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const windowAt = (income: number) => {
    const s = input({ interestRate: 0.0721, household: { grossAnnualIncomes: [income], monthlyDebts: 0, size: 1 } });
    return compareRentVsBuy(bridgeScenario(s, evaluateScenario(s), market).itemised).buyWindow;
  };
  // The independent check: without the limits owning led from year 6 to 14 at $700,000.
  assert.equal(windowAt(700_000).start, null);
  assert.equal(windowAt(600_000).start, null);
  assert.equal(windowAt(180_000).start, null);
});
