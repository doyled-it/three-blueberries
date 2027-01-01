/** The "right now" card said "nothing was falling here" beside a counted decline. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";

import { currentStatus, fallingNote } from "../lib/history.ts";
import { countyScope } from "../lib/county-scope.ts";
import { historyFor } from "../lib/data/history.ts";
import { CA_COUNTIES } from "../lib/data/ca-loan-limits.ts";

const note = (consecutiveDeclines: number, percentOffRecentPeak: number) =>
  fallingNote({ consecutiveDeclines, percentOffRecentPeak, month: "2026-09", openDecline: null });

test("nothing is falling only when no period declined, and only this index is spoken for", () => {
  assert.equal(note(0, 0), "Through September 2026, this index was not falling.");
  assert.equal(note(1, -0.2), "That is still a very small dip.");
  assert.equal(note(2, -0.8), "That is still a very small dip.");
});

test("a fall is measured against the size this page counts as a decline", () => {
  assert.equal(note(2, -4.8), "Real, but short of the 10% this page counts as a decline.");
  assert.equal(note(0, -3.4), "Real, but short of the 10% this page counts as a decline.");
  assert.equal(note(3, -12), "That is already past the 10% this page counts as a decline.");
});

test("the card's percentage says it is against a three-year high, not the record", () => {
  // Butte is within 1% of its three-year high and far below its 2005 one.
  const { rows } = historyFor("Butte");
  const record = Math.max(...rows.map((r) => r[1]));
  assert.ok(currentStatus(36, "Butte").percentOffRecentPeak > -1);
  assert.ok((rows.at(-1)![1] - record) / record < -0.1);

  const app = readFileSync(new URL("../src/client/app.ts", import.meta.url), "utf8");
  assert.match(app, /off 3-year high/);
  assert.doesNotMatch(app, /> off peak</);
});

test("only a series that really is seasonally adjusted is called that", () => {
  // Metro series: FHFA expanded-data (adjusted) from the splice, all-transactions (not) before.
  // Annual county series: not adjusted at all.
  for (const county of CA_COUNTIES) {
    const { stepMonths, spliceMonth } = historyFor(county);
    const { note } = countyScope(county);
    if (stepMonths === 12) {
      assert.doesNotMatch(note, /seasonally adjusted/, county);
      continue;
    }
    assert.ok(note.includes(`Readings from ${spliceMonth} are seasonally adjusted.`), `${county}: ${note}`);
    assert.match(note, /chain-linked from FHFA's older, coarser index, which is not adjusted/, county);
  }
});
