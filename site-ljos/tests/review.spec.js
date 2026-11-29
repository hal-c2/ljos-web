// The framework review (features/review.feature): the same inbox app in
// each framework, as data (bundle/Review/review.json), shown before any
// script runs with a section for each framework picked to start and
// every framework's links; with script a reader picks the frameworks to
// compare and the charts, the table, the code and the fans' sections
// show those and no other.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(here, "dist");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const TITLE = "Totally biased review of mostly Rust UI frameworks";
const named = (id) => review.frameworks.find((one) => one.id === id).name;
// What the page compares as it opens, by name.
const firstPicked = review.picked.map(named);
const kindOf = (id) => review.frameworks.find((one) => one.id === id).kind;
// A group of a metric's chart, as a list of its bars
// (Site/ReviewChart.qml): native and web apps each have their own where
// they are measured differently, and one group holds both where they
// are not.
const groupName = (metric, group) => (group.kind === "all" ? `${metric.label}, ${metric.unit}` : `${metric.label}, ${group.kind} apps, ${metric.unit}`);
const groupOf = (page, metric, group) => page.getByRole("list", { name: groupName(metric, group), exact: true });
// The names of a list's bars, each read from the bar's own
// ("Ljós: 80.9 ms").
const namesIn = async (list) => (await list.getByRole("listitem").evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") ?? ""))).map((name) => name.split(":")[0]);
// The frameworks a chart has a bar for, in any of its groups.
async function barsOf(page, metric) {
  const names = [];
  for (const group of metric.groups) names.push(...(await namesIn(groupOf(page, metric, group))));
  return names.sort();
}
// Every bar's name as a screen reader hears it, "Slint: 80 ms", and the
// same said of a set's numbers (Review.barName).
async function labelsOf(page, metric) {
  const labels = [];
  for (const group of metric.groups) labels.push(...(await groupOf(page, metric, group).getByRole("listitem").evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") ?? ""))));
  return labels.sort();
}
const saidOf = (value, unit) => (unit === "%" ? `${value}%` : `${value} ${unit}`);
const namedValues = (metric, ids, set) =>
  ids
    .filter((id) => valuesOf(metric, set)[id] != null)
    .map((id) => {
      const value = valuesOf(metric, set)[id];
      return `${named(id)}: ${saidOf(value.median, metric.unit)}${value.stat === undefined ? "" : ` ${value.stat}`}`;
    })
    .sort();
// The bars whose whisker is not where the set's min and max put it,
// against the bar's own length to the median, to a pixel and a half
// (each end is drawn to the half pixel). A bar too short to scale by is
// left out.
async function spreadsOff(page, metric, set) {
  const off = [];
  for (const group of metric.groups) {
    const values = valuesOf(metric, set);
    for (const id of review.picked.filter((one) => values[one] != null && (group.kind === "all" || kindOf(one) === group.kind))) {
      const item = groupOf(page, metric, group).locator(`[role="listitem"][aria-label^="${named(id)}:"]`);
      const bar = await item.locator('[data-object-name="reviewBar"]').boundingBox();
      const spread = await item.locator('[data-object-name="reviewSpread"]').boundingBox();
      const value = values[id];
      // A bar or whisker not drawn is off: polling waits for it.
      if (bar === null || spread === null) {
        off.push(`${id}: ${bar === null ? "no bar" : "no whisker"} drawn`);
        continue;
      }
      if (bar.width < 16 || value.median <= 0) continue;
      const scale = bar.width / value.median;
      const from = spread.x - bar.x;
      const to = from + spread.width;
      if (Math.abs(from - value.min * scale) > 1.5 || (value.max > value.min && Math.abs(to - value.max * scale) > 1.5)) off.push(`${id}: ${from.toFixed(1)}–${to.toFixed(1)} px, not ${(value.min * scale).toFixed(1)}–${(value.max * scale).toFixed(1)}`);
    }
  }
  return off;
}
// The metrics a framework in `ids` has a value for: a chart leaves out
// a framework it has no number of, and says so.
// A command as it is drawn: the text wraps to its width, and a wrapped
// line ends in a line break that reads as a space (after "harness/", say),
// so the match allows one between any two characters and nothing else.
// A space the line broke at reads as the line break alone, so a space
// stands as any one blank. A quote stands as any one character:
// Playwright passes the pattern to the page quoted, and a quote escaped
// there is no pattern under "u".
// A path, a list or an assignment may also carry a zero-width break
// after its "/", "=" or "," (Review.breakable), so the gap is up to two:
// that break and the line's.
const spread = (text) => [...text].map((char) => (/['"]/u.test(char) ? "." : char === " " ? "\\s" : char.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&"))).join("[\\s\u200b]{0,2}");
const wrapped = (text) => new RegExp(`^${spread(text)}$`, "u");
// A part of a wrapped text, anywhere in it.
const within = (text) => new RegExp(spread(text), "u");
// The renderer sets the numbers were measured in, the page's first its
// default (Site/ReviewRenderers.qml), and a metric's numbers in one: a
// timed metric has each set's own, a count is the same in all.
const SETS = review.sets ?? [];
const FIRST = SETS[0]?.id;
const valuesOf = (metric, set = FIRST) => (metric.sets ? (metric.sets[set] ?? {}) : (metric.values ?? {}));
// Every map of numbers a metric has: its counts, each set's, Firefox's.
const allValues = (metric) => [metric.values, ...Object.values(metric.sets ?? {}), metric.firefox].filter((values) => values != null);
// The first set with a number of a metric for a framework of each kind
// asked: a test that reads bars shows it.
const setWith = (metric, kinds) => SETS.find((set) => kinds.every((kind) => review.frameworks.some((one) => one.kind === kind && valuesOf(metric, set.id)[one.id] != null)))?.id;
const labelOf = (set) => SETS.find((one) => one.id === set).label;
const renderers = (page) => page.getByRole("group", { name: "Renderer", exact: true });
const showSet = (page, set) => renderers(page).getByRole("radio", { name: labelOf(set), exact: true }).click();
const measured = (metric, ids, set = FIRST) => ids.filter((id) => valuesOf(metric, set)[id] != null).map(named).sort();
// The table's rows: the picked frameworks, then the picked web ones in
// Firefox where it measured them.
const rowsOf = (ids) => [...ids.map(named), ...(review.firefox ? ids.filter((id) => kindOf(id) === "web" && review.metrics.some((metric) => metric.firefox?.[id] != null)).map((id) => `${named(id)}, Firefox`) : [])];
// As the page's anyPlaceholder (Site/logic/review.ts) asks it.
const placeholders = () => review.intro.placeholder === true || review.metrics.some((metric) => allValues(metric).some((values) => Object.values(values).some((value) => value?.placeholder))) || review.features.some((feature) => Object.values(feature.excerpts).some((excerpt) => excerpt?.placeholder)) || review.frameworks.some((one) => one.prose.placeholder || (one.prose.shows ?? []).some((excerpt) => excerpt.placeholder));

test("the data names every framework once, with its links, and picks two or more to start", () => {
  const ids = review.frameworks.map((one) => one.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(review.picked.length).toBeGreaterThanOrEqual(2);
  for (const id of review.picked) expect(ids).toContain(id);
  for (const one of review.frameworks) {
    for (const link of ["site", "docs", "repo"]) expect(one.links[link], `${one.id}'s ${link}`).toMatch(/^https:\/\//);
    expect(["native", "web"]).toContain(one.kind);
    // An entry new to the review has no words yet, and says so.
    if (!one.prose.placeholder) expect(one.prose.limits.length, `${one.id} says where it is not as strong`).toBeGreaterThan(0);
  }
  // The GPU's set first, the page's default; a timed metric has numbers
  // of its own for each set, and no other.
  expect(SETS.map((set) => set.label)).toEqual(["GPU", "Software (llvmpipe)", "Software, 4 threads", "Software, each toolkit's own"]);
  for (const metric of review.metrics) {
    if (metric.counted) expect(metric.sets, metric.id).toBeUndefined();
    else expect(Object.keys(metric.sets ?? {}).sort(), metric.id).toEqual(SETS.map((set) => set.id).sort());
  }
  // Every number names how it was made and how many runs it is, in a
  // group of its own kind: native and web apps share one only where they
  // were measured the same way.
  for (const metric of review.metrics) {
    expect(metric.groups.length, metric.id).toBeGreaterThan(0);
    for (const group of metric.groups) {
      expect(["native", "web", "all"], metric.id).toContain(group.kind);
      expect(group.how, `${metric.id} ${group.kind}`).toBeTruthy();
      expect(group.command, `${metric.id} ${group.kind}`).toBeTruthy();
    }
    expect(metric.groups.some((group) => group.kind === "all") ? metric.groups.length : 1, `${metric.id}: "all" stands alone`).toBe(1);
    for (const [id, value] of allValues(metric).flatMap((values) => Object.entries(values))) {
      expect(ids, `${metric.id} has a value for ${id}`).toContain(id);
      if (value === null) continue;
      expect(metric.groups.some((group) => group.kind === "all" || group.kind === kindOf(id)), `${metric.id} has a group for ${id}`).toBe(true);
      // A size or a line count is counted once; a timing is run once at
      // least: a supplementary run may hold one, and its chart says how
      // many.
      expect(value.runs, `${metric.id} ${id}`).toBeGreaterThanOrEqual(value.placeholder ? 0 : 1);
      if (value.stat !== undefined) expect(["p95"], `${metric.id} ${id}`).toContain(value.stat);
      expect(value.min, `${metric.id} ${id}`).toBeLessThanOrEqual(value.median);
      expect(value.max, `${metric.id} ${id}`).toBeGreaterThanOrEqual(value.median);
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

test("with no script, every page's footer leads to the review, and the review stands whole", async ({ browser }) => {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      for (const at of [base, `${base}start/`, `${base}showcase/`]) {
        await page.goto(at);
        await expect(page.getByRole("contentinfo").getByRole("link", { name: "Framework review", exact: true }), at).toHaveAttribute("href", route);
      }
      await page.goto(route);
      await expect(page).toHaveTitle(`${TITLE} — Ljós`);
      await expect(page.getByRole("heading", { level: 1, name: TITLE, exact: true })).toBeVisible();
      // Written as laid out, a line to an element: a line may break anywhere in it.
      await expect(page.getByRole("main")).toContainText(/bias\s+is\s+the\s+point/u);
      // A fan's section for each framework picked to start, and for no
      // other.
      for (const one of review.frameworks.filter(({ id }) => !review.picked.includes(id))) {
        await expect(page.getByRole("region", { name: `${one.name}, by a fan`, exact: true }), one.id).toHaveCount(0);
      }
      for (const one of review.frameworks.filter(({ id }) => review.picked.includes(id))) {
        const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
        await expect(section.getByRole("heading", { level: 3, name: one.name, exact: true })).toBeAttached();
        // What its fan shows first is the inbox's own code, under its
        // file and lines.
        expect(one.prose.shows.length, `${one.id} shows its code`).toBeGreaterThan(0);
        for (const excerpt of one.prose.shows) {
          await expect(section.getByText(`${excerpt.file}:${excerpt.lines}`, { exact: true }), one.id).toBeAttached();
          // Prerendered text breaks its lines with a newline, after a
          // space or a hyphen ("hand-\nwritten").
          const caption = new RegExp(`^${excerpt.caption.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/ /gu, "\\s+").replace(/-/gu, "-\\s*")}$`, "u");
          await expect(section.getByText(caption), one.id).toBeAttached();
        }
        await expect(section.getByRole("link", { name: `${one.name} website`, exact: true })).toHaveAttribute("href", one.links.site);
        await expect(section.getByRole("link", { name: `${one.name} docs`, exact: true })).toHaveAttribute("href", one.links.docs);
        await expect(section.getByRole("link", { name: `${one.name} repository`, exact: true })).toHaveAttribute("href", one.links.repo);
        await expect(section.getByRole("heading", { name: "Where it is not as strong", exact: true })).toBeAttached();
      }
      // Every framework, picked or not, is a link away: each of its
      // addresses, linked once where entries share it, under its name.
      const found = page.getByRole("region", { name: "Where to find each one", exact: true });
      const hrefs = await found.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
      for (const one of review.frameworks) {
        for (const href of [one.links.site, one.links.docs, one.links.repo]) expect(hrefs.filter((linked) => linked === href), `${one.id} ${href}`).toHaveLength(1);
        await expect(found.getByText(one.name, { exact: false }).first(), one.id).toBeAttached();
      }
      // The charts are written for the frameworks picked to start.
      for (const metric of review.metrics) expect(await barsOf(page, metric), metric.id).toEqual(measured(metric, review.picked));
    } finally {
      await context.close();
    }
  }
});

// Each excerpt is cut from an app that builds and runs, so nothing in
// it is marked broken: QML's members cut from an object (a delegate's
// required properties) are coloured as the inside of one.
test("no code the review shows is marked as broken", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await expect(page.locator(".tok-keyword").first()).toBeAttached();
    await expect(page.locator(".tok-invalid")).toHaveCount(0);
  } finally {
    await context.close();
  }
  const page = await browser.newPage();
  try {
    await page.goto(route);
    await page.waitForSelector(hydrated);
    // Every framework picked, so every fan's code and every feature's is
    // there to be read.
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    for (const one of review.frameworks.filter(({ id }) => !review.picked.includes(id))) await picker.getByRole("button", { name: one.name, exact: true }).click();
    await expect(page.getByRole("region", { name: /, by a fan$/u })).toHaveCount(review.frameworks.length);
    for (const feature of review.features) {
      await page.getByRole("tab", { name: feature.label, exact: true }).click();
      await expect(page.locator(".tok-keyword").first(), feature.id).toBeAttached();
      await expect(page.locator(".tok-invalid"), feature.id).toHaveCount(0);
    }
  } finally {
    await page.close();
  }
});

// The page carries each excerpt as its colouring alone where the code
// reads back out of it (scripts/build.mjs): what Copy gives is still the
// code as written, every excerpt of every fan and every feature.
test("each excerpt's Copy copies its code as written", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    const rest = review.frameworks.filter(({ id }) => !review.picked.includes(id)).map(({ id }) => id);
    for (const id of rest) await picker.getByRole("button", { name: named(id), exact: true }).click();
    const copies = async (where, excerpts) => {
      const cards = where.getByRole("group", { name: /^Code: / });
      await expect(cards, where.toString()).toHaveCount(excerpts.length);
      for (const [at, excerpt] of excerpts.entries()) {
        await cards.nth(at).getByRole("button", { name: /^(Copy|Copied)\b/u }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), `${excerpt.file}:${excerpt.lines}`).toBe(excerpt.code.replace(/\n$/u, ""));
      }
    };
    for (const one of review.frameworks) await copies(page.getByRole("region", { name: `${one.name}, by a fan`, exact: true }), one.prose.shows);
    const code = page.getByRole("region", { name: "The code of each picked framework", exact: true });
    for (const feature of review.features) {
      await page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: feature.label, exact: true }).click();
      await copies(code, [...review.picked, ...rest].map((id) => feature.excerpts[id]).filter((excerpt) => excerpt !== undefined));
    }
  } finally {
    await context.close();
  }
});

test("a placeholder number or excerpt is said to be one", async ({ page }) => {
  await page.goto(route);
  await page.waitForSelector(hydrated);
  // The notice stays in the page, hidden, once nothing stands in.
  const notice = page.getByText("Placeholder data", { exact: true });
  if (placeholders()) await expect(notice).toBeVisible();
  else await expect(notice).toBeHidden();
});

test("native and web numbers are drawn on scales of their own", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const split = review.metrics.find((metric) => metric.groups.length === 2);
    expect(split, "a metric measured one way for native apps and another for web apps").toBeTruthy();
    const set = setWith(split, ["native", "web"]);
    test.skip(set === undefined, "no renderer set has measured both native and web apps yet");
    await showSet(page, set);
    const values = valuesOf(split, set);
    // A native and a web framework both measured, picked together.
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    const now = [...review.picked];
    for (const kind of ["native", "web"]) {
      if (now.some((id) => kindOf(id) === kind && values[id] != null)) continue;
      const one = review.frameworks.find((framework) => framework.kind === kind && values[framework.id] != null);
      await picker.getByRole("button", { name: one.name, exact: true }).click();
      now.push(one.id);
    }
    const chart = page.getByRole("region", { name: split.label, exact: true });
    await expect(chart.getByText("Native and web apps are measured differently here, so each has a scale of its own: compare within a group, not across.", { exact: true })).toBeVisible();
    // The widest bar of each group: its median over the most of the
    // group's runs is its length over the track, whatever the other
    // group holds.
    const fill = [];
    for (const group of split.groups) {
      const ids = now.filter((id) => kindOf(id) === group.kind && values[id] != null);
      const list = groupOf(page, split, group);
      await expect.poll(async () => (await namesIn(list)).sort(), group.kind).toEqual(ids.map(named).sort());
      // A separate run's group, where one is drawn, says the same how.
      await expect(chart.getByText(group.how, { exact: true }).filter({ visible: true }).first(), group.kind).toBeVisible();
      await expect(chart.getByText(wrapped(group.command)).first(), group.kind).toBeAttached();
      const reach = Math.max(split.floor ?? 0, ...ids.map((id) => values[id].max));
      const longest = ids.reduce((most, id) => (values[id].median > values[most].median ? id : most));
      const bar = list.locator(`[role="listitem"][aria-label^="${named(longest)}:"] [data-object-name="reviewBar"]`);
      // Each group's track is as wide as the other's, so its longest bar
      // stands at the same share of it.
      fill.push({ bar, share: values[longest].median / reach });
    }
    // A framework picked just now grows its bar in, so the widths are
    // read until it stands at its length.
    await expect
      .poll(async () => {
        const tracks = await Promise.all(fill.map(async ({ bar, share }) => (await bar.boundingBox()).width / share));
        return Math.abs(tracks[0] - tracks[1]) / Math.max(...tracks);
      }, `${split.id}: each group on its own scale`)
      .toBeLessThan(0.03);
  } finally {
    await context.close();
  }
});

test("a chart draws no group for a kind nobody picked, and says nothing of two scales then", async ({ browser }) => {
  const split = review.metrics.find((metric) => metric.groups.length === 2);
  const kinds = new Set(review.picked.map(kindOf));
  expect(kinds.size, "the page opens with frameworks of one kind").toBe(1);
  const absent = split.groups.find((group) => !kinds.has(group.kind));
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled });
    try {
      const page = await context.newPage();
      await page.goto(route);
      if (javaScriptEnabled) await page.waitForSelector(hydrated);
      const chart = page.getByRole("region", { name: split.label, exact: true });
      await expect(chart, `script ${javaScriptEnabled}`).toBeVisible();
      await expect(chart.getByText(absent.kind === "web" ? "Web apps" : "Native apps", { exact: true }), `script ${javaScriptEnabled}`).toBeHidden();
      await expect(chart.getByText(absent.how, { exact: true }), `script ${javaScriptEnabled}`).toBeHidden();
      await expect(chart.getByText(wrapped(absent.command)), `script ${javaScriptEnabled}`).toBeHidden();
      await expect(chart.getByText("Native and web apps are measured differently here, so each has a scale of its own: compare within a group, not across.", { exact: true }), `script ${javaScriptEnabled}`).toBeHidden();
      if (!javaScriptEnabled) continue;
      // Picking one of that kind brings its group, and the two scales'
      // note, in, in a set that measured both kinds.
      const set = setWith(split, ["native", "web"]);
      if (set === undefined) continue;
      await showSet(page, set);
      const one = review.frameworks.find((framework) => framework.kind === absent.kind && valuesOf(split, set)[framework.id] != null);
      await page.getByRole("group", { name: "Frameworks to compare", exact: true }).getByRole("button", { name: one.name, exact: true }).click();
      await expect(chart.getByText(absent.how, { exact: true })).toBeVisible();
      await expect(chart.getByText("Native and web apps are measured differently here, so each has a scale of its own: compare within a group, not across.", { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  }
});

test("a spread too small to matter is drawn small", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const floored = review.metrics.filter((metric) => metric.floor != null);
    expect(floored.map((metric) => metric.id)).toContain("idle-cpu");
    for (const metric of floored) {
      const set = setWith(metric, ["native"]);
      if (set === undefined) continue;
      await showSet(page, set);
      for (const group of metric.groups) {
        const values = valuesOf(metric, set);
        const ids = review.picked.filter((id) => kindOf(id) === group.kind && values[id] != null);
        const reach = Math.max(metric.floor, ...ids.map((id) => values[id].max));
        for (const id of ids) {
          const item = groupOf(page, metric, group).locator(`[role="listitem"][aria-label^="${named(id)}:"]`);
          const row = (await item.boundingBox()).width;
          const value = values[id];
          // The whisker over the row, against the spread over the axis:
          // the row is wider than the track, so it may only be less.
          await expect
            .poll(async () => (await item.locator('[data-object-name="reviewSpread"]').boundingBox()).width / row, `${metric.id} ${id}`)
            .toBeLessThanOrEqual(Math.max((value.max - value.min) / reach, 2 / row) + 0.001);
        }
      }
    }
  } finally {
    await context.close();
  }
});

