/**
 * The engine.
 *
 * Takes a purchase scenario and returns every dollar it costs, itemized, with
 * a citation and a plain-English basis on every single line.
 *
 * Two totals come out of this, and the difference between them is the entire
 * reason the project exists:
 *
 *   lenderMonthlyTotal, what underwriting counts and what a mortgage
 *                        calculator shows you.
 *   trueMonthlyTotal, what actually leaves your bank account.
 */

import { balanceAfter, monthLtvReaches, monthlyPayment, totalInterest } from "./amortization.ts";
import { conformingLimitFor } from "./data/ca-loan-limits.ts";
import { limitYearFor, effectiveDateLabel } from "./limit-year.ts";
import { fairPlanRisk } from "./insurance.ts";
import {
  CA_HOMEOWNERS_EXEMPTION,
  DEFAULT_CLOSING_COST_RATE,
  DEFAULT_MAINTENANCE_RATE,
  IMPOUND_MONTHS_INSURANCE,
  IMPOUND_MONTHS_TAXES,
  countyTaxRate,
  estimateInsuranceAnnual,
  hasCountySpecificTaxRate,
} from "./data/ca-property.ts";
import {
  DTI_CEILINGS,
  aboveCeilingClause,
  FHA_NATIONAL_CEILING_BY_YEAR,
  FHA_NATIONAL_FLOOR_BY_YEAR,
  FHA_UPFRONT_MIP_RATE,
  fhaLimitFor,
  PMI_AUTO_TERMINATION_LTV,
  PMI_REQUEST_CANCELLATION_LTV,
  VA_UTILITY_PER_SQFT,
  vaRatioMeetsStandard,
  fhaAnnualMipRate,
  fhaMipDurationMonths,
  pmiAnnualRate,
  vaFundingFeeRate,
  vaResidualIncomeRequired,
} from "./data/programs.ts";
import type {
  CashToClose,
  LineItem,
  LoanFacts,
  MortgageInsuranceResult,
  Qualification,
  ScenarioInput,
  ScenarioResult,
} from "./types.ts";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number, places = 2) => `${(n * 100).toFixed(places)}%`;

// ---------------------------------------------------------------------------
// Loan shape
// ---------------------------------------------------------------------------

export function deriveLoanFacts(input: ScenarioInput): LoanFacts {
  const price = input.purchasePrice;

  const downPaymentAmount =
    input.downPayment.kind === "percent" ? price * input.downPayment.value : Math.min(input.downPayment.value, price);
  const downPaymentPercent = price > 0 ? downPaymentAmount / price : 0;
  const baseLoanAmount = Math.max(price - downPaymentAmount, 0);

  // Upfront program fees, which may be financed into the balance or paid in cash.
  let financedUpfrontFee = 0;
  let upfrontFeePaidInCash = 0;

  if (input.loanType === "va" && input.va) {
    const feeRate = vaFundingFeeRate(downPaymentPercent, input.va.firstUse, input.va.disabilityExempt);
    const fee = baseLoanAmount * feeRate;
    if (input.va.financeFundingFee) financedUpfrontFee = fee;
    else upfrontFeePaidInCash = fee;
  }

  if (input.loanType === "fha") {
    const fee = baseLoanAmount * FHA_UPFRONT_MIP_RATE;
    // Financing UFMIP is the overwhelming default; paying cash is opt-in.
    if (input.fha?.financeUpfrontMip === false) upfrontFeePaidInCash = fee;
    else financedUpfrontFee = fee;
  }

  const choice = limitYearFor(input.asOf);
  const limitYear = choice.year;
  const conformingLimit = conformingLimitFor(input.county, limitYear);
  // FHA's limit is a different table entirely. Carry it on every scenario so the
  // FHA branch never has to reach for the conforming one by mistake again.
  const fhaLimit = fhaLimitFor(input.county, limitYear);
  const nextYear = choice.nextYear
    ? {
        year: choice.nextYear,
        conformingLimit: conformingLimitFor(input.county, choice.nextYear),
        fhaLimit: fhaLimitFor(input.county, choice.nextYear),
      }
    : null;

  return {
    basePrice: price,
    downPaymentAmount,
    downPaymentPercent,
    baseLoanAmount,
    totalLoanAmount: baseLoanAmount + financedUpfrontFee,
    financedUpfrontFee,
    upfrontFeePaidInCash,
    // LTV is measured on the base loan against purchase price, financed upfront
    // fees don't count against you for mortgage insurance pricing.
    ltv: price > 0 ? baseLoanAmount / price : 0,
    limitYear,
    newerLimitsMayExist: choice.newerMayExist,
    conformingLimit,
    exceedsConformingLimit: baseLoanAmount > conformingLimit,
    fhaLimit,
    exceedsFhaLimit: baseLoanAmount > fhaLimit,
    fhaFloor: FHA_NATIONAL_FLOOR_BY_YEAR[limitYear],
    fhaCeiling: FHA_NATIONAL_CEILING_BY_YEAR[limitYear],
    nextYear,
  };
}

