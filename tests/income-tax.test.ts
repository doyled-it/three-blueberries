/**
 * Tax relief from owning, worked by hand from the published schedules:
 * IRS Rev. Proc. 2025-32 (2026) and 2026-35 (2027), the FTB 2026 rate
 * schedules and standard deduction, and FTB Publication 1001 for where
 * California differs from federal law.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { californiaTax, federalTax, filingStatusFor, ownerTaxRelief } from "../lib/data/income-tax.ts";

test("federal tax on $163,900 single in 2026 is $31,934", () => {
  // 180,000 less the 16,100 standard deduction. 17,966 + 24% of (163,900 - 105,700).
  assert.equal(Math.round(federalTax(163_900, "single", 2026)), 31_934);
});

test("federal tax uses the 2027 table in 2027", () => {
  // Taxable 163,900 in the 2027 single table: 18,549 + 24% of (163,900 - 109,125) = 31,695.
  assert.equal(Math.round(federalTax(163_900, "single", 2027)), 31_695);
});

test("California tax on $174,294 single is $12,527", () => {
  // 180,000 less the 5,706 standard deduction. 3,310.88 + 9.3% of 99,097 = 3,310.88 + 9,216.02.
  assert.equal(Math.round(californiaTax(174_294, "single")), 12_527);
});

test("two earners file jointly, one earner files single", () => {
  assert.equal(filingStatusFor([180_000]), "single");
  assert.equal(filingStatusFor([90_000, 90_000]), "marriedFilingJointly");
});

test("relief is the tax without the house minus the tax with it, not interest times a rate", () => {
  // $900,000 house, $720,000 loan, first-year interest $47,000, property tax $9,900.
  const r = ownerTaxRelief({
    grossIncome: 180_000,
    status: "single",
    year: 2026,
    loanAmount: 720_000,
    mortgageInterest: 47_000,
    propertyTax: 9_900,
  });
  // California: itemised 47,000 + 9,900 = 56,900 against the 5,706 standard deduction.
  // Taxable falls from 174,294 to 123,100. Tax: 3,310.88 + 9.3% of (123,100 - 75,197) = 7,765.86.
  // Relief 12,526.90 - 7,765.86 = 4,761.
  assert.equal(Math.round(r.california), 4_761);
  // Federal: state tax paid 7,766 plus property tax 9,900 = 17,666, under the 40,400 SALT cap.
  // Itemised 47,000 + 17,666 = 64,666 against 16,100. Taxable falls from 163,900 to 115,334.
  // Tax: 17,966 + 24% of (115,334 - 105,700) = 20,278. Relief 31,934 - 20,278 = 11,656.
  assert.ok(Math.abs(r.federal - 11_656) < 2, `federal relief ${r.federal}`);
  assert.equal(r.total, r.federal + r.california);
});

test("a deduction that crosses a bracket is worth less than the top rate on all of it", () => {
  const r = ownerTaxRelief({
    grossIncome: 100_000,
    status: "single",
    year: 2026,
    loanAmount: 750_000,
    mortgageInterest: 50_000,
    propertyTax: 9_000,
  });
  // Federal taxable falls from 83,900 (22% bracket, which starts at 50,400) to under 40,000,
  // so part of the deduction is only worth 12%.
  const aboveStandard = r.federalInterestDeducted + r.federalSaltDeducted - 16_100;
  assert.ok(r.federal < 0.22 * aboveStandard - 500, `relief ${r.federal} vs flat ${0.22 * aboveStandard}`);
});

test("California allows interest on $1,000,000 of debt, federal on $750,000", () => {
  const base = { grossIncome: 400_000, status: "single" as const, year: 2026 as const, propertyTax: 12_000 };
  const small = ownerTaxRelief({ ...base, loanAmount: 750_000, mortgageInterest: 50_000 });
  const big = ownerTaxRelief({ ...base, loanAmount: 1_000_000, mortgageInterest: 66_667 });
  // Federal deducts 750/1000 of the larger loan's interest: 50,000, the same as the small loan.
  // California deducts all of 66,667 against 50,000.
  assert.ok(Math.abs(big.federalInterestDeducted - small.federalInterestDeducted) < 1);
  assert.ok(big.californiaInterestDeducted > small.californiaInterestDeducted + 16_000);
});

test("California gives no deduction for state income tax", () => {
  const noHouseTax = ownerTaxRelief({
    grossIncome: 180_000, status: "single", year: 2026, loanAmount: 100_000, mortgageInterest: 6_000, propertyTax: 0,
  });
  // 6,000 is above California's 5,706 standard deduction by 294, taxed at 9.3%: 27.
  assert.equal(Math.round(noHouseTax.california), 27);
});

test("the federal SALT cap phases out at high incomes", () => {
  const rich = ownerTaxRelief({
    grossIncome: 700_000, status: "single", year: 2026, loanAmount: 700_000, mortgageInterest: 45_000, propertyTax: 12_000,
  });
  // Cap 40,400 - 30% of (700,000 - 505,000) = 40,400 - 58,500, floored at 10,000.
  assert.equal(rich.federalSaltDeducted, 10_000);
});

test("no house, no relief", () => {
  const r = ownerTaxRelief({
    grossIncome: 90_000, status: "single", year: 2026, loanAmount: 0, mortgageInterest: 0, propertyTax: 0,
  });
  assert.equal(r.total, 0);
});

test("the bracket starts reproduce the base amounts printed in the schedules", () => {
  assert.equal(Math.round(federalTax(105_700, "single", 2026)), 17_966); // Rev. Proc. 2025-32, table 3
  assert.equal(Math.round(federalTax(218_250, "marriedFilingJointly", 2027)), 37_098); // Rev. Proc. 2026-35, table 1
  assert.equal(Math.round(californiaTax(768_213, "single") * 100) / 100, 74_675.27); // FTB schedule X
  assert.equal(Math.round(californiaTax(768_218, "marriedFilingJointly") * 100) / 100, 64_079.39); // FTB schedule Y
});

test("a renter who already itemises on state income tax is not credited for it", () => {
  // At 300,000 single the renter's California tax alone (24,000 or more) beats the 16,100 federal
  // standard deduction, so a 6,000 loan interest bill adds only itself to the itemised total.
  const r = ownerTaxRelief({
    grossIncome: 300_000, status: "single", year: 2026, loanAmount: 100_000, mortgageInterest: 6_000, propertyTax: 0,
  });
  assert.ok(r.federal < 6_000 * 0.35 + 1, `federal relief ${r.federal} is at most the top federal rate on the interest`);
});
