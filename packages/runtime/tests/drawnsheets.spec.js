// A drawing made a sprite's sheet, a Canvas's picture or a shader's texture is
// of the size QtSvg makes of the file, its `viewBox` stretched over it, as an
// Image's is: a browser gives one that says no more than its `viewBox` 300 by
// 150, or as much of that as has its shape. The numbers are what Qt 6.11.2
// says and draws of the same scene.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const RED = "255 0 0";
const GREEN = "0 255 0";
const BLUE = "0 0 255";
const YELLOW = "255 204 0";
const WHITE = "255 255 255";

// What is at each point once it is what it is to be, or after a while.
const shows = (page, points) =>
  expect.poll(async () => {
    const seen = await pixels(page, points.map(([at]) => at));
    return points.map(([at], index) => `${at}: ${seen[index]}`);
  }).toEqual(points.map(([at, colour]) => `${at}: ${colour}`));

test("a sprite's sheet is cut into frames at Qt's size, and asked for once", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => request.url().endsWith("strip.svg") && asked.push(request.url()));
  await open(page, "drawnsheets");
  await expect.poll(() => page.evaluate(() => window.scene.sizes())).toEqual(["10x10", "10x10", "90x45", "40x40"]);
  await shows(page, [
    // The first frame and the third.
    [[5, 5], RED],
    [[12, 5], WHITE],
    [[25, 5], BLUE],
    // The first of two, 20 across.
    [[45, 5], RED],
    [[55, 5], GREEN],
    // What is outside the size is not in the sheet.
    [[185, 40], BLUE],
    [[192, 40], WHITE],
    // Stretched over all of it.
    [[220, 3], BLUE],
    [[220, 37], BLUE],
  ]);
  expect(asked.length).toBe(1);
});

test.describe("one no page may read", () => {
  test.use({ told: [/net::ERR_FAILED/] });

  test("is drawn as the browser has it", async ({ page }) => {
    await page.route("**/strip.svg", (route) => (route.request().resourceType() === "fetch" ? route.abort() : route.continue()));
    await open(page, "drawnsheets");
    await expect.poll(() => page.evaluate(() => window.scene.sizes()[0])).toBe("75x75");
    await shows(page, [[[5, 5], RED]]);
  });
});

const strip = readFileSync(new URL("./assets/drawn/strip.svg", import.meta.url), "utf8");
const svg = (body) => ({ contentType: "image/svg+xml", body });

// The Canvas lets go of its first picture and asks for it again.
const again = (page) =>
  page.evaluate(() => {
    const { sheet } = window.scene;
    sheet.unloadImage(sheet.files[0]);
    sheet.loadImage(sheet.files[0]);
  });

test.describe("on a page whose policy takes no picture the page has made", () => {
  test.use({ told: [/Content Security Policy/] });

  test("each is drawn as the browser has it", async ({ page }) => {
    await page.goto(`/?scene=drawnsheets&policy=${encodeURIComponent("img-src 'self' data:")}`);
    await page.waitForFunction(() => window.ready);
    await expect.poll(() => page.evaluate(() => window.scene.sizes()[0])).toBe("75x75");
    await expect.poll(() => page.evaluate(() => window.scene.came)).toBeGreaterThanOrEqual(3);
    // Four frames of the browser's 300 by 75, and all of it over the Canvas.
    await shows(page, [
      [[5, 5], RED],
      [[5, 55], RED],
      [[70, 55], RED],
      [[95, 55], RED],
    ]);
    // And so is one asked for again.
    const came = await page.evaluate(() => window.scene.came);
    await again(page);
    await expect.poll(() => page.evaluate(() => window.scene.came)).toBe(came + 1);
  });
});

// As the browser does with a picture it loads itself: one there is a picture
// of is not asked for again, and one there is none of any more is.
test("a picture nothing holds any more is asked for again", async ({ page }) => {
  let now = strip;
  await page.route("**/strip.svg?mine", (route) => route.fulfill(svg(now)));
  await open(page, "drawnsheets");
  const loaded = () =>
    page.evaluate(async () => {
      const { sheet } = window.scene;
      const url = sheet.files[0] + "?mine";
      if (!sheet.isImageLoaded(url)) return (sheet.loadImage(url), null);
      const context = new OffscreenCanvas(4, 4).getContext("2d");
      context.drawImage(sheet.$canvas.pictures.get(url).image, 0, 0);
      sheet.unloadImage(url);
      return [...context.getImageData(1, 1, 1, 1).data].slice(0, 3).join(" ");
    });
  await expect.poll(loaded).toBe(RED);
  now = strip.replace("#ff0000", "#0000ff");
  const browser = await page.context().newCDPSession(page);
  await expect
    .poll(async () => {
      await browser.send("HeapProfiler.collectGarbage");
      return loaded();
    })
    .toBe(BLUE);
});