test("picking frameworks changes the charts, the table and the code, and two always stay", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    const choice = (name) => picker.getByRole("button", { name, exact: true });
    for (const one of review.frameworks) await expect(choice(one.name)).toHaveAttribute("aria-pressed", review.picked.includes(one.id) ? "true" : "false");
    // The fans' sections are the picked frameworks', in the data's order.
    const sections = page.getByRole("region", { name: /, by a fan$/u });
    const fans = (ids) => review.frameworks.filter((one) => ids.includes(one.id)).map((one) => `${one.name}, by a fan`);
    const sectionsAre = (ids) => expect.poll(() => sections.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label"))), "the fans' sections").toEqual(fans(ids));
    await sectionsAre(review.picked);

    const added = review.frameworks.find((one) => !review.picked.includes(one.id));
    await choice(added.name).click();
    await expect(choice(added.name)).toHaveAttribute("aria-pressed", "true");
    const now = [...review.picked, added.id];
    for (const metric of review.metrics) await expect.poll(() => barsOf(page, metric), metric.id).toEqual(measured(metric, now));
    await sectionsAre(now);

    // The table names each picked framework once, with its values.
    await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
    const table = page.getByRole("table", { name: "The numbers of the picked frameworks", exact: true });
    await expect(table.getByRole("rowheader")).toHaveText(rowsOf(now));
    const metric = review.metrics.find((one) => valuesOf(one)[added.id] != null);
    const value = valuesOf(metric)[added.id];
    await expect(table.getByRole("row", { name: new RegExp(`^${added.name}\\b`, "u") }).first()).toContainText(value.min === value.max ? `${value.median}` : `${value.min}–${value.max}`);
    for (const group of metric.groups) await expect(page.getByText(wrapped(group.command)).first()).toBeAttached();

    // The code of one feature, for the picked frameworks only.
    const search = review.features.find((feature) => feature.id === "search");
    await page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab", { name: search.label, exact: true }).click();
    const code = page.getByRole("region", { name: "The code of each picked framework", exact: true });
    // Ljós and Ljós web run the same file, so a place can be shown once
    // for each picked framework whose lines it is.
    const where = (excerpt) => `${excerpt.file}:${excerpt.lines}`;
    for (const one of review.frameworks) {
      const excerpt = search.excerpts[one.id];
      if (!excerpt) continue;
      const sharing = now.filter((id) => search.excerpts[id] && where(search.excerpts[id]) === where(excerpt)).length;
      await expect(code.getByText(where(excerpt), { exact: true }), one.id).toHaveCount(sharing);
    }

    // Putting back all but two leaves those two, which cannot be put back.
    for (const id of now.slice(2)) await choice(named(id)).click();
    for (const id of now.slice(0, 2)) {
      await choice(named(id)).click();
      await expect(choice(named(id))).toHaveAttribute("aria-pressed", "true");
    }
    await expect(page.getByText("Compare at least two.", { exact: true })).toBeVisible();
    await sectionsAre(now.slice(0, 2));
  } finally {
    await context.close();
  }
});