// ---------------------------------------------------------------------------
// Mortgage insurance
// ---------------------------------------------------------------------------

export function computeMortgageInsurance(input: ScenarioInput, loan: LoanFacts): MortgageInsuranceResult | null {
  if (input.loanType === "va") return null;

  if (input.loanType === "fha") {
    const rate = fhaAnnualMipRate({
      baseLoanAmount: loan.baseLoanAmount,
      ltv: loan.ltv,
      termYears: input.termYears,
    });
    const durationMonths = fhaMipDurationMonths(loan.ltv);
    return {
      // On the base loan: 24 CFR 203.284 leaves the financed upfront premium out.
      monthly: (loan.baseLoanAmount * rate) / 12,
      annualRate: rate,
      endsAfterMonths: durationMonths,
      explanation:
        (durationMonths === null
          ? `FHA annual MIP of ${pct(rate)} for the life of the loan. Because you put down less than 10%, there is no equity level that removes it. The only way out is refinancing off FHA entirely.`
          : `FHA annual MIP of ${pct(rate)}, payable for 11 years because you put down 10% or more.`) +
        ` It is charged on the loan before the financed upfront premium. HUD refigures it each year on a lower balance, which this page does not model, so later years are overstated.`,
      sourceIds: ["hud-ml-2023-05", "hud-4000-1-appendix-1", "cfr-24-203-284"],
    };
  }

  // Conventional and jumbo
  const rate = pmiAnnualRate(loan.ltv, input.creditScore);
  if (rate === 0) return null;

  const endsAfterMonths = monthLtvReaches({
    principal: loan.totalLoanAmount,
    originalValue: input.purchasePrice,
    annualRate: input.interestRate,
    termYears: input.termYears,
    targetLtv: PMI_AUTO_TERMINATION_LTV,
  });

  const requestAt = monthLtvReaches({
    principal: loan.totalLoanAmount,
    originalValue: input.purchasePrice,
    annualRate: input.interestRate,
    termYears: input.termYears,
    targetLtv: PMI_REQUEST_CANCELLATION_LTV,
  });

  const years = (m: number) => (m / 12).toFixed(1);

  // The Homeowners Protection Act has TWO automatic terminations, and the engine
  // only modelled one. Whichever comes first governs: 78% LTV on the original
  // schedule, or the midpoint of the amortization period, which is what actually
  // rescues a borrower whose schedule never reaches 78% (a 40-year term, or a
  // rate high enough that principal barely moves early on).
  const midpointMonth = Math.ceil((input.termYears * 12) / 2);
  const terminates = endsAfterMonths === null ? midpointMonth : Math.min(endsAfterMonths, midpointMonth);
  const byMidpoint = endsAfterMonths === null || midpointMonth < endsAfterMonths;

  return {
    monthly: (loan.totalLoanAmount * rate) / 12,
    annualRate: rate,
    endsAfterMonths: terminates,
    explanation:
      `PMI at an estimated ${pct(rate)}/year, based on ${pct(loan.ltv, 1)} LTV and a ${input.creditScore} credit score. ` +
      (requestAt !== null
        ? `You can request cancellation at 80% LTV around month ${requestAt} (${years(requestAt)} years). `
        : "") +
      (byMidpoint
        ? `It terminates automatically at month ${terminates} (${years(terminates)} years), the midpoint of the amortization ` +
          `period. The Homeowners Protection Act requires termination there regardless of LTV` +
          (endsAfterMonths === null
            ? `, and this schedule never reaches 78% within the term, so the midpoint is the only exit.`
            : `, and that arrives before the 78% point at month ${endsAfterMonths}.`)
        : `It terminates automatically at 78% LTV around month ${terminates} (${years(terminates)} years) on the original ` +
          `schedule, appreciation does not count.`),
    sourceIds: ["pmi-rate-bands", "pmi-cancellation"],
  };
}

// ---------------------------------------------------------------------------
// Recurring cost lines
// ---------------------------------------------------------------------------

