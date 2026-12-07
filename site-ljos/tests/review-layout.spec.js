// How the framework review lays itself out (features/review.feature):
// from a small phone's width to a very wide desktop's, light and dark,
// with every entry picked, nothing runs past the window or is cut short, no word
// is broken, the intro reads at a measure, and axe finds nothing.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { axe as checked } from "./axe.js";
import { unnumbered } from "../scripts/review-check.mjs";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const WIDTHS = [320, 390, 768, 1024, 1440, 2000, 2560];
// axe reads the page's roles, which do not change with the width between
// these.
const AXED = [390, 1440, 2000, 2560];
// Every entry picked: the most a reader can ask the page to hold.
const EVERY = `${route}?compare=${review.frameworks.map(({ id }) => id).join(",")}`;
const SCHEMES = ["light", "dark"];
const ZWSP = /​/gu;

async function opened(browser, width, colorScheme) {
  const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(EVERY);
  await page.waitForSelector(hydrated);
  // The rest of the review come in: its code, MIME, pictures and words.
  await expect(page.locator('[data-object-name="reviewWaiting"]').filter({ visible: true })).toHaveCount(0, { timeout: 30_000 });
  // How the pass was measured, opened, so its lines are held to the
  // window too.
  const measured = page.getByRole("button", { name: "How this pass was measured", exact: true });
  if ((await measured.count()) > 0) {
    await measured.click();
    await expect(measured).toHaveAttribute("aria-expanded", "true");
  }
  return { context, page };
}

// What stands past the window's right edge, or left of its left one,
// that the window does not clip away: a box inside a scroller is judged
// by the scroller, itself one of the boxes looked at; the code panes
// have nothing to scroll, which the test asks of them on its own.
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

// Two boxes of the same kind that cover each other: two cards of the
// pictures' grid, two charts, two tables' rows, two cards or two entries
// of a card.
const OVERLAPS = () => {
  const said = [];
  for (const name of ["reviewShotCard", "reviewChart", "reviewMeasure", "reviewFactsRow", "reviewCard", "reviewCardEntry", "reviewPath", "reviewPickBox", "reviewFramework", "reviewGap"]) {
    const boxes = [...document.querySelectorAll(`[data-object-name="${name}"]`)].map((element) => element.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
    for (const [at, one] of boxes.entries()) {
      for (const other of boxes.slice(at + 1)) {
        const x = Math.min(one.right, other.right) - Math.max(one.left, other.left);
        const y = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
        if (x > 1 && y > 1) said.push(`${name} at ${Math.round(one.left)},${Math.round(one.top)} and ${Math.round(other.left)},${Math.round(other.top)}`);
      }
    }
  }
  return said.slice(0, 8);
};

// A text whose words do not fit its box and are cut: its lines run past
// it and something clips them.
const CLIPPED = () =>
  [...document.querySelectorAll("#app .qq-text")]
    .filter((element) => {
      const box = element.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return false;
      return element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 2;
    })
    .filter((element) => getComputedStyle(element).overflow !== "visible" || getComputedStyle(element).textOverflow === "ellipsis")
    .slice(0, 8)
    .map((element) => `${element.textContent.slice(0, 60)} (${element.scrollWidth}×${element.scrollHeight} in ${element.clientWidth}×${element.clientHeight})`);

// A plain text's lines as the runtime set them (QtQuick/Text.js), its
// text's own lines joined by the line breaks it chose.
const LINES = (selector) => [...document.querySelectorAll(selector)].filter((element) => element.getBoundingClientRect().width > 0).map((element) => (element.querySelector(".qq-text") ?? element).textContent.split("\n"));

// Where a wrapped text broke its lines, against what it says: a break
// stands at a space, or just after a `/`, `=`, `,`, `;` or `-`, never
// inside a word.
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
    const after = /[/=,;\-–.]/u.test(said[at - 1] ?? "");
    if (!atSpace && !after) bad.push(`${line.slice(-12)}⏎${lines[index + 1].slice(0, 12)}`);
  }
  return bad;
}

