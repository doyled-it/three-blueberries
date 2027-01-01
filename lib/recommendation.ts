/**
 * The answer to the question the page is named after.
 *
 * "Should you buy it?" used to be answered by the rent-versus-buy model alone,
 * under a subheading that opened by refusing to answer: "Not a yes or no: that
 * depends on assumptions nobody can pin down." That is true of the INVESTMENT
 * question and false of the question a reader is actually asking, which has
 * three parts and only one of them is assumption-heavy:
 *
 *   1. Will a lender give you this loan?        Not an assumption. Arithmetic.
 *   2. Do you have the cash to close?           Not an assumption. Arithmetic.
 *   3. Does owning beat renting for you?        Assumption-heavy, genuinely.
 *
 * Two of the three have hard answers, and they are the two that stop most
 * purchases. Hedging all three because the third is uncertain hands the reader
 * a shrug where a number belongs.
 *
 * So this returns a clear answer, then everything that qualifies it. The
 * caveats are not softened and are not optional: they travel with the verdict
 * as data, so the UI cannot render the answer without them.
 *
 * DELIBERATELY NOT MODELLED, because the honest version of a clear answer is
 * clear about its own edges: whether you want to live there, whether you will
 * still have the job, whether the specific house is sound, and what a competing
 * offer will do to the price. Those decide more purchases than anything here.
 */

import type { Qualification, ScenarioInput, ScenarioResult } from "./types.ts";
import type { DecisionThresholds, SavingsRaceInput, SavingsRaceResult } from "./rent-vs-buy.ts";
import { savingsRace, LONG_RUN_WAGE_GROWTH } from "./rent-vs-buy.ts";
import {
  DTI_CEILINGS,
  aboveCeilingClause,
  vaRatioMeetsByRounding,
  vaRatioMeetsStandard,
  vaRatioText,
} from "./data/programs.ts";

/**
 * `no` means a gate fails that money cannot quickly fix.
 * `not-yet` means it fails on cash, which is a matter of time and is dated.
 * `conditional` means it works only if something specific is true.
 * `yes` means every gate clears on the reader's own numbers.
 */
export type Answer = "yes" | "conditional" | "not-yet" | "no";

export interface Recommendation {
  answer: Answer;
  /** The actual answer, with the binding number in it, and any assumption a date rests on. */
  headline: string;
  /** Why, most binding first. */
  because: string[];
  /** What would have to change. Empty when the answer is yes. */
  conditions: string[];
  /** What this answer cannot see. Never empty, never optional. */
  caveats: string[];
}

export interface SavingsPosition {
  currentSavings: number;
  monthlySavings: number;
  savingsReturn: number;
  /** Current rent and its growth, so the deposit timeline accounts for rent rising. */
  currentRent: number;
  rentGrowth: number;
}

/** What a savings account pays, roughly: the comparison for a stock-like return. */
export const CAUTIOUS_RETURN = 0.045;

/**
 * The one description of "how long until the cash is there". The answer at the
 * top of the page and the savings panel both run `savingsRace` on this, so they
 * cannot disagree.
 */
export function raceInputFor(
  input: ScenarioInput,
  result: ScenarioResult,
  savings: SavingsPosition,
  homeAppreciation: number
): SavingsRaceInput {
  return {
    targetPrice: input.purchasePrice,
    downPaymentPercent: result.loan.downPaymentPercent,
    // Everything due at closing on top of the deposit, escrow included.
    closingCostRate: (result.cashToClose.total - result.loan.downPaymentAmount) / input.purchasePrice,
    currentSavings: savings.currentSavings,
    monthlySavings: savings.monthlySavings,
    savingsReturn: savings.savingsReturn,
    homeAppreciation,
    currentRent: savings.currentRent,
    rentGrowth: savings.rentGrowth,
  };
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number, places = 1) => `${(n * 100).toFixed(places)}%`;

/** The line under "Time to get there" in the savings panel. */
export function raceNote(race: SavingsRaceResult): string {
  if (race.priceThen) return `The house costs ${money(race.priceThen)} by then.`;
  return race.losingGround
    ? "The target moves faster than you save."
    : "Saving does not reach it within the thirty years this page models.";
}

/**
 * The assumptions behind a "years until you can afford it" figure, and what
 * happens to it on a savings-account return. Shown wherever the figure is.
 */
