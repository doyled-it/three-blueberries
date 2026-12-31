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
import { decide, compareRentVsBuy, savingsRace } from "../lib/rent-vs-buy.ts";
import { recommend, dtiCard, incomeCard, raceInputFor, raceNote, type SavingsPosition } from "../lib/recommendation.ts";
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

// ---- re-check: ratios between the page's ceiling and the program's maximum ----

/** Income that puts the back-end ratio of this scenario at `dti`. */
function incomeForDti(overrides: Partial<ScenarioInput>, dti: number): number[] {
  const probe = answerInputs(overrides);
  const obligations = evaluateScenario(probe).qualification.totalObligations;
  return [Math.round((obligations / dti) * 12)];
}

function answerInputs(overrides: Partial<ScenarioInput>): ScenarioInput {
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
  };
}

test("a ratio above the page's ceiling but under the program's maximum is not a flat No", () => {
  for (const loanType of ["conventional", "fha"] as const) {
    const base = { loanType, interestRate: 0.0721 };
    const incomes = incomeForDti(base, 0.47);
    const rec = answerFor(
      { ...base, household: { grossAnnualIncomes: incomes, monthlyDebts: 750, size: 2 } },
      FLUSH
    );
    assert.notEqual(rec.answer, "no", `${loanType}: ${rec.headline}`);
    assert.match(rec.headline, /^Above the 45% debt-to-income ceiling this page assumes\. Some automated approvals go higher\./);
    assert.ok(!/will not write/i.test([rec.headline, ...rec.because].join(" ")), `${loanType}`);
    // The cash and the renting comparison are still stated.
    assert.ok(rec.because.some((b) => /cash is there|cash is not there/i.test(b)), `${loanType}: ${rec.because.join(" | ")}`);
  }
});

test("jumbo between the ceiling and the maximum says lenders set their own limits", () => {
  const base = { purchasePrice: 2_500_000, downPayment: { kind: "percent", value: 0.2 } as const, loanType: "jumbo" as const };
  const incomes = incomeForDti(base, 0.42);
  const rec = answerFor({ ...base, household: { grossAnnualIncomes: incomes, monthlyDebts: 750, size: 2 } }, { ...FLUSH, currentSavings: 900_000 });
  assert.notEqual(rec.answer, "no");
  assert.match(rec.headline, /^Above the 40% debt-to-income ceiling this page assumes\. Jumbo lenders set their own limits\./);
});

test("a ratio above the program's own maximum is still a flat No", () => {
  const incomes = incomeForDti({ loanType: "conventional" }, 0.55);
  const rec = answerFor({ household: { grossAnnualIncomes: incomes, monthlyDebts: 750, size: 2 } }, FLUSH);
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /^No/);
});

test("VA whose residual income fails is a flat No", () => {
  const rec = answerFor(
    { loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [90_000], monthlyDebts: 750, size: 4 } },
    FLUSH
  );
  assert.equal(rec.answer, "no");
});

const NEVER = "On these assumptions renting and investing stays ahead for all 30 years.";

test("when owning never leads, a verdict where cash is short says so in the headline", () => {
  const rec = answerFor({ interestRate: 0.0721 }, { ...FLUSH, currentSavings: 40_000 });
  assert.equal(rec.answer, "not-yet");
  assert.ok(rec.headline.includes(NEVER), rec.headline);
});

test("when owning never leads, a program stop and a lender No say so too", () => {
  const fha = answerFor({ interestRate: 0.0721, loanType: "fha", downPayment: { kind: "percent", value: 0 } }, FLUSH);
  assert.ok(fha.headline.includes(NEVER), fha.headline);
  const no = answerFor({ interestRate: 0.0721, household: { grossAnnualIncomes: incomeForDti({ interestRate: 0.0721 }, 0.55), monthlyDebts: 750, size: 2 } }, FLUSH);
  assert.ok(no.headline.includes(NEVER), no.headline);
});

test("the never-ahead headline says what was and was not tested", () => {
  const rec = answerFor({ interestRate: 0.0721 }, FLUSH);
  assert.equal(rec.answer, "conditional");
  assert.equal(
    rec.headline,
    "Debt-to-income is within the ceiling and the cash is there, but renting and investing stays ahead for all 30 years. " +
      "Only debt-to-income was tested, not the lender's other rules."
  );
  assert.ok(!/you can buy it/i.test(rec.headline));
});

