// A drawing in a text's markup is of the size QtSvg makes of the file, its
// `viewBox` stretched over it, as an Image's is. The browser lays out one
// that says no more than its `viewBox` with no width at all. The numbers are
// what Qt 6.11.2 says and draws of the same scene.
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const RED = "255 0 0";
const BLUE = "0 0 255";
const YELLOW = "255 204 0";
const WHITE = "255 255 255";

// What is at each point once it is what it is to be, or after a while.
const shows = (page, points) =>
  expect.poll(async () => {
    const seen = await pixels(page, points.map(([at]) => at));
    return points.map(([at], index) => `${at}: ${seen[index]}`);
  }).toEqual(points.map(([at, colour]) => `${at}: ${colour}`));

// The size each text's picture is laid out at, in the order of the scene's
// `texts`.
const laid = (page) =>
  page.evaluate(() =>
    window.scene.texts.map((text) => {
      const box = text.$node.querySelector("img")?.getBoundingClientRect();
      return box && `${box.width}x${box.height}`;
    }),
  );
const address = (page) => page.evaluate(() => window.scene.texts[0].$node.querySelector("img").getAttribute("src"));
const say = (page, markup) =>
  page.evaluate((markup) => {
    window.scene.texts[0].text = markup;
    window.flush();
  }, markup);

test("a drawing in markup is laid out and drawn at Qt's size", async ({ page }) => {
  await open(page, "drawnmarkup");
  await expect
    .poll(() => laid(page))
    .toEqual(["40x10", "80x20", "80x20", "80x40", "90x45", "40x40", "80x80", "20x20", "80x20", "80x20", "40x40", "40x40"]);
  // The rich texts are as wide as their pictures.
  await expect
    .poll(() => page.evaluate(() => window.scene.texts.slice(0, 9).map((text) => text.implicitWidth)))
    .toEqual([40, 80, 80, 80, 90, 40, 80, 20, 80]);
  await shows(page, [
    [[5, 5], RED],
    [[35, 5], YELLOW],
    [[45, 5], WHITE],
    [[105, 10], RED],
    [[175, 10], YELLOW],
    [[185, 10], WHITE],
    [[275, 10], YELLOW],
    // Both sides given stretch it.
    [[303, 3], RED],
    [[377, 37], YELLOW],
    [[85, 90], BLUE],
    [[95, 90], WHITE],
    // So does its own size.
    [[103, 53], BLUE],
    [[137, 87], BLUE],
    [[145, 70], WHITE],
    [[203, 53], BLUE],
    [[277, 127], BLUE],
    [[303, 53], BLUE],
    [[317, 67], BLUE],
    [[325, 60], WHITE],
    [[5, 160], RED],
    [[75, 160], YELLOW],
    [[103, 160], RED],
    [[178, 160], YELLOW],
    [[203, 153], BLUE],
    [[237, 187], BLUE],
    // A TextEdit's.
    [[303, 153], BLUE],
    [[337, 187], BLUE],
  ]);
});

test("it is read once, and the text around it is measured no more once it is in", async ({ page }) => {
  const read = [];
  page.on("request", (request) => request.resourceType() === "fetch" && request.url().endsWith("strip.svg") && read.push(request.url()));
  await open(page, "drawnmarkup");
  await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
  await page.waitForLoadState("networkidle");
  const measures = () =>
    page.evaluate(async () => {
      const address = performance.getEntriesByType("resource").find((entry) => entry.name.includes("/QtQuick/richtext.js")).name;
      return (await import(address)).remembered().measures;
    });
  await expect(async () => {
    const before = await measures();
    await page.waitForTimeout(300);
    expect(await measures()).toBe(before);
  }).toPass();
  expect(read.length).toBe(1);
});

const drawn = (says) => ({
  contentType: "image/svg+xml",
  body: `<svg xmlns="http://www.w3.org/2000/svg" ${says}><rect width="80" height="20" fill="#0000ff"/></svg>`,
});
const file = (says) => drawn(`width="80" height="20px" ${says}`);
const shaped = drawn('viewBox="0 0 80 20"');

