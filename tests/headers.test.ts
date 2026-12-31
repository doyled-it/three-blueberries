import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * The footer promises no analytics and no third-party request. The markup alone
 * cannot keep that promise: Cloudflare rewrites HTML at the edge and added its
 * analytics beacon and bot-detection scripts to the live page. These headers
 * are what stops it, so they are pinned on the BUILT output.
 */

const root = new URL("../", import.meta.url).pathname;
const site = path.join(root, "_site");
const file = path.join(site, "_headers");

/** `_headers` as Cloudflare reads it: a path line, then indented headers. */
function parse(text: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | null = null;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      rules.set(line.trim(), current);
      continue;
    }
    const colon = line.indexOf(":");
    current!.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
  }
  return rules;
}

const rules = fs.existsSync(file) ? parse(fs.readFileSync(file, "utf8")) : new Map<string, Map<string, string>>();

/** The URL each built page is served at. */
const pages = fs
  .readdirSync(site, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".html"))
  .map((f) => "/" + f.replace(/index\.html$/, ""));

test("every HTML page forbids the edge from rewriting it", () => {
  // Cloudflare documents that no-transform stops both injections.
  assert.ok(pages.length >= 2);
  for (const page of pages) {
    assert.match(rules.get(page)?.get("cache-control") ?? "", /no-transform/, `${page} can be rewritten`);
  }
});

test("assets keep compression: no-transform is not set on everything", () => {
  // It also switches off Cloudflare's compression, and app.js is large.
  assert.equal(rules.get("/*")?.has("cache-control"), false);
});

test("the browser is told to load and contact nothing but this site", () => {
  const csp = rules.get("/*")?.get("content-security-policy") ?? "";
  const directives = new Map(
    csp
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .filter((d) => d[0])
      .map(([name, ...values]) => [name!, values.join(" ")])
  );
  assert.equal(directives.get("default-src"), "'none'");
  assert.equal(directives.get("frame-ancestors"), "'none'");
  assert.equal(directives.get("script-src"), "'self'", "inline and third-party scripts stay blocked");
  assert.equal(directives.get("connect-src"), "'self'");
  assert.equal(directives.get("font-src"), "'self'");
  assert.equal(directives.get("img-src"), "'self' data:");
  assert.equal(directives.get("form-action"), "'none'");
  assert.ok(!/https?:|\*/.test(csp), "no remote origin belongs in the policy");
});

test("no referrer is sent, so an old link's values go no further than its first load", () => {
  assert.equal(rules.get("/*")?.get("referrer-policy"), "no-referrer");
  for (const page of pages) {
    const html = fs.readFileSync(path.join(site, page, "index.html"), "utf8");
    const meta = html.indexOf('<meta name="referrer" content="no-referrer"');
    const firstRequest = html.search(/<link rel="(preload|stylesheet|icon)"/);
    assert.ok(meta > -1 && meta < firstRequest, `${page} must set the policy before anything is fetched`);
  }
});