test("every conditional headline says only debt-to-income was tested", () => {
  const caveat = "Only debt-to-income was tested, not the lender's other rules.";
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const seen = new Set<string>();
  for (const holdYears of [2, 5, 10, 20, 30]) {
    for (const m of [market, { ...market, monthlyRent: 4_500 }, { ...market, investmentReturn: 0.05, homeAppreciation: 0.05 }]) {
      const rec = answerFor({ household: { grossAnnualIncomes: [400_000], monthlyDebts: 750, size: 2 } }, FLUSH, holdYears, m);
      if (rec.answer === "yes" || rec.answer === "conditional") {
        seen.add(rec.headline.slice(0, 25));
        assert.ok(rec.headline.includes(caveat), rec.headline);
        assert.ok(!/you can buy it/i.test(rec.headline));
      }
    }
  }
  assert.ok(seen.size >= 2, "the sweep should reach more than one conditional shape");
});

test("the maximum is attributed only as far as its source goes", () => {
  const at = (loanType: "fha" | "conventional", ratio: number) => {
    const base = { loanType, interestRate: 0.0721 };
    const rec = answerFor(
      { ...base, household: { grossAnnualIncomes: incomeForDti(base, ratio), monthlyDebts: 750, size: 2 } },
      FLUSH
    );
    return rec.because.join(" ");
  };
  for (const text of [at("fha", 0.47), at("fha", 0.6)]) {
    assert.doesNotMatch(text, /program's (own )?(\d+% )?maximum|program's own maximum|the most for FHA/i);
  }
  assert.match(at("fha", 0.47), /56\.99% is the most lenders quote.*did not find in HUD's handbook/i);
  assert.match(at("fha", 0.6), /highest figure we found lenders quoting.*handbook did not give us a hard maximum/i);
  assert.match(at("conventional", 0.47), /Fannie Mae's automated underwriting allows up to 50%/);
});

// ---------------------------------------------------------------------------
// Fix round 3: the income a headline names must pass the same test when entered.
// ---------------------------------------------------------------------------

const BASE_INPUT: ScenarioInput = {
  purchasePrice: 900_000,
  downPayment: { kind: "amount", value: 180_000 },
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
};

function namedIncome(headline: string): number {
  const m = headline.match(/\$([\d,]+)\/year/);
  assert.ok(m && m[1], `no income named in: ${headline}`);
  return Number(m![1]!.replace(/,/g, ""));
}

const RICH_SAVER: SavingsPosition = { ...FLUSH, currentSavings: 1_000_000 };

function recFor(input: ScenarioInput, savings: SavingsPosition = RICH_SAVER) {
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
  return { result, rec: recommend(input, result, d, 10, savings, market.homeAppreciation) };
}

test("I1: the income a headline names passes the same test when entered, for every loan type", () => {
  const cases: Array<[string, Partial<ScenarioInput>]> = [
    ["conventional", { loanType: "conventional", household: { grossAnnualIncomes: [120_000], monthlyDebts: 750, size: 2 } }],
    ["fha", { loanType: "fha", downPayment: { kind: "percent", value: 0.035 }, household: { grossAnnualIncomes: [120_000], monthlyDebts: 750, size: 2 } }],
    ["jumbo", { loanType: "jumbo", purchasePrice: 1_800_000, downPayment: { kind: "amount", value: 360_000 }, household: { grossAnnualIncomes: [200_000], monthlyDebts: 750, size: 2 } }],
    ["va", { loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [150_000], monthlyDebts: 750, size: 2 } }],
    ["va-1", { loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [132_000], monthlyDebts: 0, size: 1 } }],
    ["va-high", { loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [100_000], monthlyDebts: 1_500, size: 4 } }],
  ];
  for (const [name, o] of cases) {
    const input = { ...BASE_INPUT, ...o } as ScenarioInput;
    const { result, rec } = recFor(input);
    assert.ok(!result.qualification.passesDti, `${name}: should fail the test as set up`);
    const income = namedIncome(rec.headline);
    const again = evaluateScenario({ ...input, household: { ...input.household, grossAnnualIncomes: [income] } });
    assert.ok(again.qualification.passesDti, `${name}: ${income} named but still fails (${rec.headline})`);
  }
});

test("I1: VA names the higher of the residual figure and the 60% figure", () => {
  const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [132_000], monthlyDebts: 0, size: 1 } } as ScenarioInput;
  const { result, rec } = recFor(input);
  const floor60 = Math.ceil((result.qualification.totalObligations / 0.6) * 12);
  assert.ok(namedIncome(rec.headline) >= floor60, rec.headline);
});

