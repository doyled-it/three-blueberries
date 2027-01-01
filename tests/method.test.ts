/**
 * The calculation rules the claims audit changed, each pinned to arithmetic
 * worked by hand from the rule rather than to whatever the code printed.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { atPrice, compareRentVsBuy, decide, savingsRace, LONG_RUN_WAGE_GROWTH } from "../lib/rent-vs-buy.ts";
import { recommend, raceInputFor, CAUTIOUS_RETURN } from "../lib/recommendation.ts";
import { fhaAnnualMipRate, vaResidualIncomeRequired } from "../lib/data/programs.ts";
import { SOURCES } from "../lib/data/sources.ts";
import { saltCap, standardDeductionFor } from "../lib/data/federal-tax.ts";
import type { ScenarioInput } from "../lib/types.ts";

/** The page's opening scenario. */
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
    household: { grossAnnualIncomes: [180_000], monthlyDebts: 750, size: 2 },
    ...overrides,
  } as ScenarioInput;
}

const MARKET = { monthlyRent: 2_750, homeAppreciation: 0.054, rentGrowth: 0.035, investmentReturn: 0.1 };
const SAVINGS = { currentSavings: 40_000, monthlySavings: 2_000, savingsReturn: 0.1, currentRent: 2_750, rentGrowth: 0.035 };

