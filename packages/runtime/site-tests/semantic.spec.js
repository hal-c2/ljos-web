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
    // A level that settles after the heading is made is written at the
    // level it settled at.
    expect(html).toMatch(/<h3 [^>]*data-hk="[^"]*"[^>]*>(?:<[^>]*>)*A part further in/);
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
      await expect(still.getByRole("heading", { level: 3, name: "A part further in" })).toHaveCount(1);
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
    // The elements hydration takes over by their number, and every heading,
    // whose element the prerender may have swapped for its level's (#307).
    await page.evaluate(() => (window.__prerendered = [...document.querySelectorAll("#app [data-hk], #app :is(h1, h2, h3, h4, h5, h6)")]));
    release();
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.unroute("**/*.js");
    // Every element the prerender wrote is still in the page: none was made
    // again, and no heading was swapped for another of its level (#307).
    const gone = await page.evaluate(() => window.__prerendered.filter((element) => !document.contains(element)).map((element) => `<${element.localName}> ${element.textContent.trim().slice(0, 40)}`));
    expect(gone, "prerendered elements hydration put out of the page").toEqual([]);
    // The page's headings are the ones the prerender wrote, each with its
    // words: none made again beside an emptied one.
    const headings = await page.evaluate(() =>
      [...document.querySelectorAll("#app :is(h1, h2, h3, h4, h5, h6)")].map((element) => `<${element.localName}>${window.__prerendered.includes(element) ? "" : " made again"} ${element.textContent.trim()}`),
    );
    expect(headings, "the page's headings after hydration").toEqual(["<h1> A page's title", "<h2> A part of it", "<h3> A part further in"]);
    expect(warnings).toEqual([]);
    await expect(page.getByRole("heading", { level: 3, name: "A part further in" })).toHaveCount(1);
    await page.getByRole("button", { name: "Count" }).click();
    await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
    // Once the page is taken over, a level that changes swaps the
    // heading for the element of its new level, as on any page.
    await expect(page.getByRole("heading", { level: 4, name: "A part further in" })).toHaveCount(1);
    expect(await page.evaluate(() => document.querySelectorAll("#app h3").length), "h3s left once the heading went a level further in").toBe(0);
  });
});
