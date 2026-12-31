import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The waiting panel reads the rent-vs-buy assumptions, so whatever redraws
// rent-vs-buy after a visitor changes one has to redraw waiting too. There is no
// DOM in these tests, so the wiring is checked in the source.
const app = readFileSync(new URL("../src/client/app.ts", import.meta.url), "utf8");

test("B1: the waiting rent copies the form's rent after the link is applied, unless it was touched", () => {
  const urlAt = app.indexOf("applyScenarioFromUrl().has(");
  assert.ok(urlAt > 0, "the link is applied in init");
  const before = app.slice(0, urlAt);
  const after = app.slice(urlAt);
  const copy = /\$<HTMLInputElement>\("waitRent"\)\.value = \$<HTMLInputElement>\("currentRent"\)\.value;/;
  // The only copy outside the input listener must come after the link is applied, and be guarded.
  const early = before.slice(before.indexOf('$<HTMLInputElement>("currentRent").addEventListener'));
  const copiesBeforeLink = early.match(new RegExp(copy.source, "g")) ?? [];
  assert.equal(copiesBeforeLink.length, 1, "only the listener's own copy may run before the link is applied");
  assert.match(after, /dataset\["touched"\] !== "1"[^\n]*\{?\n?\s*\$<HTMLInputElement>\("waitRent"\)\.value = \$<HTMLInputElement>\("currentRent"\)\.value;/);
});

test("changing a rent-vs-buy assumption redraws the waiting panel too", () => {
  assert.match(app, /function redrawAssumptionPanels\(\)[\s\S]{0,200}renderRentVsBuy\([\s\S]{0,80}renderWaiting\(/);
  assert.match(app, /"investReturn"[^\n]*\]\) \{\n\s*\$<HTMLInputElement>\(id\)\.addEventListener\("input", redrawAssumptionPanels\);/);
  assert.match(app, /applyAssumptionSet\(set\);\n\s*redrawAssumptionPanels\(\);/);
});
