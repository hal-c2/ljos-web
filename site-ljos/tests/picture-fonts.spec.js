// A picture of a demo is drawn only in the fonts the site ships
// (features/pictures.feature). The site's faces are Latin subsets; a
// glyph they lack falls back to a font of the machine that draws it, and
// each machine has its own, so a picture drawn on a desktop is never the
// one CI draws (#350: the watch's "Crown ▲" keys, 1.55 % of the compact
// picture off on CI). So is a text that asks for the machine's face
// itself (#356). scripts/picture-fonts.mjs asks Chromium which font
// drew each text in a picture, and scripts/capture-fallbacks.mjs refuses
// a picture it finds one in. Drawn in software, as the pictures are.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { earlyFace } from "../scripts/faces.mjs";
import { frameAround, shots, siteRoot } from "../scripts/made-pictures.mjs";
import { refusal, textInOtherFonts } from "../scripts/picture-fonts.mjs";

test.use({ launchOptions: { args: ["--disable-features=WebGPU", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

// A face the test makes from one of the site's files, with a range that
// leaves out one Latin letter: "x" (U+0078). A text in the face falls
// back for that letter to the machine's own face, which every machine has
// and draws a Latin letter in, so the fallback is seen on any machine,
// whatever else it has installed.
const FACE = "Picture Test";
const inter = readFileSync(join(siteRoot, "bundle/assets/fonts/inter-var.woff2")).toString("base64");
const face = `@font-face { font-family: "${FACE}"; src: url(data:font/woff2;base64,${inter}) format("woff2"); font-weight: 100 900; unicode-range: U+0020-0077, U+0079-007E; }`;

test("text with a glyph the page's fonts lack is named, with the glyph and the font it fell back to", async ({ page }) => {
  await page.setContent(
    `<style>${face} body { margin: 0; font: 600 16px "${FACE}" }</style>` +
      `<p>Crown</p><p>Crown box</p><p style="visibility: hidden">Hidden x</p><p style="position: absolute; top: 2000px">Far x</p>`,
  );
  await page.evaluate((family) => document.fonts.load(`600 16px "${family}"`, "Crown").then(() => undefined), FACE);
  const strays = await textInOtherFonts(page, { x: 0, y: 0, width: 800, height: 600 });
  expect(
    strays.map(({ text }) => text),
    "only the text drawn in the picture, and only where a glyph falls back from the face asked for",
  ).toEqual(["Crown box"]);
  const [{ glyphs }] = strays;
  expect(glyphs.map(({ glyph, codepoint }) => [glyph, codepoint]), "the glyph the face lacks").toEqual([["x", "U+0078"]]);
  expect(glyphs[0].fonts.length, "the machine's font that drew it").toBeGreaterThan(0);
  expect(glyphs[0].fonts).not.toContain(FACE);
  expect(refusal(strays)).toContain(`"Crown box" draws "x" (U+0078) in ${glyphs[0].fonts[0]}`);
  expect(await page.locator("[data-picture-font], [data-picture-font-glyph]").count(), "the page as it was").toBe(0);
});

test("text that asks first for a face the page does not ship is refused by that family", async ({ page }) => {
  await page.setContent(
    `<style>${face} body { margin: 0; font: 16px "${FACE}" }</style>` +
      `<p>Crown</p><p style="font-family: sans-serif">Speed 12</p><p style="font-family: 'Only Some Machines', '${FACE}'">Gear 3</p>` +
      `<p style="font-family: sans-serif; visibility: hidden">Hidden 4</p>`,
  );
  await page.evaluate((family) => document.fonts.load(`16px "${family}"`, "Crown").then(() => undefined), FACE);
  const strays = await textInOtherFonts(page, { x: 0, y: 0, width: 800, height: 600 });
  // Whatever the machine draws them in is its own: on another it is
  // another face, so the family is refused before any glyph is looked at.
  expect(strays.map(({ text, family }) => [text, family])).toEqual([
    ["Speed 12", "sans-serif"],
    ["Gear 3", '"Only Some Machines"'],
  ]);
  expect(refusal(strays)).toContain('"Speed 12" asks first for sans-serif, a face the page does not ship');
  expect(await page.locator("[data-picture-font], [data-picture-font-glyph]").count(), "the page as it was").toBe(0);
});

// The face a demo's unnamed text is set in (bundle/tokens.js,
// `defaultFamily`) is one every page fetches with its first lines: a face
// the page fetches later, or not at all, would set those lines in the
// machine's face first, and the prerender measured them in the site's.
// The build stops on such a name (scripts/build.mjs gives buildSite
// `earlyFace(defaultFamily)`) rather than ship pages that move.
test("the site's default family is a face every page fetches first, and the build refuses any other", () => {
  const tokens = readFileSync(join(siteRoot, "bundle/tokens.js"), "utf8").replace(/^\.pragma library$/m, "");
  const defaultFamily = new Function(`${tokens}\nreturn defaultFamily;`)();
  expect(earlyFace(defaultFamily), "bundle/tokens.js's own").toBe("Inter");
  expect(earlyFace("Inter")).toBe("Inter");
  expect(earlyFace("JetBrains Mono")).toBe("JetBrains Mono");
  // Shipped, but fetched only when another shell shows.
  expect(() => earlyFace("Chakra Petch")).toThrow('bundle/tokens.js: defaultFamily "Chakra Petch" is not one of the faces every page fetches first (Inter, JetBrains Mono)');
  // Not shipped at all: QML's own default name, and the machine's.
  expect(() => earlyFace("Sans Serif")).toThrow(/defaultFamily "Sans Serif" is not one of the faces every page fetches first/);
  expect(() => earlyFace("sans-serif")).toThrow(/defaultFamily "sans-serif" is not one/);
});

// Each demo's pictures, at each size they are drawn at: their text, a
// demo's own and its keys' labels, is in the site's fonts, and a text
// that names no family is in the site's face too (#356). The scheme does
// not change the fonts, so the light one stands for both. The clock is
// held as the drawing holds it, so the text asked about is the picture's.
//
// The text asked about is the page's, not the 3D view's (a canvas's
// pixels, which this does not read), and none of it waits on the view's
// frames, only on the clock. So the time the drawing settles for is
// jumped (fastForward: what is due runs once) and drawn in a frame, not
// run a frame at a time: SwiftShader on a busy runner draws the wide
// watch about once in 3 s, and the ~94 frames of 1.5 s ran past the
// test's time (#364).
const HELD_AT = Date.UTC(2026, 0, 1, 9, 41);
const SETTLE = 1500;
for (const shot of shots.filter(({ scheme }) => scheme === "light")) {
  test(`${shot.recipe.what}'s ${shot.size} picture draws its text only in the site's fonts`, async ({ browser }) => {
    test.setTimeout(240_000);
    const began = Date.now();
    const context = await browser.newContext({ viewport: shot.at.viewport, colorScheme: "light", locale: "en-US", timezoneId: "UTC" });
    try {
      await context.clock.install({ time: HELD_AT });
      const page = await context.newPage();
      await test.step("the page is hydrated", async () => {
        await page.goto(shot.recipe.route);
        await page.waitForSelector('#app[data-ljos-hydrated="true"]', { timeout: 120_000 });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
      });
      await page.clock.pauseAt(HELD_AT + 60_000);
      const run = page.getByRole("button", { name: `Run ${shot.recipe.what}` });
      await run.scrollIntoViewIfNeeded();
      const frame = await run.evaluate(frameAround, shot.shape);
      await run.click();
      const pause = page.getByRole("button", { name: `Pause ${shot.recipe.what}` });
      // Given up on before the test's own time runs out, so the failure
      // says how far it got, and not only that time ran out.
      await test.step(`${shot.recipe.what} is drawn, a frame at a time`, async () => {
        const started = Date.now();
        for (let frames = 0; !(await pause.isVisible()); frames++) {
          const drawn = `${shot.recipe.what} is drawn in 3000 frames and 200 s of the test (${frames} frames in ${Date.now() - started} ms)`;
          expect(frames < 3000 && Date.now() - began < 200_000, drawn).toBe(true);
          await page.clock.runFor(16);
        }
      });
      await test.step(`${SETTLE} ms on, as the picture is held, in one frame`, async () => {
        await page.clock.fastForward(SETTLE);
        await page.clock.runFor(16);
      });
      const strays = await test.step("the fonts that drew the picture's text", () => textInOtherFonts(page, frame));
      expect(strays, strays.length ? refusal(strays) : "").toEqual([]);
    } finally {
      await context.close();
    }
  });
}