// What the page's wrapped texts say, from the data: each pass's
// conditions and what it is, what each chart measures, the machine and
// the source, what each family did not render, each framework's words
// and their headings.
async function sources() {
  const Review = await import("../bundle/Site/logic/review.ts");
  const said = [];
  for (const pass of review.passes) for (const kind of ["native", "web"]) said.push(Review.conditions(review, pass.id, kind));
  for (const pass of review.passes) said.push(pass.what ?? "");
  for (const metric of review.metrics) said.push(metric.what ?? "");
  for (const measure of review.measures) said.push(measure.about);
  said.push(`${review.copy.machine ?? ""} ${review.copy.source ?? ""}`.trim());
  // A point or a gap's why as the page writes it: its sources' labels
  // after it, in brackets.
  const pointed = (text, sources) => {
    const labels = Review.sourcesOf(sources ?? []).map(({ label }) => label);
    return labels.length === 0 ? text : `${text} (${labels.join(", ")})`;
  };
  for (const { words, pros, cons, gaps } of review.families) {
    if (words !== undefined) said.push(words.blurb, words.model, words.ecosystem, words.building, words.fits, ...words.does_not_do.map((item) => `• ${item}`), ...words.not_rendered);
    for (const point of [...(pros ?? []), ...(cons ?? [])]) said.push(pointed(point.text, point.sources));
    for (const gap of gaps ?? []) said.push(`• ${gap.text}`, pointed(gap.why, gap.sources));
  }
  said.push("Its model", "Its ecosystem", "Building the app in it", "What it fits", "What of the spec it does not do");
  said.push("Pros", "Cons", "What the framework can't do (yet)", "The framework can't do this yet", "Not done in this entry");
  return said.filter((one) => one !== "");
}
const WRAPPED = ['[data-object-name="reviewConditions"]', '[data-object-name="reviewPassWhat"]', '[data-object-name="reviewWhat"]', '[data-object-name="reviewMachine"]', '[data-object-name="reviewNotRendered"]', '[data-object-name="reviewProse"] .qq-text'];

for (const width of WIDTHS) {
  for (const colorScheme of SCHEMES) {
    test(`at ${width} wide in ${colorScheme}, nothing runs past the window, covers another or is cut short, and no word is broken`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        expect(await page.evaluate(PAST), "past the window").toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "the page scrolls sideways").toBe(true);
        expect(await page.evaluate(OVERLAPS), "one box over another").toEqual([]);
        expect(await page.evaluate(CLIPPED), "a text cut short").toEqual([]);
        const text = await page.locator("#app").innerText();
        expect(text.includes("…"), "an elided text").toBe(false);
        // Every code pane holds its lines: none scrolls sideways.
        const panes = await page.evaluate(() =>
          [...document.querySelectorAll('#app [role="group"][aria-label^="Code: "] qq-flick')]
            .filter((flick) => flick.getBoundingClientRect().width > 0 && flick.scrollWidth > flick.clientWidth + 1)
            .map((flick) => `${flick.closest('[role="group"]').getAttribute("aria-label")}: ${flick.scrollWidth} in ${flick.clientWidth}`),
        );
        expect(panes, "a code line cut off").toEqual([]);
        const said = await sources();
        for (const selector of WRAPPED) {
          const lines = await page.evaluate(LINES, selector);
          expect(lines.flatMap((one) => midWord(one, said)), `a word broken in ${selector}`).toEqual([]);
          // What a reader copies is the words as written: no break
          // character rides along.
          expect(lines.flat().filter((line) => line.includes("​")), `a zero-width character in ${selector}`).toEqual([]);
        }
      } finally {
        await context.close();
      }
    });

    if (AXED.includes(width)) test(`at ${width} wide in ${colorScheme}, the review gives a reader all axe asks`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        const axe = createRequire(import.meta.resolve("@axe-core/playwright"))("axe-core");
        const source = `${axe.source}
;axe.configure({ checks: [{ id: "page-has-main", options: { selector: "main:not([role]), [role='main']", passForModal: false } }] });`;
        const { violations } = await checked(page, {
          source,
          tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
          disable: ["scrollable-region-focusable"],
        });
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
      // Each shown copy's lines as the browser set them, counted by
      // where each character stands: a rich text's breaks are not in its
      // words, as a plain text's are.
      const of = (name) =>
        page.evaluate((name) => [...document.querySelectorAll(`[data-object-name="${name}"]`)].filter((element) => element.getBoundingClientRect().width > 0).map((element) => {
          const text = element.querySelector(".qq-text") ?? element;
          const tops = new Map();
          const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            for (let at = 0; at < node.length; at++) {
              const range = document.createRange();
              range.setStart(node, at);
              range.setEnd(node, at + 1);
              const [box] = range.getClientRects();
              if (box === undefined || box.width === 0) continue;
              const top = Math.round(box.top);
              tops.set(top, (tops.get(top) ?? 0) + 1);
            }
          }
          return { size: getComputedStyle(text).fontSize, lines: [...tops.values()] };
        }), name);
      const intro = await of("reviewIntro");
      const [body] = await of("reviewPickerLine");
      expect(intro.length, "the intro's paragraphs").toBe(3);
      expect(body, "the picker's line").toBeTruthy();
      for (const one of intro) {
        expect(one.size, "the intro's size").toBe(body.size);
        expect(Math.max(...one.lines), "the intro's longest line").toBeLessThanOrEqual(80);
      }
      expect(intro[0].lines.length, "the intro wraps").toBeGreaterThan(1);
    } finally {
      await context.close();
    }
  });
}

