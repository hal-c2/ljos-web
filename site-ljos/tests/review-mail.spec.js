// The framework review (features/review.feature): one mail app written
// in each framework, every entry on the page at once, as data
// (bundle/Review/review.json, written by scripts/review-data.mjs from
// one commit of hal-c2/ui-framework-review). What the page says before
// any script runs, what a reader chooses once it does, and the data
// checks that keep a chart from standing empty.
//
// A chart's scenarios run on the page where the data has results, and
// on the results fixture (tests/fixtures/review-results.json) through
// the same code (scripts/review-results.mjs, Site/logic/review.ts)
// where it has none.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { leaves, took } from "./keys.js";
import { CAUSES, metricsOf, passesOf, metricWordsOf } from "../scripts/review-results.mjs";
import { benchmarked, marked, unnumbered } from "../scripts/review-check.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(here, "dist");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const TITLE = "Totally biased review of mostly Rust UI frameworks";
const charted = review.metrics.length > 0;
const NO_RESULTS = "the review's commit has no results: the chart scenarios run on the fixture below";

// Text as the build laid it out, its lines joined back: a line breaks
// at a space or just after a hyphen, and a zero-width space may stand
// where a long word could break.
// A line the page wraps after a hyphen or a slash, as in a path too
// long for its line, reads joined again.
const flat = (text) => text.replace(/​/gu, "").replace(/([-/])\n/gu, "$1").replace(/\s+/gu, " ").trim();
const textOf = (page, selector) => page.locator(selector).evaluateAll((all) => all.map((one) => one.textContent));
const named = (id) => review.frameworks.find((one) => one.id === id).name;

// The page as it stands with no script: what search engines, a reader
// without script and the first paint get.
async function written(browser, width = 1440) {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto(route);
  return { context, page };
}
// The page taken over in a browser, with the rest of the review come in
// (Site/later.js, ReviewRest.ljos): the code measures, the code, MIME,
// pictures and words.
// Every entry picked unless `at` says otherwise: the tests below read
// every entry of the data (review-pick.spec.js reads the picks).
const EVERY = `${route}?compare=${review.frameworks.map(({ id }) => id).join(",")}`;
async function live(browser, { at = EVERY, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  // The pictures are the review repository's site's: no test fetches one.
  await page.route("https://hal-c2.github.io/**", (request) => request.fulfill({ status: 204 }));
  await page.goto(at);
  await page.waitForSelector(hydrated);
  await expect(page.locator('[data-object-name="reviewWaiting"]').filter({ visible: true })).toHaveCount(0, { timeout: 30_000 });
  return { context, page };
}

// The entries with a path through a feature, in the data's order, every
// entry picked: a folder's code is keyed by its first entry
// (review-data.mjs), and an entry built from another's folder is named
// under that one's path.
const stepsOf = (feature, id) => feature.paths[id];
const withPath = (feature) => review.frameworks.filter(({ id }) => stepsOf(feature, id) !== undefined).map(({ id }) => id);
const alsoOf = (feature, id) => {
  const dir = review.frameworks.find((one) => one.id === id).dir;
  const names = review.frameworks.filter((one) => one.id !== id && one.dir === dir && feature.paths[one.id] === undefined).map((one) => one.name);
  return names.length === 0 ? [] : [`The same code also builds ${names.join(", ")}.`];
};
// An entry's tab of the Entry tablist, chosen.
async function entryTab(page, id) {
  await page.getByRole("tablist", { name: "Entry", exact: true }).getByRole("tab", { name: named(id), exact: true }).click();
  return page.locator('[data-object-name="reviewPath"]').filter({ visible: true });
}

// The review over the fixture's numbers, as review-data.mjs writes it
// with --results: the page's entries, the fixture's passes and charts.
const fixture = JSON.parse(readFileSync(join(here, "tests/fixtures/review-results.json"), "utf8"));
// The notes a cause is quoted from, as the review's repository has them
// around the quote.
const NOTES = Object.fromEntries(CAUSES.map(({ file, quote }) => [file, `- **The large store's list is empty.** ${quote} Reading takes long.\n`]));
const fixtured = { ...review, passes: passesOf(fixture), metrics: metricsOf(fixture, review.frameworks, NOTES) };
const Review = () => import("../bundle/Site/logic/review.ts");

test("every page's footer leads to the review", async ({ browser }) => {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      for (const at of [base, `${base}start/`, `${base}showcase/`]) {
        await page.goto(at);
        await expect(page.getByRole("contentinfo").getByRole("link", { name: "Framework review", exact: true }), at).toHaveAttribute("href", route);
      }
    } finally {
      await context.close();
    }
  }
});

