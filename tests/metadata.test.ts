import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * The metadata is invisible on the page, which is exactly why it rots. Nobody
 * notices a broken og:image until a link has already been pasted somewhere.
 *
 * These read the BUILT output, not the template, so a Nunjucks variable that
 * silently resolves to an empty string fails here rather than shipping.
 */

const root = new URL("../", import.meta.url).pathname;
const built = path.join(root, "_site", "index.html");

if (!fs.existsSync(built)) {
  test("the site has been built", () => {
    assert.fail("run `npm run build` before the tests, these assert on _site/");
  });
}

const html = fs.existsSync(built) ? fs.readFileSync(built, "utf8") : "";
const head = html.slice(0, html.indexOf("</head>"));

const meta = (attr: "name" | "property", key: string): string | null => {
  const match = head.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`));
  return match ? match[1]! : null;
};

const SITE = "https://blueberries.doyled-it.com";

test("the title and description are present, sized for a search result", () => {
  const title = html.match(/<title>([\s\S]*?)<\/title>/)![1]!.trim();
  assert.ok(title.length > 20, "a title this short says nothing");
  assert.ok(title.length <= 65, `${title.length} characters will be truncated in a result`);

  const description = meta("name", "description")!;
  assert.ok(description, "no description");
  assert.ok(description.length >= 70, "too short to earn the space it gets");
  assert.ok(description.length <= 175, `${description.length} characters will be cut off`);

  // The thing a person actually searches for has to appear in both.
  assert.match(title, /California/i);
  assert.match(description, /California/i);
});

test("canonical and Open Graph URLs are absolute and point at the live site", () => {
  const canonical = head.match(/<link rel="canonical" href="([^"]+)"/)![1]!;
  assert.equal(canonical, `${SITE}/`);
  assert.equal(meta("property", "og:url"), `${SITE}/`);

  for (const key of ["og:image", "twitter:image"] as const) {
    const value = key.startsWith("og:") ? meta("property", key) : meta("name", key);
    assert.ok(value?.startsWith("https://"), `${key} must be absolute, got ${value}`);
  }
});

test("REGRESSION: the social card image actually exists at the URL claimed", () => {
  // A card pointing at a 404 renders as a bare link, which is worse than having
  // no card at all because it looks broken rather than plain.
  const url = meta("property", "og:image")!;
  const file = path.join(root, "_site", url.slice(SITE.length));
  assert.ok(fs.existsSync(file), `og:image points at ${url}, which is not in the build`);

  const bytes = fs.statSync(file).size;
  assert.ok(bytes > 5_000, "suspiciously small for a 1200x630 card");
  assert.ok(bytes < 1_000_000, "too large; some platforms refuse to fetch it");

  // Dimensions are declared, and the declaration has to be true.
  assert.equal(meta("property", "og:image:width"), "1200");
  assert.equal(meta("property", "og:image:height"), "630");
  const png = fs.readFileSync(file);
  assert.equal(png.readUInt32BE(16), 1200, "the PNG is not actually 1200 wide");
  assert.equal(png.readUInt32BE(20), 630, "the PNG is not actually 630 tall");
});

test("the card has everything a platform needs to render it", () => {
  assert.equal(meta("property", "og:type"), "website");
  assert.equal(meta("name", "twitter:card"), "summary_large_image");
  for (const key of ["og:title", "og:description", "og:site_name", "og:image:alt"] as const) {
    assert.ok(meta("property", key), `missing ${key}`);
  }
  assert.ok(meta("property", "og:image:alt")!.length > 10, "alt text is for people, not for crawlers");
});

test("the structured data parses and names a real author", () => {
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!;
  const data = JSON.parse(block) as { "@graph": Array<Record<string, unknown>> };

  const types = data["@graph"].map((n) => n["@type"]);
  assert.ok(types.includes("WebApplication"));
  assert.ok(types.includes("Person"));

  const person = data["@graph"].find((n) => n["@type"] === "Person")!;
  assert.equal(person["name"], "Michael Doyle");
  assert.equal(person["url"], "https://doyled-it.com");

  const app = data["@graph"].find((n) => n["@type"] === "WebApplication")!;
  assert.equal(app["isAccessibleForFree"], true);
  // If this ever stops being true, the schema is a lie before the page is.
  assert.equal((app["offers"] as Record<string, unknown>)["price"], "0");
});

test("the footer credits its author and links the source and the tip jar", () => {
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)![0]!;
  assert.match(footer, /Michael Doyle/);
  assert.match(footer, /https:\/\/doyled-it\.com/);
  assert.match(footer, /buymeacoffee\.com\/doyled\.it/);
  assert.match(footer, /github\.com\/doyled-it\/three-blueberries/);
  // Anything opening a new tab needs this, or the new page can reach back.
  assert.match(footer, /rel="noopener"/);

  // The licence is a promise to the reader as much as a legal notice, so it is
  // stated on the page, not only in a file nobody opens.
  assert.match(footer, /AGPL-3\.0/);
  assert.match(footer, /rel="license noopener"/);
});

test("the licence is stated as AGPL with the Commons Clause, everywhere it is declared", () => {
  // GPL would not have covered this. Almost nobody distributes a web app, they
  // run it on a server, and only AGPL reaches a modified version doing that.
  // The Commons Clause on top forbids selling it, so it is source-available,
  // not open source, and no page may say otherwise.
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { license: string };
  assert.equal(pkg.license, "SEE LICENSE IN LICENSE");

  const licence = fs.readFileSync(path.join(root, "LICENSE"), "utf8");
  assert.match(licence, /Commons Clause/);
  assert.match(licence, /GNU AFFERO GENERAL PUBLIC LICENSE/);
  assert.match(licence, /Version 3, 19 November 2007/);
  // Section 13 is the whole reason for choosing it: it is the network clause.
  assert.match(licence, /13\. Remote Network Interaction/);
  assert.ok(licence.split("\n").length > 600, "the full text, not a summary");

  const footer = html.match(/<footer[\s\S]*?<\/footer>/)![0]!;
  assert.match(footer, /Commons Clause/);
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(readme, /Commons Clause/);

  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!;
  const data = JSON.parse(block) as { "@graph": Array<Record<string, unknown>> };
  const app = data["@graph"].find((n) => n["@type"] === "WebApplication")!;
  assert.match(String(app["license"]), /three-blueberries\/blob\/main\/LICENSE$/);

  const method = fs.readFileSync(path.join(root, "_site", "how-its-calculated", "index.html"), "utf8");
  for (const [name, text] of [["index", html], ["method", method], ["README", readme]] as const) {
    // "not open source" is the one honest way to use the phrase.
    const claims = text.replace(/not open source/gi, "");
    assert.ok(!/open[\s-]source/i.test(claims), `${name} calls a Commons Clause project open source`);
  }
});

test("REGRESSION: the byline is laid out as a sentence, not as flex items", () => {
  // It was a flex container. A flex container makes an anonymous item out of
  // every text run between its element children and applies the gap to each,
  // so "Built by | Michael Doyle | , who wanted" rendered with the comma
  // floating a clear space away from the name.
  const css = fs.readFileSync(path.join(root, "src", "assets", "css", "main.css"), "utf8");
  const rule = css.match(/\.site-footer__credit \{([^}]*)\}/)![1]!;
  assert.ok(!/display:\s*flex/.test(rule), "the sentence must not be a flex container");

  const footer = html.match(/<footer[\s\S]*?<\/footer>/)![0]!;
  // Every direct child of the flex row is an element, so no anonymous items.
  const row = footer.match(/<div class="site-footer__by">([\s\S]*?)<\/div>\s*<\/footer>/)![1]!;
  const stray = row.replace(/<(p|nav)[\s\S]*?<\/\1>/g, "").trim();
  assert.equal(stray, "", `loose text in the flex row would become its own item: ${stray}`);
});

test("robots.txt and the sitemap are built and agree with each other", () => {
  const robots = fs.readFileSync(path.join(root, "_site", "robots.txt"), "utf8");
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, new RegExp(`Sitemap: ${SITE}/sitemap\\.xml`));

  const sitemap = fs.readFileSync(path.join(root, "_site", "sitemap.xml"), "utf8");
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);
  assert.match(sitemap, new RegExp(`<loc>${SITE}/</loc>`));
  // Every URL the sitemap claims must exist in the build.
  for (const loc of [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!)) {
    const rel = loc.slice(SITE.length);
    const file = path.join(root, "_site", rel === "/" ? "index.html" : rel);
    assert.ok(fs.existsSync(file), `sitemap lists ${loc}, which is not in the build`);
  }
});

test("the page is still readable with JavaScript switched off", () => {
  // The numbers are computed client-side, which is fine, but a crawler landing
  // on an empty shell would index nothing. The prose and the headings ship in
  // the HTML itself.
  const body = html.slice(html.indexOf("<body"));
  const text = body
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  assert.ok(text.length > 4_000, `only ${text.length} characters of static text`);
  assert.match(text, /Mello-Roos/);
  assert.match(text, /supplemental property tax/i);

  const headings = [...body.matchAll(/<h([12])[^>]*>/g)].map((m) => m[1]);
  assert.equal(headings.filter((h) => h === "1").length, 1, "exactly one h1");
  assert.ok(headings.filter((h) => h === "2").length >= 6, "the sections need real headings");
});

test("robots.txt welcomes the AI crawlers by name, not only by wildcard", () => {
  // Cloudflare's zone-level managed robots.txt prepends a block disallowing
  // these. A wildcard Allow is not enough to argue with a named Disallow, so
  // each one is named. The owner wants the site findable, including by whatever
  // answers the question on someone's behalf.
  const robots = fs.readFileSync(path.join(root, "_site", "robots.txt"), "utf8");
  for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"]) {
    const group = robots.match(new RegExp(`User-agent: ${bot}\\s*\\n(Allow|Disallow): (\\S+)`));
    assert.ok(group, `${bot} is not named in robots.txt`);
    assert.equal(group![1], "Allow", `${bot} is disallowed`);
  }
  assert.ok(!/^Disallow: \/$/m.test(robots), "our own robots.txt must not disallow anything");
  assert.match(robots, /Content-Signal: search=yes/);
});

test("the IndexNow key file is served and matches the key that will be submitted", () => {
  // Submitting with a key whose file does not resolve is rejected, silently
  // enough that it looks like it worked.
  const keyFiles = fs.readdirSync(path.join(root, "_site")).filter((f) => /^[a-f0-9]{16,128}\.txt$/.test(f));
  assert.equal(keyFiles.length, 1, "expected exactly one IndexNow key file at the root");

  const key = keyFiles[0]!.replace(/\.txt$/, "");
  const contents = fs.readFileSync(path.join(root, "_site", keyFiles[0]!), "utf8").trim();
  assert.equal(contents, key, "the file must contain the key and nothing else");
});

test("REGRESSION: reading measures are absolute, not a multiple of the font size", () => {
  // `ch` is a fraction of the CURRENT font size, so a 0.82rem footnote capped at
  // 78ch rendered NARROWER than a 0.92rem paragraph capped at 88ch. Prose blocks
  // that should have looked like a set ended at four different widths between
  // 43% and 69% of the column, while uncapped notes beside them ran the full
  // 100%. A measure has to mean the same distance wherever it is used.
  const css = fs.readFileSync(path.join(root, "src", "assets", "css", "main.css"), "utf8");
  const chCaps = [...css.matchAll(/max-width:\s*[\d.]+ch/g)];
  assert.equal(chCaps.length, 0, `max-width in ch: ${chCaps.map((m) => m[0]).join(", ")}`);

  const measure = Number(css.match(/--measure:\s*([\d.]+)rem/)![1]!);
  assert.ok(measure >= 45, `${measure}rem strands prose in a 980px column`);

  // And every prose block shares the one measure rather than inventing its own.
  for (const selector of [".hero__sub", ".panel__sub", ".field-note", ".site-footer__terms", ".warnings"]) {
    const block = css.match(new RegExp(`\\${selector} \\{([^}]*)\\}`))![1]!;
    assert.match(block, /max-width: var\(--measure\)/, `${selector} does not use the shared measure`);
  }
});

// ---------------------------------------------------------------------------
// The privacy claim has to be literally true, not nearly true
// ---------------------------------------------------------------------------

test("the built page makes no third-party request", () => {
  const html = fs.readFileSync("_site/index.html", "utf8");
  const css = fs.readFileSync("_site/assets/css/main.css", "utf8");

  // Anything that FETCHES from another origin. An <a href> is a link the reader
  // chooses to follow and a rel="canonical" is metadata; a stylesheet, preload,
  // script, image or CSS url() is a request their browser makes without being
  // asked, which is the thing the footer denies.
  const FETCHING_RELS = /\b(stylesheet|preload|preconnect|dns-prefetch|prefetch|modulepreload|icon|apple-touch-icon|manifest)\b/;
  const fetching = [
    ...[...html.matchAll(/<link\b([^>]*)>/g)]
      .filter((m) => FETCHING_RELS.test(m[1]!))
      .map((m) => /\bhref="(https?:\/\/[^"]+)"/.exec(m[1]!)?.[1])
      .filter((u): u is string => Boolean(u)),
    ...[...html.matchAll(/<(?:script|img|iframe)\b[^>]*\bsrc="(https?:\/\/[^"]+)"/g)].map((m) => m[1]!),
    ...[...css.matchAll(/url\(\s*["']?(https?:\/\/[^"')]+)/g)].map((m) => m[1]!),
  ];

  assert.deepEqual(fetching, [], `the page fetches from other origins: ${fetching.join(", ")}`);

  // Named directly, because "no third-party request" is easy to break by
  // pasting a font or analytics snippet back in. Comments are stripped first:
  // the stylesheet explains at length why these hosts are NOT here, and that
  // explanation is the reason they stay gone.
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
  for (const host of ["fonts.googleapis.com", "fonts.gstatic.com", "google-analytics", "googletagmanager"]) {
    assert.ok(!code(html).includes(host), `${host} is back in the HTML`);
    assert.ok(!code(css).includes(host), `${host} is back in the stylesheet`);
  }
});

test("the fonts the stylesheet asks for are actually shipped", () => {
  const css = fs.readFileSync("_site/assets/css/main.css", "utf8");
  const referenced = [...css.matchAll(/url\("(\/assets\/fonts\/[^"]+)"\)/g)].map((m) => m[1]!);
  assert.ok(referenced.length >= 4, `expected four self-hosted faces, found ${referenced.length}`);
  for (const href of referenced) {
    assert.ok(fs.existsSync(`_site${href}`), `${href} is declared but not built`);
  }
  // A preload for a file that does not exist is a wasted round trip and a
  // console warning on every view.
  const html = fs.readFileSync("_site/index.html", "utf8");
  for (const m of html.matchAll(/<link rel="preload" href="([^"]+)"/g)) {
    assert.ok(fs.existsSync(`_site${m[1]}`), `preloaded ${m[1]} is not built`);
    assert.ok(referenced.includes(m[1]!), `preloaded ${m[1]} is not used by the stylesheet`);
  }
});

// ---------------------------------------------------------------------------
// The methodology page's table of contents must stay in sync with its sections
// ---------------------------------------------------------------------------

test("every method-page ToC link points at a real section, and every section is in the ToC", () => {
  const html = fs.readFileSync("_site/how-its-calculated/index.html", "utf8");

  const tocTargets = [...html.matchAll(/<a href="#([a-z0-9-]+)">/g)].map((m) => m[1]!);
  const sectionIds = [...html.matchAll(/<section class="formula-block" id="([a-z0-9-]+)"/g)].map((m) => m[1]!);

  assert.ok(sectionIds.length >= 20, `expected the full set of formula sections, found ${sectionIds.length}`);

  for (const target of tocTargets) {
    assert.ok(sectionIds.includes(target), `ToC links to #${target}, which is not a section on the page`);
  }
  for (const id of sectionIds) {
    assert.ok(tocTargets.includes(id), `section #${id} has no ToC entry`);
  }
});