for (const width of [390, 1440]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`at ${width} wide in ${colorScheme}, nothing stands wider than the window`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 } });
      try {
        const page = await context.newPage();
        await page.goto(route);
        await page.waitForSelector(hydrated);
        const wider = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          return [...document.querySelectorAll("#app *")]
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.width > 0 && (box.right > width + 1 || box.left < -1) && !element.closest("qq-flick, pre, code");
            })
            .slice(0, 5)
            .map((element) => `${element.tagName} ${element.getAttribute("aria-label") ?? element.textContent.slice(0, 40)}`);
        });
        expect(wider).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      } finally {
        await context.close();
      }
    });
  }
}

// With less motion what grows only fades (Site/Theme.qml): a new bar
// stands at its length from the first frame and fades in, so it never
// snaps; with motion it grows as it fades.
test("with less motion a new bar fades in at its length, and with motion it grows", async ({ browser }) => {
  const seen = {};
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const context = await browser.newContext({ reducedMotion, viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      await page.goto(route);
      await page.waitForSelector(hydrated);
      // A metric the page's first set has a number of a framework not
      // picked yet for.
      const metric = review.metrics.find((one) => review.frameworks.some((framework) => !review.picked.includes(framework.id) && valuesOf(one)[framework.id] != null));
      const added = review.frameworks.find((one) => !review.picked.includes(one.id) && valuesOf(metric)[one.id] != null);
      // Each frame's width and opacity from the bar's first frame until
      // both rest, watched from before the click so no frame is missed.
      await page.evaluate(
        ([list, name]) => {
          window.__frames = new Promise((done) => {
            const frames = [];
            const step = () => {
              const chart = document.querySelector(`[role="list"][aria-label="${list}"]`);
              const item = [...(chart?.querySelectorAll('[role="listitem"]') ?? [])].find((one) => (one.getAttribute("aria-label") ?? "").startsWith(`${name}:`));
              const bar = item?.querySelector('[data-object-name="reviewBar"]');
              if (bar) {
                frames.push([bar.getBoundingClientRect().width, Number(getComputedStyle(bar.closest("[data-object-name='reviewItem']") ?? bar).opacity)]);
                const last = frames[frames.length - 1];
                if (frames.length > 6 && frames.slice(-6).every((one) => one[0] === last[0] && one[1] === last[1])) return done(frames);
              }
              requestAnimationFrame(step);
            };
            step();
          });
        },
        [groupName(metric, metric.groups.find((group) => group.kind === "all" || group.kind === added.kind)), added.name],
      );
      await page.getByRole("group", { name: "Frameworks to compare", exact: true }).getByRole("button", { name: added.name, exact: true }).click();
      seen[reducedMotion] = await page.evaluate(() => window.__frames);
    } finally {
      await context.close();
    }
  }
  const final = (frames) => frames[frames.length - 1];
  const widths = (frames) => new Set(frames.map((one) => Math.round(one[0])));
  const opacities = (frames) => new Set(frames.map((one) => one[1]));
  const calm = seen.reduce;
  const full = seen["no-preference"];
  expect(final(calm)[0]).toBeCloseTo(final(full)[0], 0);
  expect(final(calm)[1]).toBe(1);
  // Less motion: one width throughout, and a fade on the way, not a snap.
  expect(widths(calm).size, JSON.stringify(calm)).toBe(1);
  expect(opacities(calm).size, JSON.stringify(calm)).toBeGreaterThan(2);
  // Motion: it grows to its length over several frames.
  expect(widths(full).size, JSON.stringify(full)).toBeGreaterThan(2);
});

