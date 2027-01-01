/**
 * The two-entry-points panel when the earlier buyer paid MORE than the house is
 * worth now. Butte County does this, and the panel printed "cost $-596 less".
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { compareToCohort, cohortCopy, BEST_REFI } from "../lib/cohort.ts";

const compare = (county: "Butte" | "San Diego") =>
  compareToCohort({
    county,
    currentPrice: 900_000,
    currentRate: 0.0725,
    downPercent: 0.2,
    propertyTaxRate: 0.0115,
    claimHomeownersExemption: true,
    purchaseMonth: "2019-06",
    refinancedRate: BEST_REFI.rate,
    refinanceMonth: BEST_REFI.month,
  })!;

const all = (copy: ReturnType<typeof cohortCopy>) => JSON.stringify(copy);

test("a house that cost more then is described that way, with no negative amount called less", () => {
  const c = compare("Butte");
  assert.ok(c.equityGained < 0 && c.prop13Advantage < 0, "Butte's 2019 price is above today's");
  const copy = cohortCopy(c, 2019);
  assert.doesNotMatch(all(copy), /\$-/);
  assert.match(copy.priceNote, /cost \$[\d,]+ more/);
  assert.match(copy.prop13Note, /Proposition 8/);
  assert.doesNotMatch(copy.prop13Note, /keeps growing/);
  assert.match(copy.gainNote, /worth \$[\d,]+ less than they paid/);
  assert.doesNotMatch(copy.gainNote, /captured|repeat buyers/);
});

test("a house that rose keeps the appreciation wording", () => {
  const copy = cohortCopy(compare("San Diego"), 2019);
  assert.equal(copy.totalUnit, "/month cheaper for them");
  assert.equal(copy.priceLabel, "From owing less");
  assert.match(copy.priceNote, /cost \$[\d,]+ less/);
  assert.match(copy.prop13Note, /keeps growing/);
  assert.match(copy.gainNote, /captured \$[\d,]+ in appreciation/);
});