test("every formula on the method page cites a source file that exists", () => {
  const html = fs.readFileSync("_site/how-its-calculated/index.html", "utf8");
  // Each source link ends in a real lib file; a typo'd path would 404.
  const files = [...html.matchAll(/blob\/main\/(lib\/[a-z0-9/_-]+\.ts)/g)].map((m) => m[1]!);
  assert.ok(files.length >= 10, `expected many source citations, found ${files.length}`);
  for (const f of new Set(files)) {
    assert.ok(fs.existsSync(f), `method page cites ${f}, which does not exist`);
  }
});

// ---------------------------------------------------------------------------
// Shareable permalinks: every field must exist, and keys must be unique
// ---------------------------------------------------------------------------

test("every permalink field points at a real form control, with a unique key", async () => {
  const { PERMALINK_FIELDS } = await import("../src/client/permalink.ts");
  const html = fs.readFileSync("_site/index.html", "utf8");

  const keys = PERMALINK_FIELDS.map((f) => f.key);
  assert.equal(new Set(keys).size, keys.length, "permalink keys must be unique or links collide");

  for (const { id } of PERMALINK_FIELDS) {
    assert.ok(
      new RegExp(`id="${id}"`).test(html),
      `permalink references #${id}, which is not on the page (a shared link would silently drop it)`
    );
  }
});

