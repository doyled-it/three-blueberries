/**
 * VA's two underwriting standards, 38 CFR 36.4340(c) and (d): a 41% debt-to-income
 * ratio, rounded to the nearest whole percent, and a residual income minimum.
 * Ordinarily a veteran must meet both, and failing one does not disqualify.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { decide } from "../lib/rent-vs-buy.ts";
import { recommend, dtiCard, residualCardTone, type SavingsPosition } from "../lib/recommendation.ts";
import { vaRatioMeetsStandard, vaRatioText } from "../lib/data/programs.ts";
import type { ScenarioInput } from "../lib/types.ts";

/** A large home and household, so residual income fails while the ratio is still low. */
const VA_THIN: ScenarioInput = {
  purchasePrice: 300_000,
  downPayment: { kind: "percent", value: 0 },
  loanType: "va",
  termYears: 30,
  interestRate: 0.0721,
  creditScore: 740,
  asOf: "2026-12-31",
  county: "San Diego",
  claimHomeownersExemption: true,
  hoaMonthly: 0,
  melloRoosAnnual: 0,
  squareFeet: 10_000,
  household: { grossAnnualIncomes: [100_000], monthlyDebts: 0, size: 7 },
};

const RICH: SavingsPosition = {
  currentSavings: 1_000_000,
  monthlySavings: 2_000,
  savingsReturn: 0.07,
  currentRent: 2_750,
  rentGrowth: 0.035,
};
const BROKE: SavingsPosition = { ...RICH, currentSavings: 0, monthlySavings: 0 };

function withHousehold(input: ScenarioInput, income: number, debts = input.household.monthlyDebts): ScenarioInput {
  return { ...input, household: { ...input.household, grossAnnualIncomes: [income], monthlyDebts: debts } };
}

/** The same house with the income that puts debt-to-income at `ratio`. */
function atRatio(input: ScenarioInput, ratio: number): ScenarioInput {
  return withHousehold(input, (evaluateScenario(input).qualification.totalObligations * 12) / ratio);
}

function verdict(input: ScenarioInput, savings: SavingsPosition = RICH) {
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const result = evaluateScenario(input);
  const bridge = bridgeScenario(input, result, market);
  const d = decide({
    base: bridge.base,
    costs: bridge.costs,
    price: input.purchasePrice,
    holdYears: 10,
    downPercent: bridge.downPercent,
    closingCostRate: bridge.closingCostRate,
  });
  const rec = recommend(input, result, d, 10, savings, market.homeAppreciation);
  return { result, rec, text: [rec.headline, ...rec.because, ...rec.conditions].join("\n") };
}

function namedIncome(headline: string): number {
  const m = headline.match(/\$([\d,]+)\/year/);
  assert.ok(m && m[1], `no income named in: ${headline}`);
  return Number(m![1]!.replace(/,/g, ""));
}

test("the 41% standard is compared after rounding to the nearest whole percent", () => {
  assert.deepEqual([0.41, 0.413, 0.4149, 0.415].map(vaRatioMeetsStandard), [true, true, true, false]);
  assert.deepEqual([0.41, 0.413, 0.4149, 0.415].map(vaRatioText), ["41.0%", "41.3%", "41.49%", "41.5%"]);
});