export function assumptionNote(race: SavingsRaceInput): string {
  const used = pct(race.savingsReturn);
  const basis =
    `That assumes ${used} a year on your savings, what you save each month rising with wages ` +
    `(${pct(race.wageGrowth ?? LONG_RUN_WAGE_GROWTH)} a year), and rent rising ${pct(race.rentGrowth ?? 0)} a year.`;
  if (race.savingsReturn <= CAUTIOUS_RETURN) return basis;

  const years = savingsRace(race).yearsToAfford;
  const cautious = savingsRace({ ...race, savingsReturn: CAUTIOUS_RETURN }).yearsToAfford;
  const slower = cautious === null || (years !== null && cautious > years);
  const atCautious =
    cautious === null
      ? `you do not get there within thirty years`
      : `it is ${slower ? "" : "still "}about ${cautious} year${cautious === 1 ? "" : "s"}`;
  return (
    `${basis} A ${used} return is a stock-like assumption that can lose money over a few years` +
    `${slower ? ", and money in a savings account gets there later" : ""}. At ${pct(CAUTIOUS_RETURN)} ${atCautious}.`
  );
}

/** Added to a headline when a gate stops the answer before the rent-versus-buy window is read. */
const NEVER_AHEAD = "On these assumptions renting and investing stays ahead for all 30 years.";
/** What every headline that rests on the ratio has to say about the rest of underwriting. */
const DTI_ONLY = "Only debt-to-income was tested, not the lender's other rules.";

/**
 * Where the ratio stands against the line this page draws.
 *   within         the loan's own test passes.
 *   above-line     over the line the page assumes, but nothing firm stops it: "Only if".
 *   residual-only  VA's residual income fails while the ratio meets its 41% standard, so one
 *                  of two standards is missed (38 CFR 36.4340(c)(1)): "Only if".
 *   stops          something firm stops it: payments that reach the whole income (arithmetic),
 *                  both VA standards missed, or conventional above the 50% Fannie Mae's
 *                  automated underwriting allows (B3-6-02).
 */
export function dtiStanding(input: ScenarioInput, q: Qualification): "within" | "above-line" | "residual-only" | "stops" {
  if (q.passesDti) return "within";
  if (!(q.backEndDti < 1)) return "stops";
  if (q.residualIncome && !q.residualIncome.passes) {
    return vaRatioMeetsStandard(q.backEndDti) ? "residual-only" : "stops";
  }
  const conventionalOverMax = input.loanType === "conventional" && q.backEndDti > DTI_CEILINGS.conventional.max;
  return conventionalOverMax ? "stops" : "above-line";
}

/** The residual income card: red where the verdict is No, amber where VA's other standard is still met. */
export function residualCardTone(input: ScenarioInput, q: Qualification): "pass" | "warn" | "fail" {
  if (q.residualIncome?.passes) return "pass";
  return dtiStanding(input, q) === "residual-only" ? "warn" : "fail";
}

/** The "Income needed for this house" card: the figure and its note. */
export function incomeCard(q: Qualification): { annual: number; note: string } {
  if (q.dtiIsGuideline) {
    // The figure is the income from which every higher one passes. A step in the
    // tax estimate can leave a passing income below it, and this may be yours.
    const passesNow = !!q.residualIncome?.passes && q.backEndDti <= DTI_CEILINGS.va.max;
    if (passesNow && q.incomeToPassAnnual > q.grossMonthlyIncome * 12) {
      return {
        annual: q.incomeToPassAnnual,
        note: `Your income already passes both VA's residual income test and the ${pct(DTI_CEILINGS.va.max, 0)} ceiling this page assumes. This is the figure from which every higher income passes too: some between yours and it do not, because of a step in the tax estimate.`,
      };
    }
    return {
      annual: q.incomeToPassAnnual,
      note: `To pass VA's residual income test and stay at or under the ${pct(DTI_CEILINGS.va.max, 0)} ceiling this page assumes. VA's ${pct(q.dtiCeiling, 0)} figure is a guideline, and VA sets no hard limit.`,
    };
  }
  if (q.backEndDti > q.dtiCeiling) {
    return {
      annual: q.incomeToPassAnnual,
      note: `To get under the ${pct(q.dtiCeiling, 0)} debt-to-income ceiling this page assumes.`,
    };
  }
  return { annual: q.incomeToPassAnnual, note: `To stay at or under a ${pct(q.dtiCeiling, 0)} debt-to-income ratio.` };
}

