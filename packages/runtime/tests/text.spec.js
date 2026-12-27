import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const BLACK = "0 0 0";
const WHITE = "255 255 255";

// width, height, implicitWidth, implicitHeight, contentWidth, contentHeight,
// lineCount, truncated, baselineOffset and the pixel size of the font used.
const sizes = (page, names) =>
  page.evaluate(
    (names) =>
      Object.fromEntries(
        names.map((name) => {
          const text = window.objects[name];
          const {
            width,
            height,
            implicitWidth,
            implicitHeight,
            contentWidth,
            contentHeight,
            lineCount,
            truncated,
            baselineOffset,
          } = text;
          const all = [
            width,
            height,
            implicitWidth,
            implicitHeight,
            contentWidth,
            contentHeight,
            lineCount,
            truncated,
            baselineOffset,
          ];
          return [name, [...all, text.fontInfo.pixelSize]];
        }),
      ),
    names,
  );

// Where the text an item shows is, against the item: the lines themselves,
// not the element that holds them.
const inked = (page, name) =>
  page.evaluate((name) => {
    const text = window.objects[name];
    const range = document.createRange();
    range.selectNodeContents(text.$markup);
    const ink = range.getBoundingClientRect();
    const frame = text.$node.getBoundingClientRect();
    return { x: ink.x - frame.x, y: ink.y - frame.y, width: ink.width, height: ink.height, text: text.$markup.textContent };
  }, name);

// The scene has a font that cannot be loaded, which Qt tells of.
test.use({ told: [/^FontLoader: Cannot load font: "data:font\/ttf;base64,AAAA"$/] });

async function boxes(page, scene = "textboxes") {
  await open(page, scene);
  await page.waitForFunction(() => window.objects.boxes.status === 1 && (window.objects.bold?.status ?? 1) === 1);
}

// What `qml6` prints for the scene, which is in a font made for the purpose.
const QT = {
  label: [84, 16, 84, 16, 84, 16, 1, false, 13, 16],
  heavy: [105, 16, 105, 16, 105, 16, 1, false, 13, 16],
  wrapped: [80, 48, 168, 48, 76, 48, 3, false, 13, 16],
  broken: [80, 32, 120, 32, 80, 32, 2, false, 13, 16],
  elided: [80, 16, 128, 16, 76, 16, 1, true, 13, 16],
  limited: [80, 32, 168, 32, 76, 32, 2, true, 13, 16],
  lines: [32, 48, 32, 48, 32, 48, 2, false, 13, 16],
  literal: [32, 16, 32, 16, 32, 16, 1, false, 13, 16],
  centred: [200, 60, 84, 16, 84, 16, 1, false, 35, 16],
  cornered: [200, 60, 32, 32, 32, 32, 2, false, 41, 16],
  padded: [72, 36, 72, 36, 32, 16, 1, false, 23, 16],
  spaced: [51, 16, 51, 16, 51, 16, 1, false, 13, 16],
  upper: [36, 16, 36, 16, 36, 16, 1, false, 13, 16],
  fitted: [200, 24, 210, 40, 126, 24, 1, false, 19.5, 24],
  points: [32, 16, 32, 16, 32, 16, 1, false, 13, 16],
  follower: [42, 32, 84, 32, 40, 32, 2, false, 13, 16],
};

test("a font is loaded from a file, and a broken one is an error", async ({ page }) => {
  await boxes(page);
  await page.waitForFunction(() => window.objects.missing.status !== 2);
  const read = await page.evaluate(() => {
    const { boxes, bold, missing, unused } = window.objects;
    return [boxes, bold, missing, unused].map((loader) => [loader.status, loader.name]);
  });
  expect(read).toEqual([
    [1, "Qml Solid Test"],
    [1, "Qml Solid Test"],
    [3, ""],
    [0, ""],
  ]);
  expect(
    await page.evaluate(
      () => document.fonts.check('16px "Qml Solid Test"') && document.fonts.check('bold 16px "Qml Solid Test"'),
    ),
  ).toBe(true);
});

test("text is as wide, as tall and in as many lines as Qt makes it", async ({ page }) => {
  await boxes(page);
  expect(await sizes(page, Object.keys(QT))).toEqual(QT);
});

test("the lines are the ones Qt breaks the text into", async ({ page }) => {
  await boxes(page);
  const shown = (name) => page.evaluate((name) => window.objects[name].$markup.textContent, name);
  expect(await shown("wrapped")).toBe("one two\nthree four\nfive");
  expect(await shown("broken")).toBe("abcdefghij\nklmno");
  expect(await shown("elided")).toBe("Hello wor…");
  expect(await shown("limited")).toBe("one two\nthree four");
  expect(await shown("upper")).toBe("AB CD");
  expect(await shown("follower")).toBe("Hello\nworld");
});

test("what the page shows is as large as what was measured, and where the alignment puts it", async ({ page }) => {
  await boxes(page);
  expect(await inked(page, "label")).toEqual({ x: 0, y: 0, width: 84, height: 16, text: "Hello world" });
  expect(await inked(page, "heavy")).toMatchObject({ x: 0, y: 0, width: 105, height: 16 });
  expect(await inked(page, "wrapped")).toMatchObject({ x: 0, y: 0, width: 76, height: 48 });
  // A line and a half each: the half is below the text.
  expect(await inked(page, "lines")).toMatchObject({ x: 0, y: 0, width: 32, height: 40 });
  expect(await inked(page, "centred")).toMatchObject({ x: 58, y: 22, width: 84, height: 16 });
  expect(await inked(page, "cornered")).toMatchObject({ x: 168, y: 28, width: 32, height: 32 });
  expect(await inked(page, "padded")).toMatchObject({ x: 30, y: 10, width: 32, height: 16 });
  expect(await inked(page, "spaced")).toMatchObject({ width: 51 });
  expect(await inked(page, "fitted")).toMatchObject({ x: 0, width: 126 });
  // A glyph is a box from 1 to 7 of its 8 pixels, 11 tall on the baseline.
  expect(
    await pixels(page, [
      [0, 8],
      [4, 8],
      [7, 8],
      [12, 8],
      [42, 8],
      [4, 1],
      [4, 2],
      [4, 12],
      [4, 13],
      [5, 28],
      [10, 28],
    ]),
  ).toEqual([WHITE, BLACK, WHITE, BLACK, WHITE, WHITE, BLACK, BLACK, WHITE, BLACK, WHITE]);
});

// What `qml6` prints for the scene: implicitWidth, contentWidth,
// implicitHeight, contentHeight, lineCount, truncated, height and
// baselineOffset of each text, in the default font.
const QT_HANGING = (() => {
  const one = (implicitWidth, implicitHeight, contentHeight, lineCount) => [
    implicitWidth,
    implicitWidth,
    implicitHeight,
    contentHeight,
    lineCount,
    false,
    implicitHeight,
    14.484375,
  ];
  const aligned = [
    one(17.78125, 18, 18, 1),
    one(22.21875, 18, 18, 1),
    one(22.21875, 18, 18, 1),
    one(26.65625, 18, 18, 1),
    one(17.78125, 36, 36, 2),
    one(17.78125, 36, 18, 1),
    one(25.765625, 36, 36, 2),
    one(17.78125, 54, 36, 2),
    one(0, 36, 18, 1),
  ];
  const more = [
    [106.609375, 57.875, 54, 36, 2, false, 54, 14.484375],
    one(57.875, 36, 36, 2),
    one(17.78125, 18, 18, 1),
    one(17.78125, 36, 36, 2),
    [17.78125, 38.21875, 18, 18, 1, true, 18, 14.484375],
    [17.78125, 17.78125, 36, 18, 1, false, 40, 36.484375],
    one(17.78125, 36, 36, 2),
    one(22.21875, 36, 36, 2),
  ];
  return [aligned, aligned, more];
})();

