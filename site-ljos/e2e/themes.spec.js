// Every live example and every demo, running, in the reader's light and
// dark: what each draws stays readable on what it stands on (axe-core's
// color-contrast, WCAG AA), whichever scheme the browser asks for and
// whichever the reader picks in the header after the page is open.
import AxeBuilder from "@axe-core/playwright";
import { centre, classify, expect, livePages, open, press, run, runButton, sceneRuns, test } from "./fixtures.js";

// axe's contrast, and nothing else: the rest of what axe asks is
// tests/a11y.spec.js's. What axe cannot decide (`incomplete`: words it
// calls partly hidden, or on a background it cannot read) is measured
// here, and what cannot be measured either is counted, not passed: the
// ListView example's current row was under AA and passed until #358
// because its highlight ended 0.03 px before its words did (#366).
async function contrast(page, include) {
  const { violations, incomplete } = await new AxeBuilder({ page }).include(include).withRules(["color-contrast"]).analyze();
  const found = violations.flatMap(({ nodes }) => nodes.map((node) => ({ target: node.target, line: `${node.target.join(" ")} — ${node.failureSummary?.split("\n").slice(1).join(" ").trim()}` })));
  for (const node of incomplete.flatMap(({ nodes }) => nodes)) {
    const why = node.any.map(({ message }) => message).join(" ") || "axe gave no reason";
    const seen = await measured(page, node.target);
    if (seen.ratio === undefined) found.push({ target: node.target, line: `${node.target.join(" ")} — not measured: axe could not (${why}), and ${seen.why}` });
    else if (seen.ratio < seen.needs)
      // In axe's own words for a violation, so UNDER_AA reads it the same.
      found.push({
        target: node.target,
        line: `${node.target.join(" ")} — Element has insufficient color contrast of ${seen.ratio.toFixed(2)} (foreground color: ${seen.foreground}, background color: ${seen.background}, font size: ${seen.size}; measured here, as axe could not: ${why}). Expected contrast ratio of ${seen.needs}:1`,
      });
  }
  return found;
}