/** The debt-to-income card: the same line and the same reading as the verdict, so they cannot disagree. */
export function dtiCard(input: ScenarioInput, q: Qualification): { tone: "pass" | "warn" | "fail" | "none"; note: string } {
  if (q.dtiIsGuideline) {
    if (q.backEndDti > DTI_CEILINGS.va.max && q.residualIncome?.passes) {
      return {
        tone: "warn",
        note: `Above the ${pct(DTI_CEILINGS.va.max, 0)} ceiling this page assumes. VA's guideline is ${pct(q.dtiCeiling, 0)}, and VA sets no hard limit.`,
      };
    }
    const standard = vaRatioMeetsByRounding(q.backEndDti)
      ? `This meets VA's ${pct(q.dtiCeiling, 0)} standard: VA rounds to the nearest whole percent.`
      : `VA's ${pct(q.dtiCeiling, 0)} standard is not a hard limit.`;
    return { tone: "none", note: `${standard} VA also tests residual income, in the card below.` };
  }
  const standing = dtiStanding(input, q);
  const line = pct(q.dtiCeiling, 0);
  if (standing === "within") return { tone: "pass", note: `Within the ${line} ceiling this page assumes.` };
  const tone = standing === "above-line" ? "warn" : "fail";
  return { tone, note: `Above the ${line} ceiling this page assumes. ${aboveCeilingClause(input.loanType, q.backEndDti)}` };
}

