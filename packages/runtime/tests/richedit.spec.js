// Rich text in a TextEdit that shows it and is not edited, as Markdown.qml
// of HAL-C2 has it. What is expected is what Qt 6.12 does with the same
// scene and the same moves (tests/scenes/richedit.js); its plain text has a
// paragraph separator between blocks and a line separator for a break.
import { expect, open, test } from "./open.js";

const log = (page) => page.evaluate(() => window.objects.log.splice(0));
const read = (page, name, properties) =>
  page.evaluate(([name, properties]) => properties.map((property) => window.objects[name][property]), [name, properties]);
const SIZES = ["width", "height", "implicitWidth", "implicitHeight", "contentWidth", "contentHeight", "lineCount", "length"];
const CHOSEN = ["selectionStart", "selectionEnd", "selectedText", "cursorPosition"];

async function boxes(page) {
  await open(page, "richedit");
  await page.waitForFunction(() => window.objects.boxes.status === 1 && window.objects.bold.status === 1);
}

// Where a point of the scene is on the page.
async function at(page, x, y) {
  const frame = await page.evaluate(() => window.objects.root.$node.getBoundingClientRect().toJSON());
  return [frame.x + x, frame.y + y];
}
async function drag(page, [x, y], [dx, dy]) {
  const [left, top] = await at(page, x, y);
  await page.mouse.move(left, top);
  await page.mouse.down();
  for (let step = 1; step <= 4; step++) await page.mouse.move(left + (dx * step) / 4, top + (dy * step) / 4);
  await page.mouse.up();
}
async function click(page, x, y, options) {
  const [left, top] = await at(page, x, y);
  await page.mouse.click(left, top, options);
}

const QT = {
  rich: [32, 44, 32, 44, 32, 44, 2, 7],
  linked: [116, 16, 116, 16, 116, 16, 1, 16],
  auto: [40, 16, 40, 16, 40, 16, 1, 5],
  plain: [72, 16, 72, 16, 72, 16, 1, 9],
  headed: [60, 72, 60, 72, 60, 72, 2, 11],
  one: [56, 16, 56, 16, 56, 16, 1, 8],
  two: [36, 44, 36, 44, 36, 44, 2, 8],
  three: [8, 88, 8, 88, 8, 88, 4, 7],
  wrapped: [120, 16, 96, 16, 96, 16, 1, 13],
  listed: [48, 76, 48, 76, 48, 76, 4, 9],
  still: [72, 16, 72, 16, 72, 16, 1, 10],
};

test("rich text is shown, not its markup, and is as large as Qt lays it out", async ({ page }) => {
  await boxes(page);
  for (const [name, sizes] of Object.entries(QT)) expect([name, ...(await read(page, name, SIZES))]).toEqual([name, ...sizes]);
  for (const name of ["rich", "linked", "headed", "listed"]) expect(await read(page, name, ["baselineOffset"])).toEqual([13]);
  const shown = await page.evaluate(() =>
    ["rich", "auto", "headed", "listed"].map((name) => {
      const markup = window.objects[name].$markup;
      return [markup.hidden, markup.textContent.includes("<"), markup.textContent.replace(/\s+/g, " ").trim()];
    }),
  );
  expect(shown).toEqual([
    [false, false, "abcdef"],
    [false, false, "ab cd"],
    [false, false, "ab cd efgh"],
    [false, false, "abcdxy"],
  ]);
  // Plain text is still a field, markup and all.
  expect(await page.evaluate(() => window.objects.plain.$markup)).toBeUndefined();
  expect(await page.locator("textarea").evaluateAll((fields) => fields.map((field) => field.value))).toContain("<b>ab</b>");
});

test("its plain text is Qt's: a separator between blocks, none for an empty one", async ({ page }) => {
  await boxes(page);
  const texts = await page.evaluate(() =>
    ["rich", "auto", "headed", "one", "two", "three", "listed", "still"].map((name) => window.objects[name].getText(0, 100)),
  );
  expect(texts).toEqual([
    "ab cdef",
    "ab cd",
    "ab cd ef\u2029gh",
    "ab cd ef",
    "gh ij kl",
    "a   b c",
    "ab cd x y",
    "here it is",
  ]);
});

test("a style sheet in the head is followed, and not shown", async ({ page }) => {
  await boxes(page);
  const looks = await page.evaluate(() => {
    const markup = window.objects.headed.$markup;
    const style = (selector) => getComputedStyle(markup.querySelector(selector));
    return {
      sheets: markup.querySelectorAll("style, head").length,
      big: style("span").fontWeight,
      link: style("a").color,
      line: style("p").lineHeight,
    };
  });
  expect(looks).toEqual({ sheets: 0, big: "700", link: "rgb(255, 0, 0)", line: "30px" });
});