test("a space before a line break hangs, and a line break that ends the text starts no line", async ({ page }) => {
  await open(page, "hanging");
  expect(await page.evaluate(() => JSON.parse(JSON.stringify(window.scene.answers())))).toEqual(QT_HANGING);
  // The lines of each text, and how far their right ends are from the right
  // edge of the item: a space that hangs is not there to be set.
  const lines = (column) =>
    page.evaluate((column) => {
      const texts = Array.from(window.scene.children[column].children).filter((text) => text.$markup);
      return texts.map((text) => {
        const range = document.createRange();
        range.selectNodeContents(text.$markup);
        const frame = text.$node.getBoundingClientRect();
        const ends = Array.from(range.getClientRects(), (line) => Math.round((frame.right - line.right) * 100) / 100);
        return [text.$markup.textContent, [...new Set(ends)]];
      });
    }, column);
  expect(await lines(0)).toEqual([
    ["ab", [0]],
    ["ab ", [0]],
    [" ab", [0]],
    ["ab  ", [0]],
    ["ab\ncd", [0]],
    ["ab", [0]],
    [" ab\n cd ", [0]],
    ["ab\n", [0]],
    ["", []],
  ]);
  expect((await lines(2)).map(([text]) => text)).toEqual([
    "ab cd ef\ngh ij kl",
    "ab cd ef\ngh ij kl",
    "ab",
    "ab\n",
    "ab …",
    "ab",
    "ab\ncd",
  ]);
});

// What Qt 6.11 answers for scenes/tabstops.qml: implicitWidth, contentWidth
// and lineCount of each text set from the left and from the right, of the
// wrapped one and the three cut to fit, then the widths of the two TextEdits.
const QT_TABS = [
  [86.671875, 86.671875, 1],
  [86.671875, 86.671875, 1],
  [80, 80, 1],
  [80, 80, 1],
  [80, 80, 1],
  [80, 80, 1],
  [166.671875, 166.671875, 1],
  [166.671875, 166.671875, 1],
  [160, 160, 2],
  [160, 161, 2],
  [166.671875, 166.671875, 1],
  [166.671875, 166.671875, 1],
  [86.671875, 86.671875, 2],
  [86.671875, 86.671875, 2],
  [220.625, 129.3125, 2],
  [220.625, 127.96875, 1],
  [220.625, 72.625, 1],
  [220.625, 119.984375, 1],
  [86.671875, 86.671875],
  [36.671875, 36.671875],
];

test("a tab goes on to the next stop of its line, 80 pixels apart", async ({ page }) => {
  await open(page, "tabstops");
  expect(await page.evaluate(() => JSON.parse(JSON.stringify(window.scene.answers())))).toEqual(QT_TABS);
  // Where what follows the last tab of each line is drawn, from the left of
  // the item: on a stop counted from where the line starts, wherever the
  // line is set in the item.
  const after = (column) =>
    page.evaluate((column) => {
      const texts = Array.from(window.scene.children[column].children).filter((text) => text.$markup);
      return texts.map((text) => {
        const letters = text.$markup.firstChild;
        const frame = text.$node.getBoundingClientRect();
        const range = document.createRange();
        return letters.data.split("\n").map((line, index, lines) => {
          const tab = line.lastIndexOf("\t");
          if (tab < 0 || tab === line.length - 1) return null;
          const at = lines.slice(0, index).join("\n").length + (index ? 1 : 0) + tab + 1;
          range.setStart(letters, at);
          range.setEnd(letters, at + 1);
          return Math.round(range.getBoundingClientRect().left - frame.left);
        });
      });
    }, column);
  expect(await after(0)).toEqual([[80], [null], [null], [160], [null, null], [160], [80, 80]]);
  expect(await after(1)).toEqual([[183], [null], [null], [183], [null, null], [183], [183, 183]]);
  expect(await page.evaluate(() => window.scene.children[3].$markup.textContent)).toBe("one\ttwo thr…");
});

test("a text is laid out again when what it depends on changes", async ({ page }) => {
  await boxes(page);
  const read = await page.evaluate(() => {
    const { label, wrapped, elided, limited, follower, padded } = window.objects;
    label.text = "ab cd ef";
    wrapped.width = 200;
    elided.elide = 2;
    limited.elide = 1;
    padded.font.pixelSize = 32;
    padded.font.bold = true;
    window.flush();
    return {
      label: [label.width, label.implicitWidth, label.$markup.textContent],
      wrapped: [wrapped.height, wrapped.lineCount, wrapped.contentWidth],
      elided: [elided.$markup.textContent, elided.contentWidth],
      limited: [limited.$markup.textContent, limited.truncated, limited.lineCount],
      follower: [follower.width, follower.height, follower.$markup.textContent],
      padded: [padded.width, padded.height, padded.font.weight, padded.baselineOffset, getComputedStyle(padded.$markup).font],
    };
  });
  expect(read).toEqual({
    label: [56, 56, "ab cd ef"],
    wrapped: [16, 1, 168],
    elided: ["Hell…gain", 72],
    limited: ["one two\nthree fou…", true, 2],
    follower: [28, 48, "ab\ncd\nef"],
    padded: [120, 52, 700, 36, '700 32px / 32px "Qml Solid Test", sans-serif'],
  });
});

test("TextMetrics and FontMetrics measure as Qt does", async ({ page }) => {
  await boxes(page);
  const read = await page.evaluate(() => {
    const { measure, face } = window.objects;
    const flat = ({ x, y, width, height }) => [x, y, width, height];
    return {
      measure: [
        measure.advanceWidth,
        measure.width,
        measure.height,
        flat(measure.boundingRect),
        flat(measure.tightBoundingRect),
        measure.elidedText,
      ],
      face: [
        face.ascent,
        face.descent,
        face.height,
        face.leading,
        face.lineSpacing,
        face.xHeight,
        face.capitalHeight,
        face.advanceWidth("ab cd"),
        flat(face.boundingRect("ab")),
        flat(face.tightBoundingRect("ab")),
        face.elidedText("abcdefgh", 1, 40),
      ],
    };
  });
  expect(read).toEqual({
    measure: [84, 82, 16, [1, -13, 82, 16], [1, -11, 82, 11], "…rld"],
    face: [13, 3, 16, 0, 16, 8, 11, 36, [1, -13, 14, 16], [1, -11, 14, 11], "abc…"],
  });
  const changed = await page.evaluate(() => {
    const { measure } = window.objects;
    measure.text = "ab";
    measure.font.bold = true;
    return [measure.advanceWidth, measure.width, measure.elidedText];
  });
  expect(changed).toEqual([20, 18, "ab"]);
});

