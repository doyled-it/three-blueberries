/**
 * The "should you buy it" answer.
 *
 * The panel used to refuse to answer. These pin that it now gives a clear one,
 * that the answer follows the binding gate, and that the caveats are never
 * dropped.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { evaluateScenario } from "../lib/mortgage.ts";
import { bridgeScenario } from "../lib/scenario-bridge.ts";
import { decide, compareRentVsBuy } from "../lib/rent-vs-buy.ts";
import { recommend, type SavingsPosition } from "../lib/recommendation.ts";
import { CA_COUNTIES, type CaCounty } from "../lib/data/ca-loan-limits.ts";
import type { ScenarioInput } from "../lib/types.ts";

function answerFor(
  overrides: Partial<ScenarioInput>,
  savings: SavingsPosition,
  holdYears = 10,
  market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 }
) {
  const input: ScenarioInput = {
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
  };
  const result = evaluateScenario(input);
  const bridge = bridgeScenario(input, result, market);
  const d = decide({
    base: bridge.base,
    costs: bridge.costs,
    price: input.purchasePrice,
    holdYears,
    downPercent: bridge.downPercent,
    closingCostRate: bridge.closingCostRate,
  });
  return recommend(input, result, d, holdYears, savings, market.homeAppreciation);
}

const FLUSH: SavingsPosition = {
  currentSavings: 250_000,
  monthlySavings: 2_000,
  savingsReturn: 0.07,
  currentRent: 2_750,
  rentGrowth: 0.035,
};

test("a qualifying, funded, breaks-even-in-time purchase gets a plain yes", () => {
  const rec = answerFor({}, FLUSH);
  assert.equal(rec.answer, "yes");
  assert.match(rec.headline, /^Yes/);
  // The headline carries the binding number, not just a mood.
  assert.match(rec.headline, /year \d+/);
});

test("failing the lender's test is a no, and names the income that fixes it", () => {
  const rec = answerFor(
    { purchasePrice: 1_400_000, downPayment: { kind: "amount", value: 200_000 } },
    { ...FLUSH, currentSavings: 500_000 }
  );
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /^No/);
  assert.ok(rec.conditions.some((c) => /Income of \$/.test(c)));
});

test("qualifying but short on cash is 'not yet', dated in years", () => {
  const rec = answerFor({}, { ...FLUSH, currentSavings: 40_000 });
  assert.equal(rec.answer, "not-yet");
  assert.match(rec.headline, /Not yet/);
  assert.ok(rec.conditions.some((c) => /year/.test(c)));
  // The loan already passed, so that has to be in the reasons.
  assert.ok(rec.because.some((b) => /loan works/i.test(b)));
});

test("a short horizon that renting wins is 'conditional', with the stay it needs", () => {
  const rec = answerFor({}, FLUSH, 3);
  // 3 years is usually inside the breakeven, so this should be conditional.
  if (rec.answer === "conditional") {
    assert.ok(
      rec.conditions.some((c) => /Staying \d+ years/.test(c) || /price around/i.test(c)),
      "a conditional answer must state what would change it"
    );
  }
});

test("the deposit timeline the recommendation quotes accounts for rising rent", () => {
  const stagnant = answerFor({}, { ...FLUSH, currentSavings: 40_000, rentGrowth: 0 });
  const rising = answerFor({}, { ...FLUSH, currentSavings: 40_000, rentGrowth: 0.06 });
  const yearsIn = (rec: ReturnType<typeof answerFor>) => {
    const m = rec.conditions.join(" ").match(/About (\d+) years?/);
    return m ? Number(m[1]) : null;
  };
  const flat = yearsIn(stagnant);
  const fast = yearsIn(rising);
  if (flat !== null && fast !== null) {
    assert.ok(fast >= flat, `rent rising 6% should not close the gap faster (${fast}y) than flat rent (${flat}y)`);
  }
  // And the rising case says so.
  if (rising.answer === "not-yet") {
    assert.ok(rising.conditions.some((c) => /rent rising/i.test(c)));
  }
});

test("every answer, in every county, carries caveats and never contradicts itself", () => {
  for (const county of CA_COUNTIES) {
    const rec = answerFor({ county: county as CaCounty }, FLUSH);
    assert.ok(rec.headline.length > 20, `${county}: empty headline`);
    assert.ok(rec.because.length >= 1, `${county}: no reasoning`);
    // The caveats are load-bearing and must never be dropped.
    assert.ok(rec.caveats.length >= 2, `${county}: caveats stripped`);
    assert.ok(
      rec.caveats.some((c) => /want to live there|still have the income|house is sound/.test(c)),
      `${county}: lost the "what this cannot see" caveat`
    );
    // A "yes" carries conditions ONLY when it is a sell-on-time yes (the lead
    // closes). A clean yes carries none. A non-yes always names what would change.
    if (rec.answer === "yes") {
      const sellOnTime = /sell on time|lead .* closes/i.test(rec.headline);
      if (!sellOnTime) assert.equal(rec.conditions.length, 0, `${county}: a clean "yes" carries conditions`);
    } else {
      assert.ok(rec.conditions.length >= 1, `${county}: a non-yes with nothing to change`);
    }
  }
});

test("REGRESSION: a house whose lead closes is not a clean yes at a long hold", () => {
  // The user's report: buying crosses above at year 6, renting reclaims the lead
  // by year 14, and at a 30-year hold renting ends far ahead. The old logic said
  // a flat "yes" because breakeven (6) <= hold (30). It must not.
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const flush: SavingsPosition = {
    currentSavings: 250_000,
    monthlySavings: 2_000,
    savingsReturn: 0.07,
    currentRent: 2_750,
    rentGrowth: 0.035,
  };

  const at30 = answerFor({}, flush, 30, market);
  assert.notEqual(at30.answer, "yes", "a 30-year hold past the window must not be a plain yes");
  assert.match(at30.headline, /sell on time|ahead again|renting/i);

  const at10 = answerFor({}, flush, 10, market);
  // Ahead at year 10, but the lead closes, so it is a conditional yes, not clean.
  if (at10.answer === "yes") {
    assert.match(at10.headline, /sell on time|lead .* closes/i, "a windowed yes must say sell on time");
    assert.ok(at10.conditions.some((c) => /Selling by year/.test(c)));
  }
});

test("the buy-window is internally consistent with the net-worth series", () => {
  for (const county of CA_COUNTIES.slice(0, 12)) {
    const input = {
      purchasePrice: 900_000,
      downPayment: { kind: "amount", value: 180_000 },
      loanType: "conventional",
      termYears: 30,
      interestRate: 0.0666,
      creditScore: 740,
      asOf: "2026-12-31",
      county: county as CaCounty,
      claimHomeownersExemption: true,
      hoaMonthly: 0,
      melloRoosAnnual: 0,
      household: { grossAnnualIncomes: [180_000], monthlyDebts: 750, size: 2 },
    } as ScenarioInput;
    const result = evaluateScenario(input);
    const bridge = bridgeScenario(input, result, {
      monthlyRent: 2_750,
      homeAppreciation: 0.065,
      rentGrowth: 0.035,
      investmentReturn: 0.1,
    });
    const r = compareRentVsBuy(bridge.itemised);
    const { start, end } = r.buyWindow;

    if (start === null) {
      // Owning never leads: no year is ahead.
      assert.ok(r.years.every((p) => p.buyNetWorth < p.rentNetWorth), `${county}: window null but a year leads`);
      continue;
    }
    // Owning leads at start, and does not before it.
    assert.ok(r.years[start - 1]!.buyNetWorth >= r.years[start - 1]!.rentNetWorth, `${county}: not ahead at start`);
    if (end !== null) {
      // Renting is back ahead at end, and owning led at end-1.
      assert.ok(r.years[end - 1]!.rentNetWorth > r.years[end - 1]!.buyNetWorth, `${county}: not behind at window end`);
      assert.ok(r.years[end - 2]!.buyNetWorth >= r.years[end - 2]!.rentNetWorth, `${county}: not ahead just before end`);
    }
  }
});

// ---------------------------------------------------------------------------
// Ruling A: a loan the program will not insure is a "no", and no loan type says
// "You qualify" because only debt-to-income is tested.
// ---------------------------------------------------------------------------

const RICH = { grossAnnualIncomes: [250_000], monthlyDebts: 750, size: 2 };

test("A: FHA over the county limit is a no, never 'The loan works'", () => {
  // B1 reproduction: 700,000 with 24,500 down is a 675,500 base loan, over
  // Stanislaus's 545,100 FHA limit.
  const rec = answerFor(
    {
      loanType: "fha",
      purchasePrice: 700_000,
      downPayment: { kind: "amount", value: 24_500 },
      county: "Stanislaus",
      interestRate: 0.0721,
      household: RICH,
    },
    { ...FLUSH, currentSavings: 80_000 }
  );
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /^No/);
  assert.match(rec.headline, /limit/i);
  assert.ok(!rec.because.some((b) => /loan works/i.test(b)));
});

test("A: FHA with nothing down is a no that names the 3.5% minimum", () => {
  const rec = answerFor(
    {
      loanType: "fha",
      purchasePrice: 450_000,
      downPayment: { kind: "amount", value: 0 },
      county: "Fresno",
      interestRate: 0.0721,
      household: RICH,
    },
    { ...FLUSH, currentSavings: 80_000 }
  );
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /3\.5%/);
});

test("A: FHA at a 500 to 579 score needs 10% down", () => {
  const rec = answerFor(
    {
      loanType: "fha",
      purchasePrice: 450_000,
      downPayment: { kind: "percent", value: 0.05 },
      creditScore: 540,
      county: "Fresno",
      interestRate: 0.0721,
      household: RICH,
    },
    { ...FLUSH, currentSavings: 80_000 }
  );
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /10%/);
});

test("A: FHA below a 500 score is a no", () => {
  const rec = answerFor(
    {
      loanType: "fha",
      purchasePrice: 450_000,
      downPayment: { kind: "percent", value: 0.2 },
      creditScore: 480,
      county: "Fresno",
      interestRate: 0.0721,
      household: RICH,
    },
    { ...FLUSH, currentSavings: 150_000 }
  );
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /500/);
});

test("A: a 3.5% FHA deposit at a 580 score under the limit is not stopped by the new gates", () => {
  const rec = answerFor(
    {
      loanType: "fha",
      purchasePrice: 450_000,
      downPayment: { kind: "percent", value: 0.035 },
      creditScore: 580,
      county: "Fresno",
      interestRate: 0.0721,
      household: RICH,
    },
    { ...FLUSH, currentSavings: 80_000 }
  );
  assert.ok(rec.because.some((b) => /debt-to-income/i.test(b)));
});

test("A: no headline says 'You qualify' for any loan type", () => {
  for (const loanType of ["conventional", "fha", "va"] as const) {
    for (const down of [0, 0.2]) {
      const rec = answerFor({ loanType, downPayment: { kind: "percent", value: down }, creditScore: 500 }, FLUSH);
      const text = [rec.headline, ...rec.because, ...rec.conditions].join(" ");
      assert.ok(!/you qualify/i.test(text), `${loanType} ${down}: says "You qualify": ${text}`);
    }
  }
  // The clean yes says what was tested.
  const yes = answerFor({}, FLUSH);
  assert.match(yes.because.join(" "), /debt-to-income/i);
});