function buildLines(input: ScenarioInput, loan: LoanFacts, mi: MortgageInsuranceResult | null): LineItem[] {
  const lines: LineItem[] = [];

  // --- Principal & interest -------------------------------------------------
  const pi = monthlyPayment(loan.totalLoanAmount, input.interestRate, input.termYears);
  const lifetimeInterest = totalInterest(loan.totalLoanAmount, input.interestRate, input.termYears);
  lines.push({
    key: "principalAndInterest",
    label: "Principal & interest",
    monthly: pi,
    annual: pi * 12,
    basis:
      `${money(loan.totalLoanAmount)} borrowed at ${pct(input.interestRate, 3)} over ${input.termYears} years. ` +
      `Total interest across the full term: ${money(lifetimeInterest)}. ` +
      (input.rateIsUserSupplied
        ? `That rate is the one you entered, not the market average.`
        : `That rate is Freddie Mac's weekly national average for a well-qualified borrower. Yours will differ.`),
    confidence: input.rateIsUserSupplied ? "user" : "market",
    sourceIds: input.rateIsUserSupplied ? [] : ["freddie-pmms"],
  });

  // --- Property tax ---------------------------------------------------------
  const rate = input.propertyTaxRate ?? countyTaxRate(input.county);
  const usingCountyDefault = input.propertyTaxRate === undefined;
  const exemption = input.claimHomeownersExemption ? CA_HOMEOWNERS_EXEMPTION : 0;
  // Prop 13: buying resets the assessed value to the purchase price.
  const taxableValue = Math.max(input.purchasePrice - exemption, 0);
  const taxAnnual = taxableValue * rate;

  lines.push({
    key: "propertyTax",
    label: "Property tax",
    monthly: taxAnnual / 12,
    annual: taxAnnual,
    basis:
      `Prop 13 resets the assessed value to your purchase price: ${money(input.purchasePrice)}` +
      (exemption ? ` less the ${money(exemption)} homeowners' exemption` : "") +
      `, taxed at ${pct(rate)}. ` +
      // A user-entered rate under 1% used to print a NEGATIVE bond component,
      // because the 1% base is the statutory floor for an ad valorem levy and
      // anything below it is not a base-plus-bonds rate at all.
      (rate >= 0.01
        ? `That rate is the 1% statutory base plus ${pct(rate - 0.01)} in voter-approved bonds and local assessments.`
        : `That is below the 1% Prop 13 statutory base, so it is not a base-plus-bonds rate. If you typed it, check it: ` +
          `an effective rate under 1% usually means an assessed value well below the purchase price, which a new purchase resets.`) +
      // The fallback is a STATEWIDE number, not this county's typical. Calling it
      // the latter and then warning that we have no county rate said two
      // different things on the same card.
      (usingCountyDefault && !hasCountySpecificTaxRate(input.county)
        ? ` We have no rate on file for ${input.county} County, so this is the statewide fallback.`
        : ""),
    confidence: usingCountyDefault ? "estimated" : "user",
    sourceIds: ["prop-13", "ca-county-tax-rates", ...(exemption ? (["ca-homeowners-exemption"] as const) : [])],
    warning: !usingCountyDefault
      ? undefined
      : hasCountySpecificTaxRate(input.county)
        ? `Typical rate for ${input.county} County, not your rate. Rates vary by tax rate area within a county. Check your county assessor's parcel lookup.`
        : `This is the STATEWIDE fallback, not a ${input.county} County figure. We do not have one for this county. Look your parcel up at the county assessor before you rely on it.`,
  });

  // --- Homeowners insurance -------------------------------------------------
  const insuranceAnnual = input.insuranceAnnual ?? estimateInsuranceAnnual(input.purchasePrice);
  const insuranceEstimated = input.insuranceAnnual === undefined;
  // The premium itself stays a statewide estimate: nobody publishes an
  // admitted-market county average, and inventing a county multiplier to make
  // the line look precise is the failure this project exists to avoid. What we
  // CAN say for the reader's own county, from the FAIR Plan's published book,
  // is how many of their neighbours could not get a normal policy at all.
  const fairPlan = fairPlanRisk(input.county);
  lines.push({
    key: "homeownersInsurance",
    label: "Homeowners insurance",
    monthly: insuranceAnnual / 12,
    annual: insuranceAnnual,
    basis: insuranceEstimated
      ? `A placeholder for a standard HO-3 policy in a non-wildfire California ZIP, scaled to a ${money(input.purchasePrice)} home. Not specific to ${input.county} County: no agency publishes a county average for the normal market. What is published, below, is what the insurer of last resort charges.`
      : `Your quoted annual premium of ${money(insuranceAnnual)}.`,
    confidence: insuranceEstimated ? "estimated" : "user",
    sourceIds: insuranceEstimated
      ? ["ca-insurance-market", "fair-plan-county", "dof-e5"]
      : ["ca-insurance-market", "fair-plan-county"],
    warning: insuranceEstimated
      ? `The least reliable number on this page. ${fairPlan.warning} Get a real quote before you write an offer.`
      : fairPlan.level === "severe"
        ? fairPlan.warning
        : undefined,
  });

  // --- Mortgage insurance ---------------------------------------------------
  if (mi) {
    lines.push({
      key: "mortgageInsurance",
      label: input.loanType === "fha" ? "FHA mortgage insurance (MIP)" : "Mortgage insurance (PMI)",
      monthly: mi.monthly,
      annual: mi.monthly * 12,
      basis: mi.explanation,
      confidence: input.loanType === "fha" ? "published" : "estimated",
      sourceIds: mi.sourceIds,
      warning:
        input.loanType === "fha" && mi.endsAfterMonths === null
          ? "This runs for the whole loan. You can end it only by refinancing or paying the loan off; 10% down would have ended it after 11 years."
          : undefined,
    });
  } else if (input.loanType === "va") {
    lines.push({
      key: "mortgageInsurance",
      label: "Mortgage insurance",
      monthly: 0,
      annual: 0,
      basis:
        "VA carries no monthly mortgage insurance at any down payment, including zero. The benefit's biggest advantage.",
      confidence: "statutory",
      sourceIds: ["va-funding-fee"],
    });
  }

  // --- HOA ------------------------------------------------------------------
  if (input.hoaMonthly > 0) {
    lines.push({
      key: "hoa",
      label: "HOA dues",
      monthly: input.hoaMonthly,
      annual: input.hoaMonthly * 12,
      basis: "As entered. Lenders count HOA dues fully against your DTI.",
      confidence: "user",
      sourceIds: ["fannie-b3-6-02"],
    });
  }

  // --- Mello-Roos -----------------------------------------------------------
  lines.push({
    key: "melloRoos",
    label: "Mello-Roos / special assessments",
    monthly: input.melloRoosAnnual / 12,
    annual: input.melloRoosAnnual,
    basis:
      input.melloRoosAnnual > 0
        ? `${money(input.melloRoosAnnual)}/year in CFD special tax, as entered.`
        : "Entered as zero. Verify it on the seller's property tax bill or the title report.",
    confidence: "user",
    sourceIds: ["mello-roos"],
    warning:
      input.melloRoosAnnual === 0
        ? "Unverified. Mello-Roos can run to thousands of dollars a year and is often left off listings. The title report has the real number."
        : undefined,
  });

  // --- Maintenance reserve (true cost only, never counted by a lender) -------
  const maintenanceRate = input.maintenanceRate ?? DEFAULT_MAINTENANCE_RATE;
  const maintenanceAnnual = input.purchasePrice * maintenanceRate;
  lines.push({
    key: "maintenanceReserve",
    label: "Maintenance reserve",
    monthly: maintenanceAnnual / 12,
    annual: maintenanceAnnual,
    basis: `${pct(maintenanceRate, 1)} of purchase price per year, the standard planning rule. No lender counts this and many calculators leave it out, but the roof still ages.`,
    confidence: "estimated",
    sourceIds: ["maintenance-reserve"],
  });

  return lines;
}