// The apps, their data and the scripts that measured them are published
// whole (review.repo): an excerpt's file and lines lead to that file
// there, pinned to the commit the review was cut from, and the page says
// where to get them all to run.
const pinnedHref = (one, excerpt) => `${review.repo.href.replace("/tree/", "/blob/")}/${one.source.root.replace(/^review:/u, "")}/${excerpt.file}#L${excerpt.lines.replace("-", "-L")}`;

test("every excerpt links to its whole file in the published apps, at one commit", () => {
  expect(review.repo.sha).toMatch(/^[0-9a-f]{40}$/u);
  expect(review.repo.href).toBe(`https://github.com/hal-c2/ui-framework-review/tree/${review.repo.sha}`);
  for (const feature of review.features) {
    for (const [id, excerpt] of Object.entries(feature.excerpts)) {
      const one = review.frameworks.find((framework) => framework.id === id);
      expect(excerpt.href, `${feature.id} ${id}`).toBe(pinnedHref(one, excerpt));
    }
  }
  for (const one of review.frameworks) {
    for (const excerpt of one.prose.shows ?? []) expect(excerpt.href, `${one.id} shows ${excerpt.n}`).toBe(pinnedHref(one, excerpt));
  }
});

test("with no script, the review leads to its apps to run, and each excerpt to its file", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await expect(page.getByRole("main").getByRole("link", { name: "Run it yourself", exact: true })).toHaveAttribute("href", review.repo.href);
    const code = page.getByRole("region", { name: "The code of each picked framework", exact: true });
    const feature = review.features[0];
    for (const id of review.picked) {
      const excerpt = feature.excerpts[id];
      if (excerpt === undefined) continue;
      await expect(code.getByRole("link", { name: `${excerpt.file}:${excerpt.lines}`, exact: true }).first(), id).toHaveAttribute("href", excerpt.href);
    }
    for (const one of review.frameworks.filter(({ id }) => review.picked.includes(id))) {
      const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
      for (const excerpt of one.prose.shows) {
        await expect(section.getByRole("link", { name: `${excerpt.file}:${excerpt.lines}`, exact: true }), one.id).toHaveAttribute("href", excerpt.href);
      }
    }
  } finally {
    await context.close();
  }
});

