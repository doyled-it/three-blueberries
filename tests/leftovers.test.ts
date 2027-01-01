/**
 * Three small defects found while checking the site's claims: the VA income card
 * on an income that already passes, "Infinity%" at zero income, and a crash on a
 * one-dollar price. The crash was already gone when the other two were fixed; its
 * test keeps it gone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { decide } from "../lib/rent-vs-buy.ts";
import { evaluateWaiting } from "../lib/history.ts";
import { maxAffordablePrice } from "../lib/affordability.ts";
import { recommend, incomeCard } from "../lib/recommendation.ts";
import type { LoanType, ScenarioInput } from "../lib/types.ts";

const MARKET = { monthlyRent: 2_750, homeAppreciation: 0.04, rentGrowth: 0.035, investmentReturn: 0.1 };
const SAVINGS = { currentSavings: 40_000, monthlySavings: 2_000, savingsReturn: 0.1, currentRent: 2_750, rentGrowth: 0.035 };

function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return {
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
    household: { grossAnnualIncomes: [180_000], monthlyDebts: 750, size: 2 },
    va: { firstUse: true, disabilityExempt: false, financeFundingFee: true },
    ...overrides,
  } as ScenarioInput;
}

function answer(i: ScenarioInput) {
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
  return { result, rec: recommend(i, result, decision, 10, SAVINGS, MARKET.homeAppreciation) };
}

test("the VA income card does not ask for more than an income that already passes without saying so", () => {
  const i = input({
    loanType: "va",
    purchasePrice: 800_000,
    downPayment: { kind: "percent", value: 0 },
    household: { grossAnnualIncomes: [148_000], monthlyDebts: 900, size: 7 },
  });
  const q = evaluateScenario(i).qualification;
  assert.ok(q.residualIncome!.passes && q.backEndDti <= 0.6, "the entered income passes");
  assert.ok(q.incomeToPassAnnual > 148_000, "and the card's figure is higher");
  const card = incomeCard(q);
  assert.equal(card.annual, q.incomeToPassAnnual);
  assert.match(card.note, /^Your income already passes both/);
  assert.match(card.note, /every higher income passes/);

  const comfortably = evaluateScenario(input({ ...i, household: { grossAnnualIncomes: [400_000], monthlyDebts: 900, size: 7 } }));
  assert.doesNotMatch(incomeCard(comfortably.qualification).note, /already passes/);
});

test("zero income never prints Infinity or NaN", () => {
  for (const loanType of ["conventional", "fha", "va", "jumbo"] as LoanType[]) {
    const i = input({ loanType, household: { grossAnnualIncomes: [0], monthlyDebts: 750, size: 2 } });
    const { result, rec } = answer(i);
    const text = JSON.stringify([result.warnings, rec, incomeCard(result.qualification)]);
    assert.doesNotMatch(text, /Infinity|NaN/, loanType);
    assert.match(result.warnings.join(" "), /no income/i, loanType);
    assert.match(rec.because.join(" "), /no income/i, loanType);
  }
});

test("a one-dollar price is answered rather than crashing", () => {
  for (const loanType of ["conventional", "fha", "va", "jumbo"] as LoanType[]) {
    // The page keeps its default $180,000 down payment when a link sets only the price.
    const i = input({ purchasePrice: 1, loanType, downPayment: { kind: "amount", value: 180_000 } });
    assert.doesNotThrow(() => answer(i), loanType);
    assert.doesNotThrow(() => maxAffordablePrice(i), loanType);
    assert.doesNotThrow(() => evaluateWaiting(i, MARKET, { crashDepthPercent: 20, monthsToBottom: 36, rateAtBottom: 0.06 }), loanType);
  }
});