/** Lines a lender counts toward your housing payment. Maintenance is deliberately excluded. */
const LENDER_COUNTED_KEYS = new Set([
  "principalAndInterest",
  "propertyTax",
  "homeownersInsurance",
  "mortgageInsurance",
  "hoa",
  "melloRoos",
]);

// ---------------------------------------------------------------------------
// Cash to close
// ---------------------------------------------------------------------------

function computeCashToClose(input: ScenarioInput, loan: LoanFacts, lines: LineItem[]): CashToClose {
  const taxLine = lines.find((l) => l.key === "propertyTax")!;
  const insuranceLine = lines.find((l) => l.key === "homeownersInsurance")!;

  const closingCosts = input.purchasePrice * DEFAULT_CLOSING_COST_RATE;
  const impounds = taxLine.monthly * IMPOUND_MONTHS_TAXES + insuranceLine.monthly * IMPOUND_MONTHS_INSURANCE;

  const cashLines: LineItem[] = [
    {
      key: "downPayment",
      label: "Down payment",
      monthly: 0,
      annual: loan.downPaymentAmount,
      basis: `${pct(loan.downPaymentPercent, 1)} of ${money(input.purchasePrice)}.`,
      confidence: "user",
      sourceIds: [],
    },
    {
      key: "closingCosts",
      label: "Closing costs",
      monthly: 0,
      annual: closingCosts,
      basis: `Estimated at ${pct(DEFAULT_CLOSING_COST_RATE, 1)} of purchase price: lender fees, appraisal, title, and the buyer's share of the escrow company's fee.`,
      confidence: "estimated",
      sourceIds: ["ca-closing-costs"],
      warning: "A flat 2.5% estimate, not a quote. Your Loan Estimate is the number that counts.",
    },
    {
      key: "prepaidsAndImpounds",
      label: "Prepaid property tax and insurance",
      monthly: 0,
      annual: impounds,
      basis: `About ${IMPOUND_MONTHS_TAXES} months of property tax and ${IMPOUND_MONTHS_INSURANCE} months of insurance collected up front to open the escrow account. It is still your money, so the rent comparison does not count it as spent.`,
      confidence: "estimated",
      sourceIds: ["ca-closing-costs"],
    },
  ];

  if (loan.upfrontFeePaidInCash > 0) {
    cashLines.push({
      key: "upfrontFee",
      label: input.loanType === "va" ? "VA funding fee (paid in cash)" : "FHA upfront MIP (paid in cash)",
      monthly: 0,
      annual: loan.upfrontFeePaidInCash,
      basis: "Paid at closing rather than financed into the loan.",
      confidence: "statutory",
      sourceIds: input.loanType === "va" ? ["va-funding-fee"] : ["hud-ml-2023-05"],
    });
  }

  const total = cashLines.reduce((sum, l) => sum + l.annual, 0);

  return {
    downPayment: loan.downPaymentAmount,
    upfrontFeeInCash: loan.upfrontFeePaidInCash,
    estimatedClosingCosts: closingCosts,
    estimatedPrepaidsAndImpounds: impounds,
    total,
    lines: cashLines,
  };
}

