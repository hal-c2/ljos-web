// How the framework review lays itself out (features/review.feature):
// at a phone's width, a laptop's, a wide desktop's and a very wide one,
// light and dark, nothing runs past the window or is cut short, the
// intro reads at a measure, a chart shows only what has a number, each
// link is given once, and every code line stands whole.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import AxeBuilder from "@axe-core/playwright";
import { staleWithout, unnumbered } from "../scripts/review-check.mjs";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const WIDTHS = [390, 1440, 2000, 2560];
const SCHEMES = ["light", "dark"];
const ZWSP = /​/gu;

// The page with every framework picked, so every chart, fan and excerpt
// is there to be laid out.
async function opened(browser, width, colorScheme) {
  const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(route);
  await page.waitForSelector(hydrated);
  return { context, page };
}
async function pickAll(page) {
  const picker = page.getByRole("group", { name: "Frameworks to compare", exact: true });
  for (const one of review.frameworks.filter(({ id }) => !review.picked.includes(id))) await picker.getByRole("button", { name: one.name, exact: true }).click();
  await expect(page.getByRole("region", { name: /, by a fan$/u })).toHaveCount(review.frameworks.length);
}

// What stands past the window's right edge, or left of its left one,
// that the window does not clip away: a box inside a scroller (the
// table, which scrolls sideways on its own) is judged by the scroller,
// itself one of the boxes looked at; the code panes have nothing to
// scroll, which the test asks of them on its own.
const PAST = () => {
  const width = document.documentElement.clientWidth;
  const clipped = (element) => {
    for (let up = element.parentElement; up !== null && up.id !== "app"; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (up.tagName === "QQ-FLICK" || style.overflowX === "auto" || style.overflowX === "scroll") return true;
      if (style.overflowX !== "visible" || style.clipPath !== "none") {
        const box = up.getBoundingClientRect();
        const own = element.getBoundingClientRect();
        if (own.left >= box.right || own.right <= box.left) return true;
      }
    }
    return false;
  };
  return [...document.querySelectorAll("#app *")]
    .filter((element) => {
      const box = element.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0 || getComputedStyle(element).visibility === "hidden") return false;
      return (box.right > width + 1 || box.left < -1) && !clipped(element);
    })
    .slice(0, 8)
    .map((element) => `${element.tagName} ${element.getAttribute("aria-label") ?? element.textContent.slice(0, 50)} (${Math.round(element.getBoundingClientRect().left)}–${Math.round(element.getBoundingClientRect().right)} of ${width})`);
};

// A plain text's lines as the runtime set them (QtQuick/Text.js), its
// text's own lines joined by the line breaks it chose.
const LINES = (selector) => [...document.querySelectorAll(selector)].filter((element) => element.getBoundingClientRect().width > 0).map((element) => (element.querySelector(".qq-text") ?? element).textContent.split("\n"));

// Where a wrapped text broke its lines, against what it says: a break
// stands at a space, or just after a `/`, `=`, `,` or `-`, never inside
// a word.
function midWord(lines, sources) {
  const flat = (text) => text.replace(ZWSP, "").replace(/\s+/gu, "");
  const joined = flat(lines.join(""));
  const source = sources.find((one) => flat(one) === joined);
  if (source === undefined) return [`no source for ${JSON.stringify(lines.join("⏎"))}`];
  const bad = [];
  let at = 0;
  const said = source.replace(ZWSP, "");
  for (const [index, line] of lines.entries()) {
    for (const char of line.replace(ZWSP, "")) {
      if (/\s/u.test(char)) {
        while (at < said.length && /\s/u.test(said[at])) at++;
        continue;
      }
      while (at < said.length && /\s/u.test(said[at])) at++;
      at++;
    }
    if (index === lines.length - 1) break;
    const atSpace = at < said.length && /\s/u.test(said[at]);
    const after = /[/=,\-]/u.test(said[at - 1] ?? "");
    if (!atSpace && !after) bad.push(`${line.slice(-12)}⏎${lines[index + 1].slice(0, 12)}`);
  }
  return bad;
}

// What each renderer set says under its charts and with the table.
async function conditionTexts() {
  const Review = await import("../bundle/Site/logic/review.ts");
  const said = [];
  for (const set of review.sets) for (const kind of ["native", "web"]) for (const apart of [false, true]) said.push(Review.conditions(review, set.id, kind, apart));
  return said.filter((one) => one !== "");
}