// The renderer sets (Site/ReviewRenderers.qml): a radio group, the GPU's
// chosen to start; each choice redraws the timed charts with that set's
// numbers alone and says under them how the set ran, and a framework the
// set has no number of is said to be not measured in it.
test("the renderer switch starts on the GPU and changes the charts and how they ran", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const radios = renderers(page).getByRole("radio");
    await expect(radios).toHaveText(SETS.map((set) => set.label));
    for (const [at, set] of SETS.entries()) await expect(radios.nth(at), set.id).toHaveAttribute("aria-checked", at === 0 ? "true" : "false");
    const timed = review.metrics.filter((metric) => !metric.counted);
    const counted = review.metrics.filter((metric) => metric.counted);
    const conditionsOf = (metric) => page.getByRole("region", { name: metric.label, exact: true }).locator('[data-object-name="reviewConditions"]');
    for (const set of SETS) {
      if (set.id !== FIRST) await showSet(page, set.id);
      await expect(renderers(page).getByRole("radio", { name: set.label, exact: true })).toHaveAttribute("aria-checked", "true");
      for (const metric of timed) {
        await expect.poll(() => barsOf(page, metric), `${set.id} ${metric.id}`).toEqual(measured(metric, review.picked, set.id));
        // And with the set's own numbers: each bar names its median, and
        // its whisker runs from the set's min to its max (against the
        // bar, which runs to the median on the same scale).
        await expect.poll(() => labelsOf(page, metric), `${set.id} ${metric.id}`).toEqual(namedValues(metric, review.picked, set.id));
        await expect.poll(() => spreadsOff(page, metric, set.id), `${set.id} ${metric.id}`).toEqual([]);
        // How the set ran the kinds picked, under each group drawn.
        const shown = conditionsOf(metric).filter({ visible: true });
        await expect(shown.first(), `${set.id} ${metric.id}`).toContainText(`${set.label}:`);
        if (set.native != null) await expect(shown.first(), `${set.id} ${metric.id}`).toContainText(within(set.native.env.split(" ")[0]));
        // How busy the machine was, and plainly when it was too busy.
        if (set.native?.load != null) {
          const range = `load average ${set.native.load}`;
          await expect(shown.first(), `${set.id} ${metric.id}`).toContainText(within(set.native.loaded ? `Measured on a loaded machine (${range})` : range));
          if (!set.native.loaded) await expect(shown.first(), `${set.id} ${metric.id}`).not.toContainText(within("loaded machine"));
        }
        if (set.native?.rerun != null) await expect(shown.first(), `${set.id} ${metric.id}`).toContainText(within(`the first run's load average was ${set.native.firstLoad}`));
        const missing = review.picked.filter((id) => valuesOf(metric, set.id)[id] == null).map(named);
        const said = page.getByRole("region", { name: metric.label, exact: true }).getByText(/^Not measured in this set: /u);
        if (missing.length > 0) await expect(said, `${set.id} ${metric.id}`).toHaveText(`Not measured in this set: ${missing.join(", ")}.`);
        else await expect(said, `${set.id} ${metric.id}`).toBeHidden();
      }
      // A count is the same in every set, and says nothing of one.
      for (const metric of counted) {
        await expect.poll(() => barsOf(page, metric), `${set.id} ${metric.id}`).toEqual(measured(metric, review.picked, set.id));
        await expect(conditionsOf(metric).filter({ visible: true }), metric.id).toHaveCount(0);
      }
    }
    // One stop on Tab, and the arrows move the choice along the row.
    await showSet(page, FIRST);
    // The page's focus is its own, drawn as a ring (as tests/watch.spec.js
    // reads it), so Tab goes there rather than the DOM's focus().
    const radios2 = renderers(page).getByRole("radio");
    const ringed = () => radios2.evaluateAll((all) => all.filter((one) => / 2px inset/u.test(one.style.boxShadow)).map((one) => one.getAttribute("aria-label")));
    for (let n = 0; (await ringed()).length === 0; n++) {
      expect(n, "Tab comes to the renderer switch").toBeLessThan(200);
      await page.keyboard.press("Tab");
    }
    expect(await ringed(), "Tab comes to the chosen set").toEqual([labelOf(FIRST)]);
    await page.keyboard.press("Tab");
    await expect.poll(ringed, { message: "the next Tab leaves the row: it is one stop" }).toEqual([]);
    await page.keyboard.press("Shift+Tab");
    await expect.poll(ringed).toEqual([labelOf(FIRST)]);
    await page.keyboard.press("ArrowRight");
    await expect(renderers(page).getByRole("radio", { name: SETS[1].label, exact: true })).toHaveAttribute("aria-checked", "true");
    await expect.poll(ringed, { message: "the arrow moves the ring with the choice" }).toEqual([SETS[1].label]);
  } finally {
    await context.close();
  }
});

