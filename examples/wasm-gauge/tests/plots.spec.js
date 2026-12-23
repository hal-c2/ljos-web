// A native type's object lists, models and structured values, read from its
// Rust in a browser as on the desktop (ljos-ui
// features/language/native-types-on-the-web.feature).
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") page.problems.push(message.text());
  });
  await page.goto("/?scene=Plots");
  await page.waitForFunction(() => window.ready);
});

test.afterEach(async ({ page }) => {
  expect(page.problems).toEqual([]);
});

test("the objects declared inside are appended to the default list, through its hook", async ({ page }) => {
  const plot = await page.evaluate(() => {
    const plot = window.scene.plot;
    plot.measure();
    return { appended: plot.appended, count: plot.markCount, total: plot.markTotal, marks: plot.marks.length };
  });
  expect(plot).toEqual({ appended: 2, count: 2, total: 5, marks: 2 });
});

test("what an item's resources and data are given stays theirs, and only what is declared is the list's", async ({ page }) => {
  const given = await page.evaluate(() => {
    const { given, held, drawn } = window.scene;
    given.measure();
    return {
      marks: given.marks.length,
      appended: given.appended,
      total: given.markTotal,
      held: given.resources.includes(held),
      drawn: drawn.parent === given,
    };
  });
  expect(given).toEqual({ marks: 1, appended: 1, total: 7, held: true, drawn: true });
});

test("a paint that read a mark is painted again when the mark changes", async ({ page }) => {
  await expect.poll(() => page.evaluate(() => (window.scene.plot.measure(), window.scene.plot.paintedTotal))).toBe(5);
  await page.evaluate(() => {
    window.scene.a.value = 7;
  });
  await expect.poll(() => page.evaluate(() => (window.scene.plot.measure(), window.scene.plot.paintedTotal))).toBe(10);
});

test("a paint that read the list is painted again when a mark is taken out", async ({ page }) => {
  await expect.poll(() => page.evaluate(() => (window.scene.plot.measure(), window.scene.plot.paintedTotal))).toBe(5);
  await page.evaluate(() => {
    window.scene.plot.keepFirst();
  });
  await expect.poll(() => page.evaluate(() => (window.scene.plot.measure(), window.scene.plot.paintedTotal))).toBe(2);
});

test("a model is read through the Rust model API", async ({ page }) => {
  const plot = await page.evaluate(() => {
    const plot = window.scene.plot;
    plot.measure();
    return { rows: plot.rows, days: plot.dayTotal };
  });
  expect(plot).toEqual({ rows: 2, days: 5 });
});

test("rows appended to a ListModel reach a Rust listener as rows inserted", async ({ page }) => {
  const plot = await page.evaluate(() => {
    const plot = window.scene.plot;
    plot.addDay();
    plot.measure();
    return { inserted: plot.inserted, rows: plot.rows, days: plot.dayTotal };
  });
  expect(plot).toEqual({ inserted: 1, rows: 3, days: 14 });
});

test("a structured value comes to Rust as data", async ({ page }) => {
  expect(await page.evaluate(() => (window.scene.plot.measure(), window.scene.plot.infoSummary))).toBe("week:3:true");
});

test("an item's plain objects are its resources, and its children all it holds", async ({ page }) => {
  const chart = await page.evaluate(() => {
    const chart = window.scene.chart;
    chart.measure();
    return { series: chart.seriesCount, children: chart.childCount, labels: chart.labels };
  });
  expect(chart).toEqual({ series: 2, children: 3, labels: "a,b" });
});

test("a property the type narrowed is Rust's to give, and a script's write is refused", async ({ page }) => {
  const chart = await page.evaluate(() => {
    const chart = window.scene.chart;
    chart.measure();
    const before = chart.implicitHeight;
    const refused = [];
    for (const name of ["implicitHeight", "seriesCount", "implicitWidth"]) {
      try {
        chart[name] = 7;
      } catch (error) {
        refused.push(String(error));
      }
    }
    return { before, after: chart.implicitHeight, width: chart.implicitWidth, refused };
  });
  const refused = (name) => `TypeError: Cannot assign to read-only property "${name}"`;
  expect(chart).toEqual({ before: 40, after: 40, width: 7, refused: [refused("implicitHeight"), refused("seriesCount")] });
});

test("a change hook hears each property's first value, and later ones", async ({ page }) => {
  // label, top, shown, values, names and axis: each given a value that is
  // not its Default.
  expect(await page.evaluate(() => window.scene.first.changes)).toBe(6);
  const after = await page.evaluate(() => {
    window.scene.first.values = [3];
    window.scene.first.label = null;
    return window.scene.first.changes;
  });
  expect(after).toBe(8);
});

test("a value is a number as JavaScript's Number makes it, and never throws", async ({ page }) => {
  const numbers = await page.evaluate(() => {
    const plot = window.scene.plot;
    return [true, null, "3", "", "x", {}, 2.5, Symbol("s")].map((v) => String(plot.number(v)));
  });
  expect(numbers).toEqual(["1", "0", "3", "0", "NaN", "NaN", "2.5", "NaN"]);
});
