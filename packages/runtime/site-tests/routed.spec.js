// A site whose pages are the routes of Ljós's router: each page is
// prerendered showing its route with links of its own (relative, so the
// site works wherever it is served from, script or not), and once its
// script runs, going somewhere is the router's, the browser's address
// follows it, and Back and Forward go where the router was.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, qmlc } from "./bundle.js";
import { expect, part, serve, shared, test } from "./served.js";

const pages = [{ route: "/" }, { route: "/docs/" }, { route: "/docs/guide/" }, { route: "/docs/faq/" }, { route: "/later/" }];
const hrefs = (html) => Object.fromEntries([...html.matchAll(/<a [^>]*?href="([^"]*)"[^>]*?aria-label="([^"]*)"|<a [^>]*?aria-label="([^"]*)"[^>]*?href="([^"]*)"/g)].map((m) => (m[1] !== undefined ? [m[2], m[1]] : [m[3], m[4]])));

test.describe("a site whose pages are a router's", () => {
  test.describe.configure({ mode: "serial" });
  let made;
  let server;
  let origin;

  test.beforeAll(shared("build the site and serve it below /site/", async () => {
    made = bundle("routed");
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: { pages } }));
    server = await part("serve it", () => serve(made.out, { below: "/site/" }));
    origin = `${server.origin}/site`;
  }));
  test.afterAll(shared("stop serving it and remove the bundle", async () => {
    await part("stop serving it", () => server?.stop());
    made?.remove();
  }));

  test("each page is prerendered at its route, with relative links", () => {
    const read = (route) => readFileSync(join(made.out, route.slice(1), "index.html"), "utf8");
    const home = read("/");
    const docs = read("/docs/");
    const guide = read("/docs/guide/");
    expect(home).toContain('<div id="app" data-ljos-route="/">');
    expect(home).toContain("Home page words");
    expect(home).not.toContain("Docs layout");
    expect(docs).toContain('data-ljos-route="/docs/"');
    expect(docs).toContain("Docs layout");
    expect(docs).toContain("Docs index words");
    expect(guide).toContain("Topic guide");
    expect(guide).not.toContain("Docs index words");
    expect(hrefs(home)).toEqual({ Home: "./", Docs: "./docs/", Guide: "./docs/guide/", FAQ: "./docs/faq/?q=a+b", Hop: "./hop/", Guarded: "./guarded/", Slow: "./slow/", "In place": "./docs/guide/" });
    expect(hrefs(guide)).toEqual({ Home: "../../", Docs: "../", Guide: "./", FAQ: "../faq/?q=a+b", Hop: "../../hop/", Guarded: "../../guarded/", Slow: "../../slow/", "In place": "./" });
  });

  test("a page is written with what its route loads, and what that page loads in turn", async ({ page }) => {
    const later = readFileSync(join(made.out, "later", "index.html"), "utf8");
    expect(later).toContain("Loaded by the route");
    expect(later).toContain("Deep words");
    // And taken over as written.
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => ["error", "warning"].includes(message.type()) && problems.push(message.text()));
    await page.goto(`${origin}/later/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await expect(page.getByText("Deep words", { exact: true })).toBeVisible();
    await expect(page.getByText("Loaded by the route", { exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("a route with parameters is prerendered for the values the site lists", () => {
    const faq = readFileSync(join(made.out, "docs", "faq", "index.html"), "utf8");
    expect(faq).toContain('data-ljos-route="/docs/faq/"');
    expect(faq).toContain("Docs layout");
    expect(faq).toContain("Topic faq");
  });

  test("a page carries what its route loaded, which its script takes instead of loading it again", async ({ page }) => {
    const later = readFileSync(join(made.out, "later", "index.html"), "utf8");
    const carried = /<script type="application\/json" id="ljos-loaded">([^<]*)<\/script>/.exec(later)?.[1];
    expect(carried && JSON.parse(carried)).toEqual({ location: "/later", waited: true, data: [["Loaded by the route"]] });
    // A page with nothing loaded carries nothing.
    expect(readFileSync(join(made.out, "docs", "index.html"), "utf8")).not.toContain("ljos-loaded");
    await page.goto(`${origin}/later/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await expect(page.getByText("Loaded by the route", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => globalThis.__laterLoads ?? 0), "loads of /later's route by the hydrated page").toBe(0);
    // Going there again in place, the route loads its own.
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/later/`);
    await expect(page.getByText("Loaded by the route", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => globalThis.__laterLoads ?? 0), "loads of /later's route once gone back to").toBe(1);
  });

  test("its links are followed with no script", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}/docs/guide/`);
      await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Docs" }).click();
      await expect(page).toHaveURL(`${origin}/docs/`);
      await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("once hydrated, a link goes through the router and the address follows", async ({ page }) => {
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => ["error", "warning"].includes(message.type()) && problems.push(message.text()));
    await page.goto(`${origin}/docs/guide/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
    // No page is loaded again: what the window holds stays.
    await page.evaluate(() => (window.stayed = true));
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    await expect(page.getByText("Topic guide", { exact: true })).toHaveCount(0);
    // The links are the new page's: relative to where it is now.
    await expect(page.getByRole("link", { name: "Guide" })).toHaveAttribute("href", "./docs/guide/");
    await page.getByRole("link", { name: "FAQ" }).click();
    await expect(page).toHaveURL(`${origin}/docs/faq/?q=a+b`);
    await expect(page.getByText("Topic faq for a b", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
    await page.goForward();
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.stayed)).toBe(true);
    expect(problems).toEqual([]);
  });

  test("from one page of a layout to another, the layout shows the other", async ({ page }) => {
    await page.goto(`${origin}/docs/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("link", { name: "Guide" }).click();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
    await expect(page.getByText("Docs index words", { exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    await expect(page.getByText("Topic guide", { exact: true })).toHaveCount(0);
  });

  test("the router's back is the browser's", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
  });

  test("Enter on a link goes through the router", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => (window.stayed = true));
    await page.getByRole("link", { name: "Docs" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.stayed)).toBe(true);
  });

  test("an entry a route sends elsewhere says where the router went", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => {
      history.pushState({ ljosRouter: 1 }, "", "moved/");
      dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    });
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ ljosRouter: 1, ljosEntry: expect.any(String) });
  });

  test("Back or Forward to where the router can't go takes the browser back to where it is", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.evaluate(() => {
      history.pushState({ ljosRouter: 2 }, "", "../nowhere/");
      dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    });
    await expect(page).toHaveURL(`${origin}/docs/`);
    expect(await page.evaluate(() => history.state)).toEqual({ ljosRouter: 1, ljosEntry: expect.any(String) });
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(warnings).toEqual(["Router: no route matches /nowhere"]);
    // What the router goes to next follows where it is.
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(`${origin}/`);
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
  });

  test("Forward through more entries than the router keeps keeps only its newest", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The browser goes to an entry from after the router's last (its
    // history starts anew there), then forward through 256 more of them.
    const pop = (mark) => page.evaluate(async (mark) => {
      history.replaceState({ ljosRouter: mark }, "", mark % 2 ? "/site/docs/" : "/site/");
      dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      await new Promise((done) => setTimeout(done));
    }, mark);
    await pop(1000);
    for (let mark = 1001; mark <= 1256; mark++) await pop(mark);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    await expect(page.getByText("Can go back", { exact: true })).toBeVisible();
    // The oldest the router keeps is 1001; at it, there is no going back.
    await pop(1001);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    await expect(page.getByText("Cannot go back", { exact: true })).toBeVisible();
  });

  test("Back to an entry another script wrote, where the router can't go, says where the router is", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => history.pushState({ theirs: true }, "", "nowhere/"));
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ theirs: true, ljosRouter: 1, ljosEntry: expect.any(String) });
    expect(warnings).toEqual(["Router: no route matches /nowhere"]);
    // Back again goes where the router was before.
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
  });

  test("Back to an entry marked as where the router is, where the router can't go, says where the router is", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // An entry with the mark the router's next will have, as an entry
    // another script wrote has once the router has said where it is.
    await page.evaluate(() => history.pushState({ ljosRouter: 1 }, "", "nowhere/"));
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ ljosRouter: 1, ljosEntry: expect.any(String) });
    expect(warnings).toEqual(["Router: no route matches /nowhere"]);
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
  });

  test("Back or Forward past entries another script wrote, where the router can't go, takes the browser back to the router's own entry", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The router's first entry is somewhere it can't go, and another
    // script's entry follows it.
    await page.evaluate(() => {
      history.replaceState({ ljosRouter: 0 }, "", "nowhere/");
      history.pushState({ theirs: true }, "", "../docs/guide/");
    });
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.evaluate(() => history.go(-2));
    // Already at Docs as the browser goes: where it comes back to is
    // only Docs once it has been refused.
    await expect.poll(() => warnings).toEqual(["Router: no route matches /nowhere"]);
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ ljosRouter: 1, ljosEntry: expect.any(String) });
    // The other script's entry is as it wrote it.
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ theirs: true });
  });

  test("Back or Forward past an entry another script wrote with the router's mark goes on to the router's own entry", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The router's first entry is somewhere it can't go, and another
    // script's entry follows it with the mark the router's next will have.
    await page.evaluate(() => {
      history.replaceState({ ljosRouter: 0 }, "", "nowhere/");
      history.pushState({ ljosRouter: 1 }, "", "../docs/guide/");
    });
    await page.getByRole("link", { name: "Docs" }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    const docs = await page.evaluate(() => history.state.ljosEntry);
    await page.evaluate(() => history.go(-2));
    await expect.poll(() => warnings).toEqual(["Router: no route matches /nowhere"]);
    await expect.poll(() => page.evaluate(() => history.state?.ljosEntry)).toBe(docs);
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    // The other script's entry is as it wrote it, and Back goes to it.
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
  });

  test("Back or Forward past an entry the router took as its own, and then replaced, goes on to the router's own entry", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => {
      history.replaceState({ ljosRouter: 0 }, "", "/site/nowhere/");
      history.pushState(null, "", "/site/nowhere/");
    });
    await page.getByRole("link", { name: "Docs", exact: true }).click();
    await expect(page).toHaveURL(`${origin}/docs/`);
    const docs = await page.evaluate(() => history.state.ljosEntry);
    // Back to the other script's entry: refused, and taken as the router's
    // Docs, which the router then replaces with Guide.
    await page.goBack();
    await expect.poll(() => warnings).toEqual(["Router: no route matches /nowhere"]);
    await expect(page).toHaveURL(`${origin}/docs/`);
    await page.getByRole("link", { name: "In place" }).click();
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    // Forward to the router's own Docs: two entries now have its mark.
    await page.goForward();
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state.ljosEntry)).toBe(docs);
    await page.evaluate(() => history.go(-2));
    await expect.poll(() => warnings).toEqual(["Router: no route matches /nowhere", "Router: no route matches /nowhere"]);
    await expect.poll(() => page.evaluate(() => history.state?.ljosEntry)).toBe(docs);
    await expect(page).toHaveURL(`${origin}/docs/`);
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    // Guide's entry is as the router wrote it.
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/docs/guide/`);
    await expect(page.getByText("Topic guide", { exact: true })).toBeVisible();
  });

  for (const told of [true, false]) {
    test(`Back past an entry another script wrote with the router's mark, its last, stops there${told ? "" : ", where the browser can't say where its entries end"}`, async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
      if (!told) await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined, configurable: true }));
      await page.goto(`${origin}/`);
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      expect(await page.evaluate(() => Boolean(window.navigation))).toBe(told);
      await page.getByRole("link", { name: "Docs", exact: true }).click();
      await expect(page).toHaveURL(`${origin}/docs/`);
      // After the router's Docs, another script's entry where the router
      // can't go, and the browser's last, with the mark of the router's Docs.
      await page.evaluate(() => {
        history.pushState({ ljosRouter: 0 }, "", "/site/nowhere/");
        history.pushState({ ljosRouter: 1 }, "", "/site/docs/guide/");
      });
      await page.goBack();
      await expect.poll(() => warnings).toEqual(["Router: no route matches /nowhere"]);
      // The router's Docs is behind: the last entry says where the router is.
      await expect(page).toHaveURL(`${origin}/docs/`);
      await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
      // And the router follows the browser again.
      await page.getByRole("link", { name: "Home" }).click();
      await expect(page).toHaveURL(`${origin}/`);
      await page.goBack();
      await expect(page).toHaveURL(`${origin}/docs/`);
      await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    });
  }

  test("the router's Back while the browser's is under way, refused, takes the browser back to where the router is", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("link", { name: "Guarded" }).click();
    await expect(page.getByText("Guarded words", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Slow" }).click();
    await expect(page.getByText("Slow words", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    await page.evaluate(() => {
      globalThis.__hold = true;
      globalThis.__refuse = true;
      history.back();
    });
    // The browser is back at Slow, whose load the router waits for.
    await expect(page).toHaveURL(`${origin}/slow/`);
    await page.getByRole("button", { name: "Back" }).click();
    await expect.poll(() => warnings).toEqual(["Router: refused"]);
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => history.state)).toEqual({ ljosRouter: 3, ljosEntry: expect.any(String) });
  });

  test("an address that is not as the router writes it is written as it does, for links relative to it", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => {
      history.pushState({ ljosRouter: 1 }, "", "/site/docs");
      dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
    });
    await expect(page.getByText("Docs index words", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${origin}/docs/`);
    expect(await page.getByRole("link", { name: "Guide" }).evaluate((link) => link.href)).toBe(`${origin}/docs/guide/`);
  });

  test("a page that sends the router where no page can be made stays, with one entry of its own", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const entries = await page.evaluate(() => history.length);
    await page.getByRole("link", { name: "Hop" }).click();
    await expect(page.getByText("Hop words", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${origin}/hop/`);
    expect(await page.evaluate(() => [history.length, history.state])).toEqual([entries + 1, { ljosRouter: 1, ljosEntry: expect.any(String) }]);
    await expect(page.getByText("Home page words", { exact: true })).toHaveCount(0);
    expect(warnings).toEqual(["Router: the page of /cannot could not be made: cannot"]);
    await page.goBack();
    await expect(page).toHaveURL(`${origin}/`);
    await expect(page.getByText("Home page words", { exact: true })).toBeVisible();
  });

  test("what the page kept in its entry's state stays when the router marks it", async ({ page }) => {
    await page.goto(`${origin}/docs/`);
    await page.evaluate(() => history.replaceState({ offset: 120 }, ""));
    await page.reload();
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    expect(await page.evaluate(() => history.state)).toEqual({ offset: 120, ljosRouter: 0, ljosEntry: expect.any(String) });
  });
});