for (const width of WIDTHS) {
  for (const colorScheme of SCHEMES) {
    test(`at ${width} wide in ${colorScheme}, every framework picked, nothing runs past the window or is cut short`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        await pickAll(page);
        expect(await page.evaluate(PAST), "past the window").toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "the page scrolls sideways").toBe(true);
        // A bar's name stands whole, never elided.
        const labels = await page.locator('#app [role="listitem"]').evaluateAll((items) => items.map((item) => item.textContent));
        expect(labels.filter((text) => text.includes("…")), "an elided bar name").toEqual([]);
        // Every code pane holds its lines: none scrolls sideways.
        const panes = await page.evaluate(() =>
          [...document.querySelectorAll('#app [role="group"][aria-label^="Code: "] qq-flick')]
            .filter((flick) => flick.getBoundingClientRect().width > 0 && flick.scrollWidth > flick.clientWidth + 1)
            .map((flick) => `${flick.closest('[role="group"]').getAttribute("aria-label")}: ${flick.scrollWidth} in ${flick.clientWidth}`),
        );
        expect(panes, "a code line cut off").toEqual([]);
        // How each renderer set ran breaks between words.
        const sources = await conditionTexts();
        const lines = await page.evaluate(LINES, '[data-object-name="reviewConditions"]');
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.flatMap((one) => midWord(one, sources)), "a word broken").toEqual([]);
        // What a reader copies is the command as it runs: no break
        // character rides along in it.
        expect(lines.flat().filter((line) => line.includes("\u200b")), "a zero-width character in a copy").toEqual([]);
        await page.getByRole("button", { name: "Show the numbers as a table", exact: true }).click();
        const tabled = await page.evaluate(LINES, '[data-object-name="reviewTableConditions"]');
        expect(tabled.length).toBeGreaterThan(0);
        expect(tabled.flatMap((one) => midWord(one, sources)), "a word broken under the table").toEqual([]);
        expect(tabled.flat().filter((line) => line.includes("\u200b")), "a zero-width character in a copy under the table").toEqual([]);
        expect(await page.evaluate(PAST), "past the window, with the table").toEqual([]);
      } finally {
        await context.close();
      }
    });

    test(`at ${width} wide in ${colorScheme}, the review gives a reader all axe asks`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        const axe = createRequire(import.meta.resolve("@axe-core/playwright"))("axe-core");
        const source = `${axe.source}
;axe.configure({ checks: [{ id: "page-has-main", options: { selector: "main:not([role]), [role='main']", passForModal: false } }] });`;
        const { violations } = await new AxeBuilder({ page, axeSource: source })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          .disableRules(["scrollable-region-focusable"])
          .analyze();
        expect(violations.flatMap(({ id, help, nodes }) => nodes.map((node) => `${id}: ${help} — ${node.target.join(" ")}`))).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

// The intro reads at the body's size, its lines a reading measure long.
for (const width of [1440, 2560]) {
  test(`at ${width} wide the intro reads at the body's size, at most 80 characters a line`, async ({ browser }) => {
    const { context, page } = await opened(browser, width, "light");
    try {
      const of = (said) =>
        page.evaluate((said) => {
          const flat = (text) => text.replace(/\s+/gu, " ").trim();
          const found = [...document.querySelectorAll("#app .qq-text")].find((element) => flat(element.textContent) === flat(said));
          return found === undefined ? null : { size: getComputedStyle(found).fontSize, lines: found.textContent.split("\n").map((line) => line.length) };
        }, said);
      const intro = await of(review.intro.text);
      const body = await of(review.app.about);
      expect(intro, "the intro").not.toBeNull();
      expect(body, "the app's paragraph").not.toBeNull();
      expect(intro.size, "the intro's size").toBe(body.size);
      expect(Math.max(...intro.lines), "the intro's longest line").toBeLessThanOrEqual(80);
      expect(intro.lines.length, "the intro wraps").toBeGreaterThan(1);
    } finally {
      await context.close();
    }
  });
}

// A chart draws only what has a number: no group stands empty and no
// placeholder text stands in for a bar, with the frameworks picked to
// start and with every one.
test("no chart, group or placeholder stands for a number not there", async ({ browser }) => {
  const { context, page } = await opened(browser, 1440, "light");
  try {
    for (const all of [false, true]) {
      if (all) await pickAll(page);
      const text = await page.locator("#app").textContent();
      expect(text, all ? "every framework picked" : "as it opens").not.toMatch(/No bar for|No number yet/u);
      const empty = await page.evaluate(() =>
        [...document.querySelectorAll('#app [role="list"]')]
          .filter((list) => list.getBoundingClientRect().height > 0 && list.querySelectorAll('[role="listitem"]').length === 0)
          .map((list) => list.getAttribute("aria-label")),
      );
      expect(empty, all ? "every framework picked" : "as it opens").toEqual([]);
    }
  } finally {
    await context.close();
  }
});

// Each address is linked once where the page says where to find each
// framework, and every framework's site, docs and repository are there.
test("'Where to find each one' links each address once", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(route);
    const found = page.getByRole("region", { name: "Where to find each one", exact: true });
    const hrefs = await found.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    const twice = hrefs.filter((href, at) => hrefs.indexOf(href) !== at);
    expect(twice, "linked more than once").toEqual([]);
    const wanted = [...new Set(review.frameworks.flatMap((one) => [one.links.site, one.links.docs, one.links.repo]))].sort();
    expect([...new Set(hrefs)].sort()).toEqual(wanted);
  } finally {
    await context.close();
  }
});

