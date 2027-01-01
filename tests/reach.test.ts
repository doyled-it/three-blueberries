/** "A typical income can still reach" was printed for counties where it cannot. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { buyingPowerVerdict } from "../lib/buying-power.ts";

test("more buying power than before is only called reachable at 1.00x or better", () => {
  const short = buyingPowerVerdict("Riverside");
  assert.ok(short.latest.purchasingRatio > short.first.purchasingRatio, "gained");
  assert.ok(short.latest.purchasingRatio < 1, "still short of a house");
  assert.doesNotMatch(short.headline, /can still reach/);
  assert.match(short.headline, /still short of a typical house/);

  const reached = buyingPowerVerdict("Fresno");
  assert.ok(reached.latest.purchasingRatio >= 1);
  assert.match(reached.headline, /can still reach/);
});