// A framework that runs natively and on the web is two entries, one in
// each group, each naming the other.
test("a framework on both platforms is in both groups, and each names the other", async ({ browser }) => {
  const pairs = review.frameworks.filter((one) => (one.pair ?? []).some((id) => kindOf(id) !== one.kind));
  expect(pairs.map((one) => one.id)).toEqual(expect.arrayContaining(["dioxus", "dioxus-desktop", "ljos", "ljos-web"]));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    // A click on a picked framework unpicks it: each is picked once.
    const on = new Set(review.picked);
    const pick = async (one) => {
      if (on.has(one.id)) return;
      on.add(one.id);
      await picker.getByRole("button", { name: one.name, exact: true }).click();
    };
    for (const one of pairs) {
      const group = picker.getByRole("group", { name: one.kind === "web" ? "Web" : "Native", exact: true });
      await expect(group.getByRole("button", { name: one.name, exact: true }), one.id).toBeVisible();
      await pick(one);
      const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
      for (const [kind, group] of [["native", "native apps"], ["web", "web apps"]]) {
        const other = one.pair.filter((id) => kindOf(id) === kind).map(named).join(", ");
        const said = section.getByText(`Also among the ${group}: `).filter({ visible: true });
        if (other === "") await expect(said, `${one.id} ${kind}`).toHaveCount(0);
        else await expect(section.getByText(`Also among the ${group}: ${other}.`, { exact: true }), `${one.id} ${kind}`).toBeVisible();
      }
    }
    // Another way to build a framework for the same platform is named in
    // its own group's words, not as the other platform's.
    const same = review.frameworks.filter((one) => (one.pair ?? []).some((id) => kindOf(id) === one.kind));
    expect(same.map((one) => one.id)).toEqual(expect.arrayContaining(["qt", "cxx-qt", "qt-bridge"]));
    for (const one of same) {
      await pick(one);
      const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
      const group = one.kind === "web" ? "web apps" : "native apps";
      const other = one.pair.filter((id) => kindOf(id) === one.kind).map(named).join(", ");
      await expect(section.getByText(`Also among the ${group}: ${other}.`, { exact: true }), one.id).toBeVisible();
    }
    // What an entry could not do of the spec, it says.
    for (const one of review.frameworks.filter((framework) => (framework.missing ?? []).length > 0)) {
      await pick(one);
      const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
      await expect(section.locator('[data-object-name="reviewMissing"]'), one.id).toContainText(one.missing[0]);
    }
  } finally {
    await context.close();
  }
});

// The renderer checked is the one whose numbers are shown, or the page
// says which stand in: while the later data comes the first set's stand
// in, and if it does not come the choice goes back to the first set.
test("a renderer whose numbers are not in yet says the first set's stand in, and goes back if they fail", async ({ browser }) => {
  const other = SETS.find((set) => set.id !== FIRST);
  test.skip(other === undefined, "one renderer set only");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    let release = () => {};
    const held = new Promise((resolve) => (release = resolve));
    let fail = true;
    await page.route("**/assets/review-later-*.js", async (request) => {
      await held;
      if (fail) await request.abort();
      else await request.continue();
    });
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const radio = (set) => renderers(page).getByRole("radio", { name: labelOf(set), exact: true });
    await showSet(page, other.id);
    await expect(radio(other.id)).toHaveAttribute("aria-checked", "true");
    const pending = page.locator('[data-object-name="reviewPending"]');
    await expect(pending).toHaveText(`The numbers of ${labelOf(other.id)} are loading; until they come, these are ${labelOf(FIRST)}'s.`);
    release();
    await expect(radio(FIRST)).toHaveAttribute("aria-checked", "true");
    await expect(pending).toHaveText("The other renderer sets' numbers did not load. Choose one again to try again.");
    fail = false;
    await showSet(page, other.id);
    await expect(radio(other.id)).toHaveAttribute("aria-checked", "true");
    await expect(pending).toBeHidden();
  } finally {
    await context.close();
  }
});

// A later load the table asked for, on the first set, that fails says
// nothing of renderers: none was chosen.
test("a failed later load the table asked for leaves the renderer switch quiet", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    let asked = 0;
    await page.route("**/assets/review-later-*.js", (request) => {
      asked += 1;
      return request.abort();
    });
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(page.locator('[data-object-name="reviewPending"]')).toBeHidden();
    await expect(renderers(page).getByRole("radio", { name: labelOf(FIRST), exact: true })).toHaveAttribute("aria-checked", "true");
  } finally {
    await context.close();
  }
});

// The table says how the shown set ran its rows, as the charts do under
// their bars: a loaded machine's warning stands with it too.
test("the table says how the shown set ran, its load with it", async ({ browser }) => {
  const Review = await import("../bundle/Site/logic/review.ts");
  const native = review.frameworks.find((one) => one.kind === "native");
  const web = review.frameworks.find((one) => one.kind === "web");
  const loaded = { ...review, sets: [{ id: "x", label: "Software", native: { renderer: "llvmpipe", env: "E=1", runs: "4", load: "5.5–63.9", loaded: true } }] };
  const said = Review.tableConditions(loaded, "x", [native.id, web.id]);
  expect(said).toHaveLength(2);
  expect(said[0]).toContain("Measured on a loaded machine (load average 5.5–63.9).");
  expect(said[1]).toBe("Software: the web apps have not run in this set yet.");
  expect(Review.tableConditions(loaded, "x", [native.id])).toHaveLength(1);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const lines = page.locator('[data-object-name="reviewTableConditions"]');
    await expect(lines).toHaveCount(0);
    await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
    const expected = Review.tableConditions(review, FIRST, review.picked);
    await expect(lines).toHaveCount(expected.length);
    for (const [at, text] of expected.entries()) await expect(lines.nth(at)).toContainText(within(text));
  } finally {
    await context.close();
  }
});