export function recommend(
  input: ScenarioInput,
  result: ScenarioResult,
  decision: DecisionThresholds,
  holdYears: number,
  savings: SavingsPosition,
  homeAppreciation: number
): Recommendation {
  const q = result.qualification;
  const cashShort = result.cashToClose.total - savings.currentSavings;
  const because: string[] = [];
  const conditions: string[] = [];
  // Read the rent-versus-buy window first, so a gate that stops early can still say
  // that renting stays ahead. On paper (the print report has no such section) the
  // stop would otherwise look like the whole story.
  const neverAhead = decision.buyWindow.start === null;
  const orNever = (headline: string) => (neverAhead ? `${headline} ${NEVER_AHEAD}` : headline);

  // --- gate 0: does the program itself allow this loan? ---------------------
  // Tested before debt-to-income, because a loan FHA will not insure is not
  // rescued by a low ratio. Sources: HUD Handbook 4000.1 (Update 18, last
  // revised 2026-08-12): minimum required investment of 3.5% of adjusted value,
  // 90% maximum LTV at a decision credit score of 500 to 579, no FHA loan under
  // 500; and the county limit from HUD's 2026 file.
  const programStop = fhaProgramStop(input, result);
  if (programStop) {
    because.push(programStop.reason);
    conditions.push(programStop.fix);
    return {
      answer: "no",
      headline: orNever(`No, not as an FHA loan. ${programStop.reason}`),
      because,
      conditions,
      caveats: caveatsFor(input, result),
    };
  }

  // --- gate 1: will a lender lend? -----------------------------------------
  // A ratio over the page's ceiling is a flat No only where something firm stands
  // behind it: payments that reach or pass the whole income (arithmetic, not a
  // program rule), both VA standards missed, or conventional above the 50%
  // Fannie Mae's automated underwriting allows (B3-6-02). Everywhere else some
  // approvals go higher and no source gives a hard maximum, so the page says the
  // ratio is over the line it assumes, and still states the rest. VA's residual
  // income failing on a ratio that meets 41% is one standard of two, which does
  // not disqualify by itself (38 CFR 36.4340(c)).
  const programMax = DTI_CEILINGS[input.loanType].max;
  const isVa = input.loanType === "va";
  const residualFails = !!q.residualIncome && !q.residualIncome.passes;
  const paymentsReachIncome = !(q.backEndDti < 1);
  const standing = dtiStanding(input, q);
  const flatNo = standing === "stops";
  const aboveCeilingOnly = standing === "above-line";
  const residualOnly = standing === "residual-only";
  /** Either of the two "Only if" readings of the ratio gate. */
  const offLine = aboveCeilingOnly || residualOnly;
  const residualShort = q.residualIncome ? money(q.residualIncome.required - q.residualIncome.available) : "";
  /** The ratio the page draws its line at: VA's own guideline is not a line, so its 60% is. */
  const pageLine = isVa ? programMax : q.dtiCeiling;
  const grossIncome = input.household.grossAnnualIncomes.reduce((a, b) => a + b, 0);
  /** What a headline that passed the ratio says it passed, and what it did not test. */
  const dtiPass = isVa ? `VA's residual income test passes` : `Debt-to-income is within the ceiling`;
  const tested = isVa
    ? `Only residual income and debt-to-income were tested, not the lender's other rules.`
    : DTI_ONLY;
  if (flatNo) {
    const test = paymentsReachIncome
      ? `which is your whole income or more, so the payments cannot be met`
      : residualFails
        ? `above VA's ${pct(q.dtiCeiling, 0)} standard, and VA's residual income test fails too`
        : `over the 50% Fannie Mae's automated underwriting allows`;
    const failsBoth = residualFails && !paymentsReachIncome;
    because.push(
      grossIncome > 0
        ? `${input.county} County, ${money(input.purchasePrice)}, and your income put you at ${pct(q.backEndDti)} ` +
            `debt-to-income, ${test}.`
        : `${input.county} County, ${money(input.purchasePrice)}, and no income entered, so the payments cannot be met.`
    );
    conditions.push(
      `Income of ${money(q.incomeToPassAnnual)}/year instead of ${money(grossIncome)}, or less monthly debt, or a cheaper house.`
    );
    if (residualFails) {
      because.push(
        `Residual income misses VA's minimum by ${residualShort}/month.` +
          (failsBoth
            ? ` 38 CFR 36.4340(c) says failing one standard does not automatically disqualify, and this fails both: ` +
              `the ${pct(q.dtiCeiling, 0)} ratio and residual income.`
            : "")
      );
    }
    return {
      answer: "no",
      headline: orNever(
        `No, not this house at this price on this income. ` +
          (failsBoth ? `It misses both VA standards, the ${pct(q.dtiCeiling, 0)} ratio and residual income. ` : "") +
          `${money(q.incomeToPassAnnual)}/year would do it.`
      ),
      because,
      conditions,
      caveats: caveatsFor(input, result),
    };
  }

  if (aboveCeilingOnly) {
    const lenderNote = isVa
      ? `Residual income passes, but this is well over VA's ${pct(q.dtiCeiling, 0)} guideline. VA sets no hard limit, ` +
        `and ${pct(programMax, 0)} is this page's own line, not a VA rule. It is not a ratio to count on.`
      : input.loanType === "jumbo"
        ? q.backEndDti > programMax
          ? `That is also over ${pct(programMax, 0)}, a common jumbo lender ceiling. Jumbo lenders set their own limits.`
          : `Jumbo lenders set their own limits.`
        : input.loanType === "fha"
          ? q.backEndDti > programMax
            ? `That is above ${pct(programMax, 2)}, the highest figure we found lenders quoting for FHA. HUD's handbook ` +
              `did not give us a hard maximum, and this is not a ratio to count on.`
            : `Automated approval can go higher: ${pct(programMax, 2)} is the most lenders quote, a figure we did not ` +
              `find in HUD's handbook. It is not a ratio to count on.`
          : `Fannie Mae's automated underwriting allows up to ${pct(programMax, 0)}, but it is not a ratio to count on.`;
    because.push(`Debt-to-income is ${pct(q.backEndDti)} against the ${pct(pageLine, 0)} ceiling this page assumes. ${lenderNote}`);
    conditions.push(
      `Income of ${money(q.incomeToPassAnnual)}/year instead of ${money(grossIncome)}, or less monthly debt, or a cheaper house, ` +
        `to get under ${pct(pageLine, 0)}.`
    );
  } else if (residualOnly) {
    because.push(
      `Debt-to-income is ${vaRatioText(q.backEndDti)}, which meets VA's ${pct(q.dtiCeiling, 0)} standard` +
        (vaRatioMeetsByRounding(q.backEndDti) ? `: VA rounds to the nearest whole percent. ` : `. `) +
        `Residual income misses VA's minimum by ${residualShort}/month. Ordinarily a veteran must meet both standards. ` +
        `Under 38 CFR 36.4340(c)(1) the loan may be approved with a justification from the underwriter's supervisor. ` +
        `That is an exception, not something to count on.`
    );
    conditions.push(
      `Income of ${money(q.incomeToPassAnnual)}/year instead of ${money(grossIncome)}, or less monthly debt, or a cheaper house, ` +
        `to pass both VA standards.`
    );
  } else {
    because.push(
      q.dtiIsGuideline
        ? `VA's residual income test passes, clearing by ` +
            `${money((q.residualIncome?.available ?? 0) - (q.residualIncome?.required ?? 0))}/month. ` +
            `Debt-to-income is ${vaRatioText(q.backEndDti)}` +
            (vaRatioMeetsByRounding(q.backEndDti)
              ? `, which meets VA's ${pct(q.dtiCeiling, 0)} standard: VA rounds to the nearest whole percent.`
              : ` against VA's ${pct(q.dtiCeiling, 0)} guideline.`)
        : `On debt-to-income alone the loan works: ${pct(q.backEndDti)} against a ${pct(q.dtiCeiling, 0)} ceiling.`
    );
  }
  /** The headline when the ratio is over the page's ceiling: it leads, and the verdict never says No. */
  const overLenderMax = aboveCeilingOnly && !isVa && q.backEndDti > programMax;
  const aboveCeilingHeadline = isVa
    ? `VA's residual income test passes, but debt-to-income is ${pct(q.backEndDti)}, above the ${pct(pageLine, 0)} ceiling ` +
      `this page assumes and well over VA's ${pct(q.dtiCeiling, 0)} guideline. VA sets no hard limit. ` +
      `${money(q.incomeToPassAnnual)}/year would get under it.`
    : `Above the ${pct(pageLine, 0)} debt-to-income ceiling this page assumes. ` +
      (overLenderMax
        ? input.loanType === "jumbo"
          ? `It is also over ${pct(programMax, 0)}, a common jumbo lender ceiling, and jumbo lenders set their own limits.`
          : `It is also above ${pct(programMax, 2)}, the highest figure we found lenders quoting for FHA, and HUD's handbook ` +
            `did not give us a hard maximum.`
        : input.loanType === "jumbo"
          ? `Jumbo lenders set their own limits.`
          : `Some automated approvals go higher.`) +
      ` ${money(q.incomeToPassAnnual)}/year would get under it.`;
  const residualHeadline =
    `VA's residual income test fails by ${residualShort}/month. Ordinarily a veteran must meet both VA standards, ` +
    `and this meets only the ${pct(q.dtiCeiling, 0)} debt-to-income one. Under 38 CFR 36.4340(c)(1) the loan may be approved ` +
    `with a justification from the underwriter's supervisor, which is not something to count on. ` +
    `${money(q.incomeToPassAnnual)}/year would pass both.`;
  const ratioHeadline = residualOnly ? residualHeadline : aboveCeilingHeadline;
  /** A cash answer still decides the badge; an "Only if" ratio adds its own sentence and the "only tested" line. */
  const cashWithRatio = (cashHeadline: string) =>
    offLine ? `${cashHeadline} ${ratioHeadline} ${tested}` : cashHeadline;
  /** Only the answers that were left to the ratio and the window become "Only if". */
  const finish = (answer: Answer, headline: string): Recommendation => {
    const cashAnswer = answer === "no" || answer === "not-yet";
    return {
      answer: offLine && !cashAnswer ? "conditional" : answer,
      headline: offLine && !cashAnswer ? orNever(`${ratioHeadline} ${tested}`) : headline,
      because,
      conditions,
      caveats: caveatsFor(input, result),
    };
  };

  // --- gate 2: is the cash there? ------------------------------------------
  // A dated answer, because "save more" is not advice, it is a timeline.
  if (cashShort > 0) {
    const raceInput = raceInputFor(input, result, savings, homeAppreciation);
    const race = savingsRace(raceInput);

    because.push(
      `The cash is not there yet. Closing needs ${money(result.cashToClose.total)} and you have ` +
        `${money(savings.currentSavings)}, a gap of ${money(cashShort)}.`
    );
    const rentNote =
      savings.rentGrowth > LONG_RUN_WAGE_GROWTH
        ? ` Your ${money(savings.currentRent)} rent rising ${pct(savings.rentGrowth)} a year is faster than wages, ` +
          `which eats into what you can save.`
        : "";
    conditions.push(
      race.yearsToAfford === null
        ? `At ${money(savings.monthlySavings)}/month against ${pct(homeAppreciation)} appreciation you do not close ` +
          `this gap within thirty years. The deposit target is growing by ${money(race.targetGrowsBy)}/year and your ` +
          `savings by ${money(race.savingsGrowBy)}.${rentNote}`
        : `About ${race.yearsToAfford} year${race.yearsToAfford === 1 ? "" : "s"} of saving at ` +
          `${money(savings.monthlySavings)}/month, by which point the house is ${money(race.priceThen ?? 0)} and needs ` +
          `${money(race.cashNeededThen ?? 0)} in cash at closing.${rentNote}`
    );

    // Past thirty years is not the same as losing ground: savings can outgrow
    // the deposit in year one and still never catch it.
    const never = race.losingGround
      ? "the deposit is pulling away faster than you save"
      : "saving does not reach the deposit within the thirty years this page models";

    return finish(
      race.yearsToAfford === null ? "no" : "not-yet",
      orNever(
        cashWithRatio(
          (race.yearsToAfford === null
            ? `Not this house. ${offLine ? never.charAt(0).toUpperCase() + never.slice(1) : `${isVa ? dtiPass : "Your debt-to-income is within the ceiling"}, but ${never}`}, ` +
              `and the gap is ${money(cashShort)}. `
            : `Not yet, and the gap is ${money(cashShort)}. On your current saving that is about ` +
              `${race.yearsToAfford} year${race.yearsToAfford === 1 ? "" : "s"} away. `) + assumptionNote(raceInput)
        )
      )
    );
  }

  because.push(
    `The cash is there. ${money(result.cashToClose.total)} to close against ${money(savings.currentSavings)} saved.`
  );

  // --- gate 3: does owning beat renting AT YOUR horizon? -------------------
  // The genuinely assumption-heavy one, so it is the only gate whose answer is
  // hedged, and the hedge names the assumption rather than gesturing at it.
  //
  // "Ahead at your hold year" is the test, not "crossed once by then". Owning
  // can lead in a middle window and trail at the end, so the window has to be
  // reasoned about, not just the first crossing.
  const { start, end } = decision.buyWindow;

  if (start === null) {
    // Owning never leads.
    because.push(
      `Against renting it never catches up. Over thirty years, renting and investing the difference stays ahead.`
    );
    conditions.push(
      decision.priceNeeded !== null
        ? `A price around ${money(decision.priceNeeded)} instead of ${money(input.purchasePrice)}.`
        : `No price in the search range makes this work against your rent.`
    );
    return finish(
      "conditional",
      `${dtiPass} and the cash is there, but renting and investing stays ahead for all 30 years. ${tested}`
    );
  }

  if (!decision.worthIt) {
    // Owning leads a window, but the reader's horizon is outside it. Two shapes:
    // too short to reach the window, or long enough to have passed it.
    const pastWindow = end !== null && holdYears >= end;
    if (pastWindow) {
      because.push(
        `Against renting it is ahead only between year ${start} and year ${end - 1}. You plan to stay ${holdYears}, ` +
          `past the point renting pulls back ahead, because the money you didn't sink into the house compounds faster ` +
          `than it appreciates.`
      );
      conditions.push(`Selling between year ${start} and year ${end - 1}, not holding to ${holdYears}.`);
      return finish(
        "conditional",
        `Only if you sell on time. Owning is ahead between year ${start} and year ${end - 1}, but you plan to stay ` +
          `${holdYears}, by which point renting is ahead again. ${tested}`
      );
    }
    // Too short to reach the window.
    because.push(
      `Against renting it does not pull ahead until year ${start}, and you expect to stay ${holdYears}.`
    );
    conditions.push(
      end === null
        ? `Staying at least ${start} years instead of ${holdYears}.`
        : `Staying between year ${start} and year ${end - 1}, instead of ${holdYears}.`
    );
    if (decision.priceNeeded !== null && decision.priceNeeded < input.purchasePrice) {
      conditions.push(`Or a price around ${money(decision.priceNeeded)}, which is ahead by your ${holdYears}.`);
    }
    return finish(
      "conditional",
      `Yes, if you stay longer. Owning does not pull ahead until year ${start}, past the ${holdYears} you expect. ${tested}`
    );
  }

  // worthIt: owning is ahead at the hold year. Clean yes only if the lead holds.
  if (end !== null) {
    because.push(
      `Against renting it is ahead at year ${holdYears}, but only in a window: its lead ends after year ${end - 1}. Sell by ` +
      `then and you win; hold longer and renting is ahead again.`
    );
    conditions.push(`Selling by year ${end - 1}. Past that, renting pulls back ahead.`);
    return finish(
      "yes",
      `Yes, if you sell on time. ${dtiPass}, the cash is there, and owning is ahead at ` +
        `year ${holdYears}, but its lead over renting ends after year ${end - 1}. ${tested}`
    );
  }

  because.push(
    `Against renting it pulls ahead in year ${decision.breakevenYear} and stays ahead through your ${holdYears}.`
  );

  return finish(
    "yes",
    `Yes. ${dtiPass}, the cash is there, and owning is ahead of renting at year ` +
      `${holdYears} and stays there. ${tested}`
  );
}

