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
  // Rich text's half of a TextEdit, and Qt's style sheets, are loaded when
  // first shown: the scene is as Qt shows it once nothing is awaited.
  await page.waitForFunction(() => window.objects.boxes.status === 1 && window.objects.bold.status === 1 && window.busy() === 0);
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
  // The link it selected does not stop it being followed again.
  await click(page, 210, 208);
  expect(await log(page)).toEqual(["activated here"]);
});

test("a long style sheet takes no longer than it is long", async ({ page }) => {
  await boxes(page);
  const took = await page.evaluate(() => {
    const { headed } = window.objects;
    // An unclosed comment, and a selector with no block after it.
    const sheet = "/*".repeat(50000) + " p".repeat(50000);
    const start = performance.now();
    headed.text = `<html><head><style>${sheet}</style></head><body><p>ab</p></body></html>`;
    return [headed.contentHeight, performance.now() - start];
  });
  expect(took[0]).toBe(16);
  expect(took[1]).toBeLessThan(1000);
});

test("a quoted or bracketed `;` in a style sheet is part of its value", async ({ page }) => {
  await boxes(page);
  const looks = await page.evaluate(() => {
    const { headed } = window.objects;
    headed.text =
      '<html><head><style>p{font-family:"a;b",serif;color:#ff0000}span{background-image:url("x.png?a;b");font-weight:bold}</style></head>' +
      "<body><p>ab <span>cd</span></p></body></html>";
    const style = (selector) => getComputedStyle(headed.$markup.querySelector(selector));
    return { family: style("p").fontFamily, color: style("p").color, bold: style("span").fontWeight };
  });
  expect(looks).toEqual({ family: '"a;b", serif', color: "rgb(255, 0, 0)", bold: "700" });
});

test("an edited text that turns rich keeps the focus", async ({ page }) => {
  await boxes(page);
  const focus = await page.evaluate(() => {
    const { turning } = window.objects;
    turning.forceActiveFocus();
    const before = turning.activeFocus;
    turning.text = "<b>ab</b>";
    return [before, turning.activeFocus];
  });
  expect(focus).toEqual([true, true]);
  await page.waitForTimeout(50);
  expect(await read(page, "turning", ["activeFocus"])).toEqual([true]);
});

