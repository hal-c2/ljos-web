// Going from page to page as a reader does (features/links.feature):
// every link of the header (whatever the shell lists the site's pages in)
// and of the footer, pressed from several pages in every shell, shows
// that page's own content; and a tab opened before a deploy, which
// replaced the files the tab has not fetched yet, still brings the page
// the reader goes to (bundle/fresh.js), by itself or on Try again.
import { expect, test } from "@playwright/test";

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const at = (route) => `${base}${route.replace(/^\//, "")}`;
const HYDRATED = '#app[data-ljos-hydrated="true"]';
const ORIGIN = "http://127.0.0.1:4471";
const SHELL_KEY = "ljos.dev:shell";
const SHELLS = ["elegant", "cyberpunk", "workbench", "desktop"];
const STARTS = ["/", "/start/first-app/", "/demos/", "/light/"];
const UNLOADED = "This page could not be loaded.";

async function reader(browser, shell = "") {
  return browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: shell ? { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: SHELL_KEY, value: shell }] }] } : undefined,
  });
}

// Opened, taken over, and in the shell kept (shells.js `shown`), out of
// its swap, which takes no presses.
async function open(page, route, shell = "") {
  await page.goto(at(route));
  await page.waitForSelector(HYDRATED, { timeout: 40_000 });
  if (shell) await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ljosShellShowing ?? ""), { timeout: 30_000 }).toBe(shell);
  await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
}

// A press where a finger lands: an item's own press area lies over it.
async function press(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box, "the link is laid out").toBeTruthy();
  await locator.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// The addresses of the site's pages the reader can press now, in the
// header (any link outside the page and its footer: the shell's bar, its
// sidebar or its tree) or in the footer. Only pages: a link to a heading
// of the page shown is not going anywhere.
const linksIn = (page, where) =>
  page.evaluate(
    ({ where, base }) => {
      const inside = (a, role) => a.closest(`[role="${role}"]`) !== null;
      const hrefs = [...document.querySelectorAll("a[href]")]
        .filter((a) => a.checkVisibility() && a.getClientRects().length > 0)
        .filter((a) => (where === "footer" ? inside(a, "contentinfo") : !inside(a, "main") && !inside(a, "contentinfo")))
        .map((a) => new URL(a.getAttribute("href"), location.href))
        .filter((url) => url.origin === location.origin && url.pathname.startsWith(base) && url.hash === "")
        .map((url) => url.pathname);
      return [...new Set(hrefs)];
    },
    { where, base },
  );

const linkTo = (page, where, path) => {
  const links = page.locator(`a[href="${path}"]`).filter({ visible: true });
  return where === "footer" ? page.locator('[role="contentinfo"]').locator(`a[href="${path}"]`).filter({ visible: true }).first() : links.and(page.locator(`a:not([role="main"] a):not([role="contentinfo"] a)`)).first();
};

// The page at `path` is shown: its address, its own content (the page's
// first heading, which a page that could not be fetched has none of),
// and nowhere does it say it could not be loaded.
async function arrived(page, path, why) {
  await expect.poll(() => new URL(page.url()).pathname, { message: `${why}: the address` }).toBe(path);
  const main = page.getByRole("main").filter({ visible: true });
  await expect(main.getByRole("heading", { level: 1 }).filter({ visible: true }).first(), `${why}: the page's own content`).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(UNLOADED, { exact: true }).filter({ visible: true }), `${why}: nothing failed to load`).toHaveCount(0);
}