// The contrast of the words at `target` on what is drawn under them, as
// the browser composites it at the middle of their first line: their
// colour, through the opacity of every box around them, over each
// background under that point down to the first opaque one, then the
// page's. A picture under the words (a background image, or a canvas or
// SVG drawn there, whose pixels no style says), or a colour that is not
// sRGB, is not measured, and says why.
function measured(page, target) {
  return page.evaluate((target) => {
    if (target.length !== 1) return { why: `its words are in a frame or shadow root (${target.join(" > ")})` };
    const element = document.querySelector(target[0]);
    if (!element) return { why: "its element is gone" };
    const parse = (text) => {
      const found = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(text);
      return found ? { rgb: [1, 2, 3].map((at) => Number(found[at])), a: found[4] === undefined ? 1 : Number(found[4]) } : null;
    };
    const through = (colour, box) => {
      for (let at = box; at; at = at.parentElement) colour.a *= Number(getComputedStyle(at).opacity);
      return colour;
    };
    const over = (top, under) => ({ rgb: top.rgb.map((channel, at) => top.a * channel + (1 - top.a) * under.rgb[at]), a: 1 });
    const style = getComputedStyle(element);
    const words = parse(style.color);
    if (!words) return { why: `its colour ${style.color} is not sRGB` };
    through(words, element);
    const range = document.createRange();
    range.selectNodeContents(element);
    const line = [...range.getClientRects()].find((rect) => rect.width > 0 && rect.height > 0) ?? element.getBoundingClientRect();
    const [x, y] = [line.left + line.width / 2, line.top + line.height / 2];
    // Everything drawn at the point, whatever the pointer may reach.
    const reach = document.createElement("style");
    reach.textContent = "* { pointer-events: auto !important; }";
    document.head.append(reach);
    const stack = document.elementsFromPoint(x, y);
    reach.remove();
    const layers = [];
    for (const box of stack.slice(Math.max(0, stack.indexOf(element)))) {
      const look = getComputedStyle(box);
      if (box !== element && (box.tagName === "CANVAS" || box instanceof SVGElement))
        return { why: `a <${box.tagName.toLowerCase()}> draws under them, and what it draws is not measured` };
      if (look.backgroundImage !== "none") return { why: `<${box.tagName.toLowerCase()} class="${box.getAttribute("class") ?? ""}"> draws a picture under them (${look.backgroundImage.slice(0, 60)})` };
      const colour = parse(look.backgroundColor);
      if (!colour) return { why: `a background under them, ${look.backgroundColor}, is not sRGB` };
      through(colour, box);
      if (colour.a > 0) layers.push(colour);
      if (colour.a >= 1) break;
    }
    let ground = { rgb: [255, 255, 255], a: 1 };
    for (const layer of layers.reverse()) ground = over(layer, ground);
    const seen = over(words, ground);
    const luminance = ({ rgb }) => {
      const [r, g, b] = rgb.map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [light, dark] = [luminance(seen), luminance(ground)].sort((a, b) => b - a);
    const hex = ({ rgb }) => `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
    const px = parseFloat(style.fontSize);
    const large = px >= 24 || (px >= 18.66 && Number(style.fontWeight) >= 700);
    return { ratio: (light + 0.05) / (dark + 0.05), needs: large ? 3 : 4.5, foreground: hex(seen), background: hex(ground), size: `${px}px` };
  }, target);
}

// Words that stand a fraction of a pixel past the box drawn under them
// are what axe calls partly hidden and leaves out; they are measured, and
// counted when under AA, and not when at or above it. Words on a picture
// cannot be, and are counted too, saying why.
test("words axe cannot decide are measured, and counted when under AA or unmeasured", async ({ page }) => {
  await page.setContent(`<body style="margin:0;background:#fff;font:12px sans-serif">
    <div data-check style="position:relative;height:60px">
      <div id="highlight" style="position:absolute;left:0;top:0;height:20px;background:#308cc6"></div>
      <span id="row" style="position:absolute;left:0;top:2px;color:#fff">apple</span>
      <span id="ok" style="position:absolute;left:0;top:22px;color:#222;background:#fff">ok</span>
      <div id="dark" style="position:absolute;left:0;top:40px;height:20px;background:#000"></div>
      <span id="good" style="position:absolute;left:0;top:42px;color:#fff">pear</span>
    </div>
    <div data-check style="position:relative;height:20px;background-image:linear-gradient(#308cc6,#308cc6)">
      <span id="pic" style="color:#fff">on a picture</span>
    </div>
    <div data-check style="position:relative;height:40px">
      <canvas id="paint" width="200" height="20" style="position:absolute;left:0;top:0"></canvas>
      <span id="oncanvas" style="position:absolute;left:0;top:2px;color:#000">on a canvas</span>
      <svg style="position:absolute;left:0;top:20px" width="200" height="20"><rect width="200" height="20" fill="#000"/></svg>
      <span id="onsvg" style="position:absolute;left:0;top:22px;color:#000">on an svg</span>
    </div></body>`);
  await page.evaluate(() => {
    const paint = document.querySelector("#paint").getContext("2d");
    paint.fillStyle = "#000";
    paint.fillRect(0, 0, 200, 20);
  });
  // Each highlight ends 0.03 px before its words do, as the row's did.
  await page.evaluate(() => {
    for (const [words, under] of [["#row", "#highlight"], ["#good", "#dark"]]) {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(words));
      document.querySelector(under).style.width = `${range.getBoundingClientRect().right - 0.03}px`;
    }
  });
  const { incomplete } = await new AxeBuilder({ page }).include("[data-check]").withRules(["color-contrast"]).analyze();
  expect(incomplete.flatMap(({ nodes }) => nodes.map(({ target }) => target.join(" "))), "axe leaves both undecided").toEqual(expect.arrayContaining(["#row", "#good", "#pic"]));
  const lines = (await contrast(page, "[data-check]")).map(({ line }) => line);
  expect(lines.find((line) => line.startsWith("#row")), "the row past its highlight is measured, as axe would").toMatch(
    /insufficient color contrast of 3\.\d\d \(foreground color: #ffffff, background color: #308cc6/,
  );
  expect(lines.find((line) => line.startsWith("#pic")), "words on a picture are counted, with why").toMatch(/not measured: .*draws a picture/);
  // Black on a black-painted canvas or SVG would measure 21:1 against the
  // page if their pixels were skipped.
  expect(lines.find((line) => line.startsWith("#oncanvas")), "words on a canvas are counted, with why").toMatch(/not measured: .*a <canvas> draws under them/);
  expect(lines.find((line) => line.startsWith("#onsvg")), "words on an SVG are counted, with why").toMatch(/not measured: .*a <(svg|rect)> draws under them/);
  expect(lines.some((line) => line.startsWith("#good")), "words axe left undecided that measure 21:1 are not counted").toBe(false);
  expect(lines.some((line) => line.startsWith("#ok")), "readable words are not").toBe(false);
});
const unreadable = async (page, include) => (await contrast(page, include)).map(({ line }) => line);

// What each scheme is asked by: the browser's own setting, before
// anything is opened.
const SCHEMES = ["light", "dark"];

// An example whose opening comment says it trips the contrast check is
// there to show what that looks like, and is not read for it.
const showsUnreadable = ({ code }) => /^(\s*\/\/[^\n]*\n)*?\s*\/\/[^\n]*color-text-contrast/.test(code);

// Basic's placeholderText is see-through: #88353637 in light
// (packages/runtime/QtQuick/Controls/Basic/index.js:37, from ljos-ui's
// palette.rs) and #88c8c9cb in dark (QtQuick/Palette.ts:89). What it
// comes to depends on what it is drawn on: #919191 on #f9f9f8 (2.99:1)
// or #939494 on white (3.04:1) in light, #707172 on #0c0c0c (3.99:1) in
// dark, all under AA. A field in Ljós's own style no longer draws its
// placeholder in it: Ljos.Controls' TextField and TextArea (TextArea's
// own since ljos-ui 3bdb194e) take Theme.placeholder, which Theme.ljos
// reaches to 4.5:1 on a raised surface. So a placeholder is counted as
// any words are, and the test at the end holds it to AA. Words an example
// draws in Basic's colour itself are under AA, and UNDER_AA names them.
const PLACEHOLDER = { light: "#88353637", dark: "#88c8c9cb" };
const rgba = (hex) => {
  const digits = hex.slice(1);
  const [a, rgb] = digits.length === 8 ? [parseInt(digits.slice(0, 2), 16) / 255, digits.slice(2)] : [1, digits];
  return { a, rgb: [0, 2, 4].map((at) => parseInt(rgb.slice(at, at + 2), 16)) };
};
// What a colour comes to on an opaque background, to within rounding.
const drawsAs = (colour, background, seen) => {
  const { a, rgb } = rgba(colour);
  const under = rgba(background).rgb;
  return rgba(seen).rgb.every((channel, at) => Math.abs(channel - (a * rgb[at] + (1 - a) * under[at])) <= 2);
};
const inPlaceholderColour = (colorScheme, line) => {
  const [, seen, background] = /foreground color: (#[0-9a-f]{6}), background color: (#[0-9a-f]{6})/.exec(line) ?? [];
  return seen !== undefined && drawsAs(PLACEHOLDER[colorScheme], background, seen);
};
// The words an axe node draws, and whether they are an empty field's
// placeholder: the field's input or textarea is named by them (a field
// is called by its placeholder until it is given a name), holds no text,
// and is where they are drawn, as a placeholder stands in for the text
// the field would show. Words beside the field that say the same are
// not its placeholder. The field is looked for no further out than the
// TextField that holds both.
const placeholderOf = (page, target) =>
  page.evaluate((selector) => {
    const element = document.querySelector(selector);
    const words = element?.textContent.trim() ?? "";
    const drawn = element?.getBoundingClientRect();
    const under = (field) => {
      const box = field.getBoundingClientRect();
      const [x, y] = [drawn.left + drawn.width / 2, drawn.top + drawn.height / 2];
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    };
    for (let at = element?.parentElement, out = 0; at && out < 3; at = at.parentElement, out += 1) {
      const field = [...at.querySelectorAll("input, textarea")].find((each) => each.getAttribute("aria-label") === words && under(each));
      if (field) return { words, placeholder: field.value === "" };
    }
    return { words, placeholder: false };
  }, target.join(" "));

// A field's placeholder is drawn where its text would be, and meets AA.
// Words beside the field that say the same in Basic's placeholder colour
// are the example's own and are counted: Notes is the TextArea's
// placeholder, and is a Text too.
test("words beside an empty field that say what its placeholder says are counted, and the placeholder is readable", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const route = "/controls/value-inputs/";
  const { examples } = livePages().find((each) => each.route === route);
  const example = examples.find((each) => /placeholderText: "Notes"/.test(each.code));
  await open(page, route);
  const block = await run(page, example.index);
  await press(block.block.getByRole("textbox").first());
  await expect(block.block.locator(".cm-editor.cm-focused"), "the code editor has the keyboard").toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    example.code.replace("    TextArea {", `    Text { text: "Notes"; color: "${PLACEHOLDER.light}" }\n\n    TextArea {`),
  );
  const notes = block.block.locator(".qq-text").filter({ hasText: /^Notes$/ });
  await expect(notes, "the edit ran: the Text and the placeholder").toHaveCount(2, { timeout: 30_000 });
  // axe reads what text stands on from what is drawn at its point, which
  // is known only inside the window: words below it are left out, not
  // counted. The open editor pushes the example down, so it is centred.
  await centre(block.running);
  for (const at of [0, 1]) await expect(notes.nth(at), "both are in the window for axe to read").toBeInViewport();
  await sceneRuns(page, 400, "the edited example settles");
  await block.running.evaluate((element) => element.setAttribute("data-themes-check", ""));
  const all = await contrast(page, "[data-themes-check]");
  expect(all.filter(({ line }) => inPlaceholderColour("light", line)), "axe finds the Text under AA, and not the field's placeholder").toHaveLength(1);
  const found = await unexcused(page, "[data-themes-check]", "light", route, new Set());
  expect(found, "only the Text is counted").toHaveLength(1);
  const counted = await page.evaluate((selector) => document.querySelector(selector).getBoundingClientRect().top, found[0].split(" — ")[0]);
  const [above] = await notes.evaluateAll((each) => each.map((element) => element.getBoundingClientRect().top).sort((a, b) => a - b));
  expect(counted, "and what is counted is the Text, above the field").toBe(above);
});

// Examples from ljos-ui's docs that draw real words under AA. Listed by
// their words and only on their own page; the docs are to change them,
// each beside its ljos-ui issue. Each listed one must still be found, so
// the list empties as they are fixed.
// - Words in the placeholder colour are listed by their words alone: the
//   check knows that colour (ljos-ui#1010).
// - Words in a pair of the default palette name the scheme and the two
//   colours axe measures them in (`pair`, foreground then background), so
//   the same words in other colours or the other scheme are counted.
//   The ListView example's current row is palette.highlightedText on
//   palette.highlight, which in light is Basic's pair (Palette.ts, as
//   ljos-ui's palette.rs has it), #090909 on #0066ff, 4.11:1 (ljos-ui#1018;
//   before the runtime gave a plain item the style's palette it was Fusion's,
//   #ffffff on #308cc6, 3.68:1). It was always under AA, but
//   axe read it only once the rows were set in the site's face (#358):
//   before, the text's box and the highlight's were not quite the same, so
//   axe called the row partly hidden and left it out.
// - Words as short as a digit name their example too (`example`, its
//   hash): "0" is in most examples' code. axe leaves such words out as
//   too short to tell (#366), so the check measures them itself.
//   - The GridView example's current cell keeps the text's own colour
//     on the highlight: its Text reads `GridView.isCurrentItem`, which
//     is attached to the delegate's root only, so it is never true there.
//     ljos-ui's docs now read `cell.GridView.isCurrentItem`; this goes
//     when the site's docs pin moves past it.
//   - The testing page's counter is a Text with no colour on an Item
//     with no background, so in dark it is black on the page.
const UNDER_AA = [
  { route: "/quality/layout-and-typography/", words: "Select at least one result to publish" },
  { route: "/data/list-and-grid-views/", words: "apple", scheme: "light", pair: ["#090909", "#0066ff"] },
  { route: "/data/list-and-grid-views/", example: "942cf536c2686a3f", words: "0", scheme: "light", pair: ["#26282a", "#0066ff"] },
  { route: "/data/list-and-grid-views/", example: "942cf536c2686a3f", words: "0", scheme: "dark", pair: ["#d4d6d8", "#0d69f2"] },
  { route: "/start/testing/", example: "fb234491c2ca141a", words: "0", scheme: "dark", pair: ["#000000", "#303037"] },
];

// Whether a line axe wrote is a listed pair's own: its words, in its
// scheme, in exactly its two colours.
const inListedPair = (entry, colorScheme, words, line) => {
  if (!entry.pair || entry.scheme !== colorScheme || entry.words !== words) return false;
  const [, foreground, background] = /foreground color: (#[0-9a-f]{6}), background color: (#[0-9a-f]{6})/.exec(line) ?? [];
  return foreground === entry.pair[0] && background === entry.pair[1];
};

// An entry for words in a pair of the default palette excuses those words,
// in its scheme and its two colours, and nothing else: the same words in
// any other colours or the other scheme, and other words in that pair,
// are counted.
test("a listed pair excuses its own words, in its scheme and colours only", () => {
  const listed = UNDER_AA.find((each) => each.route === "/data/list-and-grid-views/");
  const line = (foreground, background) =>
    `.qq-text — Element has insufficient color contrast of 4.11 (foreground color: ${foreground}, background color: ${background}, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1`;
  expect(inListedPair(listed, "light", "apple", line("#090909", "#0066ff")), "its words, scheme and pair").toBe(true);
  expect(inListedPair(listed, "dark", "apple", line("#090909", "#0066ff")), "in the other scheme").toBe(false);
  expect(inListedPair(listed, "light", "apple", line("#090909", "#0a66ff")), "on another highlight").toBe(false);
  expect(inListedPair(listed, "light", "apple", line("#0a0a0a", "#0066ff")), "in other words' colour").toBe(false);
  expect(inListedPair(listed, "light", "banana", line("#090909", "#0066ff")), "other words in the pair").toBe(false);
  const placeholder = UNDER_AA.find((each) => each.route === "/quality/layout-and-typography/");
  expect(inListedPair(placeholder, "light", placeholder.words, line("#090909", "#0066ff")), "a placeholder's entry names no pair").toBe(false);
});

// The listed words an example draws: they are in its code, as a reader
// reads it on the page.
// An entry that names a scheme is drawn under AA in that scheme only.
const listedIn = (route, example, colorScheme) =>
  UNDER_AA.filter(
    (each) =>
      each.route === route &&
      (each.example === undefined || each.example === example.hash) &&
      (colorScheme === undefined || each.scheme === undefined || each.scheme === colorScheme) &&
      example.files.some(({ code }) => code.includes(each.words)),
  );

// What of the contrast check is the example's: everything but the
// listed words seen on their page, in the placeholder colour or in their
// own pair.
async function unexcused(page, include, colorScheme, route, seen, example) {
  const found = [];
  for (const { target, line } of await contrast(page, include)) {
    const pairs = UNDER_AA.filter((each) => each.route === route && each.pair && (each.example === undefined || each.example === example?.hash));
    if (inPlaceholderColour(colorScheme, line) || pairs.length > 0) {
      const { words } = await placeholderOf(page, target);
      const listed = inPlaceholderColour(colorScheme, line)
        ? UNDER_AA.find((each) => each.route === route && !each.pair && each.words === words)
        : pairs.find((each) => inListedPair(each, colorScheme, words, line));
      if (listed) {
        seen.add(listed);
        continue;
      }
    }
    found.push(line);
  }
  return found;
}

// A popup nothing opens draws no words to read (examples.spec.js holds
// it shut).
const pages = livePages()
  .map((page) => ({ ...page, examples: page.examples.filter((example) => !showsUnreadable(example) && !classify(example.code).closed) }))
  .filter((page) => page.examples.length > 0);

// Placed among the examples the tests below read: one left out of them
// would never say its listed words are readable now.
test("each of UNDER_AA's words is in an example on its page", () => {
  const unplaced = UNDER_AA.filter((entry) => !pages.some((page) => page.route === entry.route && page.examples.some((example) => listedIn(entry.route, example).includes(entry))));
  expect(unplaced, "words no example on their page draws: take them out of UNDER_AA").toEqual([]);
});

for (const colorScheme of SCHEMES) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme });

    // One test an example, not one a page, so the workers share a
    // page's examples: a page of twenty examples read in one test kept
    // one worker twice as long as the rest.
    for (const { route, examples } of pages) {
      for (const example of examples) {
        test(`${route} #${example.index} (${example.hash}): its words are readable on what it draws`, async ({ page }) => {
          await open(page, route);
          const block = await run(page, example.index);
          // Settled: an example that fades in is read where it lands.
          await sceneRuns(page, 400, `#${example.index} settles`);
          await block.running.evaluate((element) => element.setAttribute("data-themes-check", ""));
          const seen = new Set();
          expect(await unexcused(page, "[data-themes-check]", colorScheme, route, seen, example)).toEqual([]);
          expect(
            listedIn(route, example, colorScheme).filter((each) => !seen.has(each)),
            "these listed words are readable now: take them out of UNDER_AA",
          ).toEqual([]);
        });
      }
    }

    // The demos, under their headings on /demos/; the flagship is made
    // as a reader scrolls to it.
    for (const heading of ["Lottie animations", "3D you can orbit", "A shader effect", "A whole app", "Springs you drag"]) {
      test(`the demo "${heading}" is readable`, async ({ page }) => {
        await open(page, "/demos/");
        const title = page.locator("#app div.qq-text").filter({ hasText: new RegExp(`^${heading}$`) }).first();
        await centre(title);
        const section = title.locator("xpath=../..");
        await centre(section);
        await sceneRuns(page, 1_200, `the demo "${heading}" settles`);
        await section.evaluate((element) => element.setAttribute("data-themes-check", ""));
        expect(await unreadable(page, "[data-themes-check]")).toEqual([]);
      });
    }
  });
}

