// Where a page's program puts an item is where HTML's parser judges it:
// a heading or a button given a heading or a button as its parent, as it
// is made or later, is a `div` with its role in the HTML the build writes,
// and hydration takes that `div` over. The scenarios are
// site-ljos/features/semantic-html.feature.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, qmlc } from "./bundle.js";
import { expect, part, serve, shared, test } from "./served.js";

const NESTED = ":is(h1, h2, h3, h4, h5, h6) :is(h1, h2, h3, h4, h5, h6), :is(a, button) :is(a, button)";

test.describe("a prerendered page that moves a heading and a button into others", () => {
  test.describe.configure({ mode: "serial" });
  let made;
  let server;
  let origin;

  test.beforeAll(shared("build the site and serve it", async () => {
    made = bundle("semantic-moved");
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    origin = server.origin;
  }));
  test.afterAll(shared("stop serving it and remove the bundle", async () => {
    await part("stop serving it", () => server?.stop());
    made?.remove();
  }));

  test("a reader with no script reads them where the program put them, as the parser left them", async ({ browser }) => {
    const html = readFileSync(join(made.out, "index.html"), "utf8");
    expect(html).toMatch(/<div [^>]*role="heading"[^>]*aria-level="3"/);
    expect(html).toMatch(/<div [^>]*role="heading"[^>]*aria-level="4"/);
    expect(html).toMatch(/<div [^>]*role="button"/);
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const still = await context.newPage();
      await still.goto(`${origin}/`);
      expect(await still.evaluate((nested) => document.querySelectorAll(nested).length, NESTED)).toBe(0);
      await expect(still.getByRole("heading", { level: 2, name: /^A part/ })).toHaveCount(1);
      await expect(still.getByRole("heading", { level: 3, name: "Given", exact: true })).toHaveCount(1);
      await expect(still.getByRole("heading", { level: 4, name: "Moved", exact: true })).toHaveCount(1);
      await expect(still.getByRole("button", { name: "Inner", exact: true })).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  test("hydration takes every element over, the moved ones too", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => {
      if (["warning", "error"].includes(message.type())) warnings.push(message.text());
    });
    page.on("pageerror", (error) => warnings.push(error.message));
    let release;
    const held = new Promise((done) => (release = done));
    await page.route("**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${origin}/`, { waitUntil: "commit" });
    await page.waitForSelector("#app main");
    await page.evaluate(() => (window.__prerendered = [...document.querySelectorAll("#app [data-hk]")]));
    release();
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.unroute("**/*.js");
    expect(await page.evaluate(() => window.__prerendered.every((element) => document.contains(element)))).toBe(true);
    expect(warnings).toEqual([]);
    expect(await page.evaluate((nested) => document.querySelectorAll(nested).length, NESTED)).toBe(0);
    await expect(page.getByRole("heading")).toHaveCount(3);
    await expect(page.getByRole("heading", { level: 4, name: "Moved", exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: "Count" }).click({ position: { x: 20, y: 15 } });
    await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
  });
});
