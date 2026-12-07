// The framework review's numbers over time and its foot (features/review.feature):
// the Over time tab draws a line per picked entry through the commits
// that measured the mail app (bundle/Review/review-history.json), the
// lines following the pick; each framework's words stand in a section of
// their own at the page's foot, after the pictures, with its pros and
// cons and what it cannot do (yet), each gap saying why with its sources.
//
// The shipped words have no pros, cons or gaps yet, and the shipped code
// names no .ljos file yet: the scenarios that read them hand the page the
// placeholder fixtures (tests/fixtures/review-gaps.json,
// review-prose.json) and a step renamed .ljos, in the rest of the review
// as the browser fetches it. Nothing of them reaches the shipped data.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const historyFile = JSON.parse(readFileSync(join(here, "bundle/Review/review-history.json"), "utf8"));
const gaps = JSON.parse(readFileSync(join(here, "tests/fixtures/review-gaps.json"), "utf8"));
const prose = JSON.parse(readFileSync(join(here, "tests/fixtures/review-prose.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const charted = review.metrics.length > 0;
const named = (id) => review.frameworks.find((one) => one.id === id).name;
const PICK = ["ljos", "qtquick", "egui", "slint", "flutter"].filter((id) => review.frameworks.some((one) => one.id === id));
const visible = (page, name) => page.locator(`[data-object-name="${name}"]`).filter({ visible: true });
const History = () => import("../bundle/Site/logic/history.ts");

// The rest of the review as a module the build wrote (Site/later.js's
// review-later chunk), its data changed by `change` before the page
// reads it. The chunk is a JSON module: its exports are its data's.
async function changeLater(page, change) {
  await page.route(/\/review-later-[^/]*\.js(\?.*)?$/u, async (request) => {
    const response = await request.fetch();
    const text = await response.text();
    const module = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
    const data = structuredClone(module.default);
    change(data);
    const named = Object.keys(data)
      .filter((key) => /^[A-Za-z_$][\w$]*$/u.test(key) && key !== "default")
      .map((key) => `export const ${key} = data[${JSON.stringify(key)}];`);
    await request.fulfill({ response, contentType: "text/javascript", body: `const data = ${JSON.stringify(data)};\n${named.join("\n")}\nexport default data;\n` });
  });
}

async function live(browser, { at = `${route}?compare=${PICK.join(",")}`, later, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  await page.route("https://hal-c2.github.io/**", (request) => request.fulfill({ status: 204 }));
  if (later !== undefined) await changeLater(page, later);
  await page.goto(at);
  await page.waitForSelector(hydrated);
  await expect(visible(page, "reviewWaiting")).toHaveCount(0, { timeout: 30_000 });
  return { context, page };
}

const picker = (page) => page.getByRole("group", { name: "Frameworks to compare", exact: true });
const lines = (page) => visible(page, "reviewHistoryLine").evaluateAll((all) => all.map((one) => one.textContent));

async function overTime(page) {
  await page.getByRole("tablist", { name: "The numbers", exact: true }).getByRole("tab", { name: "Over time", exact: true }).click();
  await expect(visible(page, "reviewHistoryLoading")).toHaveCount(0, { timeout: 30_000 });
  await expect(visible(page, "reviewHistoryWaiting")).toHaveCount(0, { timeout: 30_000 });
}

// The lines the page should draw for a pick: each picked entry with a
// number at one of the mail app's commits at least, for the first chart
// and the GPU's pass, every kind's.
async function expectedLines(picked) {
  const H = await History();
  const metric = review.metrics[0];
  const shown = review.frameworks.filter((one) => picked.includes(one.id));
  return metric.groups.flatMap((group) => H.linesOf(historyFile, shown, picked, group.kind, metric.id, review.passes[0].id).map(({ name }) => name));
}

test.describe("the numbers over time", () => {
  test.skip(!charted, "the review's commit has no results");

  test("the Over time tab draws a line per picked entry, and the lines follow the pick", async ({ browser }) => {
    const { context, page } = await live(browser);
    // A series the chart refuses throws as it is handed its values, and
    // the chart is drawn with no line: the list under it would not say so.
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      // Nothing of it is fetched until a reader asks.
      await expect(visible(page, "reviewHistoryGroup")).toHaveCount(0);
      await overTime(page);
      await expect(page.locator('[data-object-name="reviewHistoryDrawn"]').first()).toBeAttached({ timeout: 30_000 });
      const before = await expectedLines(PICK);
      expect(before.length).toBeGreaterThan(1);
      await expect.poll(async () => (await lines(page)).map((text) => text.slice(0, text.indexOf(":")))).toEqual(before);
      expect(errors).toEqual([]);
      // A chart whose numbers are all above nothing says its axis is
      // logarithmic; one with a zero keeps a linear axis and says nothing.
      const H = await History();
      const metric = review.metrics[0];
      const shown = review.frameworks.filter((one) => PICK.includes(one.id));
      const logs = metric.groups.filter((group) => H.logScale(H.linesOf(historyFile, shown, PICK, group.kind, metric.id, review.passes[0].id))).length;
      await expect(visible(page, "reviewHistoryLogScale")).toHaveCount(logs);
      // Each line says its unit.
      for (const text of await lines(page)) expect(text).toContain(review.metrics[0].unit);
      // An entry with a line taken out of the pick takes its line with it.
      const out = PICK.find((id) => before.includes(named(id)) && id !== "ljos");
      await picker(page).getByRole("checkbox", { name: named(out), exact: true }).click();
      const after = await expectedLines(PICK.filter((id) => id !== out));
      expect(after.length).toBe(before.length - 1);
      await expect.poll(async () => (await lines(page)).length).toBe(after.length);
      expect((await lines(page)).some((text) => text.startsWith(`${named(out)}:`))).toBe(false);
      // Each commit links to its commit in the review's repository.
      const commits = await visible(page, "reviewHistoryCommit").evaluateAll((all) => all.map((one) => one.querySelector("a")?.getAttribute("href") ?? ""));
      expect(commits).toEqual(H.commitsOf(historyFile).map(({ href }) => href));
      for (const href of commits) expect(href).toMatch(/^https:\/\/github\.com\/hal-c2\/ui-framework-review\/commit\/[0-9a-f]{40}$/u);
      if (historyFile.points.some((point) => point.app !== historyFile.app)) await expect(visible(page, "reviewHistoryOtherApp")).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  test("the chart is handed numbers only, a missing one not a number, and a phone's axis short days", async () => {
    const H = await History();
    const metric = review.metrics[0];
    const shown = review.frameworks.filter((one) => PICK.includes(one.id));
    const drawn = metric.groups.flatMap((group) => H.linesOf(historyFile, shown, PICK, group.kind, metric.id, review.passes[0].id));
    for (const values of H.valuesOf(drawn)) for (const value of values) expect(typeof value).toBe("number");
    const missing = drawn.flatMap((line) => line.values).filter((value) => value === undefined).length;
    expect(H.valuesOf(drawn).flat().filter((value) => Number.isNaN(value)).length).toBe(missing);
    const days = H.daysIn(historyFile);
    const short = H.daysIn(historyFile, true);
    expect(short).toHaveLength(days.length);
    for (const [at, day] of short.entries()) expect(day).toBe(days[at].includes(" (") ? `#${days[at].slice(days[at].indexOf("(") + 1, -1)}` : days[at].slice(5));
  });

  test("a chart stands on a log axis where every number is above nothing, else on a linear one", async () => {
    const H = await History();
    const line = (values) => ({ id: "a", name: "A", values, first: 0, last: 0 });
    expect(H.logScale([line([12, undefined, 30000])])).toBe(true);
    expect(H.logScale([line([12, 30]), line([0, 4])])).toBe(false);
    expect(H.logScale([line([undefined])])).toBe(false);
    expect(H.logScale([])).toBe(false);
    expect(H.linesCode(2, true)).toContain("LogAxis {");
    expect(H.linesCode(2, true)).not.toContain("ValueAxis");
    expect(H.linesCode(2, false)).toContain("ValueAxis {");
    expect(H.linesCode(2, false)).not.toContain("LogAxis");
  });

  test("a history with no points says so, not that it did not load", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.route("https://hal-c2.github.io/**", (request) => request.fulfill({ status: 204 }));
      await page.route(/\/review-history-[^/]*\.js(\?.*)?$/u, (request) =>
        request.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify({ ...historyFile, points: [] })};\n` }),
      );
      await page.goto(`${route}?compare=${PICK.join(",")}`);
      await page.waitForSelector(hydrated);
      await expect(visible(page, "reviewWaiting")).toHaveCount(0, { timeout: 30_000 });
      await page.getByRole("tablist", { name: "The numbers", exact: true }).getByRole("tab", { name: "Over time", exact: true }).click();
      await expect(visible(page, "reviewHistoryEmpty")).toHaveCount(1, { timeout: 30_000 });
      await expect(visible(page, "reviewHistoryWaiting")).toHaveCount(0);
      await expect(visible(page, "reviewHistoryGroup")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("another chart from the Chart choice draws that chart's lines", async ({ browser }) => {
    const second = review.metrics[1];
    test.skip(second === undefined, "one chart only");
    const { context, page } = await live(browser);
    try {
      await overTime(page);
      await page.getByRole("group", { name: "Chart", exact: true }).getByRole("radio", { name: second.label, exact: true }).click();
      await expect(visible(page, "reviewHistoryGroup").first()).toContainText(second.label);
      const H = await History();
      const shown = review.frameworks.filter((one) => PICK.includes(one.id));
      const want = second.groups.flatMap((group) => H.linesOf(historyFile, shown, PICK, group.kind, second.id, review.passes[0].id).map(({ name }) => name));
      await expect.poll(async () => (await lines(page)).map((text) => text.slice(0, text.indexOf(":")))).toEqual(want);
    } finally {
      await context.close();
    }
  });

  for (const [width, scheme] of [
    [390, "dark"],
    [390, "light"],
  ]) {
    test(`at ${width} wide in ${scheme}, the chart fits and no line moves under reduced motion`, async ({ browser }) => {
      const { context, page } = await live(browser, { viewport: { width, height: 844 }, colorScheme: scheme, reducedMotion: "reduce" });
      try {
        await overTime(page);
        const drawn = page.locator('[data-object-name="reviewHistoryDrawnCalm"]').first();
        await expect(drawn).toBeAttached({ timeout: 30_000 });
        await expect(page.locator('[data-object-name="reviewHistoryDrawn"]')).toHaveCount(0);
        const box = await drawn.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      } finally {
        await context.close();
      }
    });
  }
});

test.describe("each framework at the page's foot", () => {
  test("each picked framework has a section after the pictures, with its words, pros and cons", async ({ browser }) => {
    const { context, page } = await live(browser, {
      later: (data) => {
        for (const [id, words] of Object.entries(prose)) if (data.words[id] !== undefined) Object.assign(data.words[id], { pros: words.pros, cons: words.cons });
      },
    });
    try {
      const families = review.families.filter((family) => family.entries.some((id) => PICK.includes(id)));
      const sections = visible(page, "reviewFramework");
      await expect(sections).toHaveCount(families.length, { timeout: 30_000 });
      expect(await sections.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")))).toEqual(families.map(({ name }) => name));
      // At the foot: after the numbers, the code and the pictures.
      const order = await page.evaluate(() => {
        const at = (name) => document.querySelector(`[data-object-name="${name}"]`)?.getBoundingClientRect().top ?? NaN;
        return { cards: at("reviewCard"), mime: at("reviewMime"), foot: at("reviewFrameworks") };
      });
      expect(order.foot).toBeGreaterThan(order.mime);
      expect(order.foot).toBeGreaterThan(order.cards);
      // The cards at the top keep no words.
      await expect(page.locator('[data-object-name="reviewCard"] [data-object-name="reviewProse"]')).toHaveCount(0);
      const ljos = sections.filter({ has: page.locator('[data-object-name="reviewPros"]') }).first();
      await expect(ljos).toHaveAttribute("aria-label", review.families.find(({ id }) => id === "ljos").name);
      await expect(ljos.locator('[data-object-name="reviewPros"]')).toContainText("Pros");
      await expect(ljos.locator('[data-object-name="reviewPros"] [data-object-name="reviewPoint"]')).toContainText(prose.ljos.pros[0].text);
      await expect(ljos.locator('[data-object-name="reviewPros"] a')).toHaveAttribute("href", prose.ljos.pros[0].sources[0]);
      await expect(ljos.locator('[data-object-name="reviewCons"] [data-object-name="reviewPoint"]')).toContainText(prose.ljos.cons[0].text);
    } finally {
      await context.close();
    }
  });

  test("a framework given only its pros and cons from the prose still has its section", async ({ browser }) => {
    const errors = [];
    const { context, page } = await live(browser, {
      later: (data) => {
        data.words.ljos = { pros: prose.ljos.pros, cons: prose.ljos.cons };
      },
    });
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      const ljos = visible(page, "reviewFramework").and(page.getByRole("group", { name: review.families.find(({ id }) => id === "ljos").name, exact: true }));
      await expect(ljos.locator('[data-object-name="reviewPros"] [data-object-name="reviewPoint"]')).toContainText(prose.ljos.pros[0].text, { timeout: 30_000 });
      await expect(ljos.locator('[data-object-name="reviewCons"] [data-object-name="reviewPoint"]')).toContainText(prose.ljos.cons[0].text);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("a section with two picked entries names whose summary is whose", async ({ browser }) => {
    const two = ["ljos", "ljos-web", "egui"].filter((id) => review.frameworks.some((one) => one.id === id));
    test.skip(two.length < 3, "the review has no second Ljós entry");
    const { context, page } = await live(browser, { at: `${route}?compare=${two.join(",")}` });
    try {
      const section = (id) => visible(page, "reviewFramework").and(page.getByRole("group", { name: review.families.find((family) => family.id === id).name, exact: true }));
      const ljos = section("ljos");
      await expect(ljos).toBeVisible({ timeout: 30_000 });
      const Review = await import("../bundle/Site/logic/review.ts");
      const summed = ["ljos", "ljos-web"].filter((id) => Review.summaryOf(review.frameworks.find((one) => one.id === id).summary) !== "").map(named);
      await expect(ljos.locator('[data-object-name="reviewSummary"]').filter({ visible: true })).toHaveCount(summed.length);
      const names = await ljos.locator('[data-object-name="reviewSummaryName"]').filter({ visible: true }).allTextContents();
      // Two picked entries: every shown summary is named, even when the
      // other entry's summary is all numbers and shows nothing.
      expect(names).toEqual(summed);
      // One picked entry: its summary needs no name.
      await expect(section("egui").locator('[data-object-name="reviewSummaryName"]').filter({ visible: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("on the page, two picked entries' one shown summary keeps its name when the other's is all numbers", async ({ browser }) => {
    const two = ["ljos", "ljos-web"].filter((id) => review.frameworks.some((one) => one.id === id));
    test.skip(two.length < 2, "the review has no second Ljós entry");
    const { context, page } = await live(browser, {
      at: `${route}?compare=${two.join(",")}`,
      later: (data) => {
        data.frameworks.ljos.summary = "It starts in 80 ms. It holds 40 MiB.";
        data.frameworks["ljos-web"].summary = "It runs in a browser tab.";
      },
    });
    try {
      const ljos = visible(page, "reviewFramework").and(page.getByRole("group", { name: review.families.find(({ id }) => id === "ljos").name, exact: true }));
      await expect(ljos.locator('[data-object-name="reviewSummary"]').filter({ visible: true })).toHaveText(["It runs in a browser tab."], { timeout: 30_000 });
      await expect(ljos.locator('[data-object-name="reviewSummaryName"]').filter({ visible: true })).toHaveText([named("ljos-web")]);
    } finally {
      await context.close();
    }
  });

  test("two picked entries keep their names when one summary is all numbers and shows nothing", async () => {
    const Review = await import("../bundle/Site/logic/review.ts");
    const family = { id: "ljos", name: "Ljós", entries: ["ljos", "ljos-web"] };
    const frameworks = [
      { id: "ljos", name: "Ljós", summary: "It starts in 80 ms. It holds 40 MiB." },
      { id: "ljos-web", name: "Ljós on the web", summary: "It runs in a browser tab." },
    ];
    const both = { frameworks };
    const summaries = Review.summariesOf(both, family);
    expect(summaries).toEqual([{ name: "Ljós on the web", text: "It runs in a browser tab." }]);
    expect(Review.summariesNamed(both, family), "one summary shown, two entries picked").toBe(true);
    expect(Review.summariesNamed({ frameworks: frameworks.slice(1) }, family), "one entry picked").toBe(false);
  });

  test("what a framework can't do (yet) says why, the framework or the entry, with its sources", async ({ browser }) => {
    const { context, page } = await live(browser, {
      later: (data) => {
        for (const [id, list] of Object.entries(gaps)) if (data.words[id] !== undefined) data.words[id].gaps = list;
      },
    });
    try {
      const section = visible(page, "reviewFramework").filter({ has: page.locator('[data-object-name="reviewGaps"]') });
      await expect(section.first()).toBeVisible({ timeout: 30_000 });
      const ljos = section.filter({ hasText: gaps.ljos[0].text }).first();
      await expect(ljos.locator('[data-object-name="reviewGaps"]')).toContainText("What the framework can't do (yet)");
      const a = ljos.locator('[data-object-name="reviewGap"]').filter({ has: page.locator('[data-object-name="reviewGapReasonA"]') });
      const b = ljos.locator('[data-object-name="reviewGap"]').filter({ has: page.locator('[data-object-name="reviewGapReasonB"]') });
      await expect(a).toHaveCount(1);
      await expect(b).toHaveCount(1);
      await expect(a.locator('[data-object-name="reviewGapReasonA"]')).toHaveText("The framework can't do this yet");
      await expect(b.locator('[data-object-name="reviewGapReasonB"]')).toHaveText("Not done in this entry");
      expect(await a.locator('[data-object-name="reviewGapWhy"] a').evaluateAll((all) => all.map((one) => one.getAttribute("href")))).toEqual(gaps.ljos[0].sources);
      expect(await b.locator('[data-object-name="reviewGapWhy"] a').evaluateAll((all) => all.map((one) => one.getAttribute("href")))).toEqual(gaps.ljos[1].sources);
      // A family with gaps no longer lists the old "does not do" beside them.
      await expect(ljos).not.toContainText(review.families.find(({ id }) => id === "ljos").words?.does_not_do?.[0] ?? "\u0000");
    } finally {
      await context.close();
    }
  });

  test("a Ljós excerpt named .ljos says so, coloured as Ljós", async ({ browser }) => {
    const [feature] = review.features;
    let renamed = "";
    const { context, page } = await live(browser, {
      later: (data) => {
        const steps = data.features.find(({ id }) => id === feature.id)?.paths?.ljos ?? [];
        const step = steps.find(({ file }) => /\.(qml|ljos)$/u.test(file)) ?? steps[0];
        if (step === undefined) return;
        step.file = step.file.replace(/\.[a-z]+$/u, ".ljos");
        step.lang = "ljos";
        renamed = step.file;
      },
    });
    try {
      test.skip(renamed === "", "no Ljós step in the first feature");
      await page.getByRole("tablist", { name: "Entry", exact: true }).getByRole("tab", { name: named("ljos"), exact: true }).click();
      const path = visible(page, "reviewPath");
      const where = path.locator('[data-object-name="reviewWhere"] a').filter({ hasText: renamed });
      await expect(where).toHaveCount(1);
      const card = path.locator('[data-object-name="codeCard"]').filter({ hasText: "Ljós" }).first();
      await expect(card).toBeVisible();
      await expect(card.locator(".tok-keyword").first()).toBeAttached();
    } finally {
      await context.close();
    }
  });
});