// A framework a set measured only in its separate run, as an anchor, has
// no bar there until an entry of that run is picked: the chart names it.
test("an anchor measured only in the separate run is said not measured", async () => {
  const Review = await import("../bundle/Site/logic/review.ts");
  const [anchor, entry] = review.frameworks.filter((one) => one.kind === "native");
  const value = { median: 10, min: 9, max: 11, runs: 4 };
  const metric = {
    id: "m", label: "M", unit: "ms", values: {}, separate: { [anchor.id]: value, [entry.id]: value },
    groups: [{ kind: "native", how: "", command: "" }, { kind: "native", how: "", command: "", apart: true, anchors: [anchor.id] }],
  };
  expect(Review.unmeasured(review, metric, [anchor.id])).toEqual([anchor.name]);
  // Beside an entry of that run it has its bar there.
  expect(Review.unmeasured(review, metric, [anchor.id, entry.id])).toEqual([]);
  expect(Review.unmeasured(review, { ...metric, values: { [anchor.id]: value } }, [anchor.id, entry.id])).toEqual([]);
});

// How busy the machine was (Site/logic/review.ts), over sets that say
// each case: a quiet one, a loaded one, and one rerun after a loaded
// first run, whose rerun may itself be loaded.
test("a set measured on a loaded machine says so, and a rerun names its first run's load", async () => {
  const Review = await import("../bundle/Site/logic/review.ts");
  const native = { renderer: "llvmpipe", env: "LIBGL_ALWAYS_SOFTWARE=1", runs: "4" };
  const withSet = (one) => ({ ...review, sets: [{ id: "x", label: "Software", ...one }] });
  const quiet = Review.conditions(withSet({ native: { ...native, load: "3.6–7.9" } }), "x", "native");
  expect(quiet).toContain("load average 3.6–7.9");
  expect(quiet).not.toContain("loaded");
  const loaded = Review.conditions(withSet({ native: { ...native, load: "5.5–63.9", loaded: true } }), "x", "native");
  expect(loaded).toContain("Measured on a loaded machine (load average 5.5–63.9).");
  const rerun = Review.conditions(withSet({ native: { ...native, load: "2.1–9.0", rerun: "the first run shared the machine with other lanes' test runs", firstLoad: "1.7–43.2" } }), "x", "native");
  expect(rerun).toContain("load average 2.1–9.0");
  expect(rerun).not.toContain("Measured on a loaded machine");
  expect(rerun).toContain("Rerun once: the first run shared the machine with other lanes' test runs; the first run's load average was 1.7–43.2.");
  const both = Review.conditions(withSet({ native: { ...native, load: "4.0–22.0", loaded: true, rerun: "why", firstLoad: "1.7–43.2" } }), "x", "native");
  expect(both).toContain("Measured on a loaded machine (load average 4.0–22.0).");
  expect(both).toContain("the first run's load average was 1.7–43.2");
  // The data says it as the aggregate does: a pass over 15 is loaded.
  for (const set of review.sets) {
    if (set.native?.load == null) continue;
    const [, max] = set.native.load.split("–").map(Number);
    expect(set.native.loaded === true, set.id).toBe(max > 15);
  }
});

