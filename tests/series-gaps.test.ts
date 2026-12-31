/** Some county series have missing years, so a span must come from dates, not a row count. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { historyFor } from "../lib/data/history.ts";
import { historicalContext } from "../lib/history.ts";
import { assumptionSets } from "../lib/rent-vs-buy.ts";

const rows = historyFor("Lassen").rows;
const first = rows[0]!;
const last = rows[rows.length - 1]!;

test("Lassen's long-run appreciation is annualised over the dates, not the row count", () => {
  assert.equal(first[0], "1979-12");
  assert.equal(last[0], "2025-12");
  const expected = Math.pow(last[1] / first[1], 1 / 46) - 1;
  const longRun = assumptionSets("Lassen").find((s) => s.id === "long-run")!;
  assert.ok(Math.abs(longRun.homeAppreciation - expected) < 1e-9, String(longRun.homeAppreciation));
});

test("Lassen's years of record come from the dates", () => {
  assert.equal(historicalContext("Lassen").yearsOfData, 46);
});