test("wrapped in a layout, it is as tall as its lines", async ({ page }) => {
  await boxes(page);
  expect(await read(page, "below", ["y"])).toEqual([16]);
  expect(await read(page, "column", ["implicitHeight"])).toEqual([26]);
  await page.evaluate(() => (window.objects.wrapped.text = "<p>one two three four five six seven</p>"));
  expect(await read(page, "wrapped", SIZES)).toEqual([120, 48, 240, 48, 96, 48, 3, 33]);
  expect(await read(page, "below", ["y"])).toEqual([48]);
  expect(await read(page, "column", ["implicitHeight"])).toEqual([58]);
});

test("linkAt tells of the link at a point", async ({ page }) => {
  await boxes(page);
  const links = await page.evaluate(() => {
    const { linked, headed, plain } = window.objects;
    return [
      ...[0, 4, 20, 20.5, 30, 60, 60.5, 84, 84.5, 100, 116, 120].map((x) => linked.linkAt(x, 8)),
      ...[-0.5, 0, 15.5, 16].map((y) => linked.linkAt(30, y)),
      plain.linkAt(4, 8),
    ];
  });
  // As Qt hit-tests a document: a character is from just past its left
  // edge to its right one, but the line ends at its end.
  const [there, away] = ["there", "https://example.org/"];
  expect(links).toEqual(["", "", "", there, there, there, "", "", away, away, "", "", "", there, there, "", ""]);
});

test("a link is hovered, and one clicked is followed and selected", async ({ page }) => {
  await boxes(page);
  expect(await read(page, "linked", ["hoveredLink"])).toEqual([""]);
  const [x, y] = await at(page, 30, 68);
  await page.mouse.move(x, y);
  expect(await read(page, "linked", ["hoveredLink"])).toEqual(["there"]);
  expect(await log(page)).toEqual(["hovered there"]);
  const [away] = await at(page, 4, 68);
  await page.mouse.move(away, y);
  expect(await read(page, "linked", ["hoveredLink"])).toEqual([""]);
  expect(await log(page)).toEqual(["hovered "]);
  await click(page, 30, 68);
  expect(await log(page)).toEqual(["hovered there", "activated there"]);
  expect(await read(page, "linked", [...CHOSEN, "activeFocus"])).toEqual([3, 8, "there", 8, true]);
  // What is shown selected is the page's selection.
  expect(await page.evaluate(() => getSelection().toString())).toBe("there");
  // A drag onto a link selects, and follows nothing.
  await drag(page, [2, 68], [60, 0]);
  expect((await log(page)).filter((line) => line.startsWith("activated"))).toEqual([]);
  expect(await read(page, "linked", CHOSEN)).toEqual([0, 8, "go there", 8]);
  // With something selected, a click on a link puts it aside first.
  await page.evaluate(() => window.objects.linked.select(10, 12));
  await click(page, 30, 68);
  expect((await log(page)).filter((line) => line.startsWith("activated"))).toEqual(["activated there"]);
  expect(await read(page, "linked", ["selectionStart", "selectionEnd"])).toEqual([3, 8]);
});

test("without selectByMouse a link is still followed", async ({ page }) => {
  await boxes(page);
  await click(page, 210, 208);
  expect(await log(page)).toEqual(["activated here"]);
  expect(await read(page, "still", ["selectionStart", "selectionEnd", "activeFocus"])).toEqual([0, 4, true]);
});

test("what is selected is counted in the plain text", async ({ page }) => {
  await boxes(page);
  const chosen = await page.evaluate(() => {
    const { rich } = window.objects;
    rich.selectAll();
    const all = [rich.selectionStart, rich.selectionEnd, rich.selectedText, rich.length];
    rich.select(1, 4);
    return [...all, rich.selectedText, rich.cursorPosition];
  });
  expect(chosen).toEqual([0, 7, "ab cdef", 7, "b c", 4]);

  await drag(page, [2, 208], [30, 0]);
  expect(await read(page, "one", ["activeFocus", "selectionStart", "selectionEnd", "selectedText"])).toEqual([
    true,
    0,
    4,
    "ab c",
  ]);
  // Focus elsewhere puts the selection aside.
  await click(page, 4, 248);
  expect(await read(page, "one", ["activeFocus", "selectionStart", "selectionEnd"])).toEqual([false, 4, 4]);
  expect(await read(page, "two", ["activeFocus", "selectionStart", "cursorPosition"])).toEqual([true, 0, 0]);
  // A double click selects a word.
  await click(page, 30, 208, { clickCount: 2 });
  expect(await read(page, "one", ["selectionStart", "selectionEnd", "selectedText"])).toEqual([3, 5, "cd"]);
  // Dragged below the text, all of it.
  await drag(page, [2, 208], [0, 40]);
  expect(await read(page, "one", ["selectionStart", "selectionEnd", "selectedText"])).toEqual([0, 8, "ab cd ef"]);
  const program = await page.evaluate(() => {
    const { one, two } = window.objects;
    one.select(0, 2);
    two.forceActiveFocus();
    return [one.selectionStart, one.selectionEnd];
  });
  expect(program).toEqual([2, 2]);
});