test("every 'see the formula' link resolves to a section on the methodology page", () => {
  const method = fs.readFileSync("_site/how-its-calculated/index.html", "utf8");
  const sectionIds = new Set([...method.matchAll(/id="([a-z0-9-]+)"/g)].map((m) => m[1]!));

  // The anchors the breakdown links to, mirrored from app.ts FORMULA_ANCHOR
  // plus the two mortgage-insurance branches. If app.ts adds one, add it here.
  const anchors = [
    "the-mortgage-payment",
    "property-tax-under-proposition-13",
    "the-rest-and-the-discipline-behind-it",
    "the-two-totals",
    "fha-mortgage-insurance",
    "conventional-pmi",
  ];
  for (const a of anchors) {
    assert.ok(sectionIds.has(a), `a payment line links to #${a}, which is not a section on the method page`);
  }

  // And the app really references those anchors, so this test cannot rot silently.
  const app = fs.readFileSync("src/client/app.ts", "utf8");
  assert.ok(/how-its-calculated\/#\$\{anchor\}/.test(app), "the breakdown must link lines to the method page");
});

test("every FORMULA_ANCHOR key is a line the engine actually emits", async () => {
  // The bug this pins: FORMULA_ANCHOR mapped `maintenance`, but the engine emits
  // `maintenanceReserve`, so that line silently got no formula link. The old test
  // only checked the anchor TARGETS existed, never that the KEYS were real, which
  // is the same "assert the wording against itself" trap the prose lint exists to
  // stop. So check the keys against the data: run the engine and read the keys off
  // the actual line items, across a conventional and an FHA loan so mortgage
  // insurance shows up too.
  const { evaluateScenario } = await import("../lib/mortgage.ts");
  const base = {
    purchasePrice: 900_000,
    downPayment: { kind: "percent" as const, value: 0.2 },
    loanType: "conventional" as const,
    termYears: 30,
    interestRate: 0.0666,
    creditScore: 760,
    asOf: "2026-12-31",
    county: "San Diego" as const,
    claimHomeownersExemption: true,
    hoaMonthly: 0,
    melloRoosAnnual: 200,
    household: { grossAnnualIncomes: [220_000], monthlyDebts: 500, size: 2 },
  };
  const conv = evaluateScenario(base);
  const fha = evaluateScenario({ ...base, loanType: "fha", downPayment: { kind: "percent", value: 0.035 } });
  const emittedKeys = new Set([...conv.lines, ...fha.lines].map((l) => l.key));

  // Parse the FORMULA_ANCHOR object keys straight out of app.ts, plus the
  // mortgageInsurance branch handled separately in formulaAnchorFor.
  const app = fs.readFileSync("src/client/app.ts", "utf8");
  const block = app.match(/const FORMULA_ANCHOR[^=]*=\s*\{([^}]*)\}/s);
  assert.ok(block, "could not find FORMULA_ANCHOR in app.ts");
  const mappedKeys = [...block[1]!.matchAll(/^\s*([a-zA-Z]+)\s*:/gm)].map((m) => m[1]!);
  mappedKeys.push("mortgageInsurance");

  for (const key of mappedKeys) {
    assert.ok(emittedKeys.has(key), `FORMULA_ANCHOR maps "${key}", which no line item emits; the link never renders`);
  }
});