test("I1: the VA case that disagreed with itself names an income above the one entered", () => {
  const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [150_000], monthlyDebts: 750, size: 2 } } as ScenarioInput;
  const { result, rec } = recFor(input);
  assert.equal(result.qualification.residualIncome?.passes, false);
  assert.ok(namedIncome(rec.headline) > 150_000, rec.headline);
});

test("I2: no VA headline says debt-to-income is within the ceiling or that only debt-to-income was tested", () => {
  const household = { grossAnnualIncomes: [180_000], monthlyDebts: 750, size: 2 };
  const market = { monthlyRent: 2_750, homeAppreciation: 0.065, rentGrowth: 0.035, investmentReturn: 0.1 };
  const shapes: Array<[SavingsPosition, number]> = [
    [RICH_SAVER, 10],
    [RICH_SAVER, 2],
    [RICH_SAVER, 30],
    [{ ...FLUSH, currentSavings: 40_000, monthlySavings: 0 }, 10],
    [{ ...FLUSH, currentSavings: 40_000 }, 10],
  ];
  let seenPass = 0;
  for (const [savings, hold] of shapes) {
    const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household } as ScenarioInput;
    const result = evaluateScenario(input);
    const bridge = bridgeScenario(input, result, market);
    const d = decide({ base: bridge.base, costs: bridge.costs, price: input.purchasePrice, holdYears: hold, downPercent: bridge.downPercent, closingCostRate: bridge.closingCostRate });
    const rec = recommend(input, result, d, hold, savings, market.homeAppreciation);
    assert.doesNotMatch(rec.headline, /ebt-to-income is within the ceiling/);
    assert.doesNotMatch(rec.headline, /Only debt-to-income was tested/);
    if (rec.headline.includes("residual income test passes")) {
      seenPass++;
      if (rec.answer === "yes" || rec.answer === "conditional") {
        assert.match(rec.headline, /Only residual income and debt-to-income were tested, not the lender's other rules/);
      }
    }
  }
  assert.ok(seenPass >= 2, `only ${seenPass} headlines said the residual test passes`);
});

test("M1: a ratio over the ceiling with the cash short keeps the cash answer and states both facts", () => {
  const input = { ...BASE_INPUT, household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } } as ScenarioInput;
  const { result, rec } = recFor(input, { ...FLUSH, currentSavings: 40_000 });
  assert.ok(!result.qualification.passesDti);
  assert.ok(rec.answer === "not-yet" || rec.answer === "no", rec.answer);
  const gap = Math.round(result.cashToClose.total - 40_000).toLocaleString("en-US");
  assert.ok(rec.headline.includes(`$${gap}`), rec.headline);
  assert.match(rec.headline, /Above the 45% debt-to-income ceiling this page assumes/);
  assert.match(rec.headline, /Only debt-to-income was tested/);
});

test("M1: the above-ceiling headline says only debt-to-income was tested", () => {
  const input = { ...BASE_INPUT, household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } } as ScenarioInput;
  const { rec } = recFor(input);
  assert.equal(rec.answer, "conditional");
  assert.match(rec.headline, /Only debt-to-income was tested, not the lender's other rules/);
});

test("M2: jumbo over 43% is Only if and calls 43% a common lender ceiling", () => {
  const input = { ...BASE_INPUT, loanType: "jumbo", purchasePrice: 1_800_000, downPayment: { kind: "amount", value: 360_000 }, household: { grossAnnualIncomes: [200_000], monthlyDebts: 750, size: 2 } } as ScenarioInput;
  const { result, rec } = recFor(input);
  assert.ok(result.qualification.backEndDti > 0.43);
  assert.equal(rec.answer, "conditional");
  assert.match(rec.headline, /43%, a common jumbo lender ceiling/);
  assert.doesNotMatch(rec.headline, /^No/);
});

test("M2: conventional over 50% and VA residual failure stay a flat No", () => {
  const conv = recFor({ ...BASE_INPUT, household: { grossAnnualIncomes: [110_000], monthlyDebts: 750, size: 2 } } as ScenarioInput);
  assert.ok(conv.result.qualification.backEndDti > 0.5);
  assert.equal(conv.rec.answer, "no");
  const va = recFor({ ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [150_000], monthlyDebts: 750, size: 2 } } as ScenarioInput);
  assert.equal(va.rec.answer, "no");
});

