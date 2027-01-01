/**
 * The dates the data reaches, and the sentences that name them.
 *
 * A refresh moves every one of these together. The first group pins the vintage
 * so a partial refresh (one script run, another forgotten) goes red; the second
 * asserts that prose naming a period reads it from the data.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { HISTORY_LATEST_MONTH, COUNTY_INCOME_YEAR, COUNTY_ANCHOR_MONTH, historyFor } from "../lib/data/history.ts";
import {
  CA_MEDIAN_INCOME,
  CA_UNEMPLOYMENT,
  CPI,
  MORTGAGE_DELINQUENCY,
  NEW_HOME_SUPPLY,
} from "../lib/data/signals.ts";
import { MODEL_SCORED_MONTH } from "../lib/data/model.ts";
import { RATE_FALLBACK } from "../lib/data/rate-fallback.ts";
import { WHERE_IT_WORKS_CAVEAT, payTrap } from "../lib/where-it-works.ts";
import { assumptionSets, LONG_RUN_WAGE_GROWTH } from "../lib/rent-vs-buy.ts";
import { longMonth } from "../lib/signals.ts";

const last = <T>(rows: readonly T[]): T => rows[rows.length - 1]!;

test("every series reaches the newest period published on 31 December 2026", () => {
  assert.equal(HISTORY_LATEST_MONTH, "2026-09");
  assert.equal(historyFor("San Diego").rows.at(-1)![0], "2026-09");
  assert.equal(historyFor("Lassen").rows.at(-1)![0], "2025-12");
  assert.equal(COUNTY_ANCHOR_MONTH, "2026-11");
  assert.equal(COUNTY_INCOME_YEAR, 2025);
  assert.equal(last(CA_MEDIAN_INCOME)[0], "2025-01");
  assert.equal(last(NEW_HOME_SUPPLY)[0], "2026-11");
  assert.equal(last(MORTGAGE_DELINQUENCY)[0], "2026-07");
  assert.equal(last(CA_UNEMPLOYMENT)[0], "2026-11");
  assert.equal(last(CPI)[0], "2026-11");
});

test("the forecaster is scored on the same quarter the price history ends", () => {
  const [year, month] = HISTORY_LATEST_MONTH.split("-");
  assert.equal(MODEL_SCORED_MONTH, `${year}Q${Number(month) / 3}`);
  const panel = JSON.parse(fs.readFileSync(new URL("../data/panel.json", import.meta.url), "utf8"));
  // Four metros stop at 2024Q4: FHFA redrew them under new codes. See README, "Refreshing the data".
  const stalled = Object.entries(panel.metros as Record<string, { series: [string, number][] }>)
    .filter(([, metro]) => last(metro.series)[0] !== MODEL_SCORED_MONTH)
    .map(([key, metro]) => `${key} ${last(metro.series)[0]}`);
  assert.deepEqual(stalled, ["Tampa 2024Q4", "Washington 2024Q4", "Atlanta 2024Q4", "Cleveland 2024Q4"]);
});

test("the where-it-works caveat names the month the home values are from", () => {
  assert.ok(WHERE_IT_WORKS_CAVEAT.includes(`Home values are Zillow's for ${longMonth(COUNTY_ANCHOR_MONTH)}`));
});

test("the last-decade set names where its housing decade ends, from the data", () => {
  for (const county of ["San Diego", "Lassen"] as const) {
    const basis = assumptionSets(county).find((s) => s.id === "last-decade")!.basis;
    const end = historyFor(county).rows.at(-1)![0];
    const period = historyFor(county).stepMonths >= 12 ? end.slice(0, 4) : longMonth(end);
    assert.ok(basis.includes(`${county} housing to ${period} at`), basis);
  }
});

test("the method page prints the wage growth the code derives", () => {
  const method = fs.readFileSync(new URL("../src/method.njk", import.meta.url), "utf8");
  assert.ok(method.includes(`nominal wage growth, ${(LONG_RUN_WAGE_GROWTH * 100).toFixed(2)}%`));
});

test("the offline rate, the worker's fallback and the form's default are one dated value", () => {
  assert.equal(RATE_FALLBACK.asOf, "2026-12-31");
  assert.ok(RATE_FALLBACK.thirtyYear > 0.02 && RATE_FALLBACK.thirtyYear < 0.2);
  const html = fs.readFileSync(new URL("../_site/index.html", import.meta.url), "utf8");
  const value = html.match(/id="interestRate"[^>]*value="([^"]+)"/)![1];
  assert.equal(Number(value), Number((RATE_FALLBACK.thirtyYear * 100).toFixed(3)));
});

test("the household balance sheet entry reads from the latest Fed stability report", async () => {
  const { INSTRUMENTS } = await import("../lib/instruments.ts");
  const entry = INSTRUMENTS.find((i) => i.id === "counterweight")!;
  const text = `${entry.rhyme} ${entry.reading} ${entry.tripwire}`;
  assert.match(text, /November 2026/);
  assert.doesNotMatch(text, /May 2026|early-2000s/);
  for (const s of entry.sources) assert.match(s.url, /2026-november-financial-stability-report/);
});

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("the method page names the record's end, the income year and the pay correlations from the data", () => {
  const page = read("../_site/how-its-calculated/index.html").replace(/\s+/g, " ");
  const trap = payTrap();
  assert.ok(page.includes(`(${longMonth(HISTORY_LATEST_MONTH)} for most counties)`), "record end");
  assert.ok(page.includes(`(${COUNTY_INCOME_YEAR} income data)`), "income year");
  assert.ok(page.includes(`<mo>=</mo><mo>+</mo><mn>${trap.payVsMultiple.toFixed(2)}</mn>`), "pay against multiple");
  assert.ok(page.includes(`<mo>=</mo><mo>+</mo><mn>${trap.payVsPrice.toFixed(2)}</mn>`), "pay against price");
});

test("the repo's own notes give the same correlation and income year", () => {
  const trap = payTrap();
  const r = `r = +${trap.payVsMultiple.toFixed(2)}`;
  assert.ok(read("../README.md").includes(`(${r}, ${COUNTY_INCOME_YEAR} income data)`), "README");
  assert.ok(read("../CLAUDE.md").includes(`**${r}**`), "CLAUDE.md");
});

test("the price-history note dates the fetch and never says the data was left alone", async () => {
  const { dataThroughNote } = await import("../lib/history.ts");
  const app = fs.readFileSync(new URL("../src/client/app.ts", import.meta.url), "utf8");
  assert.match(app, /\$\("dataThrough"\)\.textContent = dataThroughNote\(county\)/);
  assert.match(
    dataThroughNote("San Diego"),
    /runs through the quarter ending September 2026, the newest our source had when we last fetched it on December 31, 2026\. Newer figures may differ\./,
  );
  assert.match(dataThroughNote("Alpine"), /runs through 2022, the newest our source had/);
});
