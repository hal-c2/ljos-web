// A drawing made a sprite's sheet, a Canvas's picture or a shader's texture is
// of the size QtSvg makes of the file, its `viewBox` stretched over it, as an
// Image's is: a browser gives one that says no more than its `viewBox` 300 by
// 150, or as much of that as has its shape. The numbers are what Qt 6.11.2
// says and draws of the same scene.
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
