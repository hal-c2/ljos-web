// A prerendered page's structure is HTML's: the elements its items' roles
// name (tags.js) are in the HTML the build writes, read with no script,
// and hydration takes them over rather than making them again. The
// scenarios are site-ljos/features/semantic-html.feature.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, qmlc } from "./bundle.js";
import { expect, part, serve, shared, test } from "./served.js";

test.describe("a prerendered page of landmarks, headings, a list and a button", () => {
  test.describe.configure({ mode: "serial" });
  let made;
  let server;
  let origin;

  test.beforeAll(shared("build the site and serve it", async () => {
    made = bundle("semantic");
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    origin = server.origin;
  }));
  test.afterAll(shared("stop serving it and remove the bundle", async () => {
    await part("stop serving it", () => server?.stop());
    made?.remove();
  }));

  test("the HTML the build wrote is HTML's own elements, with no div to say what they are", () => {
    const html = readFileSync(join(made.out, "index.html"), "utf8");
    for (const tag of ["header", "nav", "main", "h1", "h2", "ul", "li", "footer"]) expect(html, `a <${tag}>`).toMatch(new RegExp(`<${tag}[ >]`));
    expect(html).toMatch(/<button [^>]*type="button"/);
    expect(html).toMatch(/<a [^>]*href="\/docs\/"/);
    // The heading's words are in its text's own element, inside the h1.
    expect(html).toMatch(/<h1 [^>]*>(?:<[^>]*>)*A page's title/);
  });

  test("a reader with no script reads the page's structure", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const still = await context.newPage();
      await still.goto(`${origin}/`);
      await expect(still.getByRole("banner")).toHaveCount(1);
      await expect(still.getByRole("navigation", { name: "Site" })).toHaveCount(1);
      await expect(still.getByRole("main")).toHaveCount(1);
      await expect(still.getByRole("contentinfo")).toHaveCount(1);
      await expect(still.getByRole("heading", { level: 1, name: "A page's title" })).toHaveCount(1);
      await expect(still.getByRole("heading", { level: 2, name: "A part of it" })).toHaveCount(1);
      await expect(still.getByRole("list").getByRole("listitem")).toHaveCount(2);
      await expect(still.getByRole("button", { name: "Count" })).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  test("hydration takes every element over, and the button then counts", async ({ page }) => {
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
    await page.getByRole("button", { name: "Count" }).click();
    await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
  });
});