for (const [ratio, shown] of [[0.41, "41.0%"], [0.413, "41.3%"], [0.4149, "41.49%"]] as const) {
  test(`VA at ${shown} with residual income failing is Only if, and nothing says it is above 41%`, () => {
    const input = atRatio(VA_THIN, ratio);
    const { result, rec, text } = verdict(input);
    const q = result.qualification;
    assert.equal(q.residualIncome?.passes, false);
    assert.equal(rec.answer, "conditional");
    const short = Math.round(q.residualIncome!.required - q.residualIncome!.available).toLocaleString("en-US");
    assert.ok(rec.headline.includes(`residual income test fails by $${short}/month`), rec.headline);
    assert.match(rec.headline, /Ordinarily a veteran must meet both VA standards/);
    assert.match(rec.headline, /38 CFR 36\.4340\(c\)\(1\) the loan may be approved with a justification from the underwriter's supervisor/);
    assert.match(rec.headline, /\$[\d,]+\/year would pass both\./);
    assert.ok(text.includes(`Debt-to-income is ${shown}`), text);
    assert.doesNotMatch(text, /likely|test decides|test passes|would do it/);

    const again = evaluateScenario(withHousehold(input, namedIncome(rec.headline))).qualification;
    assert.ok(again.residualIncome?.passes && vaRatioMeetsStandard(again.backEndDti));

    const warnings = result.warnings.join("\n");
    assert.match(warnings, /fails VA's residual income test by \$[\d,]+\/month\. Ordinarily a veteran must meet both/);
    assert.doesNotMatch(warnings, /above VA's 41%|matters more|actually underwrites/);

    assert.equal(residualCardTone(input, q), "warn");
    const note = dtiCard(input, q).note;
    assert.match(note, /VA also tests residual income, in the card below\./);
    assert.equal(/nearest whole percent/.test(note), ratio > 0.41, note);
    assert.equal(/nearest whole percent/.test(text), ratio > 0.41, text);
  });
}

test("VA at 41.5% with residual income failing is No, because it misses both standards", () => {
  const input = atRatio(VA_THIN, 0.415000001);
  const { result, rec, text } = verdict(input);
  assert.equal(result.qualification.residualIncome?.passes, false);
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /^No, .*It misses both VA standards, the 41% ratio and residual income\./);
  assert.match(text, /failing one standard does not automatically disqualify, and this fails both/);
  assert.doesNotMatch(text, /test decides/);
  const warnings = result.warnings.join("\n");
  assert.match(warnings, /At 41\.5%, you are above VA's 41% guideline\./);
  assert.match(warnings, /Residual income also misses VA's minimum\./);
  assert.doesNotMatch(warnings, /matters more|actually underwrites/);
  assert.equal(residualCardTone(input, result.qualification), "fail");
});

test("VA residual income at exactly the minimum passes", () => {
  const house = { ...VA_THIN, squareFeet: 1_500 };
  let found = false;
  // Raise the debts to use up the whole surplus, to the last bit of floating point.
  for (let income = 120_000; income < 140_000 && !found; income += 250) {
    const base = evaluateScenario(withHousehold(house, income, 0)).qualification.residualIncome!;
    const input = withHousehold(house, income, base.available - base.required);
    const { result, rec } = verdict(input);
    const residual = result.qualification.residualIncome!;
    if (residual.available !== residual.required) continue;
    found = true;
    assert.equal(residual.passes, true);
    assert.notEqual(rec.answer, "no");
    assert.doesNotMatch(rec.headline, /fails|misses both/);
  }
  assert.ok(found, "no income lands exactly on the minimum");
});

test("VA with residual income failing on a ratio that meets 41%: cash and 100% of income still win", () => {
  const broke = verdict(atRatio(VA_THIN, 0.4), BROKE);
  assert.ok(broke.rec.answer === "no" || broke.rec.answer === "not-yet", broke.rec.answer);
  assert.match(broke.rec.headline, /gap is \$/);
  assert.match(broke.rec.headline, /residual income test fails by \$/);
  assert.doesNotMatch(broke.rec.headline, /residual income test passes|is within the ceiling/);

  const over = verdict(atRatio(VA_THIN, 1.02));
  assert.equal(over.rec.answer, "no");
  assert.match(over.text, /whole income or more/);
});

test("VA passing residual income at 41.3% is said to meet the standard, with the rounding", () => {
  const input = atRatio({ ...VA_THIN, purchasePrice: 700_000, squareFeet: 1_500, household: { grossAnnualIncomes: [100_000], monthlyDebts: 0, size: 1 } }, 0.413);
  const { result, rec } = verdict(input);
  assert.equal(result.qualification.residualIncome?.passes, true);
  assert.match(rec.because.join("\n"), /Debt-to-income is 41\.3%, which meets VA's 41% standard: VA rounds to the nearest whole percent\./);
  assert.doesNotMatch(result.warnings.join("\n"), /above VA's 41%/);
});

test("the method page states VA's two standards and does not say residual income alone decides", () => {
  const method = readFileSync(new URL("../src/method.njk", import.meta.url), "utf8").replace(/\s+/g, " ");
  assert.doesNotMatch(method, /binding test is residual income|does not underwrite on debt-to-income/);
  assert.match(method, /ordinarily a veteran must meet both/);
  assert.match(method, /41\.4% meets the standard and 41\.5% does not/);
  assert.match(method, /or VA residual income fails on a ratio that rounds to 42% or more/);
});