/**
 * FHA's own entry rules, which a debt-to-income ratio cannot pass for you.
 * Returns the first one that fails, or null. Conventional and VA have no entry
 * rule here: a lender minimum for conventional was not sourced, so none is
 * claimed.
 */
function fhaProgramStop(input: ScenarioInput, result: ScenarioResult): { reason: string; fix: string } | null {
  if (input.loanType !== "fha") return null;
  const { loan } = result;
  if (loan.exceedsFhaLimit) {
    return {
      reason:
        `At ${money(loan.baseLoanAmount)}, the base loan is above FHA's ${money(loan.fhaLimit)} limit for ` +
        `${input.county} County in ${loan.limitYear}, so FHA will not insure it.`,
      fix: `A base loan of ${money(loan.fhaLimit)} or less (a bigger deposit or a cheaper house), or a different loan type.`,
    };
  }
  if (input.creditScore < 500) {
    return {
      reason: `FHA does not insure a loan for a borrower whose decision credit score is under 500, and yours is ${input.creditScore}.`,
      fix: `A decision credit score of at least 500, and 580 for the 3.5% minimum deposit.`,
    };
  }
  const minDown = input.creditScore < 580 ? 0.1 : 0.035;
  if (loan.downPaymentPercent < minDown - 1e-9) {
    return {
      reason:
        input.creditScore < 580
          ? `At a credit score of ${input.creditScore}, FHA limits the loan to 90% of the price, so the deposit has to be ` +
            `at least 10%. Yours is ${pct(loan.downPaymentPercent)}.`
          : `FHA requires a deposit of at least 3.5% of the price. Yours is ${pct(loan.downPaymentPercent)}.`,
      fix: `A deposit of at least ${money(input.purchasePrice * minDown)} (${pct(minDown)}).`,
    };
  }
  return null;
}