test("rich text that turns plain while pressed lets go of the press", async ({ page }) => {
  await boxes(page);
  await page.evaluate(() => (window.objects.turning.text = "<b>ab cd</b>"));
  const [left, top] = await at(page, 302, 108);
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left + 10, top);
  await page.evaluate(() => (window.objects.turning.text = "ab cd"));
  await page.mouse.move(left + 20, top);
  await page.mouse.up();
  // What is pressed next is pressed, as nothing holds the mouse.
  await click(page, 210, 208);
  expect(await log(page)).toEqual(["activated here"]);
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

// What Qt 6.12 gives for each kind of line height. No line mixes font
// sizes, where one that is at least so tall can be a few pixels from Qt's.
const LINES = {
  least: [16, 58, 16, 58, 16, 58, 2, 5],
  share: [16, 92, 16, 92, 16, 92, 3, 8],
  atLeast: [16, 104, 16, 104, 16, 104, 4, 11],
  apart: [16, 44, 16, 44, 16, 44, 2, 5],
  part: [16, 48, 16, 48, 16, 48, 2, 5],
};
const TOLD_SIZES = ["width", "height", "implicitWidth", "implicitHeight", "contentWidth", "contentHeight", "lineCount"];
const TOLD = {
  toldApart: [16, 44, 16, 44, 16, 44, 1],
  toldShare: [16, 48, 16, 48, 16, 48, 1],
  toldLeast: [16, 60, 16, 60, 16, 60, 1],
};

test("a line height is Qt's of each type, a length alone being a least one", async ({ page }) => {
  await boxes(page);
  for (const [name, sizes] of Object.entries(LINES)) {
    expect([name, ...(await read(page, name, [...SIZES, "baselineOffset"]))]).toEqual([name, ...sizes, 13]);
  }
  // Text lays out the same markup alike.
  for (const [name, sizes] of Object.entries(TOLD)) {
    expect([name, ...(await read(page, name, [...TOLD_SIZES, "baselineOffset"]))]).toEqual([name, ...sizes, 13]);
  }
});

test("text that keeps its white space keeps it in the plain text, each line a block", async ({ page }) => {
  await boxes(page);
  const P = "\u2029";
  const text = `a b${P}c  d${P}  e${P}${P}f${P}g`;
  // A <pre> is in a monospace font, whose lines are its own height in Qt
  // and the text's here: what is counted is what is in it, not how tall.
  const kept = await page.evaluate(() =>
    ["kept", "spaced"].map((name) => {
      const edit = window.objects[name];
      const chosen = (start, end) => (edit.select(start, end), edit.selectedText);
      return [edit.length, edit.getText(0, 100), edit.getText(5, 10), chosen(3, 12), chosen(12, 14)];
    }),
  );
  const expected = [17, text, `  d${P} `, `${P}c  d${P}  e`, `${P}${P}`];
  expect(kept).toEqual([expected, expected]);
  // In the text's own font, an empty line is a line too.
  expect(await read(page, "spaced", SIZES)).toEqual([24, 120, 24, 120, 24, 120, 6, 17]);
});

// A <pre> is set in a monospace font, and Qt gives each of its lines that
// font's line height, not the text's (web #321): in Qt 6.12 the <pre>'s
// lines were 22px apart where the text's were 16, and it counted 6 lines.
// Which monospace font that is, and so how tall, is the machine's: the
// expected height is its ascent and descent, rounded up as Qt rounds them.
test("the lines of a <pre> are the monospace font's height, each one counted", async ({ page }) => {
  await boxes(page);
  const mono = await page.evaluate(() => {
    const { pixelSize } = window.objects.kept.font;
    const tall = (face) => {
      const context = document.createElement("canvas").getContext("2d");
      const size = 512;
      context.font = `400 ${size}px ${face}`;
      const box = context.measureText("x");
      const fixed = (value) => Math.floor(value * 64 + 1e-6) / 64;
      const ratio = (fixed((box.fontBoundingBoxAscent / size) * pixelSize) + fixed((box.fontBoundingBoxDescent / size) * pixelSize)) / pixelSize;
      return Math.ceil(ratio * pixelSize);
    };
    return tall("monospace");
  });
  const [, height, , , , contentHeight, lineCount] = await read(page, "kept", SIZES);
  expect(lineCount).toBe(6);
  // Two lines of the text, four of the <pre>, and the 12px margins between the three blocks.
  expect([height, contentHeight]).toEqual([2 * 16 + 4 * mono + 2 * 12, 2 * 16 + 4 * mono + 2 * 12]);
  // Where the text is in a <pre> the lines are as far apart as its font's.
  const tops = await page.evaluate(() => {
    const pre = window.objects.kept.$node.querySelector("pre");
    const range = document.createRange();
    range.selectNodeContents(pre);
    return [...new Set([...range.getClientRects()].map((each) => Math.round(each.top)))];
  });
  expect(tops.slice(1).map((top, i) => top - tops[i])).toContain(mono);
});

test("a persistent selection stays when the focus goes", async ({ page }) => {
  await boxes(page);
  await drag(page, [302, 208], [30, 0]);
  expect(await read(page, "held", ["activeFocus", "selectionStart", "selectionEnd", "selectedText"])).toEqual([
    true,
    0,
    4,
    "ab c",
  ]);
  await click(page, 4, 248);
  expect(await read(page, "two", ["activeFocus"])).toEqual([true]);
  expect(await read(page, "held", ["activeFocus", "selectionStart", "selectionEnd", "selectedText"])).toEqual([
    false,
    0,
    4,
    "ab c",
  ]);
  const program = await page.evaluate(() => {
    const { held, one } = window.objects;
    held.select(1, 4);
    one.forceActiveFocus();
    const away = [held.activeFocus, held.selectionStart, held.selectionEnd, held.selectedText];
    held.forceActiveFocus();
    return [...away, held.activeFocus, held.selectionStart, held.selectionEnd];
  });
  expect(program).toEqual([false, 1, 4, "b c", true, 1, 4]);
});
