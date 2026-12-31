import { test } from "node:test";
import assert from "node:assert/strict";

import { horizonReports, verdict } from "../lib/forecast.ts";

// The headline used to say "The model does not work" at every horizon even when
// one of four checks failed, and at 12 months it printed "0.0% of those windows
// went on to fall 10% or more" straight after "What actually followed was the crash".
test("the headline counts the checks that failed, at every horizon", () => {
  for (const r of horizonReports()) {
    const v = verdict(r.horizon);
    assert.match(
      v.headline,
      new RegExp(`fails ${v.failures.length} of the ${v.criteria.length} checks we fixed in advance`),
      `horizon ${r.horizon}`
    );
    assert.match(v.headline, new RegExp(`It had to pass all ${v.criteria.length} to be trusted`), `horizon ${r.horizon}`);
    assert.match(v.headline, new RegExp(`${r.horizon}-month`), "names the horizon it is describing");
  }
});

test("the crash sentence is printed only when some window actually fell", () => {
  for (const r of horizonReports()) {
    const v = verdict(r.horizon);
    if (r.classifier.preCrashActual > 0) {
      assert.match(v.headline, /What followed: \d/);
    } else {
      assert.doesNotMatch(v.headline, /What followed|\d% of those windows/, `horizon ${r.horizon} had no falling windows`);
    }
  }
});

test("the 2008 figure is the horizon's own", () => {
  const heads = horizonReports().map((r) => verdict(r.horizon).headline);
  assert.equal(new Set(heads).size, heads.length, "each horizon gets its own headline");
  for (const r of horizonReports()) {
    const best = r.preCrash.find((p) => p.family === r.best.family) ?? r.preCrash[0]!;
    assert.ok(verdict(r.horizon).headline.includes(`${(best.predicted * 100).toFixed(0)}% growth`));
  }
});

test("no unsourced superlative about the size of the crash", () => {
  assert.doesNotMatch(verdict(24).headline, /largest housing crash in modern history/i);
});

test("the headline does not claim all families were positive unless they were", () => {
  const v = verdict(24);
  const r = horizonReports().find((x) => x.horizon === 24)!;
  const allPositive = r.preCrash.every((p) => p.predicted > 0);
  assert.equal(/all of them positive/.test(v.headline), allPositive && /spanned/.test(v.headline));
});

// At a horizon with no falling windows the text said it "cannot show what the
// model missed" and then ended "they are exactly what it cannot see".
test("the closing claim is made only where the model under-called the decline", () => {
  for (const r of horizonReports()) {
    const missed = r.classifier.preCrashProbability < r.classifier.preCrashActual;
    assert.equal(/cannot see/.test(verdict(r.horizon).headline), missed, `horizon ${r.horizon}`);
  }
});