test("search finds the review by its name", async ({ browser }) => {
  const listed = JSON.parse(readFileSync(join(dist, "search.json"), "utf8"));
  expect(listed.filter((one) => one.route === "/review/")).toEqual([{ route: "/review/", title: TITLE, headings: [] }]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(`${base}start/`);
    await page.waitForSelector(hydrated);
    await page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true }).first().click();
    await page.keyboard.type("biased");
    await expect(page.getByRole("list", { name: "Search results" }).getByText(TITLE, { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

// The words a reader of the old review met that belong to an issue
// tracker, not to a mail app: none is left, in what the page shows or
// what it tells a screen reader.
const TRACKER = /\b(issues?|insights)\b/iu;
// A source the review links to may be an upstream framework's issue
// (the gaps cite them): the link is no word of the app's.
const unlinked = (text) => text.replace(/(?:https?:\/\/)?github\.com\/[^\s"(),]+/gu, "");

test("the intro says the app is a mail reader, and nothing of an issue tracker is left", async ({ browser }) => {
  const { context, page } = await written(browser);
  try {
    await expect(page).toHaveTitle(`${TITLE} — Ljós`);
    await expect(page.getByRole("heading", { level: 1, name: TITLE, exact: true })).toBeVisible();
    const [first] = await textOf(page, '[data-object-name="reviewIntro"]');
    expect(flat(first)).toBe(review.copy.intro);
    expect(flat(first)).toMatch(/mail reader over real \.eml files/u);
    // Every word the page has, said or named, its scripts aside.
    const words = await page.evaluate(() => {
      const app = document.querySelector("#app");
      const said = [...app.querySelectorAll("*")].flatMap((one) => ["aria-label", "alt", "title"].map((name) => one.getAttribute(name) ?? ""));
      return `${document.title}\n${app.textContent}\n${said.join("\n")}`;
    });
    expect(unlinked(words).match(TRACKER), "an issue tracker's word").toBeNull();
    // And none in the data the page is built from.
    expect(unlinked(JSON.stringify(review)).match(TRACKER), "an issue tracker's word in review.json").toBeNull();
  } finally {
    await context.close();
  }
});

test("the intro is set at the body's size", async ({ browser }) => {
  const { context, page } = await written(browser);
  try {
    const sizes = await page.evaluate(() => {
      const size = (selector) => [...document.querySelectorAll(selector)].filter((one) => one.getBoundingClientRect().width > 0).map((one) => getComputedStyle(one.querySelector(".qq-text") ?? one).fontSize);
      return { intro: size('[data-object-name="reviewIntro"]'), body: size('[data-object-name="reviewPickerLine"]') };
    });
    expect(sizes.intro.length).toBe(3);
    expect(new Set([...sizes.intro, ...sizes.body]).size, JSON.stringify(sizes)).toBe(1);
  } finally {
    await context.close();
  }
});

test("each entry says how its code is compiled, and Qt Quick is measured both ways", () => {
  for (const one of review.frameworks) {
    expect(one.compile, `${one.id} says how it is compiled`).not.toBe("");
    expect(review.copy.compile_labels[one.compiled], `${one.id}'s label`).toBeDefined();
  }
  // Both Qt Quick entries are native, so they share every native group,
  // one compiled ahead of time and one at run time.
  const both = review.frameworks.filter((one) => /^qtquick/u.test(one.id));
  expect(both.map(({ id }) => id).sort()).toEqual(["qtquick", "qtquick-jit"]);
  expect(new Set(both.map(({ kind }) => kind))).toEqual(new Set(["native"]));
  expect(both.map(({ compiled }) => compiled).sort()).toEqual(["ahead_of_time", "at_run_time"]);
});

// COPY-3-METRICS.json, through review-data.mjs --metrics-copy: every
// metric's, code measure's and pass's words, the machine and the source.
test("the charts' and passes' words are the metrics copy's, and a word it leaves out is refused", () => {
  test.skip(!charted, NO_RESULTS);
  for (const metric of review.metrics) {
    expect(metric.label, metric.id).not.toBe("");
    expect(metric.what ?? "", metric.id).not.toBe("");
  }
  for (const pass of review.passes) expect(pass.what ?? "", pass.id).not.toBe("");
  expect(review.copy.machine ?? "").not.toBe("");
  expect(review.copy.source ?? "").not.toBe("");
  // The machine line names what the results recorded.
  for (const pass of review.passes) for (const fact of pass.machine.match(/\d+ threads|\d+ GiB|Linux \S+/gu) ?? []) expect(review.copy.machine, pass.id).toContain(fact);
  const given = {
    metrics: { open: { title: "Open", what: "From start to the list." } },
    measures: { files: { title: "Files", what: "Hand-written files." } },
    passes: { gpu: { label: "GPU", what: "The GPU draws." } },
    machine: "A machine.",
    source: "The repository.",
  };
  const parts = (metric) => ({ metrics: [{ id: metric, label: "x", unit: "ms", groups: [] }], measures: [{ id: "files", label: "x", unit: "files", about: "", values: {}, shared: {} }], passes: [{ id: "gpu", label: "x" }] });
  const worded = metricWordsOf(given, parts("open"));
  expect(worded.metrics[0]).toMatchObject({ label: "Open", what: "From start to the list." });
  expect(worded.measures[0]).toMatchObject({ label: "Files", about: "Hand-written files." });
  expect(worded.passes[0]).toMatchObject({ label: "GPU", what: "The GPU draws." });
  expect(worded).toMatchObject({ machine: "A machine.", source: "The repository." });
  expect(() => metricWordsOf(given, parts("scroll"))).toThrow(/metrics\.scroll\.title/u);
  expect(() => metricWordsOf({ ...given, machine: " " }, parts("open"))).toThrow(/machine/u);
});

test("code measures stand where lines of code would, each saying what it counts", async ({ browser }) => {
  expect(review.measures.map(({ id }) => id)).toEqual(["tokens", "chars", "gzip", "files"]);
  const ids = new Set(review.frameworks.map(({ id }) => id));
  for (const measure of review.measures) {
    expect(measure.about, measure.id).not.toBe("");
    for (const id of Object.keys(measure.values)) expect(ids.has(id), `${measure.id}: ${id}`).toBe(true);
    // A folder's measures stand once, under its first entry.
    const dirs = Object.keys(measure.values).map((id) => review.frameworks.find((one) => one.id === id).dir);
    expect(new Set(dirs).size, measure.id).toBe(dirs.length);
  }
  const { context, page } = await live(browser);
  try {
    const [loc] = await textOf(page, '[data-object-name="reviewLoc"]');
    expect(flat(loc)).toBe(review.copy.sections.code_measures);
    for (const measure of review.measures) {
      const chart = page.getByRole("region", { name: measure.label, exact: true });
      const bars = chart.getByRole("list", { name: `${measure.label}, ${measure.unit}`, exact: true }).getByRole("listitem");
      await expect(bars, measure.id).toHaveCount(Object.keys(measure.values).length);
      expect(flat((await chart.textContent()) ?? ""), measure.id).toContain(flat(measure.about));
    }
  } finally {
    await context.close();
  }
});

// The commit a folder's code is read from: the page's own, or the one
// its numbers were measured on (review-data's --code-at, and
// --code-at-dir for a folder measured again since).
const codeOf = (dir) => review.repo.codes?.[dir] ?? review.repo.code;
const dirOf = (id) => review.frameworks.find((one) => one.id === id).dir;
// The address of a step's lines in the review's repository, at the
// commit its entry's folder's code is read from.
const pinned = (id, step) => `https://github.com/hal-c2/ui-framework-review/blob/${codeOf(dirOf(id))}/${step.file}#L${step.lines.replace("-", "-L")}`;

test("every step of every path links its file and lines at the commit its code is read from", () => {
  expect(review.repo.sha).toMatch(/^[0-9a-f]{40}$/u);
  expect(review.repo.code).toMatch(/^[0-9a-f]{40}$/u);
  for (const [dir, sha] of Object.entries(review.repo.codes ?? {})) {
    expect(review.frameworks.some((one) => one.dir === dir), dir).toBe(true);
    expect(sha, dir).toMatch(/^[0-9a-f]{40}$/u);
    expect(sha, `${dir} is read where the rest is`).not.toBe(review.repo.code);
  }
  // The rest of the page, its tables among it, is the page's own commit.
  expect(review.repo.href).toBe(`https://github.com/hal-c2/ui-framework-review/tree/${review.repo.sha}`);
  expect(review.features.map(({ id }) => id)).toEqual(["list", "search", "html", "attachments", "validation"]);
  for (const feature of review.features) {
    expect(Object.keys(feature.paths).length, feature.id).toBeGreaterThan(0);
    for (const [id, steps] of Object.entries(feature.paths)) {
      expect(steps.length, `${feature.id} ${id}`).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step.step, `${feature.id} ${id}`).not.toBe("");
        expect(step.lines, `${feature.id} ${id} ${step.step}`).toMatch(/^\d+-\d+$/u);
        expect(step.href, `${feature.id} ${id} ${step.step}`).toBe(pinned(id, step));
        // The step's code is its lines, whole: blank lines at its end
        // aside, which the build trims.
        const [a, b] = step.lines.split("-").map(Number);
        const count = step.code.split("\n").length;
        expect(count, `${feature.id} ${id} ${step.step}`).toBeLessThanOrEqual(b - a + 1);
        expect(count, `${feature.id} ${id} ${step.step}`).toBeGreaterThan((b - a + 1) / 2);
      }
    }
    // An entry has a path through a feature or is said to have none.
    for (const id of feature.without) expect(feature.paths[id], `${feature.id} ${id}`).toBeUndefined();
  }
});

test("with no script, the page says where the rest of the review is", async ({ browser }) => {
  const { context, page } = await written(browser);
  try {
    await expect(page.getByRole("region", { name: "The entries", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Where to find each one", exact: true })).toHaveCount(0);
    if (charted) await expect(page.getByRole("region", { name: "The numbers", exact: true })).toBeVisible();
    // Only what a reader sees: the build writes a page's wide and narrow
    // layouts both, and shows the one the window's width asks for.
    const waiting = await page.locator('[data-object-name="reviewWaiting"]').evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().width > 0).map((one) => one.textContent));
    expect(waiting.length, "the line saying what comes later").toBe(1);
    expect(flat(waiting[0])).toBe("How much code each is, each entry's code, its MIME library, its pictures and a few words on each framework come once the page has loaded.");
    await expect(page.getByRole("link", { name: "Run it yourself", exact: true }).first()).toHaveAttribute("href", review.repo.href);
    expect(review.repo.href).toContain("hal-c2/ui-framework-review");
  } finally {
    await context.close();
  }
});

// An excerpt is read in its file's language: Ljós's .lts logic is
// TypeScript, never plain text.
test("every step of every path is coloured as the language its file is written in", async ({ browser }) => {
  for (const feature of review.features) {
    for (const [id, steps] of Object.entries(feature.paths)) for (const step of steps) expect(step.lang, `${feature.id} ${id} ${step.file}`).not.toBe("text");
  }
  const [feature, id, step] = review.features.flatMap((feature) => Object.entries(feature.paths).flatMap(([id, steps]) => steps.filter(({ file }) => file.endsWith(".lts")).map((step) => [feature, id, step])))[0] ?? [];
  if (step === undefined) return;
  expect(step.lang).toBe("ts");
  const { context, page } = await live(browser);
  try {
    await page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: feature.label, exact: true }).click();
    const path = await entryTab(page, id);
    const at = feature.paths[id].indexOf(step);
    const card = path.locator('[data-object-name="codeCard"]').nth(at);
    await expect(card).toContainText("TypeScript");
    await expect(card.locator(".tok-keyword").first()).toBeAttached();
  } finally {
    await context.close();
  }
});

test("once the page has loaded, the first feature's every path stands, step by step, linked", async ({ browser }) => {
  const { context, page } = await live(browser);
  try {
    const [first] = review.features;
    await expect(page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: first.label, exact: true })).toHaveAttribute("aria-selected", "true");
    const tabs = page.getByRole("tablist", { name: "Entry", exact: true }).getByRole("tab");
    expect(await tabs.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label") ?? one.textContent.trim()))).toEqual(withPath(first).map(named));
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    for (const id of withPath(first)) {
      const path = await entryTab(page, id);
      await expect(path, id).toHaveCount(1);
      // Read in one go: a step at a time is a thousand round trips.
      const shown = await path.evaluate((one) => ({
        name: one.querySelector('h3')?.textContent ?? "",
        also: [...one.querySelectorAll('[data-object-name="reviewAlso"]')].filter((also) => also.getBoundingClientRect().width > 0).map((also) => also.textContent),
        links: [...one.querySelectorAll('[data-object-name="reviewWhere"] a')].map((link) => [link.textContent.trim(), link.getAttribute("href")]),
      }));
      const steps = stepsOf(first, id);
      expect(flat(shown.name), id).toBe(named(id));
      expect(shown.links, id).toEqual(steps.map((step) => [`${step.file}:${step.lines.replace("-", "–")}`, step.href]));
      expect(shown.also.map(flat), id).toEqual(alsoOf(first, id));
    }
    await expect(page.locator(".tok-keyword").first()).toBeAttached();
    await expect(page.locator(".tok-invalid")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// A reader chooses a feature: each entry's whole path through it,
// coloured, every line whole.
for (const width of [390, 1440]) {
  test(`at ${width} wide, choosing each feature shows every entry's path through it, no line cut off`, async ({ browser }) => {
    // One tab and one read per entry's path: the time this takes grows
    // with the review's entries, so its budget does too.
    test.setTimeout(30_000 + 1_500 * review.features.reduce((all, feature) => all + withPath(feature).length, 0));
    const { context, page } = await live(browser, { viewport: { width, height: 900 } });
    try {
      const tabs = page.getByRole("tablist", { name: "Feature", exact: true });
      for (const feature of review.features) {
        await tabs.getByRole("tab", { name: feature.label, exact: true }).click();
        for (const id of withPath(feature)) {
          const path = await entryTab(page, id);
          const links = await path.locator('[data-object-name="reviewWhere"] a').evaluateAll((all) => all.map((one) => one.getAttribute("href")));
          expect(links, `${feature.id} ${id}`).toEqual(stepsOf(feature, id).map(({ href }) => href));
          await expect(path.locator(".tok-invalid"), `${feature.id} ${id}`).toHaveCount(0);
          const sideways = await page.evaluate(() =>
            [...document.querySelectorAll('[data-object-name="reviewPath"] qq-flick')]
              .filter((flick) => flick.getBoundingClientRect().width > 0 && flick.scrollWidth > flick.clientWidth + 1)
              .map((flick) => `${flick.scrollWidth} in ${flick.clientWidth}`),
          );
          expect(sideways, `${feature.id} ${id}: a code line cut off`).toEqual([]);
        }
        const without = await textOf(page, '[data-object-name="reviewWithout"]');
        // One without a path of its own whose folder has one is named
        // under that path (alsoOf), not here.
        const none = review.frameworks.filter(({ dir }) => !review.frameworks.some((other) => other.dir === dir && stepsOf(feature, other.id) !== undefined)).map(({ id }) => id);
        expect(without.map(flat), feature.id).toEqual(none.map((id) => `${named(id)} has no ${feature.id} path in excerpts.json.`));
      }
    } finally {
      await context.close();
    }
  });
}

// The page carries a step as its colouring alone where the code reads
// back out of it (scripts/build.mjs): Copy still gives the code as
// written.
test("each step's Copy copies its lines as written", async ({ browser }) => {
  const { context, page } = await live(browser);
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    for (const feature of review.features.slice(0, 2)) {
      await page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: feature.label, exact: true }).click();
      const [id] = withPath(feature);
      const steps = stepsOf(feature, id);
      const cards = (await entryTab(page, id)).getByRole("group", { name: /^Code: / });
      await expect(cards, feature.id).toHaveCount(steps.length);
      for (const [at, step] of steps.entries()) {
        await cards.nth(at).getByRole("button", { name: /^(Copy|Copied)\b/u }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), `${feature.id} ${step.file}:${step.lines}`).toBe(step.code.replace(/\n$/u, ""));
      }
    }
  } finally {
    await context.close();
  }
});

// SPEC §3: the ranked search, said the same way wherever the page
// speaks of it.
test("the page says search is the spec's ranked search", async ({ browser }) => {
  const search = review.features.find(({ id }) => id === "search");
  for (const said of ["every word must match, the last one as a prefix", "a match in the subject ranks over one in the sender, which ranks over one in the body", "The matched words are highlighted, an empty result says so, and Escape clears the field"]) expect(search.about, said).toContain(said);
  const { context, page } = await live(browser);
  try {
    await page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: search.label, exact: true }).click();
    const [about] = await textOf(page, '[data-object-name="reviewFeatureAbout"]');
    expect(flat(about)).toBe(search.about);
  } finally {
    await context.close();
  }
});