test("the print report is wired: container, button, and a print-only stylesheet", () => {
  const html = fs.readFileSync("_site/index.html", "utf8");
  assert.ok(/id="printReport"/.test(html), "the print report container must exist for the client to fill");
  assert.ok(/id="savePdf"/.test(html), "the Save as PDF button must exist");

  const css = fs.readFileSync("src/assets/css/main.css", "utf8");
  // Invisible on screen, turned on only in print.
  assert.ok(/\.print-report\s*\{[^}]*display:\s*none/.test(css), ".print-report must be hidden on screen");
  assert.ok(/@media print/.test(css), "a print stylesheet must exist");
  // The live form is replaced by the recap on paper; if the form stops being
  // hidden the PDF prints read-only inputs again.
  assert.ok(/#scenario,/.test(css), "the form (#scenario) must be hidden in the print block");

  const app = fs.readFileSync("src/client/app.ts", "utf8");
  assert.ok(/window\.print\(\)/.test(app), "Save as PDF must call window.print()");
  assert.ok(/renderPrintReport/.test(app), "the report summary must be rebuilt on render");
});

test("the print report escapes the form-derived county before it hits innerHTML", () => {
  // The report interpolates the county name into markup. A <select> already
  // coerces a crafted URL value to "", but two defenses keep it safe regardless:
  // the value is escaped, and the permalink only applies an option that exists.
  const app = fs.readFileSync("src/client/app.ts", "utf8");
  assert.ok(/const escapeHtml\s*=/.test(app), "escapeHtml helper must exist");
  assert.ok(/const county = escapeHtml\(input\.county\)/.test(app), "county must be escaped in the report");
  // The report's innerHTML must interpolate the escaped `county`, never the raw
  // `input.county`. (Other panels use input.county with textContent, which is
  // safe and out of scope here.)
  assert.ok(/print-report__meta">\$\{money\(price\)\} home in \$\{county\} County/.test(app), "the report meta must use the escaped county");

  const permalink = fs.readFileSync("src/client/permalink.ts", "utf8");
  assert.ok(
    /select\.options[\s\S]*?some\(\(o\) => o\.value === raw\)/.test(permalink),
    "the permalink must validate a select value against the offered options"
  );
});