// ---------------------------------------------------------------------------
// Qualification
// ---------------------------------------------------------------------------

/**
 * Rough combined federal + California + FICA burden as a share of gross income.
 * Used only for the VA residual income test, which requires an after-tax figure.
 * A real underwriter uses your actual withholding; this is a planning estimate.
 */
const WITHHOLDING_BRACKETS: ReadonlyArray<{ from: number; to: number; rate: number }> = [
  { from: 0, to: 60_000, rate: 0.18 },
  { from: 60_000, to: 100_000, rate: 0.22 },
  { from: 100_000, to: 150_000, rate: 0.25 },
  { from: 150_000, to: 250_000, rate: 0.29 },
  { from: 250_000, to: 400_000, rate: 0.33 },
  { from: 400_000, to: Infinity, rate: 0.37 },
];

function estimateTaxWithholdingRate(grossAnnualIncome: number): number {
  for (const b of WITHHOLDING_BRACKETS) {
    if (grossAnnualIncome < b.to) return b.rate;
  }
  return 0.37;
}

/**
 * The smallest whole-dollar income at or above `from` that passes `passes`.
 * The page prints incomes rounded to dollars, so the figure it names has to
 * pass when a reader types exactly that figure back in.
 */
function wholeDollarsThatPass(from: number, passes: (annual: number) => boolean): number {
  if (!Number.isFinite(from)) return from;
  let annual = Math.ceil(from);
  for (let i = 0; i < 5_000 && !passes(annual); i++) annual += 1;
  return annual;
}

/**
 * The lowest gross annual income from which VA's residual test passes at that
 * income AND at every higher one.
 *
 * The withholding estimate is a step function, so net pay drops when income
 * crosses a bracket edge. The test can pass at $142,750 (25% withheld) and fail
 * at $150,000 (29% withheld). Solving each bracket on its own, as this used to,
 * named the $142,750 as the income that would do it, to someone already
 * earning $150,000 who fails. A threshold only counts if everything above it
 * passes too, so a bracket's solution is used only when the bracket above it
 * passes from its first dollar.
 */
function vaResidualIncomeThreshold(netNeededMonthly: number): number {
  let threshold = Infinity;
  for (let i = WITHHOLDING_BRACKETS.length - 1; i >= 0; i--) {
    const b = WITHHOLDING_BRACKETS[i]!;
    const passesFrom = Math.max(b.from, (netNeededMonthly * 12) / (1 - b.rate));
    if (passesFrom >= b.to) continue;
    if (threshold === Infinity || threshold === b.to) threshold = passesFrom;
  }
  return threshold;
}