// An address's name ("Qt Quick website and docs") stands inside its
// column on a phone: it wraps there rather than running past it.
for (const width of [320, 390]) {
  test(`at ${width} wide every address of 'Where to find each one' stands inside its column`, async ({ browser }) => {
    const { context, page } = await opened(browser, width, "light");
    try {
      const found = page.getByRole("region", { name: "Where to find each one", exact: true });
      await found.scrollIntoViewIfNeeded();
      const past = await found.evaluate((region) => {
        const edge = region.getBoundingClientRect();
        return [...region.querySelectorAll("a")]
          .map((link) => ({ text: link.textContent, box: link.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 && (box.right > edge.right + 1 || box.left < edge.left - 1))
          .map(({ text, box }) => `${text} (${Math.round(box.left)}–${Math.round(box.right)} of ${Math.round(edge.left)}–${Math.round(edge.right)})`);
      });
      expect(past, "an address past its column").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// The data the page is built from has a number for every entry a
// chart's group holds, or the group names it as left out until it is
// measured; scripts/review-data.mjs refuses to write it otherwise.
test("every entry of a chart's group has a number, or its group leaves it out", () => {
  expect(unnumbered(review)).toEqual([]);
  expect(staleWithout(review)).toEqual([]);
});

// The check itself, on data of its own: the page's data may be whole
// one day, and the check must still catch an entry left without a
// number, and a `without` that is out of date.
test("the data check names an entry with no number, and a stale left-out one", () => {
  const frameworks = [
    { id: "a", name: "A", kind: "native" },
    { id: "b", name: "B", kind: "native" },
    { id: "w", name: "W", kind: "web" },
  ];
  const metric = (values, without) => ({ id: "size", values, groups: [{ kind: "native", ...(without ? { without } : {}) }] });
  const of = (values, without) => ({ frameworks, metrics: [metric(values, without)] });
  const measuredA = { a: { median: 1 } };
  expect(unnumbered(of(measuredA, ["b"]))).toEqual([]);
  expect(staleWithout(of(measuredA, ["b"]))).toEqual([]);
  expect(unnumbered(of(measuredA))).toEqual(["size: B (b) has no number"]);
  expect(staleWithout(of({ ...measuredA, b: { median: 2 } }, ["b"]))).toEqual(["size: B (b) is left out but has a number"]);
  expect(staleWithout(of(measuredA, ["b", "w"]))).toEqual(["size: w is left out of a group that does not hold it"]);
});

// A code line a pane cannot hold goes on under itself, hung past its
// indent: every character is still there, in its order, and no line is
// wider than the pane.
test("wrapped code keeps every character and fits its columns", () => {
  const source = readFileSync(join(here, "bundle/Site/code-editor.js"), "utf8").replace(/^\.pragma library\n/u, "");
  const { wrappedAs } = new Function(`${source}\nreturn { wrappedAs };`)();
  const plain = (html) => html.split("<br/>").map((line) => line.replace(/<[^>]*>/gu, "").replace(/&nbsp;/gu, " ").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&"));
  for (const feature of review.features) {
    for (const excerpt of Object.values(feature.excerpts)) {
      const code = excerpt.code ?? null;
      if (code === null) continue;
      for (const columns of [24, 40]) {
        const lines = plain(wrappedAs("", code, code, columns));
        expect(Math.max(...lines.map((line) => line.length)), `${feature.id} at ${columns}`).toBeLessThanOrEqual(columns);
        expect(lines.join("").replace(/\s+/gu, ""), `${feature.id} at ${columns}`).toBe(code.replace(/\s+/gu, ""));
      }
    }
  }
});