// Every picked framework's section at the page's foot holds its words,
// all of them at once, inside it, one section under another, in light
// and dark; the cards at the top keep none.
for (const width of [390, 1440]) {
  for (const colorScheme of SCHEMES) {
    test(`at ${width} wide in ${colorScheme} every framework's section at the foot holds its words inside it`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        await expect(page.locator('[data-object-name="reviewCard"] [data-object-name="reviewProse"]')).toHaveCount(0);
        const cards = await page.evaluate(() =>
          [...document.querySelectorAll('[data-object-name="reviewFramework"]')]
            .filter((card) => card.getBoundingClientRect().width > 0)
            .map((card) => {
              const edge = card.getBoundingClientRect();
              const prose = card.querySelector('[data-object-name="reviewProse"]');
              const box = prose?.getBoundingClientRect();
              const past = [...card.querySelectorAll(".qq-text")]
                .map((text) => text.getBoundingClientRect())
                .filter((one) => one.width > 0 && (one.right > edge.right + 1 || one.left < edge.left - 1)).length;
              return { name: card.getAttribute("aria-label"), top: Math.round(edge.top), worded: box !== undefined && box.width > 0 && box.height > 0, past };
            }),
        );
        const families = review.families.filter((family) => family.words !== undefined);
        expect(cards.map(({ name }) => name)).toEqual(families.map(({ name }) => name));
        expect(cards.filter(({ worded }) => !worded).map(({ name }) => name), "a section without its words").toEqual([]);
        expect(cards.filter(({ past }) => past > 0).map(({ name }) => name), "a section with a line past its edge").toEqual([]);
        expect(new Set(cards.map(({ top }) => top)).size, "one section under another").toBe(cards.length);
      } finally {
        await context.close();
      }
    });
  }
}

