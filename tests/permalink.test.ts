import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readScenarioLocation,
  scenarioInHash,
  applyScenarioFromUrl,
  writeScenarioToUrl,
} from "../src/client/permalink.ts";

/**
 * A scenario link carries income, debts and savings. In the query it reaches the
 * server; in the fragment the browser keeps it.
 */

test("a fragment link is read, and there is nothing to rewrite", () => {
  const got = readScenarioLocation("", "#p=800000&inc=150000");
  assert.equal(got.params.get("inc"), "150000");
  assert.equal(got.legacy, false);
});

test("an old query link is still read, and the query is stripped", () => {
  const got = readScenarioLocation("?p=800000&inc=150000&county=Santa+Clara", "");
  assert.equal(got.legacy, true);
  assert.equal(got.params.get("county"), "Santa Clara");
  assert.equal(got.search, "");
});

test("parameters that are not ours stay in the query", () => {
  const got = readScenarioLocation("?utm_source=x&debt=900", "");
  assert.equal(got.search, "?utm_source=x");
  assert.equal(got.params.get("debt"), "900");
  assert.equal(got.params.has("utm_source"), false);

  const none = readScenarioLocation("?utm_source=x", "");
  assert.equal(none.legacy, false);
  assert.equal(none.search, "?utm_source=x");
});

test("a section anchor is not a scenario", () => {
  assert.equal(scenarioInHash("#should-you-buy-it"), false);
  assert.equal(scenarioInHash("#"), false);
  assert.equal(scenarioInHash("#inc=1"), true);
  assert.equal([...readScenarioLocation("", "#can-you-buy-it").params.keys()].length, 0);
});

test("when both are present the fragment wins", () => {
  const got = readScenarioLocation("?inc=1&debt=5", "#inc=2");
  assert.equal(got.params.get("inc"), "2");
  assert.equal(got.params.get("debt"), "5");
});

/** Enough of a browser for the two functions that touch one. */
function fakeBrowser(search: string, hash: string) {
  const inputs: Record<string, { value: string; checked: boolean }> = {
    income1: { value: "180,000", checked: false },
    monthlyDebts: { value: "750", checked: false },
    currentSavings: { value: "40,000", checked: false },
  };
  const location = { pathname: "/", search, hash };
  const urls: string[] = [];
  const history = {
    replaceState(_s: unknown, _t: string, url: string) {
      urls.push(url);
      const u = new URL(url, "https://example.invalid");
      Object.assign(location, { pathname: u.pathname, search: u.search, hash: u.hash });
    },
  };
  Object.assign(globalThis, {
    location,
    history,
    document: { getElementById: (id: string) => inputs[id] ?? null },
  });
  return { inputs, urls };
}

test("opening an old link fills the form and moves the values after the #", () => {
  const { inputs, urls } = fakeBrowser("?inc=150000&debt=900", "");
  const applied = applyScenarioFromUrl();
  assert.equal(inputs["income1"]!.value, "150,000");
  assert.equal(inputs["monthlyDebts"]!.value, "900");
  assert.ok(applied.has("inc") && applied.has("debt"));
  assert.deepEqual(urls, ["/#inc=150000&debt=900"]);
});

test("editing writes the fragment, never the query", () => {
  const { inputs, urls } = fakeBrowser("", "");
  applyScenarioFromUrl();
  inputs["currentSavings"]!.value = "90,000";
  writeScenarioToUrl();
  assert.equal(urls.at(-1), "/#saved=90000");
});
