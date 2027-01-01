/**
 * Rulings D, E and F: the opening of the "worst time" answer follows the
 * county's own percentile, every "today" is dated, the second figure uses the
 * latest published rate, and the signal badges read against the county's own
 * record instead of promising a direction.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  worstTimeToBuy,
  worstTimeOpening,
  crashSignals,
  WORST_TIME_CLOSE,
  WORST_TIME_MIDDLE,
  LEVEL_HIGH,
  LEVEL_LOW,
  levelFor,
} from "../lib/signals.ts";
import { buyingPowerVerdict } from "../lib/buying-power.ts";
import { historicalContext } from "../lib/history.ts";
import { CA_COUNTIES } from "../lib/data/ca-loan-limits.ts";

const LIVE = { rate: 0.0721, asOf: "2026-12-24" };

// --- D -------------------------------------------------------------------

test("D: the opening follows the percentile, with the cut-offs at 85 and 50", () => {
  assert.equal(WORST_TIME_CLOSE, 0.85);
  assert.equal(WORST_TIME_MIDDLE, 0.5);
  assert.equal(worstTimeOpening(0.99, false), "No, but close.");
  assert.equal(worstTimeOpening(0.85, false), "No, but close.");
  assert.equal(worstTimeOpening(0.8499, false), "No.");
  assert.equal(worstTimeOpening(0.5, false), "No.");
  assert.equal(worstTimeOpening(0.4999, false), "No, cheaper than usual.");
  assert.equal(worstTimeOpening(0, false), "No, cheaper than usual.");
  assert.equal(worstTimeOpening(1, true), "Yes.");
});

test("D: Lassen and Butte are cheaper than usual, San Diego is close", () => {
  assert.match(worstTimeToBuy("Lassen").answer, /^No, cheaper than usual\./);
  assert.match(worstTimeToBuy("Butte").answer, /^No, cheaper than usual\./);
  assert.match(worstTimeToBuy("San Diego").answer, /^No, but close\./);
});

test("D: no county below the 50th percentile is told 'but close'", () => {
  for (const county of CA_COUNTIES) {
    const v = worstTimeToBuy(county);
    if (v.percentileWorseThan < 0.5) assert.doesNotMatch(v.answer, /but close/, county);
    if (v.percentileWorseThan >= 0.85 && v.rank > 1) assert.match(v.answer, /^No, but close/, county);
  }
});

// --- E -------------------------------------------------------------------

test("E: with no live rate the answer still dates its figure and names its rate", () => {
  const v = worstTimeToBuy("San Diego");
  assert.match(v.answer, /In the quarter ending September 2026, at an average rate of 6\.68%/);
  assert.doesNotMatch(v.answer, /\bToday\b/);
  assert.equal(v.atLatestRate, null);
});

test("E: with a live rate both figures are given, the second dated and called an estimate", () => {
  const v = worstTimeToBuy("San Diego", undefined, LIVE);
  assert.ok(v.atLatestRate);
  assert.match(v.answer, /In the quarter ending September 2026, at an average rate of 6\.68%/);
  assert.match(v.answer, /60\.8%/);
  assert.match(v.answer, /At 7\.21% \(Freddie Mac, December 24, 2026\)/);
  assert.match(v.answer, /64\.2%/);
  assert.match(v.answer, /last known values/);
  assert.match(v.answer, /estimate/);
  // The visitor's slider is not an input: the figure follows the rate passed in.
  assert.ok(v.atLatestRate!.point.paymentToIncome > v.latest.paymentToIncome);
});

test("E: the second figure holds price and income and changes only the rate", () => {
  const v = worstTimeToBuy("San Diego", undefined, LIVE);
  const p = v.atLatestRate!.point;
  assert.equal(p.price, v.latest.price);
  assert.equal(p.income, v.latest.income);
  assert.equal(p.rate, LIVE.rate);
});

test("E: the signals reading and summary give both figures and no stretched verdict", () => {
  for (const county of ["San Diego", "San Francisco", "Lassen"] as const) {
    const s = crashSignals(county, undefined, LIVE);
    const pay = s.readings.find((r) => r.key === "paymentToIncome")!;
    assert.match(pay.reading, /7\.21%/, county);
    assert.match(pay.reading, /estimate/, county);
    assert.doesNotMatch(s.summary, /stretched/i, county);
    assert.doesNotMatch(s.summary, /not the same as affordable/i, county);
    assert.match(s.summary, /7\.21%/, county);
  }
});

test("E: San Diego at 7.21% is about level with its peak, and the page does not say 'less'", () => {
  const s = crashSignals("San Diego", undefined, LIVE);
  const pay = s.readings.find((r) => r.key === "paymentToIncome")!;
  assert.match(pay.reading, /7% less than it cost at the 2005 peak/);
  assert.match(pay.reading, /64\.2% of income, about what it cost at the 2005 peak/);
});

test("E: buying power names its month and rate, and gives the figure at the latest rate", () => {
  const v = buyingPowerVerdict("San Diego", undefined, LIVE);
  assert.match(v.blueberries, /buying power as in 1984/);
  assert.doesNotMatch(v.blueberries, /same price-to-income ratio/);
  assert.doesNotMatch(v.blueberries, /today's rate/);
  assert.match(v.blueberries, /the quarter ending September 2026, at an average rate of 6\.68%/);
  assert.ok(v.atLatestRate);
  assert.ok(v.atLatestRate!.purchasingRatio < v.latest.purchasingRatio);
  assert.match(v.blueberries, /7\.21%/);
});

test("E: the 1984 sentence restores buying power, not the price-to-income ratio", () => {
  const v = buyingPowerVerdict("San Diego");
  assert.match(v.blueberries, new RegExp(`${v.first.purchasingRatio.toFixed(2)}x`));
});

test("E: the dearest-time-to-own line is checked against the latest rate", () => {
  // San Diego's dearest price and dearest payment are both the latest quarter;
  // Los Angeles's fall in two quarters of one year. Both are checked.
  for (const county of ["San Diego", "Los Angeles"] as const) {
    const line = historicalContext(county, LIVE).caveats.find((c) => /Price is not payment/.test(c))!;
    assert.match(line, /7\.21% \(Freddie Mac, December 24, 2026\)/, county);
    assert.match(line, /(above|below) the record's dearest \$/, county);
  }
});

test("E: the dearest-time line names quarters when two of them fall in one year", () => {
  const line = historicalContext("Los Angeles", LIVE).caveats.find((c) => /Price is not payment/.test(c))!;
  assert.match(line, /dearest time to BUY in the record was the quarter ending June 2026/);
  assert.match(line, /dearest time to OWN in the record was the quarter ending September 2026/);
  const same = historicalContext("San Diego", LIVE).caveats.find((c) => /Price is not payment/.test(c))!;
  assert.match(same, /both to buy and to own in the record was the quarter ending September 2026/);
});

// --- F -------------------------------------------------------------------

test("F: readings carry high, typical or low against the record, never up or down", () => {
  assert.equal(LEVEL_HIGH, 0.75);
  assert.equal(LEVEL_LOW, 0.25);
  assert.equal(levelFor(0.75), "high");
  assert.equal(levelFor(0.7499), "typical");
  assert.equal(levelFor(0.25), "typical");
  assert.equal(levelFor(0.2499), "low");
  for (const county of CA_COUNTIES) {
    for (const r of crashSignals(county).readings) {
      assert.ok(["high", "typical", "low"].includes(r.level), `${county}/${r.key}`);
      assert.ok(!("lean" in r), `${county}/${r.key} still carries a direction`);
      assert.doesNotMatch(r.reading, /ratio this high/, `${county}/${r.key}`);
    }
  }
});

test("F: Lassen's payment, 40% under its peak, is not called high just because", () => {
  const pay = crashSignals("Lassen").readings.find((r) => r.key === "paymentToIncome")!;
  assert.equal(pay.level, levelFor(worstTimeToBuy("Lassen").percentileWorseThan));
  assert.notEqual(pay.level, "high");
});