test("follow-up: FHA above 56.99% is Only if, says what we did not find, and names the income", () => {
  const fha = recFor({ ...BASE_INPUT, loanType: "fha", downPayment: { kind: "percent", value: 0.2 }, household: { grossAnnualIncomes: [100_000], monthlyDebts: 750, size: 2 } } as ScenarioInput);
  const dti = fha.result.qualification.backEndDti;
  assert.ok(dti > 0.5699 && dti < 1, String(dti));
  assert.equal(fha.rec.answer, "conditional");
  assert.match(fha.rec.headline, /highest figure we found lenders quoting/);
  assert.match(fha.rec.headline, /did not give us a hard maximum/);
  assert.doesNotMatch(fha.rec.headline, /likely|will approve/);
  assert.ok(namedIncome(fha.rec.headline) > 100_000);
});

test("follow-up: VA above 60% with residual income passing is Only if, calls 60% the page's own line, names the income", () => {
  const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [132_000], monthlyDebts: 0, size: 1 } } as ScenarioInput;
  // High income and heavy other debt: the ratio lands over 60% while residual income still clears.
  const housing = evaluateScenario(input).qualification.housingPayment;
  let found: ReturnType<typeof recFor> | null = null;
  for (const income of [200_000, 240_000, 300_000]) {
    for (const ratio of [0.605, 0.61, 0.62]) {
      const debts = Math.round(ratio * (income / 12) - housing);
      const r = recFor({ ...input, household: { grossAnnualIncomes: [income], monthlyDebts: debts, size: 1 } } as ScenarioInput);
      const q = r.result.qualification;
      if (!found && q.backEndDti > 0.6 && q.backEndDti < 1 && q.residualIncome?.passes) found = r;
    }
  }
  assert.ok(found, "no VA case with residual passing above 60% was found");
  assert.equal(found!.rec.answer, "conditional");
  assert.match(found!.rec.headline, /60% ceiling this page assumes/);
  assert.match(found!.rec.headline, /VA sets no hard limit/);
  assert.match(found!.rec.headline, /41% guideline/);
  assert.match(found!.rec.headline, /Only residual income and debt-to-income were tested/);
  const income = namedIncome(found!.rec.headline);
  const again = evaluateScenario({ ...found!.result.input, household: { ...found!.result.input.household, grossAnnualIncomes: [income] } });
  assert.ok(again.qualification.passesDti);
});

test("M4: the warning and the card call 45% a ceiling this page assumes, and the card is not a fail where the verdict says Only if", () => {
  const above = recFor({ ...BASE_INPUT, household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } } as ScenarioInput);
  assert.equal(above.rec.answer, "conditional");
  const warning = above.result.warnings.find((w) => /debt-to-income ratio is above/.test(w)) ?? "";
  assert.ok(warning, "expected the above-ceiling warning");
  assert.doesNotMatch(warning, /typically approves/);
  assert.match(warning, /ceiling this page assumes/);
  const card = dtiCard(above.result.input, above.result.qualification);
  assert.notEqual(card.tone, "fail");
  assert.match(card.note, /ceiling this page assumes/);
  assert.doesNotMatch(card.note, /for this program/);

  const stop = recFor({ ...BASE_INPUT, household: { grossAnnualIncomes: [110_000], monthlyDebts: 750, size: 2 } } as ScenarioInput);
  assert.equal(stop.rec.answer, "no");
  assert.equal(dtiCard(stop.result.input, stop.result.qualification).tone, "fail");

  const within = recFor({ ...BASE_INPUT } as ScenarioInput);
  assert.equal(dtiCard(within.result.input, within.result.qualification).tone, "pass");
  assert.match(dtiCard(within.result.input, within.result.qualification).note, /Within the 45% ceiling this page assumes/);
});

