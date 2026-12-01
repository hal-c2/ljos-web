// What a reader with a screen reader, a keyboard or a crawler is given,
// held by axe-core, the checker Lighthouse's accessibility score is
// made of: the landing, a docs page and the demos page, before any
// script runs and once they have come to life, at a phone's width and a
// desktop's, light and dark; the same in each shell a reader can keep;
// and the two parts of the header that only stand once a reader opens
// them, the phone's menu and search results.
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { axe as checked } from "./axe.js";
import { keptShell } from "./kept.js";

// WCAG 2.2 A and AA, and axe's best practices, which Lighthouse also
// scores (a heading's order, a landmark for every part of the page).
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
// A scroller with nothing to focus inside, as a demo's list is, takes
// the keyboard itself in the browsers the site is for (Chromium since
// 130, Firefox long before); axe still asks the page to say so.
const DISABLED = ["scrollable-region-focusable"];

// axe lets a page with no main landmark pass when something fixed or
// absolute covers most of the viewport, taking it for an open modal,
// and it asks that before it looks for a main element: a Ljós page,
// whose window is absolute and fills the viewport, always looks like
// one. The main landmark is asked of every page outright.
const axe = createRequire(import.meta.resolve("@axe-core/playwright"))("axe-core");
const OUTRIGHT = `${axe.source}
;axe.configure({ checks: [{ id: "page-has-main", options: { selector: "main:not([role]), [role='main']", passForModal: false } }] });`;

// Ljos.Components' own ARIA where it is wrong, at the release the page
// pins (site-ljos/ljos-components.sha): /components/ shows each of them
// live, as it is, and axe is not asked of their samples. Each is told to
// the components' authors; once the pin holds a fix, the test below
// fails and the entry goes.
const KNOWN = {
  table: "aria-required-parent: its column headers are in no row; aria-required-children: its table holds them and a scroll bar",
  menu: "aria-required-children: its list holds a heading, links and buttons, not list items",
  "navigation-menu": "aria-required-children: its list holds buttons and links, not list items",
  sidebar: "aria-required-children: its section lists hold links, not list items",
  footer: "aria-required-children: its columns' lists hold a heading and links, not list items",
};
const samplesOf = (id) => [`[data-object-name="componentTile-${id}"]`, `[data-object-name="componentSample-${id}"]`];

// What axe found, said so that a failure names the rule, the element and
// why, not a count.
async function violations(page, include) {
  const exclude = include ? [] : Object.keys(KNOWN).flatMap(samplesOf);
  const { violations } = await checked(page, { source: OUTRIGHT, tags: TAGS, disable: DISABLED, include, exclude });
  return violations.flatMap(({ id, impact, help, nodes }) =>
    nodes.map((node) => `${id} (${impact}): ${help} — ${node.target.join(" ")} — ${node.failureSummary?.split("\n").slice(1).join(" ").trim()}`),
  );
}

// The page as written, with no script of its own to run. axe runs as a
// script, which a context with scripts off never lets finish; so the
// page is served with what it would run taken out, and stands as it does
// for a reader whose browser runs none.
const RUNS = /<script\b(?![^>]*type="application\/json")[^>]*>[\s\S]*?<\/script>/g;
async function unscripted(page) {
  await page.route(
    (url) => url.pathname.endsWith("/"),
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(RUNS, "") });
    },
  );
}

const ROUTES = ["/", "/start/", "/demos/", "/showcase/", "/review/", "/components/", "/charts/", "/light/", "/demos/cockpit/"];
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

for (const route of ROUTES) {
  for (const viewport of SIZES) {
    for (const colorScheme of ["light", "dark"]) {
      test(`${route} at ${viewport.width} in ${colorScheme} gives a reader all axe asks, with script and without`, async ({ browser }) => {
        for (const scripted of [false, true]) {
          const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "reduce" });
          try {
            const page = await context.newPage();
            if (!scripted) await unscripted(page);
            await page.goto(route);
            if (scripted) await page.waitForSelector('#app[data-ljos-hydrated="true"]');
            else expect(await page.locator("script:not([type='application/json'])").count(), "no script of its own").toBe(0);
            expect(await violations(page), scripted ? "hydrated" : "with no script").toEqual([]);
          } finally {
            await context.close();
          }
        }
      });
    }
  }
}