test("each entry's MIME library, and what it handled and did not, stand in a table", async ({ browser }) => {
  const { context, page } = await live(browser);
  try {
    const table = page.getByRole("table", { name: "Each entry's MIME handling", exact: true });
    await expect(table.getByRole("columnheader", { name: "Library and version", exact: true })).toBeAttached();
    await expect(table.getByRole("columnheader", { name: "What it handled and what it did not", exact: true })).toBeAttached();
    for (const one of review.frameworks) {
      expect(one.mime.library, one.id).not.toBe("");
      const row = table.getByRole("row", { name: one.name, exact: true });
      await expect(row.getByRole("cell", { name: one.mime.library, exact: true }), one.id).toBeAttached();
      await expect(row.getByRole("cell", { name: one.mime.note, exact: true }), one.id).toBeAttached();
    }
    // Ljós's entries with their logic in TypeScript parse MIME in their
    // own code; one with its logic in Rust may take a crate, as the
    // review's other Rust entries do.
    const typed = review.frameworks.filter(({ framework, language }) => framework === "Ljós" && language.includes("TypeScript"));
    expect(typed.length).toBeGreaterThan(0);
    for (const one of typed) expect(one.mime.library, one.id).toMatch(/^none: hand-written\b/u);
  } finally {
    await context.close();
  }
});