test("follow-up: debt payments at or above the whole income are a flat No for every loan type", () => {
  for (const loanType of ["conventional", "fha", "jumbo", "va"] as const) {
    const base = {
      ...BASE_INPUT,
      loanType,
      purchasePrice: loanType === "jumbo" ? 1_800_000 : 900_000,
      downPayment: loanType === "va" ? { kind: "percent", value: 0 } : { kind: "percent", value: 0.2 },
    } as ScenarioInput;
    const monthly = evaluateScenario({ ...base, household: { grossAnnualIncomes: [100_000], monthlyDebts: 0, size: 2 } }).qualification.housingPayment;
    // Income that makes the obligations exactly the whole income, then one dollar above it.
    const atIncome = Math.floor(monthly * 12);
    const atOne = recFor({ ...base, household: { grossAnnualIncomes: [atIncome], monthlyDebts: 0, size: 2 } } as ScenarioInput);
    assert.ok(atOne.result.qualification.backEndDti >= 1, `${loanType} ${atOne.result.qualification.backEndDti}`);
    assert.equal(atOne.rec.answer, "no", `${loanType}: ${atOne.rec.headline}`);
    const below = recFor({ ...base, household: { grossAnnualIncomes: [atIncome + 2_000], monthlyDebts: 0, size: 2 } } as ScenarioInput);
    assert.ok(below.result.qualification.backEndDti < 1);
    if (loanType === "jumbo" || loanType === "fha") assert.equal(below.rec.answer, "conditional", `${loanType}: ${below.rec.headline}`);
  }
});

// ---------------------------------------------------------------------------
// Fix round 3b: cards and warnings that agree with the verdict.
// ---------------------------------------------------------------------------

const BROKE: SavingsPosition = { ...FLUSH, currentSavings: 0, monthlySavings: 0 };
const VA_OVER_60 = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [132_000], monthlyDebts: 0, size: 1 } } as ScenarioInput;

test("3b-1: a cash No with the ratio over the line starts a capital letter", () => {
  const r = recFor({ ...BASE_INPUT, household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } } as ScenarioInput, BROKE);
  assert.equal(r.rec.answer, "no");
  assert.match(r.rec.headline, /^Not this house\. The deposit is pulling away/);
});

test("3b-2: the income card names the income the headline names", () => {
  const va = evaluateScenario(VA_OVER_60).qualification;
  assert.equal(incomeCard(va).annual, va.incomeToPassAnnual);
  assert.notEqual(va.incomeToPassAnnual, va.incomeRequiredAnnual);
  assert.match(incomeCard(va).note, /To pass VA's residual income test and stay at or under the 60% ceiling this page assumes\. VA's 41% figure is a guideline, and VA sets no hard limit\./);

  const over = evaluateScenario({ ...BASE_INPUT, household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } }).qualification;
  assert.ok(!over.passesDti);
  assert.equal(incomeCard(over).annual, over.incomeToPassAnnual);

  const within = evaluateScenario(BASE_INPUT).qualification;
  assert.equal(incomeCard(within).annual, within.incomeToPassAnnual);
  assert.match(incomeCard(within).note, /To stay at or under a 45% debt-to-income ratio\./);
  assert.equal(Math.round(within.incomeRequiredAnnual), 177_756);
});

test("3b-3: VA above 60% with residual passing is a warn card and an honest warning", () => {
  const input = { ...VA_OVER_60 } as ScenarioInput;
  const r = evaluateScenario(input);
  const q = r.qualification;
  assert.ok(q.backEndDti > 0.6 && q.residualIncome?.passes, `ratio ${q.backEndDti}`);
  const card = dtiCard(input, q);
  assert.equal(card.tone, "warn");
  assert.equal(card.note, "Above the 60% ceiling this page assumes. VA's guideline is 41%, and VA sets no hard limit.");
  const w = r.warnings.find((x) => /above VA's 41% guideline/.test(x)) ?? "";
  assert.match(w, /above the 60% ceiling this page assumes\. VA sets no hard limit\. Residual income passes by \$[\d,]+\/month, but this is not a ratio to count on\./);
  assert.doesNotMatch(w, /compensating/);
});

test("3b-3: VA between 41% and 60% states the cited rule and keeps the guideline card", () => {
  const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [145_000], monthlyDebts: 0, size: 1 } } as ScenarioInput;
  const r = evaluateScenario(input);
  const q = r.qualification;
  assert.ok(q.backEndDti > 0.41 && q.backEndDti <= 0.6 && q.residualIncome?.passes, `${q.backEndDti}`);
  {
    assert.match(
      r.warnings.join("\n"),
      /Under 38 CFR 36\.4340, a loan over 41% may be approved with a written justification from the underwriter's supervisor, which is not required when residual income exceeds the guideline by at least 20%\./
    );
    assert.doesNotMatch(r.warnings.join("\n"), /Expect the lender|compensating/);
    assert.doesNotMatch(q.notes.join("\n"), /carry an approval|sinks one|will approve/);
    assert.match(dtiCard(input, q).note, /VA also tests residual income, in the card below\./);
  }
});