// What `qml6` prints for `scenes/text.js`: implicitWidth, implicitHeight,
// contentWidth, contentHeight, lineCount, truncated, baselineOffset and the
// pixel size of the font used.
const QT_TEXT = {
  plain: [65.046875, 14, 65.046875, 14, 1, false, 10.859375, 12],
  large: [130.1875, 27, 130.1875, 27, 1, false, 21.71875, 24],
  points: [86.765625, 18, 86.765625, 18, 1, false, 14.484375, 16],
  bold: [69.703125, 14, 69.703125, 14, 1, false, 10.859375, 12],
  italic: [65.265625, 14, 65.265625, 14, 1, false, 10.859375, 12],
  empty: [0, 14, 0, 14, 1, false, 10.859375, 12],
  heavy: [232.515625, 45, 232.515625, 45, 1, false, 36.203125, 40],
  mono: [144, 23, 144, 23, 1, false, 16.640625, 20],
  kerned: [73.984375, 14, 73.984375, 14, 1, false, 10.859375, 12],
  hanging: [13.65625, 14, 13.65625, 14, 1, false, 10.859375, 12],
  wrap: [237.28125, 42, 97.96875, 42, 3, false, 10.859375, 12],
  elideR: [237.28125, 14, 99.984375, 14, 1, true, 10.859375, 12],
  elideL: [237.28125, 14, 96.65625, 14, 1, true, 10.859375, 12],
  elideM: [237.28125, 14, 94.015625, 14, 1, true, 10.859375, 12],
  max2e: [237.28125, 28, 96.625, 28, 2, true, 10.859375, 12],
  max2: [237.28125, 28, 97.96875, 28, 2, true, 10.859375, 12],
  h30e: [237.28125, 42, 97.96875, 28, 2, true, 10.859375, 12],
  h30: [237.28125, 42, 97.96875, 42, 3, false, 10.859375, 12],
  nowidth: [237.28125, 14, 237.28125, 14, 1, false, 10.859375, 12],
  lh: [237.28125, 63, 97.96875, 63, 3, false, 10.859375, 12],
  lhf: [237.28125, 60, 97.96875, 60, 3, false, 10.859375, 12],
  two: [42, 28, 42, 28, 2, false, 10.859375, 12],
  pad: [85.046875, 34, 65.046875, 14, 1, false, 20.859375, 12],
  padfox: [257.28125, 76, 79.640625, 56, 4, false, 44.859375, 12],
  centre: [65.046875, 14, 65.046875, 14, 1, false, 53.859375, 12],
  spaced: [94.046875, 14, 94.046875, 14, 1, false, 10.859375, 12],
  upper: [90.609375, 14, 90.609375, 14, 1, false, 10.859375, 12],
  longW: [201.234375, 28, 171.921875, 28, 2, false, 10.859375, 12],
  longWrap: [201.234375, 42, 96.59375, 42, 3, false, 10.859375, 12],
  longAny: [201.234375, 42, 97.96875, 42, 3, false, 10.859375, 12],
  hyphen: [273.9375, 84, 59.96875, 84, 6, false, 10.859375, 12],
  spaces: [103.578125, 56, 25.984375, 56, 4, false, 10.859375, 12],
  plainfmt: [146.359375, 14, 146.359375, 14, 1, false, 10.859375, 12],
  fit: [260.453125, 54, 97.578125, 21, 1, false, 16.28125, 18],
  hfit: [949.546875, 486, 94.953125, 18, 2, false, 7.234375, 8],
  fitwrap: [949.546875, 486, 95.265625, 45, 3, false, 11.765625, 13],
  vfit: [109.34375, 54, 38.703125, 19, 1, false, 15.375, 17],
};

// Markup is the browser's to set, and the browser kerns less than Qt: no
// letter against a space, and Liberation Serif otherwise. These are Qt's
// sizes to within half a pixel, not to the last bit.
const QT_NEAR = {
  apart: [80.421875, 14, 80.421875, 14, 1, false, 10.859375, 12],
  serif: [103.53125, 23, 103.53125, 23, 1, false, 17.8125, 20],
  auto: [67.265625, 14, 67.265625, 14, 1, false, 10.859375, 12],
  br: [31.078125, 28, 31.078125, 28, 2, false, 10.859375, 12],
  head: [58.671875, 41, 58.671875, 41, 2, false, 21.71875, 12],
  fontsize: [75.359375, 21, 75.359375, 21, 1, false, 16.28125, 12],
  rich: [58.640625, 53, 58.640625, 53, 1, false, 21.71875, 12],
};

// advanceWidth, width, height, boundingRect, tightBoundingRect, elidedText.
const QT_METRICS = {
  measure: [65.046875, 65, 13.390625, [0, -10.859375, 65, 13.390625], [0, -9, 65, 11], "Hello…"],
  big: [91.09375, 87, 44.671875, [3, -36.203125, 87, 44.671875], [3, -30, 87, 30], "Hello"],
  tail: [68.859375, 70, 44.671875, [-1, -36.203125, 70, 44.671875], [-1, -30, 70, 38], "jelly"],
};

// implicitWidth, implicitHeight, contentWidth, contentHeight, baselineOffset,
// lineCount (a TextInput has none) and length.
const QT_EDITS = {
  input: [66, 14, 65.046875, 14, 10.859375, null, 12],
  inputEmpty: [0, 14, 0, 14, 10.859375, null, 0],
  inputPadded: [38, 24, 27.3125, 14, 15.859375, null, 5],
  inputBoxed: [28, 14, 27.3125, 14, 23.859375, null, 5],
  inputUpper: [40, 14, 39.328125, 14, 10.859375, null, 5],
  inputHanging: [14, 14, 13.65625, 14, 10.859375, null, 3],
  edit: [42, 28, 42, 28, 10.859375, 2, 17],
  editHanging: [13.65625, 14, 13.65625, 14, 10.859375, 1, 3],
  editFox: [237.28125, 42, 97.96875, 42, 10.859375, 3, 43],
  editLow: [37.3125, 24, 27.3125, 14, 51.859375, 1, 5],
  editEnd: [19.34375, 28, 19.34375, 28, 10.859375, 2, 4],
};

// Qt's numbers are of the Liberation fonts: they say nothing about a machine
// whose browser sets `sans-serif` in something else.
async function liberation(page) {
  await open(page, "text");
  const [sans, mono] = await page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d");
    return ["12px sans-serif", '20px "Liberation Mono"'].map((font) => {
      canvas.font = font;
      return canvas.measureText("Hello, World").width;
    });
  });
  test.skip(Math.abs(sans - 65.13) > 0.01 || Math.abs(mono - 144.02) > 0.01, "the fonts Qt measured are not the browser's");
}

const implicit = (page, names) =>
  page.evaluate(
    (names) =>
      Object.fromEntries(
        names.map((name) => {
          const text = window.objects[name];
          const { implicitWidth, implicitHeight, contentWidth, contentHeight, lineCount, truncated, baselineOffset } = text;
          return [
            name,
            [
              implicitWidth,
              implicitHeight,
              contentWidth,
              contentHeight,
              lineCount,
              truncated,
              baselineOffset,
              text.fontInfo.pixelSize,
            ],
          ];
        }),
      ),
    names,
  );

test("plain text in the default font measures exactly what it does in Qt", async ({ page }) => {
  await liberation(page);
  expect(await implicit(page, Object.keys(QT_TEXT))).toEqual(QT_TEXT);
});

test("markup, and kerning against a space, measure what they do in Qt to within half a pixel", async ({ page }) => {
  await liberation(page);
  const read = await implicit(page, Object.keys(QT_NEAR));
  for (const [name, qt] of Object.entries(QT_NEAR)) {
    const [implicitWidth, implicitHeight, contentWidth, contentHeight, ...rest] = read[name];
    expect(Math.abs(implicitWidth - qt[0]), name).toBeLessThan(0.5);
    expect(Math.abs(contentWidth - qt[2]), name).toBeLessThan(0.5);
    expect([implicitHeight, contentHeight, ...rest], name).toEqual([qt[1], qt[3], ...qt.slice(4)]);
  }
});