function computeQualification(input: ScenarioInput, loan: LoanFacts, housingPayment: number): Qualification {
  const grossAnnual = input.household.grossAnnualIncomes.reduce((a, b) => a + b, 0);
  const grossMonthlyIncome = grossAnnual / 12;
  const totalObligations = housingPayment + input.household.monthlyDebts;

  const ceilingInfo = DTI_CEILINGS[input.loanType];
  const dtiCeiling = ceilingInfo.typical;

  const frontEndDti = grossMonthlyIncome > 0 ? housingPayment / grossMonthlyIncome : Infinity;
  const backEndDti = grossMonthlyIncome > 0 ? totalObligations / grossMonthlyIncome : Infinity;

  const incomeRequiredAnnual = (totalObligations / dtiCeiling) * 12;

  const notes: string[] = [ceilingInfo.note];
  if (input.household.grossAnnualIncomes.length > 1) {
    notes.push(
      `Both incomes count, and so does both people's debt. Two earners raise the ceiling; they don't halve the payment.`
    );
  }

  // FHA's limit is pegged to the county's own median sale price, which is not
  // obvious and changes what the program is FOR. It is not "you cannot use FHA
  // in an expensive county"; it is "FHA will not take you far above the middle
  // of whatever market you are in".
  if (input.loanType === "fha") {
    const maxPrice = loan.fhaLimit / 0.965;
    const atCeiling = loan.fhaLimit >= loan.fhaCeiling;
    const atFloor = loan.fhaLimit <= loan.fhaFloor;
    notes.push(
      `FHA caps your loan at ${money(loan.fhaLimit)} in ${input.county} County, about ${money(maxPrice)} of house at the ` +
        `3.5% minimum down. ` +
        (loan.fhaLimit === loan.conformingLimit
          ? `That happens to match the conforming limit here, but they are separate tables and in most of California ` +
            `FHA's is the lower of the two.`
          : `That is a SEPARATE limit from the ${money(loan.conformingLimit)} conforming one, and it is ` +
            `${money(loan.conformingLimit - loan.fhaLimit)} lower.`) +
        " " +
        (atCeiling
          ? `${input.county} is at FHA's national ceiling, the most the program will insure anywhere, so this is as far ` +
            `as FHA goes no matter how expensive the county gets.`
          : atFloor
            ? `${input.county} is at FHA's national floor, the least it will insure anywhere. HUD sets a county at 115% ` +
              `of its median sale price and this county's median is low enough that the floor takes over.`
            : `HUD sets it at 115% of the county's median sale price, so it moves with your local market rather than ` +
              `ruling out expensive places outright. What it rules out is buying well above the middle of your own county.`)
    );
  }

  const qualification: Qualification = {
    grossMonthlyIncome,
    housingPayment,
    totalObligations,
    frontEndDti,
    backEndDti,
    dtiCeiling,
    passesDti: backEndDti <= dtiCeiling,
    dtiIsGuideline: false,
    incomeRequiredAnnual,
    incomeToPassAnnual: wholeDollarsThatPass(
      incomeRequiredAnnual,
      (annual) => totalObligations / (annual / 12) <= dtiCeiling
    ),
    notes,
  };

  // VA has two standards, a 41% debt-to-income ratio and residual income, and
  // failing one does not automatically disqualify (38 CFR 36.4340(c)). So 41%
  // must not act as a gate on its own: this file used to fail a VA borrower at
  // 45% DTI while the residual test on the same screen passed with $4,091 against
  // a $990 requirement, and then told them they needed more income than they earn.
  if (input.loanType === "va") {
    const squareFeet = input.squareFeet ?? 1500;
    const utilityAllowance = squareFeet * VA_UTILITY_PER_SQFT;
    const taxes = grossMonthlyIncome * estimateTaxWithholdingRate(grossAnnual);
    const available = grossMonthlyIncome - taxes - housingPayment - input.household.monthlyDebts - utilityAllowance;
    const required = vaResidualIncomeRequired(input.household.size, loan.totalLoanAmount);
    const passes = available >= required;

    qualification.residualIncome = {
      available,
      required,
      passes,
      explanation:
        `VA requires ${money(required)}/month left over for a household of ${input.household.size} in the West region, ` +
        `the highest minimums in the country. After an estimated ${money(taxes)} in taxes, ${money(housingPayment)} in housing, ` +
        `${money(input.household.monthlyDebts)} in other debt, and an estimated ${money(utilityAllowance)} for maintenance and utilities ` +
        `(${squareFeet.toLocaleString("en-US")} sq ft at $${VA_UTILITY_PER_SQFT}/sq ft, our assumption: VA asks lenders for a ` +
        `realistic figure for the property), you would have ${money(available)}.`,
    };

    qualification.dtiIsGuideline = true;
    // DTI_CEILINGS.va.max is this page's own line, not a VA rule. Under it,
    // passesDti follows residual income; the verdict separately reads whether a
    // failing case still meets the 41% standard.
    qualification.passesDti = passes && backEndDti <= ceilingInfo.max;
    qualification.incomeRequiredAnnual = vaResidualIncomeThreshold(
      required + housingPayment + input.household.monthlyDebts + utilityAllowance
    );
    // The income to NAME: the higher of the residual figure and the income that
    // brings the ratio to the page's own 60% line, in whole dollars, and checked
    // against the same forward test it will be entered into.
    const passesAt = (annual: number) =>
      annual / 12 - (annual / 12) * estimateTaxWithholdingRate(annual) - housingPayment - input.household.monthlyDebts - utilityAllowance >=
        required && totalObligations / (annual / 12) <= ceilingInfo.max;
    qualification.incomeToPassAnnual = wholeDollarsThatPass(
      Math.max(qualification.incomeRequiredAnnual, (totalObligations / ceilingInfo.max) * 12),
      passesAt
    );

    notes.push(
      `The income figure named here passes both the residual test and the ` +
        `${(ceilingInfo.max * 100).toFixed(0)}% ceiling this page assumes, not what ${(dtiCeiling * 100).toFixed(0)}% DTI would need.`
    );
  }

  return qualification;
}


// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

function buildWarnings(input: ScenarioInput, loan: LoanFacts, qualification: Qualification): string[] {
  const warnings: string[] = [];

  // An FHA loan is NEVER a jumbo, and the conforming limit is not the limit it is
  // measured against. This branch used to catch FHA and tell the borrower they
  // had a jumbo, checked against the wrong table entirely.
  if (loan.exceedsConformingLimit && input.loanType !== "va" && input.loanType !== "fha") {
    warnings.push(
      `At ${money(loan.baseLoanAmount)}, this loan is above the ${loan.limitYear} conforming limit of ${money(loan.conformingLimit)} for ${input.county} County, ` +
        `which makes it a jumbo. Expect stricter underwriting, a bigger down payment, cash reserves, and a rate that no longer ` +
        `tracks the conforming market. Putting ${money(loan.baseLoanAmount - loan.conformingLimit)} more down would bring it back under.` +
        (loan.nextYear && loan.baseLoanAmount <= loan.nextYear.conformingLimit
          ? ` On ${effectiveDateLabel(loan.nextYear.year)} the published conforming limit for ${input.county} County is ` +
            `${money(loan.nextYear.conformingLimit)}, and this loan would be within it.`
          : "")
    );
  }

  if (input.loanType === "fha" && loan.exceedsFhaLimit) {
    const over = loan.baseLoanAmount - loan.fhaLimit;
    warnings.push(
      `At ${money(loan.baseLoanAmount)}, this is above FHA's ${money(loan.fhaLimit)} limit for ${input.county} County in ${loan.limitYear}, so FHA will not ` +
        `insure it. That is not a jumbo, it is simply not an FHA loan: you would need ${money(over)} more down, or a different ` +
        `program. ` +
        (loan.fhaLimit < loan.conformingLimit
          ? `Note that FHA's limit here is ${money(loan.conformingLimit - loan.fhaLimit)} BELOW the ${money(loan.conformingLimit)} ` +
            `conforming limit, because the two agencies use different floors. A loan can clear conforming and fail FHA.`
          : loan.fhaLimit >= loan.fhaCeiling
            ? `FHA is at its national ceiling of ${money(loan.fhaCeiling)} here, which is the most it will insure anywhere.`
            : `The FHA and conforming limits are the same in this county.`) +
        (loan.nextYear && loan.baseLoanAmount <= loan.nextYear.fhaLimit
          ? ` On ${effectiveDateLabel(loan.nextYear.year)} the published FHA limit for ${input.county} County is ` +
            `${money(loan.nextYear.fhaLimit)}, and this loan would be within it.`
          : "")
    );
  }

  if (input.loanType === "va" && loan.exceedsConformingLimit) {
    warnings.push(
      `This is above ${input.county} County's ${loan.limitYear} conforming limit of ${money(loan.conformingLimit)}, but VA borrowers with full entitlement ` +
        `have had no loan limit since 2020. The limit still matters if your entitlement is partially used.`
    );
  }

  if (loan.newerLimitsMayExist) {
    warnings.push(
      `The loan limits and federal tax figures here are the ${loan.limitYear} ones, the newest this page has. FHFA, HUD and ` +
        `the IRS publish new figures each year, so newer limits and tax figures may exist. Check them before you rely on these.`
    );
  }

  warnings.push(
    "Expect a supplemental property tax bill a few months after closing: the county reassesses to your purchase price " +
      "and bills you the difference from the seller's old assessment. Your impound account does not cover it, and on a " +
      "long-held California home it can be thousands."
  );

  if (!hasCountySpecificTaxRate(input.county) && input.propertyTaxRate === undefined) {
    warnings.push(
      `We don't have a specific tax rate on file for ${input.county} County, so this uses the statewide fallback. Look up your parcel's actual rate.`
    );
  }

  // For VA the DTI figure is a guideline, so exceeding it is a note rather than a
  // failure. Emitting the standard warning here told a borrower who clears VA's
  // actual test that they needed more income than they already earn.
  if (!(qualification.grossMonthlyIncome > 0)) {
    // No income means no ratio to print: dividing by it read "At Infinity%".
    warnings.push(
      `With no income entered there is no debt-to-income ratio to test. ` +
        `You would need ${money(qualification.incomeToPassAnnual)}/year for this house.`
    );
  } else if (qualification.dtiIsGuideline) {
    if (qualification.backEndDti > DTI_CEILINGS.va.max && qualification.residualIncome?.passes) {
      warnings.push(
        `At ${pct(qualification.backEndDti, 1)}, you are above VA's ${pct(qualification.dtiCeiling, 0)} guideline and above the ` +
          `${pct(DTI_CEILINGS.va.max, 0)} ceiling this page assumes. VA sets no hard limit. Residual income passes by ` +
          `${money(qualification.residualIncome.available - qualification.residualIncome.required)}/month, but this is not a ratio to count on.`
      );
    } else if (!vaRatioMeetsStandard(qualification.backEndDti)) {
      warnings.push(
        `At ${pct(qualification.backEndDti, 1)}, you are above VA's ${pct(qualification.dtiCeiling, 0)} guideline. That is not a cap. ` +
          (qualification.residualIncome?.passes
            ? `Residual income clears VA's minimum by ` +
              `${money(qualification.residualIncome.available - qualification.residualIncome.required)}/month. Under 38 CFR 36.4340, a loan over ` +
              `${pct(qualification.dtiCeiling, 0)} may be approved with a written justification from the underwriter's supervisor, ` +
              `which is not required when residual income exceeds the guideline by at least 20%.`
            : `Residual income also misses VA's minimum.`)
      );
    }
  } else if (!qualification.passesDti) {
    warnings.push(
      `At ${pct(qualification.backEndDti, 1)}, your debt-to-income ratio is above the ${pct(qualification.dtiCeiling, 0)} ceiling this ` +
        `page assumes. ${aboveCeilingClause(input.loanType, qualification.backEndDti)} You would need ${money(qualification.incomeToPassAnnual)}/year to get under ${pct(qualification.dtiCeiling, 0)}, ` +
        `or less monthly debt, or a cheaper house.`
    );
  }

  if (qualification.residualIncome && !qualification.residualIncome.passes) {
    warnings.push(
      `This fails VA's residual income test by ${money(qualification.residualIncome.required - qualification.residualIncome.available)}/month. ` +
        `Ordinarily a veteran must meet both that test and the ${pct(DTI_CEILINGS.va.typical, 0)} debt-to-income standard ` +
        `(38 CFR 36.4340(c)).`
    );
  }

  return warnings;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function evaluateScenario(input: ScenarioInput): ScenarioResult {
  const loan = deriveLoanFacts(input);
  const mi = computeMortgageInsurance(input, loan);
  const lines = buildLines(input, loan, mi);

  const lenderMonthlyTotal = lines.filter((l) => LENDER_COUNTED_KEYS.has(l.key)).reduce((sum, l) => sum + l.monthly, 0);
  const trueMonthlyTotal = lines.reduce((sum, l) => sum + l.monthly, 0);

  const qualification = computeQualification(input, loan, lenderMonthlyTotal);
  const cashToClose = computeCashToClose(input, loan, lines);
  const warnings = buildWarnings(input, loan, qualification);

  return { input, loan, lines, lenderMonthlyTotal, trueMonthlyTotal, cashToClose, qualification, warnings };
}

/** Remaining balance at a given month, exposed for equity and payoff views. */
export { balanceAfter };