// A pick in the header reaches what is already running: the demos
// follow the page's scheme, not the browser's alone.
test("a scheme picked in the header reaches the demos that are running", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "/demos/");
  const title = page.locator("#app div.qq-text").filter({ hasText: /^Springs you drag$/ }).first();
  await centre(title);
  const motion = title.locator("xpath=../..");
  // Its frame is made as it nears the screen: read once it is there.
  await expect(runButton(motion, "Run the motion demo"), "the motion demo's frame is made").toBeVisible();
  await sceneRuns(page, 800, "the motion demo settles");
  // The colours it paints with, not its picture: the demo moves on its
  // own, so a picture would change with no pick at all.
  const look = () => motion.evaluate((element) => [...element.querySelectorAll("*")].map((child) => `${getComputedStyle(child).backgroundColor}/${getComputedStyle(child).color}`).join());
  const light = await look();
  await page.getByRole("button", { name: "Use the dark theme" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-ljos-scheme", "dark");
  await expect.poll(look, { message: "the demo is drawn again in the dark" }).not.toBe(light);
  await motion.evaluate((element) => element.setAttribute("data-themes-check", ""));
  expect(await unreadable(page, "[data-themes-check]")).toEqual([]);
});

// A field's placeholder, in Ljós's own style, meets AA: axe finds
// nothing under it on an empty field's placeholder, in any colour.
for (const colorScheme of SCHEMES) {
  test(`in ${colorScheme} Ljós's placeholder meets AA`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    // An empty field: one with words in it shows them, not its
    // placeholder. Its placeholder's words are read from that field's
    // own body, not from the first placeholder in the example.
    const PLACEHOLDER_WORDS = /placeholderText:\s*(?:qsTr\()?"([^"]+)"/;
    const example = livePages()
      .flatMap(({ route, examples }) => examples.map((each) => ({ route, ...each })))
      .map((each) => {
        const empty = [...each.code.matchAll(/\b(TextField|TextArea)\s*\{([^}]*)\}/gs)].find(([, , body]) => PLACEHOLDER_WORDS.test(body) && !/(^|\s)text:/.test(body));
        return empty && { ...each, words: PLACEHOLDER_WORDS.exec(empty[2])[1] };
      })
      .find(Boolean);
    expect(example, "an example with an empty Ljós field and a placeholder").toBeTruthy();
    await open(page, example.route);
    const block = await run(page, example.index);
    await sceneRuns(page, 400, "the example settles");
    // It is drawn, so axe has it to read: an empty list below says it met AA.
    const { words } = example;
    await expect(block.running.locator(".qq-text").filter({ hasText: words }).first(), "the placeholder is drawn").toBeVisible();
    await block.running.evaluate((element) => element.setAttribute("data-themes-check", ""));
    const placeholders = [];
    for (const { target, line } of await contrast(page, "[data-themes-check]"))
      if ((await placeholderOf(page, target)).placeholder) placeholders.push(line);
    expect(placeholders, "no placeholder is under AA").toEqual([]);
  });
}