test("3b-4: above the ceiling, warning and card give the same specific clause", () => {
  const cases: Array<[Partial<ScenarioInput>, RegExp]> = [
    [{ household: { grossAnnualIncomes: [110_000], monthlyDebts: 750, size: 2 } }, /over the 50% Fannie Mae's automated underwriting allows/],
    [{ household: { grossAnnualIncomes: [60_000], monthlyDebts: 750, size: 2 } }, /Your debt payments are your whole income or more\./],
    [{ loanType: "fha", downPayment: { kind: "percent", value: 0.2 }, household: { grossAnnualIncomes: [100_000], monthlyDebts: 750, size: 2 } }, /above 56\.99%, the highest figure we found lenders quoting for FHA/],
    [{ loanType: "jumbo", purchasePrice: 1_800_000, downPayment: { kind: "amount", value: 360_000 }, household: { grossAnnualIncomes: [200_000], monthlyDebts: 750, size: 2 } }, /over 43%, a common jumbo lender ceiling/],
    [{ household: { grossAnnualIncomes: [170_000], monthlyDebts: 750, size: 2 } }, /Some approvals go higher\./],
  ];
  for (const [o, clause] of cases) {
    const input = { ...BASE_INPUT, ...o } as ScenarioInput;
    const r = evaluateScenario(input);
    const w = r.warnings.find((x) => /debt-to-income ratio is above/.test(x)) ?? "";
    const card = dtiCard(input, r.qualification).note;
    assert.match(w, clause, w);
    assert.match(card, clause, card);
    assert.match(w, /You would need \$[\d,]+\/year to get under \d+%, or less monthly debt, or a cheaper house\./);
    assert.doesNotMatch(card, /past the point where the verdict says No/);
  }
});

test("VA reason names residual income as the test that passed, not debt-to-income alone", () => {
  const input = { ...BASE_INPUT, loanType: "va", downPayment: { kind: "percent", value: 0 }, household: { grossAnnualIncomes: [145_000], monthlyDebts: 0, size: 1 } } as ScenarioInput;
  const { rec, result } = recFor(input);
  const q = result.qualification;
  assert.ok(q.residualIncome?.passes && q.backEndDti > 0.41, "need VA with residual passing and DTI over 41%");
  const reason = rec.because.join("\n");
  assert.doesNotMatch(reason, /On debt-to-income alone/);
  assert.match(reason, /VA's residual income test passes, clearing by \$[\d,]+\/month\. Debt-to-income is [\d.]+% against VA's 41% guideline\./);
});

// ---------------------------------------------------------------------------
// Fix round 4: rounding and wording.
// ---------------------------------------------------------------------------

test("4-1: every income the card names is rounded up and passes when typed back", () => {
  assert.equal(incomeCard(evaluateScenario(BASE_INPUT).qualification).annual, 177_757);
  for (const loanType of ["conventional", "fha", "va", "jumbo"] as const) {
    const input = { ...BASE_INPUT, loanType } as ScenarioInput;
    const named = incomeCard(evaluateScenario(input).qualification).annual;
    assert.ok(Number.isInteger(named), `${loanType}: ${named}`);
    const typed = evaluateScenario({ ...input, household: { ...input.household, grossAnnualIncomes: [named] } });
    assert.ok(typed.qualification.passesDti, `${loanType}: ${named} does not pass`);
  }
});

const NO_RETURN: SavingsPosition = { ...FLUSH, currentSavings: 40_000, monthlySavings: 2_000, savingsReturn: 0 };

test("4-3: a cash No does not say the deposit is pulling away while first-year savings outgrow it", () => {
  const { rec, result } = recFor(BASE_INPUT, NO_RETURN);
  const race = savingsRace(raceInputFor(BASE_INPUT, result, NO_RETURN, 0.065));
  assert.equal(race.yearsToAfford, null);
  assert.equal(race.losingGround, false);
  assert.equal(rec.answer, "no");
  assert.match(rec.headline, /saving does not reach the deposit within the thirty years this page models/);
  assert.doesNotMatch(rec.headline, /pulling away|faster than you save/);
  assert.equal(raceNote(race), "Saving does not reach it within the thirty years this page models.");
});

test("4-3: the deposit is still said to pull away when it outgrows first-year saving", () => {
  const { rec, result } = recFor(BASE_INPUT, BROKE);
  assert.match(rec.headline, /the deposit is pulling away faster than you save/);
  assert.equal(raceNote(savingsRace(raceInputFor(BASE_INPUT, result, BROKE, 0.065))), "The target moves faster than you save.");
});
