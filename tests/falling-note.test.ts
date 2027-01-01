/** The "right now" card said "nothing was falling here" beside a counted decline. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { fallingNote } from "../lib/history.ts";

const note = (consecutiveDeclines: number, percentOffRecentPeak: number) =>
  fallingNote({ consecutiveDeclines, percentOffRecentPeak, month: "2026-09", openDecline: null });

test("nothing is falling only when no period declined", () => {
  assert.equal(note(0, 0), "Through September 2026, nothing was falling here.");
  assert.equal(note(1, -0.2), "That is still a very small dip.");
  assert.equal(note(2, -0.8), "That is still a very small dip.");
});

test("a fall is measured against the size this page counts as a decline", () => {
  assert.equal(note(2, -4.8), "Real, but short of the 10% this page counts as a decline.");
  assert.equal(note(0, -3.4), "Real, but short of the 10% this page counts as a decline.");
  assert.equal(note(3, -12), "That is already past the 10% this page counts as a decline.");
});
