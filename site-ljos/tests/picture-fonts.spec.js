// A picture of a demo is drawn only in the fonts the site ships
// (features/pictures.feature). The site's faces are Latin subsets; a
// glyph they lack falls back to a font of the machine that draws it, and
// each machine has its own, so a picture drawn on a desktop is never the
// one CI draws (#350: the watch's "Crown ▲" keys, 1.55 % of the compact
// picture off on CI). scripts/picture-fonts.mjs asks Chromium which font
// drew each text in a picture, and scripts/capture-fallbacks.mjs refuses
// a picture it finds one in. Drawn in software, as the pictures are.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { frameAround, shots, siteRoot } from "../scripts/made-pictures.mjs";
import { refusal, textInOtherFonts } from "../scripts/picture-fonts.mjs";

test.use({ launchOptions: { args: ["--disable-features=WebGPU", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const base = process.env.LJOS_SITE_BASE ?? "/";

test("text with a glyph the site's fonts lack is named, with the glyph and the font it fell back to", async ({ page }) => {
  // The site's own @font-face rules, as its pages carry them.
  const faces = readFileSync(join(siteRoot, "dist/index.html"), "utf8").match(/@font-face[^}]*}/g);
  expect(faces?.length, "the built site's head names its fonts").toBeGreaterThan(0);
  await page.goto(`${base}fonts/OFL.txt`);
  await page.setContent(
    `<style>${faces.join("\n")} body { margin: 0; font: 600 16px "Inter" }</style>` +
      `<p>Crown ↑</p><p>Crown ▲</p><p style="visibility: hidden">Hidden ▼</p><p style="position: absolute; top: 2000px">Far ▼</p>` +
      // A demo's own text in the default family asks for the machine's
      // face: drawn in it, it is the same on CI; a glyph that face lacks
      // falls back all the same.
      `<p style="font: 16px sans-serif">Speed 12</p><p style="font: 16px sans-serif">Speed 日</p>`,
  );
  await page.evaluate(() => document.fonts.load('600 16px "Inter"', "Crown ↑").then(() => undefined));
  const strays = await textInOtherFonts(page, { x: 0, y: 0, width: 800, height: 600 });
  expect(
    strays.map(({ text }) => text),
    "only the text drawn in the picture, and only where a glyph falls back from the face asked for",
  ).toEqual(["Crown ▲", "Speed 日"]);
  const [{ glyphs }, { glyphs: inDefault }] = strays;
  expect(glyphs.map(({ glyph, codepoint }) => [glyph, codepoint])).toEqual([["▲", "U+25B2"]]);
  expect(inDefault.map(({ glyph, codepoint }) => [glyph, codepoint]), "the glyph the machine's own face lacks").toEqual([["日", "U+65E5"]]);
  expect(glyphs[0].fonts.length, "the machine's font that drew it").toBeGreaterThan(0);
  expect(glyphs[0].fonts).not.toContain("Inter");
  expect(refusal(strays)).toContain(`"Crown ▲" draws "▲" (U+25B2) in ${glyphs[0].fonts[0]}`);
  expect(await page.locator("[data-picture-font], [data-picture-font-glyph]").count(), "the page as it was").toBe(0);
});

// The watch's pictures, at each size they are drawn at: its keys are in
// the picture, and their labels in the site's fonts. The scheme does not
// change the fonts, so the light one stands for both. The clock is held
// as the drawing holds it, so the text asked about is the picture's.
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
for (const shot of shots.filter(({ recipe, scheme }) => recipe.name === "watch" && scheme === "light")) {
  test(`the watch's ${shot.size} picture draws its text only in the site's fonts`, async ({ browser }) => {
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