for (const shell of SHELLS) {
  for (const start of STARTS) {
    test(`in ${shell}, every header and footer link from ${start} shows its page`, async ({ browser }) => {
      test.setTimeout(300_000);
      const context = await reader(browser, shell);
      try {
        const page = await context.newPage();
        const failed = [];
        page.on("pageerror", (error) => failed.push(`pageerror: ${error.message}`));
        page.on("console", (message) => {
          if (/^Loader: |ShellLoader/.test(message.text())) failed.push(`${message.type()}: ${message.text()}`);
        });
        await open(page, start, shell);
        await arrived(page, at(start), `${start} itself`);
        for (const where of ["header", "footer"]) {
          const paths = await linksIn(page, where);
          expect(paths.length, `${shell} has ${where} links on ${start}`).toBeGreaterThan(where === "footer" ? 5 : 2);
          for (const path of paths) {
            const why = `${shell}, ${where} link ${path} from ${start}`;
            await press(linkTo(page, where, path));
            await arrived(page, path, why);
            // Back to where the reader was, as the browser's back does,
            // for the next link; unless the link was to the page itself.
            if (path !== at(start)) {
              await page.goBack();
              await arrived(page, at(start), `${why}, then back`);
            }
          }
        }
        expect(failed, "what the pages said").toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

// A deploy between the tab's load and the reader's press: the server has
// a build named otherwise (its pages' `ljos-build`), and the files of the
// old build the tab has not fetched are gone, as GitHub Pages replaces the
// site whole. Once the tab is loaded again, the new build's files are
// there: the test's own build stands for it, under the new name.
async function deployedAfterLoad(page) {
  const seen = new Set();
  const state = { deployed: false, reloads: 0 };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== ORIGIN) return route.continue();
    if (request.resourceType() === "document" && state.deployed) state.reloads += 1;
    const html = request.resourceType() === "document" || (request.resourceType() === "fetch" && (url.pathname.endsWith("/") || url.pathname.endsWith(".html")));
    if (html && state.deployed) {
      const response = await route.fetch();
      const body = (await response.text()).replace(/<meta name="ljos-build" content="[^"]*">/, '<meta name="ljos-build" content="the-next-deploy">');
      return route.fulfill({ response, body });
    }
    if (url.pathname.startsWith(`${base}assets/`) && state.deployed && state.reloads === 0 && !seen.has(url.pathname))
      return route.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html><title>404</title>" });
    seen.add(url.pathname);
    return route.continue();
  });
  return state;
}

test("a page a deploy replaced since the tab was opened comes as the reader goes to it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    const state = await deployedAfterLoad(page);
    await open(page, "/");
    state.deployed = true;
    await press(page.getByRole("link", { name: "Demos", exact: true }).filter({ visible: true }).first());
    await expect.poll(() => state.reloads, { message: "the tab is loaded again", timeout: 30_000 }).toBe(1);
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await arrived(page, at("/demos/"), "the demos, from the new build");
    await expect(page.getByText("Lottie animations", { exact: true })).toBeVisible();
    expect(state.reloads, "loaded again once, not over and over").toBe(1);
  } finally {
    await context.close();
  }
});

test("Try again brings a page a deploy replaced, when the tab reloads itself no more", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    const state = await deployedAfterLoad(page);
    await open(page, "/");
    // The tab already reloaded itself once for this build (fresh.js), so
    // it does not again of itself: the reader's press must bring the page.
    await page.evaluate(() => sessionStorage.setItem("ljos.dev:reloaded-for", "the-next-deploy"));
    state.deployed = true;
    await press(page.getByRole("link", { name: "Demos", exact: true }).filter({ visible: true }).first());
    const again = page.getByRole("button", { name: "Try again", exact: true });
    await expect(page.getByText(UNLOADED, { exact: true })).toBeVisible({ timeout: 30_000 });
    expect(state.reloads, "not loaded again of itself").toBe(0);
    await press(again);
    await expect.poll(() => state.reloads, { message: "Try again loads the tab again", timeout: 30_000 }).toBe(1);
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await arrived(page, at("/demos/"), "the demos, after Try again");
  } finally {
    await context.close();
  }
});

// Every section of the elegant header stands clear of the search field
// on a laptop's window and wider: the field gives up the room the
// sections need (Shells/Elegant.qml). Narrower, down to where the header
// gives way to the menu, the sections do not fit beside the controls yet.
for (const width of [1280, 1440, 1920]) {
  test(`the elegant header's sections stand clear of the search field at ${width} wide`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await open(page, "/");
      // The field's words, after its magnifier: the field starts a
      // little before them.
      // Read from the page: the words are drawn, not a visible element's.
      const field = await page.evaluate(() => {
        const words = [...document.querySelectorAll(".qq-text")].find((e) => e.textContent.startsWith("Search docs") && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().bottom < 80);
        return words ? { x: words.getBoundingClientRect().x } : null;
      });
      expect(field, "the header has its search field").toBeTruthy();
      // The header's links to the site's pages, but for the brand's home.
      const sections = page.getByRole("region", { name: "Ljós", exact: true }).locator(`a[href^="${base}"]:not([href="${base}"])`).filter({ visible: true });
      const names = await sections.allInnerTexts();
      expect(names, "the sections, How light among them").toContain("How light");
      for (let at = 0; at < names.length; at++) {
        const box = await sections.nth(at).boundingBox();
        expect(box.x + box.width, `${names[at]} ends before the search field`).toBeLessThan(field.x - 24);
      }
    } finally {
      await context.close();
    }
  });
}