test("a file of a project that is given its files is that one, whatever was read there before", async ({ page }) => {
  await open(page, "drawnsheets");
  await shows(page, [[[5, 55], RED]]);
  const enclosed = `/@fs${fileURLToPath(new URL("../enclosed.js", import.meta.url))}`;
  const root = await page.evaluate(() => new URL(".", window.scene.sheet.files[0]).href);
  await page.evaluate(
    async ([enclosed, root, given]) => {
      const { enclose, release } = await import(enclosed);
      const missing = () => {};
      enclose(root, [["strip.svg", given]], { missing });
      window.leave = () => release(root, missing);
    },
    [enclosed, root, strip.replace("#ff0000", "#0000ff")],
  );
  await again(page);
  await shows(page, [[[5, 55], BLUE]]);
  // One the project does not have is not there.
  await page.evaluate(() => window.scene.sheet.unloadImage(window.scene.sheet.files[1]));
  await page.evaluate(() => window.scene.sheet.loadImage(window.scene.sheet.files[1]));
  await expect.poll(() => page.evaluate(() => window.scene.sheet.isImageError(window.scene.sheet.files[1]))).toBe(true);
  // And the page's own is as it was, once the project has gone.
  await page.evaluate(() => {
    window.leave();
    window.scene.sheet.unloadImage(window.scene.sheet.files[1]);
    window.scene.sheet.loadImage(window.scene.sheet.files[1]);
  });
  await again(page);
  await shows(page, [[[5, 55], RED]]);
});

// Blue where the letter of its name is read as the one it is, whose number
// the style says.
const accented = strip.replace("<rect", '<style>#\\e9 { fill: #0000ff }</style><rect id="é"');
for (const [how, bytes] of [
  ["Latin-1", Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?>${accented}`, "latin1")],
  ["Latin-1, compressed", gzipSync(Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?>${accented}`, "latin1"))],
  ["Latin-1, which it says late", Buffer.from(`<?xml version="1.0"${" ".repeat(300)}encoding="ISO-8859-1"?>${accented}`, "latin1")],
  ["UTF-16", Buffer.from(`\ufeff<?xml version="1.0" encoding="UTF-16"?>${accented}`, "utf16le")],
])
  test(`a file in ${how} is read as what it says it is`, async ({ page }) => {
    await page.route("**/strip.svg", (route) => route.fulfill(svg(bytes)));
    await open(page, "drawnsheets");
    await expect.poll(() => page.evaluate(() => window.scene.sizes()[0])).toBe("10x10");
    await shows(page, [
      [[5, 5], BLUE],
      [[15, 55], GREEN],
    ]);
  });

// Qt draws neither. The browser is left to go by its own mind: it draws the
// first, at a size of its own, and not the second.
for (const [how, bytes, there] of [
  ["letters nobody knows", Buffer.from(`<?xml version="1.0" encoding="x-none"?>${strip}`), true],
  ["other letters than it says", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>${accented}`, "latin1"), false],
])
  test(`a file in ${how} is the browser's`, async ({ page }) => {
    await page.route("**/strip.svg", (route) => route.fulfill(svg(bytes)));
    await open(page, "drawnsheets");
    await expect.poll(() => page.evaluate(() => [window.scene.sizes()[0], window.scene.sheet.isImageError(window.scene.sheet.files[0])])).toEqual(there ? ["75x75", false] : ["0x0", true]);
  });

test("a Canvas draws one at Qt's size, by its address or an Image's", async ({ page }) => {
  await open(page, "drawnsheets");
  await expect.poll(() => page.evaluate(() => window.scene.came)).toBeGreaterThanOrEqual(3);
  await shows(page, [
    [[5, 55], RED],
    [[35, 55], YELLOW],
    [[45, 55], WHITE],
    // A part of it, said in Qt's size.
    [[55, 55], BLUE],
    [[185, 90], BLUE],
    [[192, 90], WHITE],
    [[220, 53], BLUE],
    [[220, 87], BLUE],
    [[270, 53], BLUE],
    [[270, 87], BLUE],
    // Repeated every 40 across and 10 down.
    [[45, 105], RED],
    [[75, 115], YELLOW],
  ]);
});

test("a shader and a material read all of one", async ({ page }) => {
  await open(page, "drawnsheets");
  await shows(page, [
    // The shader changes red and blue over.
    [[20, 153], RED],
    [[20, 187], RED],
    [[150, 155], BLUE],
    [[150, 245], BLUE],
  ]);
});

test("a shader item reads all of one", async ({ page }) => {
  await open(page, "drawnshader");
  await expect.poll(() => page.evaluate(() => window.scene.status)).toBe("ready");
  await shows(page, [
    [[20, 3], BLUE],
    [[20, 37], BLUE],
  ]);
});
