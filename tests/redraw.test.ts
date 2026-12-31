import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The waiting panel reads the rent-vs-buy assumptions, so whatever redraws
// rent-vs-buy after a visitor changes one has to redraw waiting too. There is no
// DOM in these tests, so the wiring is checked in the source.
const app = readFileSync(new URL("../src/client/app.ts", import.meta.url), "utf8");

test("changing a rent-vs-buy assumption redraws the waiting panel too", () => {
  assert.match(app, /function redrawAssumptionPanels\(\)[\s\S]{0,200}renderRentVsBuy\([\s\S]{0,80}renderWaiting\(/);
  assert.match(app, /"investReturn"[^\n]*\]\) \{\n\s*\$<HTMLInputElement>\(id\)\.addEventListener\("input", redrawAssumptionPanels\);/);
  assert.match(app, /applyAssumptionSet\(set\);\n\s*redrawAssumptionPanels\(\);/);
});