test("metrics in the default font are Qt's", async ({ page }) => {
  await liberation(page);
  const read = await page.evaluate((names) => {
    const flat = ({ x, y, width, height }) => [x, y, width, height];
    const { face } = window.objects;
    const metrics = Object.fromEntries(
      names.map((name) => {
        const { advanceWidth, width, height, boundingRect, tightBoundingRect, elidedText } = window.objects[name];
        return [name, [advanceWidth, width, height, flat(boundingRect), flat(tightBoundingRect), elidedText]];
      }),
    );
    const { ascent, descent, height, leading, lineSpacing, xHeight, capitalHeight } = face;
    const font = [ascent, descent, height, leading, lineSpacing, xHeight, capitalHeight];
    const strings = [face.advanceWidth("Hello"), flat(face.boundingRect("Hello")), flat(face.tightBoundingRect("Hello"))];
    return { metrics, face: [...font, ...strings, face.elidedText("Hello, World", 2, 40)] };
  }, Object.keys(QT_METRICS));
  expect(read.metrics).toEqual(QT_METRICS);
  expect(read.face).toEqual([
    10.859375,
    2.53125,
    13.390625,
    0,
    13.390625,
    6.34375,
    8.25,
    27.3125,
    [0, -10.859375, 28, 13.390625],
    [0, -9, 28, 9],
    "He…ld",
  ]);
});

test("a TextInput and a TextEdit in the default font are as large as Qt's", async ({ page }) => {
  await liberation(page);
  const read = await page.evaluate(
    (names) =>
      Object.fromEntries(
        names.map((name) => {
          const { implicitWidth, implicitHeight, contentWidth, contentHeight, baselineOffset, lineCount, length } =
            window.objects[name];
          return [name, [implicitWidth, implicitHeight, contentWidth, contentHeight, baselineOffset, lineCount ?? null, length]];
        }),
      ),
    Object.keys(QT_EDITS),
  );
  expect(read).toEqual(QT_EDITS);
});

// What `qml6` prints for `scenes/markup.js`, as for `scenes/textboxes.js`.
const QT_MARKUP = {
  styled: [60, 16, 60, 16, 60, 16, 1, false, 13, 16],
  coloured: [16, 16, 16, 16, 16, 16, 1, false, 13, 16],
  outlined: [16, 16, 16, 16, 16, 16, 1, false, 13, 16],
  raised: [16, 16, 16, 16, 16, 16, 1, false, 13, 16],
  sunken: [16, 16, 16, 16, 16, 16, 1, false, 13, 16],
  linked: [116, 16, 116, 16, 116, 16, 1, false, 13, 16],
  lined: [32, 32, 32, 32, 32, 32, 2, false, 13, 16],
  sized: [40, 24, 40, 24, 40, 24, 1, false, 19.5, 16],
  wrapped: [80, 48, 181, 48, 76, 48, 3, false, 13, 16],
  plain: [72, 16, 72, 16, 72, 16, 1, false, 13, 16],
  struck: [16, 16, 16, 16, 16, 16, 1, false, 13, 16],
  justified: [80, 48, 168, 48, 80, 48, 3, false, 13, 16],
  // Qt leaves the font of rich text out of `fontInfo`: the rest is compared.
  rich: [32, 44, 32, 44, 32, 44, 1, false, 13, 16],
};

test("markup is as large as Qt makes it, and made of the elements it names", async ({ page }) => {
  await boxes(page, "markup");
  expect(await sizes(page, Object.keys(QT_MARKUP))).toEqual(QT_MARKUP);
  const html = (name) => page.evaluate((name) => window.objects[name].$markup.innerHTML, name);
  expect(await html("styled")).toBe("ab <b>cd</b> <u>ef</u>");
  expect(await html("lined")).toBe("ab<br>cdef");
  expect(await html("rich")).toBe("<p>ab</p><p>cdef</p>");
  expect(await html("plain")).toBe("&lt;b&gt;ab&lt;/b&gt;");
  expect(await html("linked")).toBe('go <a data-link="there" href="there">there</a> or <a data-link="https://example.org/" href="https://example.org/">away</a>');
});

test("markup keeps a fixed line height, which the font it is set in does not undo", async ({ page }) => {
  await boxes(page, "markup");
  const line = () => page.evaluate(() => getComputedStyle(window.objects.rich.$markup).lineHeight);
  await page.evaluate(() => {
    window.objects.rich.lineHeightMode = 1; // Text.FixedHeight
    window.objects.rich.lineHeight = 30;
  });
  await expect.poll(line).toBe("30px");
});

test("a text is painted in its colour, with its style around it, under it or over it", async ({ page }) => {
  await boxes(page, "markup");
  const RED = "255 0 0";
  expect(
    await pixels(page, [
      // coloured
      [4, 28],
      // outlined: white letters, a red line on each side of them
      [4, 48],
      [0, 48],
      [7, 48],
      [4, 41],
      [4, 53],
      [0, 41],
      // raised: the style colour shows below the letters
      [4, 68],
      [4, 73],
      [4, 61],
      // sunken: above them
      [4, 88],
      [4, 81],
      [4, 93],
      // a link in `linkColor`, beside text that is not one
      [4, 108],
      [24, 108],
      // `<font color size>`
      [6, 172],
    ]),
  ).toEqual([RED, WHITE, RED, RED, RED, RED, WHITE, BLACK, RED, WHITE, BLACK, RED, WHITE, BLACK, "0 128 0", "0 0 255"]);
  const lines = await page.evaluate(() => {
    const { struck, linked } = window.objects;
    return [
      getComputedStyle(struck.$markup).textDecorationLine,
      getComputedStyle(linked.$markup.querySelector("a")).textDecorationLine,
    ];
  });
  expect(lines).toEqual(["underline line-through", "underline"]);
});

test("a link is activated by a click and reported while the pointer is over it", async ({ page }) => {
  await boxes(page, "markup");
  const read = () =>
    page.evaluate(() => {
      const { linked, log } = window.objects;
      return { hovered: linked.hoveredLink, log: log.slice() };
    });
  expect(await page.evaluate(() => [4, 30, 100].map((x) => window.objects.linked.linkAt(x, 8)))).toEqual([
    "",
    "there",
    "https://example.org/",
  ]);
  await page.mouse.move(30, 108);
  expect(await read()).toEqual({ hovered: "there", log: ["hovered there"] });
  await page.mouse.click(30, 108);
  await page.mouse.move(4, 108);
  expect(await read()).toEqual({ hovered: "", log: ["hovered there", "activated there", "hovered "] });
  // The page stays where it is: a link is for `linkActivated` to follow.
  const before = page.url();
  await page.mouse.click(100, 108);
  expect((await read()).log.slice(-2)).toEqual(["hovered https://example.org/", "activated https://example.org/"]);
  expect(page.url()).toBe(before);
});

// As in Qt, a text takes a press that lands on one of its links: what
// stands under it (a MouseArea, a Flickable) does not take it from the link.
test("a link over a MouseArea is the link's to follow, and beside it the area's", async ({ page }) => {
  await boxes(page, "markup");
  const log = () => page.evaluate(() => window.objects.log.filter((line) => !line.startsWith("hovered")));
  // "ab in": the link is the 4th and 5th letters, 8 pixels each.
  await page.mouse.click(200 + 28, 248);
  expect(await log()).toEqual(["activated inside"]);
  await page.mouse.click(200 + 4, 248);
  expect(await log()).toEqual(["activated inside", "area clicked"]);
});