/**
 * What the answer cannot see, plus the specific risks on THIS scenario.
 *
 * Never empty. A clear answer earns the right to be clear by being explicit
 * about its edges, and the first three here decide more purchases than anything
 * the engine models.
 */
function caveatsFor(input: ScenarioInput, result: ScenarioResult): string[] {
  const caveats = [
    `This cannot see whether you want to live there, whether the house is sound, or whether you will still have the ` +
      `income in five years. Those matter as much as the arithmetic.`,
    `The rent-versus-buy half turns on appreciation, investment return and rent growth, none of which anyone knows. ` +
      `Move those sliders and watch how far the answer travels before you trust it.`,
    `The return on invested money is counted before tax, which favours renting. No tax is taken on a gain when the ` +
      `house is sold, though the IRS excludes at most $250,000 of it, or $500,000 filing jointly, which favours owning.`,
  ];

  // Scenario-specific risks that do not flip the answer but change what you are
  // agreeing to. Each one is already a warning elsewhere; repeating the
  // load-bearing ones here means the verdict is not read in isolation.
  const mi = result.lines.find((l) => l.key === "mortgageInsurance");
  if (input.loanType === "fha" && result.loan.downPaymentPercent < 0.1) {
    caveats.push(
      `FHA mortgage insurance at ${money(mi?.monthly ?? 0)}/month never comes off this loan. Under 10% down it runs ` +
        `for the life of it, and the only exit is refinancing out of FHA entirely.`
    );
  }
  if (result.trueMonthlyTotal > result.lenderMonthlyTotal) {
    caveats.push(
      `The lender is underwriting ${money(result.lenderMonthlyTotal)}/month. What actually leaves your account is ` +
        `${money(result.trueMonthlyTotal)} on average, before tax relief, because maintenance is real and lenders do not count it.`
    );
  }
  if (input.melloRoosAnnual === 0) {
    caveats.push(
      `You have entered no Mello-Roos. If this is new construction that is probably wrong, and it is an easy ` +
        `cost to miss in California. Check the title report, not the listing.`
    );
  }

  return caveats;
}