// The components axe is not asked of still have what they are known for:
// a sample that no longer does is fixed, and its entry in KNOWN goes.
test("the components known to say wrong ARIA still do, each in its tile", async ({ browser }) => {
  const context = await browser.newContext({ viewport: SIZES[1], reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.goto("/components/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    for (const [id, known] of Object.entries(KNOWN)) {
      const tile = page.locator(samplesOf(id)[0]);
      await expect.poll(() => tile.evaluate((el) => el.querySelectorAll("[role]").length), { message: `${id} drawn`, timeout: 30_000 }).toBeGreaterThan(1);
      const found = await violations(page, samplesOf(id)[0]);
      expect(found.length, `${id} is known for ${known}; axe now finds nothing, so drop it from KNOWN`).toBeGreaterThan(0);
      expect(found.every((one) => one.startsWith("aria-required-")), `${id}: ${found.join("\n")}`).toBe(true);
    }
  } finally {
    await context.close();
  }
});

// The prerendered page is Marketing, which the pages above hold; the
// others stand only for a reader who kept one, at a desktop's width.
for (const kept of ["workbench", "desktop"]) {
  for (const route of ROUTES) {
    for (const colorScheme of ["light", "dark"]) {
      test(`${route} in the kept ${kept} shell, in ${colorScheme}, gives a reader all axe asks`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: SIZES[1], colorScheme, reducedMotion: "reduce" });
        try {
          // axe finishes in a blank page of its own, of no origin, where
          // storage is refused: that one keeps no shell.
          await context.addInitScript((name) => {
            try {
              localStorage.setItem("ljos.dev:shell", name);
            } catch {}
          }, kept);
          const page = await context.newPage();
          await page.goto(route);
          await page.waitForSelector('#app[data-ljos-hydrated="true"]');
          await keptShell(page, kept);
          // Else axe would pass on the Marketing shell it fell back to.
          await expect(page.locator("html")).toHaveAttribute("data-ljos-shell-showing", kept);
          await expect(page.locator("#app")).toHaveCSS("opacity", "1");
          expect(await violations(page), kept).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  }
}

// The page for an address with no page is plain HTML of its own, written
// by the build rather than prerendered from the shell, so the pages
// above say nothing of it.
for (const viewport of SIZES) {
  for (const colorScheme of ["light", "dark"]) {
    test(`the 404 page at ${viewport.width} in ${colorScheme} gives a reader all axe asks`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        const response = await page.goto("/no-such-page/");
        expect(response?.status()).toBe(404);
        await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
        expect(await violations(page)).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

test("the phone's menu, open, and the search results it finds give a reader all axe asks", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      await page.goto("/start/");
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(page.getByRole("button", { name: "Close menu", exact: true })).toBeVisible();
      // Read once it has faded in: halfway, its colours are not the page's.
      await expect(page.getByRole("region", { name: "Menu" })).toHaveCSS("opacity", "1");
      expect(await violations(page), `the menu open, ${colorScheme}`).toEqual([]);
      await page.getByRole("textbox", { name: "Search", exact: true }).click();
      await page.keyboard.type("mcp servers");
      await expect(page.getByRole("list", { name: "Search results" }).getByText("MCP Servers for Agents", { exact: true })).toBeVisible();
      expect(await violations(page), `search results, ${colorScheme}`).toEqual([]);
      for (const _ of "mcp servers") await page.keyboard.press("Backspace");
      await page.keyboard.type("zzzz");
      await expect(page.getByText("Nothing matches “zzzz”. Try a type name, like ListView.")).toBeVisible();
      expect(await violations(page), `no search results, ${colorScheme}`).toEqual([]);
    } finally {
      await context.close();
    }
  }
});