const near = (actual: number, expected: number, what: string, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not ${expected}`);

// --- A: the escrow deposit is the buyer's own money -------------------------

test("A: prepaid tax and insurance is cash at closing but not money burned", () => {
  const i = input();
  const result = evaluateScenario(i);
  const bridge = bridgeScenario(i, result, MARKET);
  // 2.5% of $900,000.
  near(bridge.itemised.closingCosts, 22_500, "sunk closing costs");
  near(bridge.itemised.escrowDeposit!, result.cashToClose.estimatedPrepaidsAndImpounds, "escrow deposit");
  near(compareRentVsBuy(bridge.itemised).firstYear.closingCosts, 22_500, "closing costs burned in year one");
  near(result.cashToClose.total, 180_000 + 22_500 + bridge.itemised.escrowDeposit!, "cash needed at closing");
});

test("A: the renter invests the deposit and the buyer gets it back at sale", () => {
  const i = input();
  const { itemised } = bridgeScenario(i, evaluateScenario(i), MARKET);
  const escrow = itemised.escrowDeposit!;
  const with_ = compareRentVsBuy(itemised);
  const without = compareRentVsBuy({ ...itemised, escrowDeposit: 0 });
  for (const year of [1, 10, 30]) {
    const a = with_.years[year - 1]!;
    const b = without.years[year - 1]!;
    near(a.buyMoneyBurned, b.buyMoneyBurned, `burned in year ${year}`);
    near(a.buyNetWorth - b.buyNetWorth, escrow, `buyer refund in year ${year}`);
    near(a.rentNetWorth - b.rentNetWorth, escrow * Math.pow(1.1, year), `renter growth in year ${year}`, 1);
  }
});

test("A: the price sweep at today's price agrees with the itemised panel", () => {
  const i = input();
  const { base, costs, downPercent, closingCostRate, itemised } = bridgeScenario(i, evaluateScenario(i), MARKET);
  const sweep = atPrice(base, costs, i.purchasePrice, downPercent, closingCostRate);
  const panel = compareRentVsBuy(itemised);
  near(sweep.years[9]!.buyNetWorth, panel.years[9]!.buyNetWorth, "buyer at ten years", 1);
  near(sweep.years[9]!.rentNetWorth, panel.years[9]!.rentNetWorth, "renter at ten years", 1);
});

// --- B: one answer to "how long until I can afford it" ----------------------

function recommendation(savings = SAVINGS) {
  const i = input();
  const result = evaluateScenario(i);
  const b = bridgeScenario(i, result, MARKET);
  const decision = decide({
    base: b.base,
    costs: b.costs,
    price: i.purchasePrice,
    holdYears: 10,
    downPercent: b.downPercent,
    closingCostRate: b.closingCostRate,
  });
  const race = raceInputFor(i, result, savings, MARKET.homeAppreciation);
  return { i, result, race, rec: recommend(i, result, decision, 10, savings, MARKET.homeAppreciation) };
}

test("B: the race needs every dollar due at closing, deposit included", () => {
  const { result, race } = recommendation();
  near(savingsRace(race).cashNeededToday, result.cashToClose.total, "cash needed today");
});

test("B: the answer names the return and rent growth it used, and the cautious case", () => {
  const { race, rec } = recommendation();
  const years = savingsRace(race).yearsToAfford!;
  const cautious = savingsRace({ ...race, savingsReturn: CAUTIOUS_RETURN }).yearsToAfford!;
  assert.ok(cautious > years);
  assert.match(rec.headline, new RegExp(`about ${years} years away`));
  assert.match(rec.headline, /10\.0% a year/);
  assert.match(rec.headline, /rent rising 3\.5% a year/);
  assert.match(rec.headline, /can lose money over a few years/);
  assert.match(rec.headline, new RegExp(`At 4\\.5%[^.]*about ${cautious} years`));
});

test("B: no comparison when the return is already the cautious one", () => {
  const { rec } = recommendation({ ...SAVINGS, savingsReturn: CAUTIOUS_RETURN });
  assert.doesNotMatch(rec.headline, /can lose money/);
});

test("B: the savings panel is fed by the same function as the answer", () => {
  const app = fs.readFileSync("src/client/app.ts", "utf8");
  assert.match(app, /savingsRace\(raceInput\)/);
  assert.match(app, /raceInputFor\(/);
  assert.doesNotMatch(app, /savingsReturn: 0\.045/);
});

// --- C and D: FHA annual mortgage insurance ---------------------------------

const fha = (purchasePrice: number) => {
  const r = evaluateScenario(
    input({ purchasePrice, county: "Los Angeles", loanType: "fha", downPayment: { kind: "percent", value: 0.035 } })
  );
  return { r, monthly: r.lines.find((l) => l.key === "mortgageInsurance")!.monthly };
};

test("C: annual MIP is charged on the base loan, not the financed upfront premium", () => {
  // $500,000 less 3.5% is $482,500, at 55 basis points: 482,500 x 0.0055 / 12.
  const { r, monthly } = fha(500_000);
  near(r.loan.baseLoanAmount, 482_500, "base loan");
  near(monthly, 221.15, "monthly MIP");
});

test("D: the higher MIP rate starts above $726,200", () => {
  const rate = (baseLoanAmount: number) => fhaAnnualMipRate({ baseLoanAmount, ltv: 0.965, termYears: 30 });
  assert.equal(rate(726_200), 0.0055);
  assert.equal(rate(726_201), 0.0075);
  // $800,000 less 3.5% is $772,000, at 75 basis points: 772,000 x 0.0075 / 12.
  near(fha(800_000).monthly, 482.5, "monthly MIP");
});

// --- E: tax figures follow the same date as the loan limits -----------------

test("E: 2027 standard deduction and SALT cap", () => {
  assert.equal(standardDeductionFor([180_000], 2026), 16_100);
  assert.equal(standardDeductionFor([180_000], 2027), 16_600);
  assert.equal(standardDeductionFor([100_000, 100_000], 2027), 33_200);
  assert.equal(saltCap(400_000, 2026), 40_400);
  // 101% of the 2026 figures.
  assert.equal(saltCap(510_050, 2027), 40_804);
  // 40,804 less 30% of (600,000 - 510,050).
  assert.equal(saltCap(600_000, 2027), 13_819);
  assert.equal(saltCap(2_000_000, 2027), 10_000);
});

test("E: a purchase dated 2027 uses the 2027 figures", () => {
  const at = (asOf: string) => {
    const i = input({ asOf });
    return bridgeScenario(i, evaluateScenario(i), MARKET).base.tax?.year;
  };
  assert.equal(at("2026-12-31"), 2026);
  assert.equal(at("2027-01-01"), 2027);
});

// --- F: the rent drag on saving is monthly rent against monthly saving -------

test("F: a point of rent growth above wages takes 1% of a month's rent off next year's monthly saving", () => {
  const w = LONG_RUN_WAGE_GROWTH;
  const race = savingsRace({
    targetPrice: 900_000,
    downPaymentPercent: 0.2,
    closingCostRate: 0.03,
    currentSavings: 0,
    monthlySavings: 2_000,
    savingsReturn: 0,
    homeAppreciation: 0.04,
    currentRent: 3_000,
    rentGrowth: w + 0.01,
  });
  // 2,000 x (1 + w) less 1% of $3,000, for twelve months.
  const secondYear = 12 * (2_000 * (1 + w) - 30);
  near(race.path[0]!.saved, 24_000, "first year");
  near(race.path[1]!.saved - race.path[0]!.saved, secondYear, "second year");
  near(race.savingsGrowBy, secondYear, "first-year rate of change");
});

test("F: the answer says rent eats into saving only when rent outruns wages", () => {
  const at = (rentGrowth: number) => recommendation({ ...SAVINGS, rentGrowth }).rec;
  assert.doesNotMatch(JSON.stringify(at(LONG_RUN_WAGE_GROWTH - 0.0001)), /eats into/);
  assert.match(JSON.stringify(at(LONG_RUN_WAGE_GROWTH + 0.0001)), /eats into/);
  assert.match(JSON.stringify(at(0.06)), /rent rising 6\.0% a year is faster than wages[^"]*eats into/i);
  assert.match(at(0.035).headline, /what you save each month rising with wages/);
  // With 2025 incomes, wages grew 3.43% a year, so the 3.5% default rent growth now outruns them.
  assert.match(JSON.stringify(at(0.035)), /rent rising 3\.5% a year is faster than wages/i);
});

// VA: 38 CFR 36.4340(e), West region.
test("VA: the residual minimums are the West column of both regulation tables", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => vaResidualIncomeRequired(n, 79_999)), [425, 713, 859, 967, 1004]);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => vaResidualIncomeRequired(n, 80_000)), [491, 823, 990, 1117, 1158]);
});

test("VA: the addition for extra family members stops at a family of seven", () => {
  assert.equal(vaResidualIncomeRequired(7, 500_000), 1158 + 2 * 80);
  assert.equal(vaResidualIncomeRequired(9, 500_000), 1158 + 2 * 80);
  assert.equal(vaResidualIncomeRequired(9, 50_000), 1004 + 2 * 75);
});

test("VA: the utility figure is called an estimate, not a VA rule", () => {
  const va = evaluateScenario(
    input({ loanType: "va", va: { firstUse: true, disabilityExempt: false, financeFundingFee: true } })
  );
  const text = va.qualification.residualIncome!.explanation;
  assert.doesNotMatch(text, /VA's fixed/);
  assert.match(text, /estimate/);
  const method = fs.readFileSync(new URL("../src/method.njk", import.meta.url), "utf8");
  assert.doesNotMatch(method, /VA's fixed utility allowance/);
});

test("VA: the residual table cites the regulation that was read", () => {
  const source = SOURCES["va-residual-income"];
  assert.match(source.url, /ecfr\.gov.*36\.4340/);
  assert.doesNotMatch(source.caveat ?? "", /could not open|search of VA/);
});

const read = (path: string) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// San Diego's FHA limit equals its conforming limit and is under the national
// ceiling. The warning said "FHA is at its national ceiling" there.
test("FHA: only a county at the national ceiling is told it is at the ceiling", () => {
  const over = (county: ScenarioInput["county"], price: number) =>
    evaluateScenario(input({ loanType: "fha", county, purchasePrice: price })).warnings.join(" ");
  const sanDiego = over("San Diego", 1_400_000);
  assert.match(sanDiego, /above FHA's \$1,104,000 limit/);
  assert.doesNotMatch(sanDiego, /national ceiling/);
  assert.match(over("San Francisco", 1_600_000), /national ceiling of \$1,249,125/);
});

test("after the last year on file, the warning covers the tax figures as well as the limits", () => {
  const text = evaluateScenario(input({ asOf: "2028-01-01" })).warnings.join(" ");
  assert.match(text, /newer limits and tax figures may exist/);
});

// A tab left open over New Year must not mix two years on one page.
test("the page reads today's date once", () => {
  const app = read("src/client/app.ts");
  assert.equal((app.match(/localIsoDate\(/g) ?? []).length, 1);
  assert.equal((app.match(/new Date\(\)/g) ?? []).length, 1, "the printed report date must use it too");
  assert.match(app, /^const TODAY = localIsoDate\(new Date\(\)\);$/m);
});

test("sentences the audit could not support are gone", () => {
  const gone: Array<[string, RegExp]> = [
    ["lib/data/sources.ts", /invisible on most listing sites|common in developments built after/],
    ["lib/mortgage.ts", /Listing sites often|Verify it, L/],
    ["src/method.njk", /most invisible cost/],
    ["lib/county-scope.ts", /suppresses county-years/],
    ["lib/history.ts", /what crashes prices is what makes the Fed cut/],
    ["README.md", /including fifty years/],
  ];
  for (const [path, pattern] of gone) assert.doesNotMatch(read(path), pattern, path);
});

test("the VA sources agree, and the military adjustment the page leaves out is stated", () => {
  assert.doesNotMatch(read("src/method.njk"), /M26-7/);
  assert.match(read("src/method.njk"), /38 CFR 36\.4340\(e\)/);
  assert.match(read("lib/data/sources.ts"), /at least 5% .*military base.*does not apply/s);
});

test("maintainer notes make no claim about every other calculator", () => {
  for (const path of ["CLAUDE.md", "lib/data/federal-tax.ts"]) {
    assert.doesNotMatch(read(path), /every\s+(?:\*\s+)?(?:other )?mortgage calculator|every other\s+calculator|most invisible/i, path);
  }
});