// An entry a separate run added (aggregate2.py's supplements) stands
// beside that run's anchors, in a group of its own, never among the main
// run's numbers; the table gives that run's rows their own names.
test("an entry measured in a separate run stands beside that run's anchors", async ({ browser }) => {
  const set = SETS.find((one) => (one.native?.apart?.added ?? []).length > 0);
  test.skip(set === undefined, "no set has a separate run");
  const { added, anchors, load, loaded } = set.native.apart;
  const one = review.frameworks.find((framework) => framework.id === added[0]);
  const heading = `Measured in a separate run with ${anchors.map(named).join(" and ")} repeated alongside`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    if (set.id !== FIRST) await showSet(page, set.id);
    await page.getByRole("group", { name: "Frameworks to compare", exact: true }).getByRole("button", { name: one.name, exact: true }).click();
    for (const metric of review.metrics.filter((timed) => timed.apart?.[set.id]?.values[one.id] != null)) {
      const chart = page.getByRole("region", { name: metric.label, exact: true });
      const apart = page.getByRole("list", { name: `${metric.label}, native apps in a separate run, ${metric.unit}`, exact: true });
      const values = metric.apart[set.id].values;
      const ids = [...metric.apart[set.id].anchors, one.id];
      await expect.poll(() => namesIn(apart), metric.id).toEqual(ids.map(named));
      await expect.poll(async () => (await apart.getByRole("listitem").evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")))), metric.id).toEqual(ids.map((id) => `${named(id)}: ${saidOf(values[id].median, metric.unit)}${values[id].stat === undefined ? "" : ` ${values[id].stat}`}`));
      await expect(chart.getByText(heading, { exact: true }), metric.id).toBeVisible();
      // Not among the main run's, nor said to be unmeasured there.
      const native = metric.groups.find((group) => group.kind === "native");
      expect(await namesIn(groupOf(page, metric, native)), metric.id).not.toContain(one.name);
      await expect(chart.getByText(/^Not measured in this set: /u).filter({ hasText: one.name }), metric.id).toHaveCount(0);
      // How the separate run ran, under its group: the last conditions.
      const said = chart.locator('[data-object-name="reviewConditions"]').filter({ visible: true }).last();
      await expect(said, metric.id).toContainText(within(`${set.label}, a separate run:`));
      await expect(said, metric.id).toContainText(within(loaded ? `Measured on a loaded machine (load average ${load})` : `load average ${load}`));
      await expect(said, metric.id).toContainText(within("not with the main run's numbers"));
    }
    // The table: its row and the anchors', each "…, separate run".
    await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
    const table = page.getByRole("table", { name: "The numbers of the picked frameworks", exact: true });
    const picked = [...review.picked, one.id];
    const rows = [...picked.map((id) => (id === one.id ? `${one.name}, separate run` : named(id))), ...anchors.map((id) => `${named(id)}, separate run`)];
    await expect(table.getByRole("rowheader")).toHaveText([...rows, ...rowsOf(picked).slice(picked.length)]);
    const timed = review.metrics.find((metric) => metric.apart?.[set.id]?.values[one.id] != null);
    const value = timed.apart[set.id].values[anchors[0]];
    await expect(table.getByRole("row", { name: new RegExp(`^${named(anchors[0])}, separate run\\b`, "u") })).toContainText(`${value.median}`);
    await expect(page.locator('[data-object-name="reviewTableConditions"]').filter({ hasText: within(`${set.label}, a separate run:`) })).toHaveCount(1);
  } finally {
    await context.close();
  }
});

// Each entry's picture is the published repository's, in the page's
// scheme, fetched only when a reader comes to it.
for (const colorScheme of ["light", "dark"]) {
  test(`each entry shows its screenshot in ${colorScheme}, with alt text, lazily`, async ({ browser }) => {
    // An entry the repository has not published a picture of has none;
    // most have one.
    const shown = review.frameworks.filter((one) => one.screenshot !== undefined);
    expect(shown.length).toBeGreaterThan(review.frameworks.length / 2);
    for (const one of shown) expect(one.screenshot[colorScheme], one.id).toMatch(/^https:\/\/hal-c2\.github\.io\/ui-framework-review\/screenshots\/[a-z-]+\/(light|dark)\.png$/u);
    const context = await browser.newContext({ colorScheme, viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      // The pictures are the repository's site's, not the page's: no test
      // reaches it, so none is fetched.
      await page.route("https://hal-c2.github.io/**", (request) => request.fulfill({ status: 204 }));
      await page.goto(route);
      await page.waitForSelector(hydrated);
      const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
      for (const one of review.frameworks.filter(({ id }) => !review.picked.includes(id))) await picker.getByRole("button", { name: one.name, exact: true }).click();
      for (const one of review.frameworks.filter((framework) => framework.screenshot === undefined)) {
        const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
        await expect(section, one.id).toBeAttached();
        await expect(section.getByRole("img", { name: /: the inbox app, (light|dark)$/u }), one.id).toHaveCount(0);
      }
      for (const one of shown) {
        const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
        // One captured in a scheme alone stands in for the other, named
        // for the scheme it shows.
        const captured = one.screenshot[colorScheme].endsWith("/dark.png") ? "dark" : "light";
        const shot = section.getByRole("img", { name: `${one.name}: the inbox app, ${captured}`, exact: true });
        await expect(shot, one.id).toBeAttached();
        await expect(shot, one.id).toHaveAttribute("src", one.screenshot[colorScheme]);
        await expect(shot, one.id).toHaveAttribute("loading", "lazy");
        await expect(section.getByRole("img", { name: /: the inbox app, (light|dark)$/u }).filter({ visible: true }), one.id).toHaveCount(1);
      }
    } finally {
      await context.close();
    }
  });
}

// A web entry runs, as measured, in the reader's own browser.
// Firefox's rows (Site/logic/review.ts), over a review that has them:
// the aggregate may not, so the rows are checked on its data with a
// Firefox run and numbers added, in the first load and in the later one.
test("a picked web framework Firefox measured gets a row of its own", async () => {
  const Review = await import("../bundle/Site/logic/review.ts");
  const web = review.frameworks.find((one) => one.kind === "web");
  const native = review.frameworks.find((one) => one.kind === "native");
  const timedOne = review.metrics.find((metric) => !metric.counted);
  const countedOne = review.metrics.find((metric) => metric.counted);
  const value = { median: 41, min: 39, max: 45, runs: 5 };
  const firefox = { browser: "Firefox", renderer: "WebRender", version: "140.0", runs: "5" };
  const metrics = review.metrics.map((metric) => (metric === timedOne ? { ...metric, firefox: { [web.id]: value } } : metric));
  const withFirefox = { ...review, firefox, metrics };
  const picked = [native.id, web.id];

  // None without a Firefox run, and none for a native framework.
  const withoutFirefox = { ...review, firefox: undefined, metrics: review.metrics.map((metric) => ({ ...metric, firefox: undefined })) };
  expect(Review.linesOf(withoutFirefox, picked).map((line) => line.name)).toEqual(picked.map(named));
  const lines = Review.linesOf(withFirefox, picked);
  expect(lines.map((line) => line.name)).toEqual([...picked.map(named), `${named(web.id)}, Firefox`]);
  const row = lines[2];
  expect(row).toEqual({ id: web.id, name: `${named(web.id)}, Firefox`, firefox: true, apart: false });
  expect(Review.lineCell(metrics.find((metric) => metric.id === timedOne.id), row, FIRST)).toBe("41 (39–45, 5 runs)");
  // A count is the same in any browser: Firefox's row shows the one number.
  const counted = Review.inFirefox(countedOne);
  expect(counted.values).toEqual(countedOne.values ?? {});
  expect(Review.lineCell(countedOne, row, FIRST)).toBe(Review.cell((countedOne.values ?? {})[web.id]));
  expect(Review.lineName(withFirefox, row, FIRST)).toMatch(new RegExp(`^${named(web.id)}, Firefox 41 \\(39–45, 5 runs\\)`, "u"));
  expect(Review.firefoxConditions(withFirefox)).toBe("Firefox 140.0 ran the web apps beside the sets, on WebRender. 5 sessions of each app; the table says how many runs each number is of. Its numbers are rows of the table.");
  expect(Review.firefoxConditions(withoutFirefox)).toBe("");

  // Firefox's numbers left for the later load: no row until they are in.
  const firstLoad = { ...review, firefox, metrics: review.metrics.map((metric) => ({ ...metric, firefox: undefined })) };
  expect(Review.linesOf(firstLoad, picked).map((line) => line.name)).toEqual(picked.map(named));
  const later = Review.laterOf({ sets: {}, firefox: { [timedOne.id]: { [web.id]: value } }, apart: {}, prose: {}, excerpts: {} });
  expect(Review.linesOf(firstLoad, picked, later).map((line) => line.name)).toEqual([...picked.map(named), `${named(web.id)}, Firefox`]);
  expect(Review.lineCell(firstLoad.metrics.find((metric) => metric.id === timedOne.id), row, FIRST, later)).toBe("41 (39–45, 5 runs)");
});

// The note on Firefox's rows stands with the table only once it has
// one: none with only native frameworks picked.
test("the Firefox note comes with a Firefox row, not before", async ({ browser }) => {
  test.skip(review.firefox === undefined, "no Firefox run in the data");
  const web = review.frameworks.find((one) => one.kind === "web" && review.metrics.some((metric) => metric.firefox?.[one.id] != null));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    for (const id of review.picked) expect(kindOf(id), id).toBe("native");
    await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
    const table = page.getByRole("table", { name: "The numbers of the picked frameworks", exact: true });
    await expect(table).toBeVisible();
    const note = page.getByText(/ ran the web apps beside the sets, /u);
    await expect(note).toBeHidden();
    await page.getByRole("group", { name: "Frameworks to compare", exact: true }).getByRole("button", { name: web.name, exact: true }).click();
    await expect(table.getByRole("rowheader", { name: `${web.name}, Firefox`, exact: true })).toBeVisible();
    await expect(note).toBeVisible();
  } finally {
    await context.close();
  }
});

test("each web entry links to its build to run in the browser", async ({ browser }) => {
  for (const one of review.frameworks) {
    if (one.kind === "web") expect(one.run, one.id).toMatch(/^https:\/\/hal-c2\.github\.io\/ui-framework-review\/run\/[a-z-]+\/$/u);
    else expect(one.run, one.id).toBeUndefined();
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
    for (const one of review.frameworks.filter(({ id }) => !review.picked.includes(id))) await picker.getByRole("button", { name: one.name, exact: true }).click();
    for (const one of review.frameworks) {
      const section = page.getByRole("region", { name: `${one.name}, by a fan`, exact: true });
      const run = section.getByRole("link", { name: `Run ${one.name} in your browser`, exact: true });
      if (one.kind === "web") await expect(run, one.id).toHaveAttribute("href", one.run);
      else await expect(run, one.id).toHaveCount(0);
    }
  } finally {
    await context.close();
  }
});