// The press is the text's, as in Qt, so a Flickable around it still sees
// it: let go where it was pressed, the link is followed; dragged, the
// Flickable takes it from the text, moves, and nothing is followed. The
// link's words are in a `code` of their own, as a page's often are.
test("a link in a Flickable is followed by a press, and a drag from it flicks and follows nothing", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await boxes(page, "markup");
  const log = () => page.evaluate(() => window.objects.log.filter((line) => !line.startsWith("hovered")));
  const middle = () =>
    page.evaluate(() => {
      const box = window.objects.flicked.$markup.querySelector("a code").getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
  const at = await middle();
  await page.mouse.click(at.x, at.y);
  expect(await log()).toEqual(["activated flicked"]);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step++) await page.mouse.move(at.x, at.y - 4 * step);
  // Let go away from the text: the page tells the text nothing then, and
  // the link is no longer under the pointer.
  await page.mouse.move(4, 4);
  await page.mouse.up();
  expect(await page.evaluate(() => window.objects.flick.contentY)).toBeGreaterThan(0);
  expect(await log()).toEqual(["activated flicked"]);
  expect(await page.evaluate(() => window.objects.flicked.hoveredLink)).toBe("");
  expect(errors).toEqual([]);
});

// What no pointer pressed is followed once: Enter on a link the browser
// focused.
test("a link focused by the keyboard is followed by Enter, once", async ({ page }) => {
  await boxes(page, "markup");
  await page.evaluate(() => window.objects.linked.$markup.querySelector("a").focus());
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.objects.log.filter((line) => !line.startsWith("hovered")))).toEqual(["activated there"]);
});

test("markup cannot run a script or bring a frame into the page", async ({ page }) => {
  await boxes(page, "markup");
  await page.mouse.click(204, 68);
  const read = await page.evaluate(() => {
    const { unsafe } = window.objects;
    unsafe.text =
      '<img src="data:image/png;base64,AAAA" onerror="window.hacked = 3"><a href="javascript:window.hacked = 4">ab</a>';
    window.flush();
    const first = unsafe.$markup.innerHTML;
    unsafe.$markup.querySelector("a").click();
    unsafe.text = '<b onclick="window.hacked = 1">ab</b><script>window.hacked = 2</script><iframe src="about:blank"></iframe>cd';
    window.flush();
    return [
      first,
      unsafe.$markup.innerHTML,
      window.hacked,
      document.querySelectorAll("script:not([type=module]), iframe").length,
    ];
  });
  expect(read).toEqual([
    '<img src="data:image/png;base64,AAAA"><a data-link="javascript:window.hacked = 4">ab</a>',
    "<b>ab</b>cd",
    undefined,
    0,
  ]);
});

// A picture's words are kept as written, and so is an empty `alt`: it
// says the picture is decoration, which a reader is not told of.
test("a picture's alt is kept, an empty one too", async ({ page }) => {
  await boxes(page, "markup");
  const alts = await page.evaluate(() => {
    const { unsafe } = window.objects;
    unsafe.text = '<img src="data:image/png;base64,AAAA" alt="A mark"><img src="data:image/png;base64,AAAA" alt=""><img src="data:image/png;base64,AAAA">';
    window.flush();
    return [...unsafe.$markup.querySelectorAll("img")].map((img) => img.getAttribute("alt"));
  });
  expect(alts).toEqual(["A mark", "", null]);
});

