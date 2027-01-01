/**
 * Sentences that the refreshed data made false or that contradicted the panel
 * around them. Each test sweeps every county, because each fault only showed in
 * a few of them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CA_COUNTIES } from "../lib/data/ca-loan-limits.ts";
import { HISTORY_FETCHED } from "../lib/data/history.ts";
import { currentStatus, fallingNote, findDrawdowns } from "../lib/history.ts";
import { compareToCohort, cohortCopy, earliestCohortMonth, BEST_REFI } from "../lib/cohort.ts";
import { buyingPowerCaveat, buyingPowerVerdict } from "../lib/buying-power.ts";
import { crashSignals } from "../lib/signals.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const newestRate = { rate: 0.0725, asOf: "2026-12-31" };
// Plain JavaScript modules, loaded by URL so the type check does not ask them for declarations.
const load = (p: string) => import(new URL(`../${p}`, import.meta.url).href);
const { default: figures } = await load("src/_data/figures.js");
const { localDate } = await load("scripts/local-date.mjs");

test("the method page counts declines from the data it ships with", () => {
  const counts = new Map<number, number>();
  for (const county of CA_COUNTIES) {
    const n = findDrawdowns(10, county).length;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  assert.equal(figures.countiesWithOneDecline, counts.get(1));
  assert.equal(figures.countiesWithThreeDeclines, counts.get(3));
  const method = read("src/method.njk");
  assert.match(method, /\{\{ figures\.countiesWithOneDecline \}\} counties/);
  assert.match(method, /\{\{ figures\.countiesWithThreeDeclines \}\} have three/);
});

test("the right-now card never calls a decline small while it is past 10% and still at its low", () => {
  let open = 0;
  for (const county of CA_COUNTIES) {
    if (!findDrawdowns(10, county).some((d) => d.inProgress)) continue;
    open++;
    const note = fallingNote(currentStatus(36, county));
    assert.match(note, /past the 10% this page counts as a decline/, `${county}: ${note}`);
    assert.doesNotMatch(note, /small/, county);
  }
  assert.ok(open > 0, "the sweep must meet at least one county in an open decline (Sierra)");
});

test("a fall short of 10% is described against that line, not judged small", () => {
  const note = fallingNote({
    consecutiveDeclines: 1,
    percentOffRecentPeak: -9.4,
    month: "2026-09",
    openDecline: null,
  });
  assert.equal(note, "Real, but short of the 10% this page counts as a decline.");
});

test("no cohort note credits Prop 13 with a gap where it runs the other way", () => {
  let against = 0;
  for (const county of CA_COUNTIES) {
    for (let year = Number(earliestCohortMonth(county).slice(0, 4)) + 1; year <= 2025; year++) {
      const c = compareToCohort({
        county,
        currentPrice: 400_000,
        currentRate: 0.0725,
        downPercent: 0.2,
        propertyTaxRate: 0.0115,
        claimHomeownersExemption: true,
        purchaseMonth: `${year}-06`,
        refinancedRate: BEST_REFI.rate,
        refinanceMonth: BEST_REFI.month,
      });
      if (!c) continue;
      const copy = cohortCopy(c, year);
      if (Math.round(c.prop13Advantage) < 0) {
        against++;
        assert.doesNotMatch(copy.gapNote, /why the gap persists/, `${county} ${year}`);
      }
    }
  }
  assert.ok(against > 0, "the sweep must meet a buyer whose assessment is above the reader's");
  assert.match(read("src/client/app.ts"), /copy\.gapNote/);
});

test("'can still reach' is not said where the newest rate puts the house out of reach", () => {
  let short = 0;
  for (const county of CA_COUNTIES) {
    const v = buyingPowerVerdict(county, undefined, newestRate);
    const latest = v.atLatestRate!.purchasingRatio;
    if (Number(latest.toFixed(2)) >= 1) continue;
    if (v.latest.purchasingRatio >= 1 && v.powerLost <= 0) {
      short++;
      assert.doesNotMatch(v.headline, /can still reach/, county);
      assert.match(v.headline, new RegExp(`estimate is ${latest.toFixed(2)}x`), county);
    }
  }
  assert.ok(short > 0, "Inyo and Mendocino are this case");
});

test("the income caveat does not claim a rise the series does not show", () => {
  const caveats = crashSignals("San Diego").caveats.join(" ");
  assert.doesNotMatch(caveats, /since incomes kept rising/);
  assert.match(caveats, /overstates the burden if incomes have risen since/);
  for (const county of CA_COUNTIES) {
    const note = buyingPowerCaveat(county);
    assert.doesNotMatch(note, /since incomes kept rising/, county);
    assert.match(note, /overstates the gap if incomes have risen since/i, county);
  }
});

test("a retrieval stamp is the local day, so it cannot be later than the fetch", () => {
  assert.equal(localDate(new Date(2026, 11, 31, 23, 30)), "2026-12-31");
  const signals = read("lib/data/signals.ts").match(/Retrieved: (\d{4}-\d{2}-\d{2})/)![1]!;
  const panel = JSON.parse(read("data/panel.json")).retrieved as string;
  assert.ok(signals <= HISTORY_FETCHED, signals);
  assert.ok(panel <= HISTORY_FETCHED, panel);
});

test("the forecaster panel names the metros whose series stopped early", () => {
  const { metros } = JSON.parse(read("data/panel.json")) as {
    metros: Record<string, { name: string; series: Array<[string, number]> }>;
  };
  const last = (m: { series: Array<[string, number]> }) => m.series[m.series.length - 1]![0];
  const newest = Object.values(metros).map(last).sort().at(-1)!;
  const stopped = Object.values(metros).filter((m) => last(m) < newest);
  const index = read("src/index.njk");
  for (const m of stopped) {
    assert.ok(index.includes(m.name.split("-")[0]!.replace(/ DC$/, "")), `${m.name} stops at ${last(m)}`);
    assert.ok(index.includes(last(m)), `${last(m)} is not on the page`);
  }
});