test("one that says its size is stretched over the sides the markup gives", async ({ page }) => {
  await page.route("**/said.svg", (route) => route.fulfill(file('viewBox="0 0 80 20"')));
  await open(page, "drawnmarkup");
  await say(page, '<img src="/said.svg" width="80" height="40">');
  await shows(page, [
    [[40, 3], BLUE],
    [[40, 37], BLUE],
  ]);
});

test("one the browser shows as Qt does keeps its address", async ({ page }) => {
  await page.route("**/said.svg", (route) => route.fulfill(file("")));
  await open(page, "drawnmarkup");
  const read = page.waitForResponse((response) => response.url().endsWith("said.svg") && response.request().resourceType() === "fetch");
  await say(page, '<img src="/said.svg">');
  await read;
  await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
  await page.waitForTimeout(200);
  expect(await address(page)).toBe("/said.svg");
});

test("one given both sides in its own shape, to a pixel, is not even read", async ({ page }) => {
  await page.route("**/shaped.svg", (route) => route.fulfill(shaped));
  const read = [];
  page.on("request", (request) => request.url().endsWith("shaped.svg") && read.push(request.resourceType()));
  await open(page, "drawnmarkup");
  await say(page, '<img src="/shaped.svg" width="90" height="23">');
  await expect.poll(async () => (await laid(page))[0]).toBe("90x23");
  await shows(page, [
    [[3, 11], BLUE],
    [[87, 11], BLUE],
  ]);
  await page.waitForLoadState("networkidle");
  expect(await address(page)).toBe("/shaped.svg");
  expect(new Set(read)).toEqual(new Set(["image"]));
});

test("the one a picture falls back onis at Qt's size, and no other of it", async ({ page }) => {
  await open(page, "drawnmarkup");
  const strip = await page.evaluate(() => window.scene.served("strip"));
  const tall = await page.evaluate(() => window.scene.served("tall"));
  await say(page, `<p><picture><source media="(max-width: 1px)" srcset="${tall}"><img src="${strip}"></picture></p>`);
  await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
  await say(page, `<p><picture><source media="(min-width: 1px)" srcset="${tall}"><img src="/never.svg"></picture></p>`);
  await expect.poll(async () => (await laid(page))[0]).toBe("40x40");
  await page.waitForTimeout(200);
  expect(await address(page)).toBe("/never.svg");
});

test.describe("on a page whose policy takes no picture the page has made", () => {
  test.use({ told: [/Content Security Policy/] });

  test("each is drawn as the browser has it", async ({ page }) => {
    await page.goto(`/?scene=drawnmarkup&policy=${encodeURIComponent("img-src 'self'")}`);
    await page.waitForFunction(() => window.ready);
    const read = page.waitForResponse((response) => response.url().endsWith("strip.svg?mine") && response.request().resourceType() === "fetch");
    await say(page, `<img src="${await page.evaluate(() => window.scene.served("strip"))}?mine" width="80">`);
    await read;
    await page.waitForTimeout(200);
    expect((await laid(page))[0]).toBe("80x20");
    expect(await address(page)).toMatch(/strip\.svg\?mine$/);
    expect(await page.evaluate(() => window.scene.texts[0].$node.querySelector("img").naturalWidth)).toBeGreaterThan(0);
  });
});

test.describe("one no page may read", () => {
  test.use({ told: [/net::ERR_FAILED/] });

  test("is drawn as the browser has it", async ({ page }) => {
    await page.route("**/strip.svg", (route) => (route.request().resourceType() === "fetch" ? route.abort() : route.continue()));
    await open(page, "drawnmarkup");
    await expect.poll(async () => (await laid(page)).slice(1, 3)).toEqual(["80x20", "80x20"]);
    await shows(page, [[[105, 10], RED]]);
  });
});