// A picture that states no size is as big as it turns out to be, and
// the text is measured again around it as it arrives.
const drawn = (height) => ({
  contentType: "image/svg+xml",
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="${height}"/>`,
});
const tallness = (page) => page.evaluate(() => window.objects.unsafe.implicitHeight);

// How often the bench is measured on once what was asked for is in.
const remeasured = (page) =>
  page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 200));
    let changes = 0;
    const seen = new MutationObserver((records) => (changes += records.length));
    seen.observe(document.querySelector(".qq-bench"), { childList: true, subtree: true });
    await new Promise((done) => setTimeout(done, 500));
    seen.disconnect();
    return changes;
  });

for (const [what, markup] of [
  ["img", '<img src="/lazy.svg" loading="lazy">'],
  ["picture", '<picture><source type="image/svg+xml" srcset="/lazy.svg"><img src="/lazy.png" loading="lazy"></picture>'],
]) {
  test(`a lazy ${what} that states no size is fetched once near, and the text makes room for it`, async ({ page }) => {
    const asked = [];
    await page.route("**/lazy.*", (route) => {
      asked.push(new URL(route.request().url()).pathname);
      return route.fulfill(drawn(120));
    });
    await boxes(page, "markup");
    await page.evaluate((markup) => {
      const { unsafe } = window.objects;
      unsafe.y = 20000;
      unsafe.text = markup;
      window.flush();
    }, markup);
    await page.waitForTimeout(500);
    expect(asked, "none while it is far below").toEqual([]);
    await page.evaluate(() => {
      window.objects.unsafe.y = 60;
      window.flush();
      // Moving the text is a transform: WebKit looks at lazy pictures again
      // only when something scrolls.
      requestAnimationFrame(() => {
        document.documentElement.style.height = "3000px";
        document.body.style.height = "3000px";
        scrollTo(0, 2);
        setTimeout(() => scrollTo(0, 0), 100);
      });
    });
    await expect.poll(() => asked, { message: "fetched once near" }).toContain("/lazy.svg");
    await expect.poll(() => tallness(page), { message: "room for it" }).toBeGreaterThanOrEqual(120);
  });
}

test("two pictures with one fallback are each made room for, and then measuring rests", async ({ page }) => {
  let answer;
  const held = new Promise((done) => (answer = done));
  let askedSecond = false;
  await page.route("**/first.svg", (route) => route.fulfill(drawn(40)));
  await page.route("**/second.svg", async (route) => {
    askedSecond = true;
    await held;
    await route.fulfill(drawn(100));
  });
  await boxes(page, "markup");
  await page.evaluate(() => {
    const picture = (name) => `<picture><source type="image/svg+xml" srcset="/${name}.svg"><img src="/fallback.png"></picture>`;
    window.objects.unsafe.text = `${picture("first")}<br>${picture("second")}`;
    window.flush();
  });
  await expect.poll(() => tallness(page), { message: "room for the first" }).toBeGreaterThanOrEqual(40);
  await expect.poll(() => askedSecond).toBe(true);
  answer();
  await expect.poll(() => tallness(page), { message: "and for the second" }).toBeGreaterThanOrEqual(140);
  expect(await remeasured(page), "both in, nothing is measured again").toBe(0);
});

// Chromium waits for the picture whatever is done; WebKit fetches once an
// img has an address. So where and when it is given one is checked too.
test("a picture never asks for the fallback of a source it can show", async ({ page }) => {
  const asked = [];
  await page.route("**/taken.*", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill(drawn(30));
  });
  await boxes(page, "markup");
  const given = await page.evaluate(() => {
    const own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    const given = [];
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...own,
      set(value) {
        given.push({ inPage: this.ownerDocument === document, loading: this.getAttribute("loading") });
        own.set.call(this, value);
      },
    });
    const picture = (loading) =>
      `<picture><source type="image/svg+xml" srcset="/taken.svg"><img src="/taken.png" loading="${loading}"></picture>`;
    window.objects.unsafe.text = `${picture("eager")}${picture("lazy")}`;
    window.flush();
    Object.defineProperty(HTMLImageElement.prototype, "src", own);
    return given;
  });
  expect(given).toEqual([
    { inPage: false, loading: "eager" },
    { inPage: false, loading: "lazy" },
  ]);
  await expect.poll(() => asked).toContain("/taken.svg");
  await page.waitForLoadState("networkidle");
  expect(asked).not.toContain("/taken.png");
});

test("a picture that switches back to an earlier file is measured again, and then measuring rests", async ({ page }) => {
  await page.route("**/narrow.svg", (route) => route.fulfill(drawn(60)));
  await page.route("**/broad.svg", (route) => route.fulfill(drawn(150)));
  await page.setViewportSize({ width: 500, height: 600 });
  await boxes(page, "markup");
  await page.evaluate(() => {
    window.objects.unsafe.text =
      '<picture><source media="(max-width: 600px)" srcset="/narrow.svg"><img src="/broad.svg"></picture>';
    window.flush();
  });
  await expect.poll(() => tallness(page), { message: "room for the narrow one" }).toBeGreaterThanOrEqual(60);
  await expect.poll(() => tallness(page), { message: "and no more" }).toBeLessThan(100);
  await page.setViewportSize({ width: 1000, height: 600 });
  await expect.poll(() => tallness(page), { message: "room for the broad one" }).toBeGreaterThanOrEqual(150);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => tallness(page), { message: "the narrow one again" }).toBeLessThan(100);
  expect(await remeasured(page), "switched back, nothing is measured again").toBe(0);
});

test("a picture that keeps its file at another density is measured again, and then measuring rests", async ({ page }) => {
  await page.route("**/dense.svg", (route) => route.fulfill(drawn(120)));
  await page.setViewportSize({ width: 500, height: 600 });
  await boxes(page, "markup");
  await page.evaluate(() => {
    // One file: 80 wide at a density of 1 and 160 at a half, so twice as tall.
    window.objects.unsafe.text =
      '<picture><source type="image/svg+xml" srcset="/dense.svg 80w" sizes="(max-width: 600px) 80px, 160px">' +
      '<img src="/dense.svg"></picture>';
    window.flush();
  });
  const file = () => page.evaluate(() => window.objects.unsafe.$markup.querySelector("img").currentSrc);
  await expect.poll(() => tallness(page), { message: "room for it at 80 wide" }).toBeGreaterThanOrEqual(120);
  await expect.poll(() => tallness(page), { message: "and no more" }).toBeLessThan(200);
  const first = await file();
  await page.setViewportSize({ width: 1000, height: 600 });
  await expect.poll(() => tallness(page), { message: "room for it at 160 wide" }).toBeGreaterThanOrEqual(240);
  expect(await file(), "the same file").toBe(first);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => tallness(page), { message: "80 wide again" }).toBeLessThan(200);
  expect(await remeasured(page), "back at the first density, nothing is measured again").toBe(0);
});

// A page's header loads its pictures one by one while the page is made:
// each arrival measures again the markup that holds a picture, which it
// may move, and nothing else, which it cannot.
test("a picture's arrival measures again only the markup with a picture in it", async ({ page }) => {
  await page.route("**/held.svg", (route) => route.fulfill(drawn(20)));
  await boxes(page, "markup");
  await page.evaluate(() => {
    window.objects.unsafe.text = '<img src="/held.svg">';
    window.flush();
  });
  await expect.poll(() => tallness(page), { message: "the picture is in" }).toBeGreaterThanOrEqual(20);
  const address = await pictureCopies(page);
  const measured = await page.evaluate(async (address) => {
    const { arrive } = await import(address);
    // What the off-page bench is given to lay out (richtext.js `survey`).
    const watch = new MutationObserver(() => {});
    watch.observe(document.body, { childList: true, subtree: true });
    arrive({ target: window.copyOf("news", 0, true) });
    window.flush();
    const laid = { pictured: 0, plain: 0 };
    for (const { target, addedNodes } of watch.takeRecords()) {
      if (!target.parentElement?.classList.contains("qq-bench")) continue;
      for (const node of addedNodes) {
        if (node.localName === "img") laid.pictured++;
        else if (node.textContent?.includes("cdef")) laid.plain++;
      }
    }
    watch.disconnect();
    return laid;
  }, address);
  expect(measured.pictured, "the markup with a picture is measured again").toBeGreaterThan(0);
  expect(measured.plain, "markup with none is not").toBe(0);
});

test("a text that shows a picture lets it go once the text is gone", async ({ page }) => {
  // What watches a picture's box, and is not yet told to stop.
  await page.addInitScript(() => {
    window.watching = new Set();
    const Own = window.ResizeObserver;
    window.ResizeObserver = class extends Own {
      observe(target, ...rest) {
        if (target.localName === "img") window.watching.add(this);
        return super.observe(target, ...rest);
      }
      disconnect() {
        window.watching.delete(this);
        return super.disconnect();
      }
    };
  });
  await page.route("**/dense.svg", (route) => route.fulfill(drawn(120)));
  await boxes(page, "markup");
  const watched = () => page.evaluate(() => window.watching.size);
  await page.evaluate(() => {
    window.objects.pictured.active = true;
    window.flush();
  });
  await expect.poll(watched, { message: "its picture is watched" }).toBe(1);
  await page.evaluate(() => {
    window.objects.pictured.active = false;
    window.flush();
  });
  await expect.poll(watched, { message: "and no longer once the Loader lets the text go" }).toBe(0);
});

// Pictures for the tests of what is known of them, without fetching
// anything: `copyOf(set, index, shown)` is what the browser's img says of a
// copy of picture `index` of a set, a picture with a choice of its own,
// arrived at a size of its own. Returns the page's own instance of the
// module, by the address it was loaded from.
async function pictureCopies(page) {
  return page.evaluate(() => {
    window.copyOf = (set, index, shown) => {
      const picture = document.createElement("picture");
      const source = document.createElement("source");
      source.srcset = `/${set}-${index}.svg`;
      picture.append(source);
      const src = `/${set}.png`;
      return { localName: "img", currentSrc: `/${set}-${index}.svg`, src, naturalWidth: 80, naturalHeight: 1 + index, parentElement: picture, getAttribute: () => src, dataset: {}, isConnected: shown };
    };
    return performance.getEntriesByType("resource").find(({ name }) => /\/QtQuick\/richtext\.js/.test(name)).name;
  });
}

// What nobody holds any more is collected, as the browser does in time.
async function collected(page) {
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.collectGarbage");
  await session.detach();
}

// 300 copies of a set arrive; with `holder`, they are kept as long as
// `window[holder]` is, as the page keeps what it shows and a survey the copies
// it measured. Returns how often that measured everything again.
function arrivals(page, address, set, holder) {
  return page.evaluate(
    async ({ address, set, holder }) => {
      const { arrive, remembered } = await import(address);
      const before = remembered().measures;
      const copies = Array.from({ length: 300 }, (_, index) => window.copyOf(set, index, holder === "shownCopies"));
      for (const image of copies) arrive({ target: image });
      if (holder) window[holder] = copies;
      window.flush();
      return remembered().measures - before;
    },
    { address, set, holder },
  );
}

// Pictures that pass by and are gone arrive until what is known is swept,
// which forgets what nobody holds. Returns whether it forgot anything. After
// each, `window.passedBy`, if a test has one.
async function swept(page, address) {
  const pass = (until) =>
    page.evaluate(
      async ({ address, until }) => {
        const { arrive, remembered } = await import(address);
        window.passed ??= 0;
        for (let count = 0; count < 300 || until; count++) {
          const before = remembered().arrived;
          arrive({ target: window.copyOf("passing", window.passed++, false) });
          window.passedBy?.();
          if (remembered().arrived < before) return true;
          if (count > 8192) return false;
        }
        return false;
      },
      { address, until },
    );
  await pass(false);
  await collected(page);
  const forgot = await pass(true);
  await page.evaluate(() => window.flush());
  return forgot;
}

// What is known of the pictures that arrived is kept to as many as the
// markup and its measures hold, however many a page shows over its life.
test("the pictures that arrived and the choices picked are kept to a bounded number", async ({ page }) => {
  await boxes(page, "markup");
  const address = await pictureCopies(page);
  const sizes = [];
  // 600 pictures in three rounds, each round's gone before the next.
  for (let round = 0; round < 3; round++) {
    const each = await page.evaluate(
      async ({ address, round }) => {
        const { arrive, remembered } = await import(address);
        const sizes = [];
        for (let index = round * 200; index < (round + 1) * 200; index++) {
          arrive({ target: window.copyOf("many", index, false) });
          const { arrived, picked } = remembered();
          sizes.push({ arrived, picked });
        }
        window.flush();
        return sizes;
      },
      { address, round },
    );
    sizes.push(...each);
    await collected(page);
  }
  expect(sizes[199], "each one is kept while there are few").toEqual({ arrived: 200, picked: 200 });
  const most = Math.max(...sizes.flatMap(({ arrived, picked }) => [arrived, picked]));
  expect(most, "and no more than the markup's 256 and the one just come").toBeLessThanOrEqual(257);
});

// More pictures than that shown at once are all kept while they are shown:
// a measure makes each anew, and the copies' arrivals are not news, or each
// would measure everything again, and so on. A measure's copies have left
// the bench before they arrive: what keeps them known is the page's.
test("more than 256 pictures shown at once settle, and are forgotten once they leave", async ({ page }) => {
  await boxes(page, "markup");
  const address = await pictureCopies(page);
  const counts = () => page.evaluate(async (address) => (await import(address)).remembered(), address);
  expect(await arrivals(page, address, "live", "shownCopies"), "each picture shown is measured for once").toBe(300);
  // A measure's own copies of the same 300, made anew, off the page.
  expect(await arrivals(page, address, "live"), "and its copies' arrivals measure nothing again").toBe(0);
  const kept = await counts();
  expect([kept.arrived, kept.picked], "all 300 are kept while they are shown").toEqual([300, 300]);
  await collected(page);
  expect(await swept(page, address), "what nobody holds is forgotten").toBe(true);
  expect(await arrivals(page, address, "live"), "but not what the page shows, which its copies do not hold").toBe(0);
  // They leave the page.
  await page.evaluate(() => delete window.shownCopies);
  await collected(page);
  expect(await swept(page, address), "once they leave").toBe(true);
  expect(await arrivals(page, address, "live"), "they are forgotten, and arrive as news").toBe(300);
});

// A Text that is measured and not shown has no picture on the page, only the
// copies its survey made, and those are kept as long as the survey is. More
// than 256 of them settle too.
test("more than 256 pictures only measured settle, and stay known while measured", async ({ page }) => {
  await boxes(page, "markup");
  const address = await pictureCopies(page);
  expect(await arrivals(page, address, "unseen", "surveyCopies"), "each picture measured is measured for once").toBe(300);
  // The next measure's copies, which its survey keeps in place of the last.
  expect(await arrivals(page, address, "unseen", "surveyCopies"), "and its copies' arrivals measure nothing again").toBe(0);
  await collected(page);
  expect(await swept(page, address), "what nobody holds is forgotten").toBe(true);
  expect(await arrivals(page, address, "unseen", "surveyCopies"), "but not what the survey still holds").toBe(0);
});

// The same, with no stand-in: a Text's own survey holds the copies it made,
// for as long as the Text keeps that measure, though the cache of surveys is
// emptied. The page's own pictures never arrive here, so only the copies say
// what is known. Each copy arrives at once, as one from the browser's cache.
test("a Text keeps its measure's copies, and what is known of them, past the cache", async ({ page }) => {
  await page.route("**/held-*.png", () => new Promise(() => {}));
  await boxes(page, "markup");
  const address = await pictureCopies(page);
  await page.evaluate(() => {
    // Each copy listened to for its arrival, held weakly.
    const own = EventTarget.prototype.addEventListener;
    window.measured = [];
    window.sources = new Set();
    HTMLImageElement.prototype.addEventListener = function (type, ...rest) {
      if (type === "load") window.measured.push({ ref: new WeakRef(this), done: false });
      return own.call(this, type, ...rest);
    };
    // The copies made so far arrive; what they measure makes the next ones.
    window.deliver = () => {
      for (const copy of [...window.measured]) {
        if (copy.done) continue;
        copy.done = true;
        const image = copy.ref.deref();
        if (!image) continue;
        window.sources.add(image.currentSrc || image.src);
        image.dispatchEvent(new Event("load"));
      }
    };
    window.objects.unsafe.text = [0, 1, 2].map((index) => `<img src="/held-${index}.png">`).join("");
    window.flush();
  });
  const round = () =>
    page.evaluate(async (address) => {
      const { remembered } = await import(address);
      const before = remembered().measures;
      window.deliver();
      return remembered().measures - before;
    }, address);
  expect(await round(), "each picture measured is measured for once").toBe(3);
  expect(await round(), "the next measure's copies are not news").toBe(0);
  // More measures than the cache of surveys keeps, which empties it.
  await page.evaluate(() => {
    for (let index = 0; index < 300; index++) {
      window.objects.rich.text = `<p>${index}</p>`;
      window.flush();
    }
  });
  await collected(page);
  const held = await page.evaluate(() => window.measured.filter(({ ref }) => ref.deref()).length);
  expect(held, "the Text's measure still holds its copies").toBeGreaterThanOrEqual(3);
  // Each passing picture measures the Text again, and its copies arrive.
  await page.evaluate(() => (window.passedBy = window.deliver));
  expect(await swept(page, address), "what nobody holds is forgotten").toBe(true);
  const again = await page.evaluate(async (address) => {
    const { arrive, remembered } = await import(address);
    delete HTMLImageElement.prototype.addEventListener;
    const before = remembered().measures;
    for (const source of window.sources) {
      arrive({ target: { localName: "img", currentSrc: source, src: source, naturalWidth: 0, naturalHeight: 0, dataset: {}, parentElement: null } });
    }
    window.flush();
    return remembered().measures - before;
  }, address);
  expect(again, "but not what the Text's copies arrived as").toBe(0);
});

// Firefox picks a picture's source in a task of its own, so each new copy on
// the bench is still empty, and still to load, when it is measured. Made so
// here in any browser: one that says it is complete is not listened to.
async function pickedLate(page) {
  await page.addStyleTag({ content: ".qq-bench picture > img { display: none; }" });
  await page.evaluate(() => {
    for (const [name, late] of [["naturalWidth", 0], ["complete", false]]) {
      const own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, name);
      Object.defineProperty(HTMLImageElement.prototype, name, {
        ...own,
        get() {
          return this.closest(".qq-bench") ? late : own.get.call(this);
        },
      });
    }
  });
}

test("pictures picked after the bench is measured are made room for, and again when the text changes", async ({ page }) => {
  await page.route("**/one.svg", (route) => route.fulfill(drawn(120)));
  await page.route("**/two.svg", (route) => route.fulfill(drawn(100)));
  await boxes(page, "markup");
  await pickedLate(page);
  await page.evaluate(() => {
    const picture = (name) => `<picture><source type="image/svg+xml" srcset="/${name}.svg"><img src="/fallback.png"></picture>`;
    window.objects.unsafe.text = `${picture("one")}<br>${picture("two")}`;
    window.flush();
  });
  await expect.poll(() => tallness(page), { message: "room for both" }).toBeGreaterThanOrEqual(220);
  const changed = await page.evaluate(() => {
    window.objects.unsafe.text += "more";
    window.flush();
    return window.objects.unsafe.implicitHeight;
  });
  expect(changed, "and as soon as the text changes").toBeGreaterThanOrEqual(220);
  expect(await remeasured(page), "both known, nothing is measured again").toBe(0);
});

test("a picture picked late keeps the size of the density it was picked at", async ({ page }) => {
  await page.route("**/late.svg", (route) => route.fulfill(drawn(120)));
  await page.setViewportSize({ width: 500, height: 600 });
  await boxes(page, "markup");
  await pickedLate(page);
  await page.evaluate(() => {
    window.objects.unsafe.text =
      '<picture><source type="image/svg+xml" srcset="/late.svg 80w" sizes="(max-width: 600px) 80px, 160px">' +
      '<img src="/late.svg"></picture>';
    window.flush();
  });
  await expect.poll(() => tallness(page), { message: "room for it at 80 wide" }).toBeGreaterThanOrEqual(120);
  await page.setViewportSize({ width: 1000, height: 600 });
  await expect.poll(() => tallness(page), { message: "room for it at 160 wide" }).toBeGreaterThanOrEqual(240);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => tallness(page), { message: "80 wide again" }).toBeLessThan(200);
  expect(await remeasured(page), "known at each density, nothing is measured again").toBe(0);
});

test("a source's width descriptor is read by its sizes", async ({ page }) => {
  await page.route("**/sized.svg", (route) => route.fulfill(drawn(120)));
  await boxes(page, "markup");
  await page.evaluate(() => {
    window.objects.unsafe.text =
      '<picture><source type="image/svg+xml" srcset="/sized.svg 80w" sizes="80px"><img src="/sized.png"></picture>';
    window.flush();
  });
  const shown = () =>
    page.evaluate(() => {
      const picture = window.objects.unsafe.$markup.querySelector("picture");
      return [picture.querySelector("source").getAttribute("sizes"), picture.querySelector("img").getBoundingClientRect().width];
    });
  await expect.poll(shown).toEqual(["80px", 80]);
});

// A picture in more than one format: the browser takes the first source
// it can show, and the `img` in it where it can show none. Only a
// picture's sources are kept, only pictures, and only what picks one;
// the `img` may say to load once near the screen and to decode apart, in
// any case.
test("a picture offers its formats, and its img loads lazily", async ({ page }) => {
  await boxes(page, "markup");
  const read = await page.evaluate(() => {
    const { unsafe } = window.objects;
    unsafe.text =
      '<picture><source type="image/avif" srcset="a.avif"><source type="image/webp" srcset="a.webp 1x, b.webp 2x" media="(min-width: 1px)" onerror="window.hacked = 5">' +
      '<source type="text/html" srcset="c.html"><img src="a.png" width="40" height="20" alt="A" loading="lazy" decoding="async"></picture>' +
      '<source type="image/webp" srcset="d.webp"><img src="b.png" loading="soon" decoding="later">' +
      '<img src="c.png" loading="LAZY" decoding="Async"><img src="d.png" loading="Soon" decoding="SYNC">';
    window.flush();
    const sources = [...unsafe.$markup.querySelectorAll("source")].map((source) => [
      source.parentElement.localName,
      source.getAttribute("type"),
      source.getAttribute("srcset"),
      source.getAttribute("media"),
      source.getAttribute("onerror"),
    ]);
    const images = [...unsafe.$markup.querySelectorAll("img")].map((img) => [
      img.parentElement.localName === "picture",
      img.getAttribute("loading"),
      img.getAttribute("decoding"),
      img.style.width,
    ]);
    return { sources, images, hacked: window.hacked };
  });
  expect(read).toEqual({
    sources: [
      ["picture", "image/avif", "a.avif", null, null],
      ["picture", "image/webp", "a.webp 1x, b.webp 2x", "(min-width: 1px)", null],
    ],
    images: [
      [true, "lazy", "async", "40px"],
      [false, null, null, ""],
      [false, "lazy", "async", ""],
      [false, null, "sync", ""],
    ],
    hacked: undefined,
  });
});

// A link to a page carries its `href`, for a crawler and a new tab;
// one whose scheme could run a script, however it is hidden, does not.
test("a link to a page is followable, and a script's is not", async ({ page }) => {
  await boxes(page, "markup");
  const hrefs = await page.evaluate(() => {
    const { linked } = window.objects;
    linked.text = '<a href="/docs/">a</a><a href="#top">b</a><a href="mailto:x@example.org">c</a><a href="java&#9;script:x">d</a><a href=" JAVASCRIPT:x">e</a><a href="data:text/html,x">f</a><a href="vbscript:x">g</a>';
    window.flush();
    return [...linked.$markup.querySelectorAll("a")].map((a) => [a.dataset.link, a.getAttribute("href")]);
  });
  expect(hrefs).toEqual([
    ["/docs/", "/docs/"],
    ["#top", "#top"],
    ["mailto:x@example.org", "mailto:x@example.org"],
    ["java\tscript:x", null],
    [" JAVASCRIPT:x", null],
    ["data:text/html,x", null],
    ["vbscript:x", null],
  ]);
});

// An anchor's name is a place in the text: an address's fragment that
// names it is where the browser scrolls, with no script to ask.
test("an anchor's name stands in the markup, with or without an address", async ({ page }) => {
  await boxes(page, "markup");
  const anchors = await page.evaluate(() => {
    const { linked } = window.objects;
    linked.text = '<a name="intro"></a>Intro <a name="more" href="/more/">more</a>';
    window.flush();
    return [...linked.$markup.querySelectorAll("a")].map((a) => [a.getAttribute("name"), a.getAttribute("href")]);
  });
  expect(anchors).toEqual([
    ["intro", null],
    ["more", "/more/"],
  ]);
});

test("a text changes between plain and markup, and is justified or set from the right", async ({ page }) => {
  await boxes(page, "markup");
  const read = await page.evaluate(() => {
    const { styled, plain, justified, arabic } = window.objects;
    const ink = (element, text) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const box = range.getBoundingClientRect();
      const frame = text.$node.getBoundingClientRect();
      return [box.left - frame.left, box.right - frame.left];
    };
    const rows = [...justified.$markup.children].map((row) => [row.textContent, ...ink(row, justified)]);
    const right = [arabic.horizontalAlignment, arabic.effectiveHorizontalAlignment, ink(arabic.$markup, arabic)[1]];
    plain.textFormat = 4;
    styled.text = "abcd";
    arabic.horizontalAlignment = 1;
    window.flush();
    return {
      rows,
      right,
      plain: [plain.implicitWidth, plain.$markup.innerHTML],
      styled: [styled.implicitWidth, styled.$markup.innerHTML, styled.$markup.className],
      left: [arabic.effectiveHorizontalAlignment, ink(arabic.$markup, arabic)[0]],
    };
  });
  expect(read).toEqual({
    // Every line but the last reaches both edges.
    rows: [
      ["one two", 0, 80],
      ["three four", 0, 80],
      ["five", 0, 32],
    ],
    right: [2, 2, 100],
    plain: [20, "<b>ab</b>"],
    styled: [32, "abcd", "qq-text"],
    left: [1, 0],
  });
});