// Each framework's section at the foot is a card of its own: a border
// you can see against its fill, in light and dark, and a gap before the
// next card, so one framework's words never run into the next one's.
for (const width of [390, 1440]) {
  for (const colorScheme of SCHEMES) {
    test(`at ${width} wide in ${colorScheme} each framework at the foot is its own bordered card, apart from the next`, async ({ browser }) => {
      const { context, page } = await opened(browser, width, colorScheme);
      try {
        const cards = await page.evaluate(() => {
          const rgb = (colour) => (colour.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number);
          return [...document.querySelectorAll('[data-object-name="reviewFramework"]')]
            .filter((card) => card.getBoundingClientRect().width > 0)
            .map((card) => {
              const box = card.getBoundingClientRect();
              // The runtime draws a Rectangle's border as an inset shadow
              // (QtQuick/Rectangle.js), computed as `<colour> 0px 0px 0px Npx inset`.
              const shadow = getComputedStyle(card).boxShadow;
              const edge = shadow.match(/(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px inset/u);
              const [colour, line] = edge === null ? ["", 0] : [edge[1], Number(edge[2])];
              // Against the card's own fill, or the page's where it has none.
              const fill = getComputedStyle(card).backgroundColor;
              const ground = rgb(/^rgba\(.*, 0\)$/u.test(fill) || fill === "transparent" ? getComputedStyle(document.body).backgroundColor : fill);
              const seen = colour === "" ? 0 : Math.max(...rgb(colour).map((part, at) => Math.abs(part - ground[at])));
              return { name: card.getAttribute("aria-label"), top: box.top, bottom: box.bottom, left: box.left, right: box.right, line, seen, shadow, fill };
            });
        });
        expect(cards.length, "a card per framework").toBe(review.families.filter((family) => family.words !== undefined).length);
        expect(cards.filter(({ line }) => !(line > 0)).map(({ name, shadow }) => `${name}: ${shadow}`), "a card with no border").toEqual([]);
        expect(cards.filter(({ seen }) => seen < 8).map(({ name, shadow, fill }) => `${name}: ${shadow} on ${fill}`), "a card whose border is its fill's colour").toEqual([]);
        const apart = cards.slice(1).flatMap((card, at) => {
          const before = cards[at];
          const across = Math.min(before.right, card.right) - Math.max(before.left, card.left);
          return across > 1 && card.top < before.bottom + 8 ? [`${before.name} (to ${Math.round(before.bottom)}) and ${card.name} (from ${Math.round(card.top)})`] : [];
        });
        expect(apart, "a card on or against its neighbour").toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

// A card's addresses stand inside it on a phone: they wrap there rather
// than running past it.
for (const width of [320, 390]) {
  test(`at ${width} wide every address on a card stands inside the card`, async ({ browser }) => {
    const { context, page } = await opened(browser, width, "light");
    try {
      const past = await page.evaluate(() =>
        [...document.querySelectorAll('[data-object-name="reviewCard"]')].flatMap((card) => {
          const edge = card.getBoundingClientRect();
          return [...card.querySelectorAll("a")]
            .map((link) => ({ text: link.textContent, box: link.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 0 && (box.right > edge.right + 1 || box.left < edge.left - 1))
            .map(({ text, box }) => `${text} (${Math.round(box.left)}–${Math.round(box.right)} of ${Math.round(edge.left)}–${Math.round(edge.right)})`);
        }),
      );
      expect(past, "an address past its card").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// Under the width a table's columns need, each of its rows stacks: a
// cell under its column's name, nothing wider than the window.
for (const width of [320, 390]) {
  test(`at ${width} wide each table's rows stack, every cell named by its column`, async ({ browser }) => {
    const { context, page } = await opened(browser, width, "light");
    try {
      const rows = await page.evaluate(() =>
        [...document.querySelectorAll('[data-object-name="reviewFactsRow"]')]
          .filter((row) => row.getBoundingClientRect().width > 0)
          .map((row) => {
            const cells = [...row.querySelectorAll('[role="cell"]')].map((cell) => cell.getBoundingClientRect()).filter((box) => box.width > 0);
            return cells.every((box, at) => at === 0 || box.top >= cells[at - 1].bottom - 1);
          }),
      );
      expect(rows.length, "the tables' rows").toBeGreaterThan(0);
      expect(rows.filter((stacked) => !stacked).length, "a row whose cells stand side by side").toBe(0);
    } finally {
      await context.close();
    }
  });
}

// The data the page is built from has a number for every entry a chart
// holds and every measure of code; scripts/review-data.mjs refuses to
// write it otherwise.
test("the shipped data has a number for every chart entry and every measure", () => {
  expect(unnumbered(review)).toEqual([]);
  const empty = review.measures.flatMap((measure) => Object.entries(measure.values).filter(([, value]) => !Number.isFinite(value)).map(([id]) => `${measure.id}: ${id}`));
  expect(empty, "a measure with no number").toEqual([]);
});

// A code line a pane cannot hold goes on under itself, hung past its
// indent: every character is still there, in its order, and no line is
// wider than the pane.
test("wrapped code keeps every character and fits its columns", () => {
  const source = readFileSync(join(here, "bundle/Site/code-editor.js"), "utf8").replace(/^\.pragma library\n/u, "");
  const { wrappedAs } = new Function(`${source}\nreturn { wrappedAs };`)();
  const plain = (html) => html.split("<br/>").map((line) => line.replace(/<[^>]*>/gu, "").replace(/&nbsp;/gu, " ").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&"));
  const [feature] = review.features;
  for (const steps of Object.values(feature.paths)) {
    for (const step of steps) {
      const code = step.code ?? null;
      if (code === null) continue;
      for (const columns of [24, 40]) {
        const lines = plain(wrappedAs("", code, code, columns));
        expect(Math.max(...lines.map((line) => line.length)), `${step.file} at ${columns}`).toBeLessThanOrEqual(columns);
        expect(lines.join("").replace(/\s+/gu, ""), `${step.file} at ${columns}`).toBe(code.replace(/\s+/gu, ""));
      }
    }
  }
});
