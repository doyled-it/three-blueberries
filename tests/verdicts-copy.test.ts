/** Wording fixes from the final read: claims on the page must match what is true. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fallingNote } from "../lib/history.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/client/app.ts");
const footer = read("src/_includes/base.njk");
const index = read("src/index.njk");
const method = read("src/method.njk");

test("B5: the chart note does not say buying wins", () => {
  assert.doesNotMatch(app, /buying wins over your horizon/);
  assert.match(app, /owning has pulled ahead at some point before you sell/);
});

test("B7: the footer admits failure reports can reach Cloudflare with the page address", () => {
  assert.doesNotMatch(footer, /no third-party request of any kind/);
  assert.match(footer, /may report the\s+failure to Cloudflare/);
  assert.match(footer, /page address/);
});

test("I4: nothing claims to cite every number", () => {
  assert.doesNotMatch(index, /cites every number/);
  assert.doesNotMatch(footer, /Every figure traces to a source/);
  assert.doesNotMatch(method, /Every constant traces to a source/);
});

test("I5: the VA fee waiver needs compensation, not any rating", () => {
  assert.doesNotMatch(method, /at any\s+level waives it entirely/);
  assert.match(method, /pays\s+compensation waives it/);
});

test("I7 and I8: no commuter or causal claim, no unsourced buyer claim", () => {
  assert.doesNotMatch(app, /live and work here/);
  assert.doesNotMatch(app, /which is why the raise does not reach the house/);
  assert.doesNotMatch(app, /61% are married/);
  assert.doesNotMatch(index, /out-earn you/);
});

test("I1: the history panel dates 'nothing is falling'", () => {
  assert.doesNotMatch(app, /`Nothing is falling here yet\.`/);
  assert.match(app, /fallingNote\(status\)/);
  const note = fallingNote({ consecutiveDeclines: 0, percentOffRecentPeak: 0, month: "2026-09", openDecline: null });
  assert.equal(note, "Through September 2026, this index was not falling.");
});

test("minor wording: lever, forecaster heading, calculators, rate ceiling", () => {
  assert.doesNotMatch(app, /Rate is the biggest lever/);
  assert.doesNotMatch(index, /It doesn't work/);
  assert.doesNotMatch(method, /Every other calculator/);
  assert.doesNotMatch(app, /with room up to/);
  assert.doesNotMatch(index, /shows the whole\s+bill/);
});

test("I1: the history section opens by saying how far its county data runs", () => {
  assert.match(index, /id="dataThrough"[\s\S]{0,200}id="history"/);
  assert.match(app, /\$\("dataThrough"\)\.textContent/);
});

test("quarter and year averages are not called months, and no unmeasured superlative about a second income", () => {
  for (const text of [app, read("lib/history.ts")]) {
    assert.doesNotMatch(text, /dearest month to (BUY|OWN)|last month the math worked|last month it worked|that month's rate|each month's rate/i);
  }
  assert.doesNotMatch(app, /more than anything you can control/);
});

test("I3: the two taxes rent-versus-buy leaves out are named, with which way each pushes", () => {
  for (const text of [read("lib/recommendation.ts"), read("src/method.njk")]) {
    assert.match(text, /return on invested money is counted before tax, which favours renting/i);
    assert.match(text, /\$250,000[^.]*\$500,000[\s\S]{0,160}?favours owning/i);
  }
});
