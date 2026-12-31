import { test } from "node:test";
import assert from "node:assert/strict";

import { limitYearFor, localIsoDate } from "../lib/limit-year.ts";
import { evaluateScenario } from "../lib/mortgage.ts";
import { CA_COUNTIES, conformingLimitFor } from "../lib/data/ca-loan-limits.ts";
import { fhaLimitFor } from "../lib/data/ca-fha-limits.ts";
import type { ScenarioInput } from "../lib/types.ts";

function scenario(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return {
    purchasePrice: 1_050_000,
    downPayment: { kind: "percent", value: 0.2 },
    loanType: "conventional",
    termYears: 30,
    interestRate: 0.0666,
    creditScore: 760,
    county: "Fresno",
    claimHomeownersExemption: true,
    hoaMonthly: 0,
    melloRoosAnnual: 0,
    household: { grossAnnualIncomes: [400_000], monthlyDebts: 600, size: 2 },
    asOf: "2026-12-31",
    ...overrides,
  };
}

test("year selection flips at midnight on 1 January 2027", () => {
  assert.equal(limitYearFor("2026-12-31").year, 2026);
  assert.equal(limitYearFor("2027-01-01").year, 2027);
  assert.equal(limitYearFor("2026-01-01").year, 2026);
  assert.equal(limitYearFor("2027-12-31").year, 2027);
});

test("a date after 2027 keeps 2027 and says newer limits may exist", () => {
  const later = limitYearFor("2028-01-01");
  assert.equal(later.year, 2027);
  assert.equal(later.newerMayExist, true);
  assert.equal(limitYearFor("2027-12-31").newerMayExist, false);
  assert.equal(limitYearFor("2026-12-31").newerMayExist, false);
});

test("localIsoDate uses the visitor's local calendar day", () => {
  assert.equal(localIsoDate(new Date(2026, 11, 31, 23, 59)), "2026-12-31");
  assert.equal(localIsoDate(new Date(2027, 0, 1, 0, 0)), "2027-01-01");
});

test("the data carries both years for all 58 counties", () => {
  assert.equal(CA_COUNTIES.length, 58);
  assert.equal(conformingLimitFor("Fresno", 2026), 832_750);
  assert.equal(conformingLimitFor("Fresno", 2027), 855_400);
  assert.equal(conformingLimitFor("San Diego", 2026), 1_104_000);
  assert.equal(conformingLimitFor("San Diego", 2027), 1_143_100);
  assert.equal(fhaLimitFor("Fresno", 2026), 541_287);
  assert.equal(fhaLimitFor("Fresno", 2027), 556_010);
});

test("engine: the conforming limit follows the date", () => {
  const before = evaluateScenario(scenario({ asOf: "2026-12-31" }));
  const after = evaluateScenario(scenario({ asOf: "2027-01-01" }));
  assert.equal(before.loan.limitYear, 2026);
  assert.equal(before.loan.conformingLimit, 832_750);
  assert.equal(after.loan.limitYear, 2027);
  assert.equal(after.loan.conformingLimit, 855_400);
  // 840,000 is a jumbo under 2026 and conforming under 2027.
  assert.equal(before.loan.baseLoanAmount, 840_000);
  assert.equal(before.loan.exceedsConformingLimit, true);
  assert.equal(after.loan.exceedsConformingLimit, false);
});

test("engine: the FHA limit, floor and ceiling follow the date", () => {
  const before = evaluateScenario(scenario({ loanType: "fha", asOf: "2026-12-31" }));
  const after = evaluateScenario(scenario({ loanType: "fha", asOf: "2027-01-01" }));
  assert.deepEqual([before.loan.fhaFloor, before.loan.fhaCeiling], [541_287, 1_249_125]);
  assert.deepEqual([after.loan.fhaFloor, after.loan.fhaCeiling], [556_010, 1_283_100]);
  assert.equal(before.loan.fhaLimit, 541_287);
  assert.equal(after.loan.fhaLimit, 556_010);
});

test("county warning in 2026 says what the limit becomes on 1 January 2027", () => {
  const r = evaluateScenario(scenario({ asOf: "2026-12-31" }));
  const w = r.warnings.find((x) => /jumbo/.test(x));
  assert.ok(w, "expected a jumbo warning in 2026");
  assert.match(w!, /2026 conforming limit/);
  assert.match(w!, /On 1 January 2027 the published conforming limit for Fresno County is \$855,400, and this loan would be within it\./);
});

test("FHA county warning in 2026 says what the FHA limit becomes on 1 January 2027", () => {
  const r = evaluateScenario(
    scenario({ loanType: "fha", purchasePrice: 570_000, downPayment: { kind: "percent", value: 0.035 }, asOf: "2026-12-31" })
  );
  assert.ok(r.loan.baseLoanAmount > 541_287 && r.loan.baseLoanAmount < 556_010);
  const w = r.warnings.find((x) => /not an FHA loan/.test(x));
  assert.ok(w, "expected an FHA limit warning in 2026");
  assert.match(w!, /FHA's \$541,287 limit/);
  assert.match(w!, /On 1 January 2027 the published FHA limit for Fresno County is \$556,010, and this loan would be within it\./);
});

test("no changeover sentence once 2027 is in force, and none when the loan is out of reach either way", () => {
  const after = evaluateScenario(scenario({ asOf: "2027-01-01", purchasePrice: 1_300_000 }));
  assert.ok(after.warnings.some((x) => /jumbo/.test(x)));
  assert.ok(!after.warnings.some((x) => /1 January 2027/.test(x)));
  const way = evaluateScenario(scenario({ asOf: "2026-12-31", purchasePrice: 1_300_000 }));
  assert.ok(way.warnings.some((x) => /jumbo/.test(x)));
  assert.ok(!way.warnings.some((x) => /1 January 2027/.test(x)));
});

test("after 2027 the engine uses 2027 limits and warns that newer limits may exist", () => {
  const r = evaluateScenario(scenario({ asOf: "2028-03-01" }));
  assert.equal(r.loan.limitYear, 2027);
  assert.equal(r.loan.conformingLimit, 855_400);
  assert.equal(r.loan.newerLimitsMayExist, true);
  assert.ok(r.warnings.some((x) => /newer limits may exist than the ones this page has/i.test(x)));
  const inYear = evaluateScenario(scenario({ asOf: "2027-06-01" }));
  assert.ok(!inYear.warnings.some((x) => /newer limits may exist/i.test(x)));
});

test("the static method page states the limits for both years and matches the data", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../src/method.njk", import.meta.url), "utf8");
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  for (const year of [2026, 2027] as const) {
    assert.ok(text.includes(money(conformingLimitFor("Stanislaus", year))), `method page lacks the ${year} Stanislaus conforming limit`);
    assert.ok(text.includes(money(fhaLimitFor("Stanislaus", year))), `method page lacks the ${year} Stanislaus FHA limit`);
  }
  assert.ok(text.includes("$541,287") && text.includes("$556,010"), "FHA floors for both years");
  assert.ok(text.includes("$1,249,125") && text.includes("$1,283,100"), "ceilings for both years");
});