test("the same messages stand side by side, a message and a theme to choose", async ({ browser }) => {
  expect(review.renders.shots).toEqual(["newsletter", "newsletter-images", "hostile", "survey"]);
  expect(review.renders.themes).toEqual(["light", "dark"]);
  const { context, page } = await live(browser);
  try {
    const message = page.getByRole("group", { name: "Message", exact: true });
    const radios = await message.getByRole("radio").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
    expect(radios).toEqual(["The newsletter", "The newsletter, images loaded", "The hostile message", "The survey's attachments"]);
    const theme = page.getByRole("group", { name: "Theme", exact: true });
    await expect(theme.getByRole("radio", { name: "Light", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(theme.getByRole("radio", { name: "Dark", exact: true })).toBeAttached();
    const cards = page.locator('[data-object-name="reviewShotCard"]');
    // An entry with no pictures has no tile (review-pick.spec.js).
    const pictured = review.frameworks.filter((one) => (one.shots ?? []).length > 0 || one.shotsFrom !== undefined);
    await expect(cards).toHaveCount(pictured.length);
    for (const shot of review.renders.shots) {
      for (const scheme of review.renders.themes) {
        await message.getByRole("radio", { name: radios[review.renders.shots.indexOf(shot)], exact: true }).click();
        await theme.getByRole("radio", { name: scheme === "dark" ? "Dark" : "Light", exact: true }).click();
        await expect(message.getByRole("radio", { name: radios[review.renders.shots.indexOf(shot)], exact: true })).toHaveAttribute("aria-checked", "true");
        await expect(theme.getByRole("radio", { name: scheme === "dark" ? "Dark" : "Light", exact: true })).toHaveAttribute("aria-checked", "true");
        const name = `${shot}-${scheme}`;
        // Every card read in one go: a card at a time is a thousand round trips.
        const got = await cards.evaluateAll((all) =>
          all.map((card) => {
            const img = card.querySelector("img");
            return {
              label: card.getAttribute("aria-label"),
              way: card.querySelector('[data-object-name="reviewHtmlWay"]')?.textContent,
              img: img && { src: img.getAttribute("src"), loading: img.getAttribute("loading"), width: Number(img.getAttribute("width")), height: Number(img.getAttribute("height")) },
              links: [...card.querySelectorAll("a")].map((one) => one.getAttribute("href")),
            };
          }),
        );
        expect(got.map(({ label }) => label), name).toEqual(pictured.map(({ name: entry }) => entry));
        for (const [at, one] of pictured.entries()) {
          const card = got[at];
          expect(flat(card.way), one.id).toBe(flat(one.html.way));
          const from = review.frameworks.find(({ id }) => id === (one.shotsFrom ?? one.id));
          if ((from.shots ?? []).includes(name)) {
            const url = `https://hal-c2.github.io/ui-framework-review/screenshots/${from.id}/${name}.png`;
            expect(card.img, `${one.id} ${name}`).toMatchObject({ src: url, loading: "lazy" });
            expect(card.links, `${one.id} ${name}`).toContain(url);
            expect(Math.abs(card.img.height - (card.img.width * 800) / 1280), `${one.id} ${name} at 1280 by 800`).toBeLessThanOrEqual(1);
          } else {
            expect(card.img, `${one.id} ${name}`).toBeNull();
          }
        }
      }
    }
  } finally {
    await context.close();
  }
});

// The pictures are fetched from the review's site as a reader comes to
// them: no page carries one in its first load, the review included.
test("no page's first load carries a picture of the review's", () => {
  expect(readFileSync(join(dist, "index.html"), "utf8")).not.toContain("ui-framework-review/screenshots/");
  // The review's own are each fetched lazily, the page standing without them.
  const imgs = readFileSync(join(dist, "review/index.html"), "utf8").match(/<img [^>]*ui-framework-review\/screenshots\/[^>]*>/gu) ?? [];
  for (const img of imgs) expect(img).toContain('loading="lazy"');
  const assets = readdirSync(join(dist, "assets")).filter((file) => file.endsWith(".png") && /newsletter|hostile|survey/u.test(file));
  expect(assets, "a picture copied into the site").toEqual([]);
});

// What a framework is like, in words that give no number: the charts do.
const NUMBERED = /\d\s*(?:ms|MB|MiB|kB|%)/u;
const QT_COMPATIBLE = /qt[- ]compatib/iu;

test("each framework has its few words, with no number and Ljós never called Qt-compatible", async ({ browser }) => {
  for (const family of review.families) expect(family.entries.length, family.id).toBeGreaterThan(0);
  for (const { id, words } of review.families.filter((family) => family.words !== undefined)) {
    for (const part of ["blurb", "model", "ecosystem", "building", "fits"]) {
      expect(words[part].match(NUMBERED), `${id} ${part}`).toBeNull();
      expect(words[part].match(QT_COMPATIBLE), `${id} ${part}`).toBeNull();
    }
  }
  const { context, page } = await live(browser);
  try {
    expect((await page.locator("#app").textContent()).match(QT_COMPATIBLE)).toBeNull();
    // Every framework's words at once, each in its section at the page's
    // foot, none in the cards at the top.
    const worded = await page.locator('[data-object-name="reviewFramework"]').evaluateAll((all) => all.filter((section) => section.querySelector('[data-object-name="reviewProse"]')?.getBoundingClientRect().width > 0).map((section) => section.getAttribute("aria-label")));
    await expect(page.locator('[data-object-name="reviewCard"] [data-object-name="reviewProse"]')).toHaveCount(0);
    expect(worded).toEqual(review.families.map(({ name }) => name));
  } finally {
    await context.close();
  }
});

// The page and its tables are read at repo.sha; an entry's folder and its
// excerpts at the commit that entry's numbers were measured on.
test("every link into the review's repository is pinned: an entry's folder at its code's commit, the rest at the page's", async ({ browser }) => {
  for (const one of review.frameworks) expect(one.folder, one.id).toBe(`https://github.com/hal-c2/ui-framework-review/tree/${codeOf(one.dir)}/${one.dir}`);
  const { context, page } = await written(browser);
  try {
    const all = await page.locator("#app a[href*='ui-framework-review']").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(all.length).toBeGreaterThan(0);
    const folders = new Set(review.frameworks.map(({ folder }) => folder));
    // An excerpt is at its entry's commit, wherever its file lives:
    // ljos-rust's steps into cxx-qt/mailstore are read where ljos-rust is.
    const commitsOf = new Map();
    for (const feature of review.features) for (const [id, steps] of Object.entries(feature.paths)) for (const step of steps) commitsOf.set(step.href, [...(commitsOf.get(step.href) ?? []), codeOf(dirOf(id))]);
    for (const href of all) {
      if (!href.startsWith("https://github.com/")) continue;
      const code = href.match(/\/(?:tree|blob)\/([0-9a-f]{40})\//u);
      if (folders.has(href)) expect(code?.[1], href).toBe(codeOf(href.split("/").at(-1)));
      else if (href.includes("/blob/")) expect(commitsOf.get(href) ?? [], href).toContain(code?.[1]);
      else expect(href).toContain(review.repo.sha);
    }
  } finally {
    await context.close();
  }
});

// The charts, over the fixture's numbers: what the page draws from them.
test("the fixture's charts: every metric, a native group and a web group, an entry in one or named", async () => {
  const R = await Review();
  expect(fixtured.metrics.map(({ id }) => id)).toEqual(["open", "scroll", "html", "attachment", "search", "idle", "memory"]);
  expect(JSON.stringify(fixtured).match(/separate run/u)).toBeNull();
  for (const metric of fixtured.metrics) for (const group of metric.groups) expect(Object.keys(group).sort(), metric.id).toEqual(expect.arrayContaining(["command", "kind", "values"]));
  for (const metric of fixtured.metrics) for (const group of metric.groups) expect(Object.keys(group).filter((key) => !["absent", "causes", "command", "during", "failed", "kind", "unrecorded", "values"].includes(key)), metric.id).toEqual([]);
  for (const metric of fixtured.metrics) {
    expect(metric.groups.map(({ kind }) => kind), metric.id).toEqual(["native", "web"]);
    for (const group of metric.groups) {
      expect(group.command, `${metric.id} ${group.kind}`).not.toBe("");
      for (const pass of fixtured.passes) {
        const bars = R.barsIn(fixtured, group, pass.id);
        const medians = bars.map(({ value }) => value.median);
        expect(medians, `${metric.id} ${group.kind} ${pass.id} least first`).toEqual([...medians].sort((a, b) => a - b));
        // Each entry of the group's kind has a bar, a failure with its
        // reason, a step not timed with its reason, or is said not to be
        // measured in the pass.
        const failed = R.failedIn(fixtured, group, pass.id).map((line) => line.split(":")[0]);
        const untimed = R.unrecordedIn(fixtured, group, pass.id).map((line) => line.split(":")[0]);
        const absent = R.absentIn(fixtured, group, pass.id);
        for (const one of review.frameworks.filter(({ kind }) => kind === group.kind)) {
          const where = [bars.some(({ id }) => id === one.id), failed.includes(one.name), untimed.includes(one.name), absent.includes(one.name)].filter(Boolean);
          expect(where, `${metric.id} ${pass.id} ${one.id}`).toHaveLength(1);
        }
      }
    }
  }
  // Both Qt Quick entries stand in the same groups.
  for (const metric of fixtured.metrics) {
    const native = metric.groups.find(({ kind }) => kind === "native");
    for (const pass of fixtured.passes) {
      const held = (id) => native.values[pass.id]?.[id] !== undefined || native.failed?.[pass.id]?.[id] !== undefined || (native.absent?.[pass.id] ?? []).includes(id);
      expect([held("qtquick"), held("qtquick-jit")], `${metric.id} ${pass.id}`).toEqual([true, true]);
    }
  }
});

test("the fixture's failed runs are named with their reasons, never drawn as nothing", async () => {
  const R = await Review();
  const lost = [];
  for (const metric of fixtured.metrics) for (const group of metric.groups) for (const pass of fixtured.passes) for (const line of [...R.failedIn(fixtured, group, pass.id), ...R.partlyFailedIn(fixtured, group, pass.id)]) lost.push(`${metric.id} ${pass.id} ${line}`);
  expect(lost.length, "the fixture has a failed run").toBeGreaterThan(0);
  expect(lost).toContain("open sw-4 Flutter: session round 0: timeout no window in 30 s");
  // An entry with no number at all is named as failed, not drawn.
  const none = structuredClone(fixtured);
  const open = none.metrics[0].groups.find(({ kind }) => kind === "native");
  delete open.values["sw-4"].flutter;
  expect(R.failedIn(none, open, "sw-4")).toEqual(["Flutter: session round 0: timeout no window in 30 s"]);
  expect(R.barsIn(none, open, "sw-4").map(({ id }) => id)).not.toContain("flutter");
  for (const line of lost) expect(line).toMatch(/^\S+ \S+ [^:]+: \S/u);
  // No bar of zero stands in for a failure: only idle CPU measures a
  // zero, an app that sat still.
  for (const metric of fixtured.metrics) for (const group of metric.groups) for (const values of Object.values(group.values)) for (const [id, value] of Object.entries(values)) expect(value.median, `${metric.id} ${id}`).toBeGreaterThan(metric.id === "idle" ? -1 : 0);
});

// A group with no number in it at all, every run of every entry failed:
// it stays, each entry named with its reason, rather than leaving the
// chart with its reasons.
test("a group whose every run failed is kept, each entry named with its reason", async () => {
  const R = await Review();
  const raw = structuredClone(fixture);
  for (const records of Object.values(raw.web)) for (const [browser, record] of Object.entries(records)) if (record != null) records[browser] = { ...record, cannot: "the page never loaded" };
  const failing = { ...review, passes: passesOf(raw), metrics: metricsOf(raw, review.frameworks, NOTES) };
  const web = review.frameworks.filter(({ kind }) => kind === "web");
  expect(failing.metrics.map(({ id }) => id)).toEqual(fixtured.metrics.map(({ id }) => id));
  for (const metric of failing.metrics) {
    const group = metric.groups.find(({ kind }) => kind === "web");
    expect(group, `${metric.id}: the web group`).toBeDefined();
    for (const pass of failing.passes) {
      const held = web.length - (group.absent?.[pass.id]?.length ?? 0);
      expect(R.barsIn(failing, group, pass.id), `${metric.id} ${pass.id}`).toEqual([]);
      const failed = R.failedIn(failing, group, pass.id);
      expect(failed.length, `${metric.id} ${pass.id}`).toBe(held);
      for (const line of failed) expect(line, `${metric.id} ${pass.id}`).toMatch(/^[^:]+: the page never loaded$/u);
    }
  }
  expect(unnumbered(failing)).toEqual([]);
});

test("each pass says how it ran: what drew, the runs and the load, the machine left to the one line under the charts", async () => {
  const R = await Review();
  expect(fixtured.passes.map(({ id }) => id)).toEqual(["gpu", "sw-default", "sw-4", "sw-own"]);
  for (const pass of fixtured.passes) {
    for (const kind of ["native", "web"]) {
      const said = R.conditions(fixtured, pass.id, kind);
      expect(said, `${pass.id} ${kind}`).toMatch(new RegExp(`^${pass.label}: `, "u"));
      if (pass.machine !== "") expect(said, `${pass.id} ${kind}`).not.toContain(pass.machine);
      expect(said, `${pass.id} ${kind}`).toMatch(/runs an entry/u);
      if (pass.load !== undefined && kind === "native") expect(said, `${pass.id} ${kind}`).toMatch(/load average/u);
    }
  }
});

// aggregate3's not_recorded: a step no run, or only some runs, could
// time, with its reason in the results' own words.
test("a step a pass could not time is named with the results' reason, not drawn as nothing", async () => {
  const R = await Review();
  const why = fixture.native["sw-default"].runtimes["dioxus-native"].session.steps["2000 rows down"].not_recorded.why;
  const scroll = fixtured.metrics.find(({ id }) => id === "scroll").groups.find(({ kind }) => kind === "native");
  expect(R.barsIn(fixtured, scroll, "sw-default").map(({ id }) => id)).not.toContain("dioxus-native");
  expect(R.unrecordedIn(fixtured, scroll, "sw-default")).toEqual([`${named("dioxus-native")}: ${why}`]);
  expect(R.unrecordedIn(fixtured, scroll, "gpu")).toEqual([]);
  expect(R.standsIn(fixtured, scroll, "sw-default")).toBe(true);
  // One run of five not timed: the bar stands for the other four.
  const html = fixtured.metrics.find(({ id }) => id === "html").groups.find(({ kind }) => kind === "native");
  expect(R.barsIn(fixtured, html, "sw-default").map(({ id }) => id)).toContain("qtquick");
  expect(R.partlyUnrecordedIn(fixtured, html, "sw-default")).toEqual([`${named("qtquick")}, 1/5 runs: ${why}`]);
  expect(R.unrecordedIn(fixtured, html, "sw-default")).toEqual([`${named("dioxus-native")}: ${why}`]);
  // A chart that times no step has nothing not timed.
  const memory = fixtured.metrics.find(({ id }) => id === "memory").groups.find(({ kind }) => kind === "native");
  expect(memory.unrecorded).toBeUndefined();
});

// A number from fewer than all its entry's runs is never a bare median:
// its own label and its accessible text say "n of N runs" and the
// results' code for each run that gave none, the same rule for every
// entry and every pass.
test("a bar from fewer than all its runs says on its own label how many of them gave it, and why the rest did not", async () => {
  const R = await Review();
  // The fixture's Qt Quick: one run of five gave the heavy HTML no frame.
  const html = (whole) => whole.metrics.find(({ id }) => id === "html").groups.find(({ kind }) => kind === "native");
  const qt = R.barsIn(fixtured, html(fixtured), "sw-default").find(({ id }) => id === "qtquick");
  expect(R.runsOf(qt.value)).toBe("4 of 5 runs; 1 no_frame");
  expect(R.barName(qt, "ms")).toBe(`${named("qtquick")}: ${qt.value.median} ms, 4 of 5 runs; 1 no_frame`);
  expect(R.itemOf(qt, "ms")).toBe(`${named("qtquick")}: ${qt.value.median} ms, 4 of 5 runs; 1 no_frame`);
  // Drawn, the note is a row of its own under the bar: no length, no
  // range, its label where the bars start, so a narrow chart never cuts it.
  const drawn = R.drawnOf(R.barsIn(fixtured, html(fixtured), "sw-default"), "ms");
  const at = drawn.names.indexOf(named("qtquick"));
  expect(drawn.labels[at]).toBe(`${qt.value.median} ms`);
  expect([drawn.names[at + 1], drawn.values[at + 1], drawn.lows[at + 1], drawn.highs[at + 1], drawn.labels[at + 1]]).toEqual(["\u200b", 0, Number.NaN, Number.NaN, "4 of 5 runs; 1 no_frame"]);
  // The review's own: whichever of its bars came from fewer than all its
  // runs, whatever entry it is, says it on its name the same way. A round
  // may have none.
  if (charted) {
    const partial = review.metrics.flatMap((metric) => metric.groups.flatMap((group) => review.passes.flatMap((pass) => R.barsIn(review, group, pass.id).map((bar) => ({ metric, bar }))))).filter(({ bar }) => bar.value.runs < bar.value.of);
    for (const { metric, bar } of partial) {
      expect(R.runsOf(bar.value)).toMatch(new RegExp(`^${bar.value.runs} of ${bar.value.of} runs\\b`, "u"));
      expect(R.barName(bar, metric.unit)).toBe(R.barName({ ...bar, value: { ...bar.value, runs: bar.value.of } }, metric.unit) + `, ${R.runsOf(bar.value)}`);
    }
  }
  // Every bar of every chart and pass, the fixture's and the review's:
  // one from fewer than all its runs says so, one from all of them does not.
  for (const whole of charted ? [fixtured, review] : [fixtured]) {
    for (const metric of whole.metrics) {
      for (const group of metric.groups) {
        for (const pass of whole.passes) {
          for (const bar of R.barsIn(whole, group, pass.id)) {
            const where = `${metric.id} ${group.kind} ${pass.id} ${bar.id}`;
            expect(bar.value.runs, where).toBeLessThanOrEqual(bar.value.of);
            const partial = bar.value.runs < bar.value.of;
            expect(R.barName(bar, metric.unit).includes(`${bar.value.runs} of ${bar.value.of} runs`), where).toBe(partial);
            expect(R.drawnOf([bar], metric.unit).labels.length, where).toBe(partial ? 2 : 1);
          }
        }
      }
    }
  }
});

// aggregate3's idle_cpu_note and before_list_shown: the number stands,
// named with the results' words for when it was measured.
test("a number measured during the store's load is named with the results' words for it", async () => {
  const R = await Review();
  const note = fixture.native["sw-default"].runtimes.ljos.session.idle_cpu_note;
  expect(note).toBe("during the store's load");
  const group = (id) => fixtured.metrics.find((one) => one.id === id).groups.find(({ kind }) => kind === "native");
  expect(R.duringIn(fixtured, group("idle"), "sw-default")).toEqual([`${named("ljos")}: ${note}`]);
  expect(R.duringIn(fixtured, group("scroll"), "sw-default")).toEqual([`${named("ljos")}: ${note}`]);
  expect(R.duringIn(fixtured, group("attachment"), "sw-default")).toEqual([]);
  expect(R.duringIn(fixtured, group("idle"), "sw-4")).toEqual([]);
  // A step marked before the list was shown in a session with no words
  // for it stops the build.
  const raw = structuredClone(fixture);
  delete raw.native["sw-default"].runtimes.ljos.session.idle_cpu_note;
  expect(() => metricsOf(raw, review.frameworks, NOTES)).toThrow(/before the list was shown/u);
});

test("the cause of Ljós's cold open is one line quoted from the notes, and a quote they no longer hold stops the build", async () => {
  const R = await Review();
  expect(CAUSES).toHaveLength(1);
  const [cause] = CAUSES;
  const open = fixtured.metrics.find(({ id }) => id === "open").groups.find(({ kind }) => kind === "native");
  expect(R.causesIn(fixtured, open, "sw-default")).toEqual([`${cause.quote} (${cause.file})`]);
  expect(cause.quote).not.toMatch(/\n/u);
  // The notes now put the wait on the entry, not on Ljós (round 3's
  // cause was fixed in Ljós before the re-measure).
  expect(cause.quote).toMatch(/entry's choice/u);
  expect(cause.quote.match(QT_COMPATIBLE)).toBeNull();
  // Where the pass has no bar of Ljós's, no cause stands.
  const none = structuredClone(fixtured);
  delete none.metrics.find(({ id }) => id === "open").groups.find(({ kind }) => kind === "native").values["sw-default"].ljos;
  expect(R.causesIn(none, none.metrics.find(({ id }) => id === "open").groups[0], "sw-default")).toEqual([]);
  // Only the open chart quotes it, and only its native group.
  for (const metric of fixtured.metrics) for (const group of metric.groups) if (metric.id !== "open" || group.kind !== "native") expect(group.causes, `${metric.id} ${group.kind}`).toBeUndefined();
  expect(() => metricsOf(fixture, review.frameworks, { [cause.file]: "notes that say something else" })).toThrow(/no longer says/u);
});

// COPY-3-LOAD.json's cause stands under the cold open in each pass
// where Ljós's bar is the longest of the native ones the chart draws,
// and in no other chart or pass.
test("Ljós's load line stands under the cold open wherever Ljós's bar is the longest native one", async () => {
  const R = await Review();
  const open = fixtured.metrics.find(({ id }) => id === "open");
  // The fixture's Ljós is not the slowest in any pass.
  for (const pass of fixtured.passes) expect(R.ljosLoadIn(fixtured, open, pass.id), pass.id).toBe(false);
  const slow = structuredClone(fixtured);
  const native = slow.metrics.find(({ id }) => id === "open").groups.find(({ kind }) => kind === "native");
  for (const pass of ["gpu", "sw-4"]) native.values[pass].ljos = { ...native.values[pass].ljos, median: 30_000, max: 31_000 };
  const shown = slow.passes.filter((pass) => R.ljosLoadIn(slow, slow.metrics.find(({ id }) => id === "open"), pass.id)).map(({ id }) => id);
  expect(shown).toEqual(["gpu", "sw-4"]);
  for (const metric of slow.metrics) if (metric.id !== "open") for (const pass of slow.passes) expect(R.ljosLoadIn(slow, metric, pass.id), `${metric.id} ${pass.id}`).toBe(false);
  // Without a bar of Ljós's there is no line.
  delete native.values.gpu.ljos;
  expect(R.ljosLoadIn(slow, slow.metrics.find(({ id }) => id === "open"), "gpu")).toBe(false);
});

// The line comes from its own file, word for word, and nothing builds
// without it.
test("review-data takes Ljós's load line from --load-copy, and stops without it", () => {
  const empty = join(here, "test-results", "review-data-empty.json");
  mkdirSync(dirname(empty), { recursive: true });
  writeFileSync(empty, "{}\n");
  const run = spawnSync(process.execPath, [join(here, "scripts/review-data.mjs"), "--ufr", here, "--copy", empty, "--metrics-copy", empty], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(2);
  expect(run.stderr).toContain("--load-copy");
  test.skip(!charted, NO_RESULTS);
  expect(typeof review.copy.ljos_load_cause).toBe("string");
  expect(review.copy.ljos_load_cause).not.toBe("");
  expect(review.copy.ljos_load).toBeUndefined();
  expect(review.ljos_load_pass).toBeUndefined();
});

// The four passes in the page's order, whatever order the results
// write them in, and each pass's web numbers from its own browser:
// Chromium on the GPU in the GPU's pass, Chromium's software path in
// the software passes, Firefox in none.
test("the passes stand GPU first, then the software passes, and Firefox's runs are not charted", async () => {
  const R = await Review();
  const raw = structuredClone(fixture);
  raw.native = Object.fromEntries(["sw-own", "sw-4", "gpu", "sw-default"].map((id) => [id, raw.native[id]]));
  // Firefox's runs, a tenth of every Chromium number: never drawn.
  for (const records of Object.values(raw.web)) {
    const base = records.chromium ?? records["chromium-gpu"];
    if (base != null) records.firefox = JSON.parse(JSON.stringify(base), (key, value) => (typeof value === "number" && key !== "n" ? value / 10 : value));
  }
  const shuffled = { ...review, passes: passesOf(raw), metrics: metricsOf(raw, review.frameworks, NOTES) };
  expect(shuffled.passes.map(({ id }) => id)).toEqual(["gpu", "sw-default", "sw-4", "sw-own"]);
  expect(shuffled.passes.map(({ web }) => web.browser)).toEqual(["chromium-gpu", "chromium", "chromium", "chromium"]);
  for (const metric of shuffled.metrics) {
    expect(metric.groups.map(({ kind }) => kind), metric.id).toEqual(["native", "web"]);
    for (const group of metric.groups) expect(Object.keys(group.values), `${metric.id} ${group.kind}`).toEqual(["gpu", "sw-default", "sw-4", "sw-own"]);
    const web = metric.groups.find(({ kind }) => kind === "web");
    const want = fixtured.metrics.find(({ id }) => id === metric.id).groups.find(({ kind }) => kind === "web");
    for (const pass of shuffled.passes) expect(R.barsIn(shuffled, web, pass.id), `${metric.id} ${pass.id}`).toEqual(R.barsIn(fixtured, want, pass.id));
  }
});

// aggregate3 b7c8a2c: an app whose session never changed a frame has no
// list-shown time, its still window being no list; it carries the
// reason instead (shown_ms null, not_recorded).
test("an app whose list could not be told shown is named with the results' reason, and the build writes the chart", async () => {
  const R = await Review();
  const why = fixture.native.gpu.list_shown.runtimes["dioxus-native"].not_recorded.why;
  const still = fixtured;
  const open = still.metrics.find(({ id }) => id === "open").groups.find(({ kind }) => kind === "native");
  for (const pass of ["gpu", "sw-default", "sw-4"]) {
    expect(R.barsIn(still, open, pass).map(({ id }) => id), pass).not.toContain("dioxus-native");
    expect(R.unrecordedIn(still, open, pass), pass).toEqual([`${named("dioxus-native")}: ${why}`]);
    expect(R.partlyUnrecordedIn(still, open, pass), pass).toEqual([]);
    expect(R.shownIn(still, still.metrics.find(({ id }) => id === "open"), pass), pass).toBe(true);
  }
  expect(unnumbered(still)).toEqual([]);
  // With neither a time nor a reason it is a hole, as before.
  const raw = structuredClone(fixture);
  delete raw.native.gpu.list_shown.runtimes["dioxus-native"].not_recorded;
  const holed = { ...review, passes: passesOf(raw), metrics: metricsOf(raw, review.frameworks, NOTES) };
  expect(unnumbered(holed)).toEqual([`open gpu: ${named("dioxus-native")} (dioxus-native) has no number`]);
});

// A chart stands in a pass where it has a bar to draw: a pass whose
// entries of a metric all failed or went untimed draws no chart of it.
test("a chart with no bar in a pass is not drawn for that pass", async () => {
  const R = await Review();
  const raw = structuredClone(fixture);
  for (const records of Object.values(raw.web)) if (records.chromium != null) records.chromium = { ...records.chromium, cannot: "the page never loaded" };
  const lost = { ...review, passes: passesOf(raw), metrics: metricsOf(raw, review.frameworks, NOTES) };
  const open = lost.metrics.find(({ id }) => id === "open");
  // sw-own: no list-shown probe, and every software web run failed.
  const web = open.groups.find(({ kind }) => kind === "web");
  expect(R.barsIn(lost, web, "sw-own")).toEqual([]);
  expect(R.failedIn(lost, web, "sw-own").length).toBeGreaterThan(0);
  expect(R.shownIn(lost, open, "sw-own")).toBe(false);
  // sw-default still has its native bars, the web failures named under them.
  expect(R.shownIn(lost, open, "sw-default")).toBe(true);
  expect(R.standsIn(lost, web, "sw-default")).toBe(true);
  for (const metric of lost.metrics) for (const pass of lost.passes) if (R.shownIn(lost, metric, pass.id)) expect(metric.groups.some((group) => R.barsIn(lost, group, pass.id).length > 0), `${metric.id} ${pass.id}`).toBe(true);
});

test("a chart is drawn in a pass only where a group of it stands", async () => {
  const R = await Review();
  const open = fixtured.metrics.find(({ id }) => id === "open");
  // The list-shown probe did not run in sw-own: its web group stands.
  expect(open.groups.find(({ kind }) => kind === "native").absent["sw-own"]).toHaveLength(review.frameworks.filter(({ kind }) => kind === "native").length);
  expect(R.standsIn(fixtured, open.groups[0], "sw-own")).toBe(false);
  expect(R.shownIn(fixtured, open, "sw-own")).toBe(true);
  const native = { ...open, groups: [open.groups[0]] };
  expect(R.shownIn(fixtured, native, "sw-own")).toBe(false);
  expect(R.shownIn(fixtured, native, "gpu")).toBe(true);
});

// A native pass the results say was not run (the pass's own
// not_recorded, every runtime with no runs): its native groups are left
// out, its web ones stand, and the pass says why once.
test("a native pass not run leaves its native groups out and says why, once", async () => {
  const R = await Review();
  const raw = structuredClone(fixture);
  const why = "The GPU pass did not run: the sandbox never came up.";
  const gpu = raw.native.gpu;
  gpu.not_recorded = { code: "pass_not_run", why };
  for (const name of Object.keys(gpu.runtimes)) gpu.runtimes[name] = { session: { runs: 0 }, scroll: { runs: 0 }, failed: [], not_recorded: { code: "pass_not_run", why } };
  delete gpu.list_shown;
  const unrun = { ...review, passes: passesOf(raw), metrics: metricsOf(raw, review.frameworks, NOTES) };
  expect(unnumbered(unrun)).toEqual([]);
  expect(unrun.passes.map((pass) => R.notRunIn(unrun, pass.id))).toEqual([why, "", "", ""]);
  expect(unrun.passes[0].runs).toBe("");
  expect(R.kindsIn(unrun, "gpu")).toEqual(["web"]);
  for (const metric of unrun.metrics) for (const group of metric.groups) expect(R.standsIn(unrun, group, "gpu"), `${metric.id} ${group.kind}`).toBe(group.kind === "native" ? false : R.standsIn(fixtured, group, "gpu"));
  expect(unrun.metrics.some((metric) => R.shownIn(unrun, metric, "gpu"))).toBe(true);
  // The passes that ran are as they were.
  expect(unrun.passes.slice(1)).toEqual(fixtured.passes.slice(1));
  // The page opens on the GPU's pass while a web entry is picked, and on
  // the first pass that measured a pick of native entries alone.
  const native = review.frameworks.filter(({ kind }) => kind === "native").map(({ id }) => id);
  expect(R.passShownFirst(unrun)).toBe("gpu");
  expect(R.passShownFirst(R.pickedOf(unrun, native))).toBe("sw-default");
  expect(R.passShownFirst(R.pickedOf(fixtured, native))).toBe("gpu");
});

test("each pass names its load, loaded over 15, and the web entries their browsers' own", async () => {
  const R = await Review();
  const of = (id) => fixtured.passes.find((pass) => pass.id === id);
  expect(of("sw-own").load).toEqual({ min: 3.1, max: 9.8, loaded: false });
  expect(R.conditions(fixtured, "sw-own", "native")).toContain(R.loadOf(of("sw-own").load));
  expect(R.loadOf(of("sw-own").load)).not.toMatch(/loaded/u);
  expect(R.loadOf(of("sw-default").load)).toMatch(/loaded/u);
  expect(of("gpu").web.load).toEqual({ min: 4.2, max: 12.6, loaded: false });
  expect(R.conditions(fixtured, "gpu", "web")).toContain(R.loadOf(of("gpu").web.load));
  expect(R.conditions(fixtured, "sw-default", "web")).toContain(R.loadOf(of("sw-default").web.load));
  expect(R.conditions(fixtured, "sw-default", "web")).not.toContain(R.loadOf(of("sw-default").load));
});

// The data check review-data.mjs runs before it writes: a chart entry
// with no number and no reason stops it.
test("the data check names a chart entry left with no number and no reason", () => {
  expect(unnumbered(review)).toEqual([]);
  expect(unnumbered(fixtured)).toEqual([]);
  const holed = structuredClone(fixtured);
  const open = holed.metrics.find(({ id }) => id === "open").groups.find(({ kind }) => kind === "native");
  delete open.values.gpu.ljos;
  expect(unnumbered(holed)).toEqual(["open gpu: Ljós (ljos) has no number"]);
  // A step not timed is a reason; with the reason gone it is a hole.
  const scroll = holed.metrics.find(({ id }) => id === "scroll").groups.find(({ kind }) => kind === "native");
  delete scroll.unrecorded["sw-default"]["dioxus-native"];
  expect(unnumbered(holed)).toEqual(["open gpu: Ljós (ljos) has no number", `scroll sw-default: ${named("dioxus-native")} (dioxus-native) has no number`]);
});

// The pros and cons say what each framework is good or weak at, not
// where its entry placed: no rank, no "of N", no ratio against another
// entry (scripts/review-check.mjs); review-data.mjs stops on any.
test("no pro or con ranks an entry, counts it against the field or sets a ratio against another", () => {
  expect(benchmarked(review)).toEqual([]);
  const said = (text) => benchmarked({ families: [{ id: "x", pros: [{ text, sources: [] }] }] }).map((line) => line.replace(/^x pros\[0\]: /u, "").replace(/: .*$/u, ""));
  for (const ranked of ["Native first frame is 10th of 13.", "Second-lowest memory after start.", "Lowest whole-session CPU.", "Starts first of the native entries.", "Shows the list 2nd, behind only egui.", "First contentful paint tied with sycamore.", "Starts last.", "Ranked 3rd on scroll.", "Its window is 10th-lowest."]) expect(said(ranked).some((one) => one.startsWith("a rank")), ranked).toBe(true);
  for (const counted of ["Most code of all 26 measured entries.", "Compiles 428 of 510 bindings ahead of time.", "Among 16 web entries it starts quickly."]) expect(said(counted).some((one) => one.startsWith('an "of N" count')), counted).toBe(true);
  for (const ratio of ["About twice egui's wait.", "Under three-fifths of slint's CPU.", "Ten times ljos-rust's wait.", "About 3× the leaders.", "Roughly half of qtquick's memory."]) expect(said(ratio).some((one) => one.startsWith("a ratio")), ratio).toBe(true);
  for (const plain of ["Exposes accessibility roles through AccessKit.", "Licensed MIT or Apache-2.0.", "Pre-1.0: version 0.23 breaks its API between releases.", "Hot reload of .ljos files while the app runs.", "No list-virtualisation crate, so the entry wrote its own window.", "Targets 6 platforms from one codebase.", "Supports 3rd-party widgets.", "Fixed in the last release.", "Starts the 2nd window on demand."]) expect(said(plain), plain).toEqual([]);
});

// The page sets pros, cons, gaps and entry summaries as plain words, so a
// code mark in one would show as a backtick.
test("no pro, con, gap, gap reason or entry summary carries a backtick the page would show", () => {
  expect(marked(review)).toEqual([]);
  expect(marked({ families: [{ id: "x", cons: [{ text: "Needs `Result<T, E>` spelled out.", sources: [] }] }] })).toEqual(["x cons[0]: a backtick the page would show: Needs `Result<T, E>` spelled out."]);
  expect(marked({ families: [{ id: "x", gaps: [{ text: "No dock.", why: "Needs `DockArea` first.", sources: [] }] }] })).toEqual(["x gaps[0] why: a backtick the page would show: Needs `DockArea` first."]);
  expect(marked({ frameworks: [{ id: "y", summary: "Reads files that `ljos run --allow-read` grants." }] })).toEqual(["y summary: a backtick the page would show: Reads files that `ljos run --allow-read` grants."]);
});

test("the fixture's numbers are never written to the shipped data", () => {
  const run = spawnSync(process.execPath, [join(here, "scripts/review-data.mjs"), "--ufr", here, "--results", join(here, "tests/fixtures/review-results.json")], { encoding: "utf8" });
  expect(run.status, run.stderr).toBe(2);
  expect(run.stderr).toContain("never to the shipped review.json");
});

// The numbers the page ships, from the review's commit: every pass has
// bars, and Ljós's cold open stands at its number, its cause beside it.
test("the shipped numbers: each pass has bars, and Ljós's cold open stands where its number puts it", async () => {
  test.skip(!charted, NO_RESULTS);
  const R = await Review();
  expect(review.passes.map(({ id }) => id)).toEqual(["gpu", "sw-default", "sw-4", "sw-own"]);
  // Every chart a pass draws compares: each group with a bar has two at
  // least, and Ljós's native entry has a bar or its reason in each.
  for (const metric of review.metrics) {
    for (const pass of review.passes) {
      if (!R.shownIn(review, metric, pass.id)) continue;
      for (const group of metric.groups) {
        const bars = R.barsIn(review, group, pass.id);
        if (bars.length > 0) expect(bars.length, `${metric.id} ${group.kind} ${pass.id}`).toBeGreaterThanOrEqual(2);
        // A pass whose native apps were not run says so once, above.
        if (group.kind !== "native" || R.notRunIn(review, pass.id) !== "") continue;
        const ljos = [bars.some(({ id }) => id === "ljos"), group.failed?.[pass.id]?.ljos !== undefined, group.unrecorded?.[pass.id]?.ljos !== undefined];
        expect(ljos.some(Boolean), `${metric.id} ${pass.id}: Ljós`).toBe(true);
      }
    }
  }
  expect(review.metrics.map(({ id }) => id)).toContain("idle");
  for (const pass of review.passes) expect(review.metrics.some((metric) => R.shownIn(review, metric, pass.id)), pass.id).toBe(true);
  const open = review.metrics.find(({ id }) => id === "open")?.groups.find(({ kind }) => kind === "native");
  for (const pass of review.passes) {
    const bars = open === undefined ? [] : R.barsIn(review, open, pass.id);
    const ljos = bars.find(({ id }) => id === "ljos");
    if (ljos === undefined) continue;
    // Its place is its number's: the least first, as every other's.
    expect(bars.indexOf(ljos), pass.id).toBe(bars.filter(({ value }) => value.median < ljos.value.median).length);
    expect(R.causesIn(review, open, pass.id), pass.id).toEqual(CAUSES.map(({ quote, file }) => `${quote} (${file})`));
  }
});

// The charts on the page, where the data has results.
test.describe("the charts on the page", () => {
  test.skip(!charted, NO_RESULTS);

  test("one set of charts, a pass at a time, the GPU's first", async ({ browser }) => {
    const R = await Review();
    const { context, page } = await live(browser);
    try {
      const passes = page.getByRole("group", { name: "Pass", exact: true });
      // The four passes, in the metrics copy's words, the GPU's chosen.
      expect(review.passes.map(({ id }) => id)).toEqual(["gpu", "sw-default", "sw-4", "sw-own"]);
      expect((await passes.getByRole("radio").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label") ?? one.textContent))).map(flat)).toEqual(review.passes.map(({ label }) => flat(label)));
      await expect(passes.getByRole("radio", { name: review.passes[0].label, exact: true })).toHaveAttribute("aria-checked", "true");
      await expect(page.locator('[data-object-name="reviewChart"]')).toHaveCount(review.metrics.length);
      expect((await page.locator("#app").textContent()).match(/separate run/u)).toBeNull();
      for (const [at, pass] of review.passes.entries()) {
        if (at === 0) {
          // The keyboard is the page's own, not the browser's focus: Tab
          // comes to the row's one stop, the chosen pass, which its ring
          // shows (two pixels where its border is one).
          const chosen = passes.getByRole("radio", { checked: true });
          const ringed = () => chosen.evaluate((node) => /0px 0px 0px 2px inset/u.test(node.style.boxShadow));
          for (let tabs = 0; !(await ringed()); tabs++) {
            expect(tabs, "Tab comes to the chosen pass").toBeLessThan(120);
            await page.keyboard.press("Tab");
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          }
        } else {
          await page.keyboard.press("ArrowRight");
          await expect(passes.getByRole("radio", { name: pass.label, exact: true }), pass.id).toHaveAttribute("aria-checked", "true");
        }
        for (const metric of review.metrics) {
          const chart = page.getByRole("region", { name: metric.label, exact: true });
          // A chart the pass has nothing for is not drawn.
          if (!R.shownIn(review, metric, pass.id)) {
            await expect(chart, `${metric.id} ${pass.id}`).toBeHidden();
            continue;
          }
          expect(flat(await chart.locator('[data-object-name="reviewUnit"]').textContent()), metric.id).toBe(`In ${metric.unit}; lower is better.`);
          // What it measures, in the copy's words, under its title.
          expect((await textOf(chart, '[data-object-name="reviewWhat"]')).map(flat), metric.id).toEqual([flat(metric.what)]);
          for (const group of metric.groups) {
            const bars = R.barsIn(review, group, pass.id);
            const list = chart.getByRole("list", { name: R.groupName(metric.label, metric.unit, group.kind), exact: true });
            if (bars.length === 0) continue;
            await expect
              .poll(() => list.getByRole("listitem").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label"))), `${metric.id} ${group.kind} ${pass.id}`)
              .toEqual(bars.map((bar) => R.barName(bar, metric.unit)));
          }
          const failed = (await textOf(chart, '[data-object-name="reviewFailed"]')).map(flat).join(" ");
          for (const group of metric.groups) for (const line of R.failedIn(review, group, pass.id)) expect(failed, `${metric.id} ${pass.id}`).toContain(flat(line));
          const partly = (await textOf(chart, '[data-object-name="reviewPartly"]')).map(flat).join(" ");
          for (const group of metric.groups) for (const line of R.partlyFailedIn(review, group, pass.id)) expect(partly, `${metric.id} ${pass.id}`).toContain(flat(line));
          // A step not timed and a number measured during the store's
          // load, each in the data's own words.
          for (const [name, of] of [
            ["reviewUnrecorded", R.unrecordedIn],
            ["reviewPartlyUnrecorded", R.partlyUnrecordedIn],
            ["reviewDuring", R.duringIn],
          ]) {
            const want = metric.groups.flatMap((group) => of(review, group, pass.id).map(flat));
            expect((await textOf(chart, `[data-object-name="${name}"]`)).map(flat), `${name} ${metric.id} ${pass.id}`).toEqual(want);
          }
          // How the pass ran, its scripts and the notes' causes are said
          // once for the page, not under a chart.
          await expect(chart.locator('[data-object-name="reviewConditions"], [data-object-name="reviewScript"], [data-object-name="reviewCause"]'), `${metric.id} ${pass.id}`).toHaveCount(0);
          expect(flat(await chart.textContent()), `${metric.id} ${pass.id}`).not.toMatch(/Measured with|LP_NUM_THREADS|__EGL_VENDOR/u);
        }
      }
    } finally {
      await context.close();
    }
  });

  // The row of passes leaves a key held with Alt, Ctrl or Cmd to the
  // browser: Alt+Right its Forward, Ctrl+PageDown its next tab, Cmd+Down
  // a page's end (#360). The chosen pass stays; the arrow alone still
  // chooses the next.
  test("the row of passes leaves a key held with Alt, Ctrl or Cmd to the browser", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      const passes = page.getByRole("group", { name: "Pass", exact: true });
      const first = passes.getByRole("radio", { name: review.passes[0].label, exact: true });
      await expect(first).toHaveAttribute("aria-checked", "true");
      const ringed = () => first.evaluate((node) => /0px 0px 0px 2px inset/u.test(node.style.boxShadow));
      for (let tabs = 0; !(await ringed()); tabs++) {
        expect(tabs, "Tab comes to the chosen pass").toBeLessThan(120);
        await page.keyboard.press("Tab");
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      }
      await leaves(page, ["Alt+ArrowRight", "Meta+ArrowRight", "Control+ArrowRight", "Control+PageDown", "Meta+ArrowDown", "Control+End"], "the row of passes");
      await expect(first, "the first pass stays chosen").toHaveAttribute("aria-checked", "true");
      expect(await took(page, "ArrowRight"), "Right alone is the row's").toBe(true);
      await expect(passes.getByRole("radio", { name: review.passes[1].label, exact: true })).toHaveAttribute("aria-checked", "true");
    } finally {
      await context.close();
    }
  });

  test("how each pass was measured is said once, under the pass, closed to begin with", async ({ browser }) => {
    const R = await Review();
    const { context, page } = await live(browser);
    try {
      const button = page.getByRole("button", { name: "How this pass was measured", exact: true });
      await expect(button).toHaveCount(1);
      await expect(button).toHaveAttribute("aria-expanded", "false");
      const inside = page.locator('[data-object-name="reviewMeasured"]');
      await expect(inside).toBeHidden();
      // Under the radio group, over the charts.
      const [group, opener, first] = await Promise.all([
        page.getByRole("group", { name: "Pass", exact: true }).boundingBox(),
        button.boundingBox(),
        page.locator('[data-object-name="reviewChart"]').filter({ visible: true }).first().boundingBox(),
      ]);
      expect(opener.y).toBeGreaterThanOrEqual(group.y + group.height - 1);
      expect(opener.y + opener.height).toBeLessThanOrEqual(first.y + 1);
      // A click opens it and gives it the keyboard; the keys close and
      // open it, as a button's do.
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await page.keyboard.press("Space");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(inside).toBeVisible();
      for (const radio of await page.getByRole("group", { name: "Pass", exact: true }).getByRole("radio").all()) {
        await radio.click();
        const said = flat((await radio.getAttribute("aria-label")) ?? (await radio.textContent()));
        const pass = review.passes.find(({ label }) => label === said);
        expect(pass, "a pass of the data").toBeDefined();
        await expect.poll(async () => (await textOf(inside, '[data-object-name="reviewConditions"]')).map(flat), pass.id).toEqual(R.kindsIn(review, pass.id).map((kind) => flat(R.conditions(review, pass.id, kind))));
        expect((await textOf(inside, '[data-object-name="reviewScript"]')).map(flat), pass.id).toEqual(R.scriptsIn(review, pass.id).map(flat));
        expect((await textOf(inside, '[data-object-name="reviewCause"]')).map(flat), pass.id).toEqual(R.causesOf(review, pass.id).map(flat));
        expect(R.scriptsIn(review, pass.id).length, pass.id).toBeGreaterThan(0);
        // What the pass is, in the copy's words, under the radio group.
        await expect.poll(async () => (await textOf(page, '[data-object-name="reviewPassWhat"]')).map(flat), pass.id).toEqual([flat(pass.what)]);
        // Why its native apps have no numbers, where they were not run.
        const notRun = page.locator('[data-object-name="reviewNotRunWhy"]').filter({ visible: true });
        await expect.poll(async () => (await notRun.evaluateAll((all) => all.map((one) => one.textContent))).map(flat), pass.id).toEqual(R.notRunIn(review, pass.id) === "" ? [] : [flat(R.notRunIn(review, pass.id))]);
      }
      // Once for the page: no chart repeats a line of it.
      await expect(page.locator('[data-object-name="reviewConditions"]')).toHaveCount(await inside.locator('[data-object-name="reviewConditions"]').count());
      // The machine and the source, once, under the charts, linking
      // nothing: "Run it yourself" links the review's repository for the
      // page.
      const machine = page.locator('[data-object-name="reviewMachine"]');
      await expect(machine).toHaveCount(1);
      expect(flat(await machine.textContent())).toBe(flat(`${review.copy.machine} ${review.copy.source}`));
      await expect(machine.getByRole("link")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Run it yourself", exact: true }).filter({ visible: true })).toHaveAttribute("href", review.repo.href);
      const charts = await page.locator('[data-object-name="reviewChart"]').filter({ visible: true }).last().boundingBox();
      expect((await machine.boundingBox()).y).toBeGreaterThanOrEqual(charts.y + charts.height - 1);
    } finally {
      await context.close();
    }
  });

  test("no chart or group of one stands without a bar, and nothing stands in for a number", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      for (const radio of await page.getByRole("group", { name: "Pass", exact: true }).getByRole("radio").all()) {
        await radio.click();
        const empty = await page.evaluate(() =>
          [...document.querySelectorAll('[data-object-name="reviewChart"] [role="list"]')]
            .filter((list) => list.getBoundingClientRect().height > 0 && list.querySelectorAll('[role="listitem"]').length === 0)
            .map((list) => list.getAttribute("aria-label")),
        );
        expect(empty).toEqual([]);
        // The charts' own words: the apps' code below quotes placeholders.
        const charts = (await textOf(page, '[data-object-name="reviewChart"]')).join(" ");
        expect(charts.match(/No bar for|No number yet|placeholder/iu)).toBeNull();
      }
    } finally {
      await context.close();
    }
  });
});

test("with no results, the page draws no numbers section at all", async ({ browser }) => {
  test.skip(charted, "the review's commit has results");
  const { context, page } = await written(browser);
  try {
    await expect(page.getByRole("region", { name: "The numbers", exact: true })).toHaveCount(0);
    await expect(page.locator('[data-object-name="reviewChart"]')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
