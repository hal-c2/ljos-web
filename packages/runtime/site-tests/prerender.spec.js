// A prerendered site: the build writes every page's HTML with the page's
// own text, links and structure in it, so the page reads with no script
// at all; with script, hydration takes those very nodes over rather
// than making the page again, and the page then behaves as it always
// did. Both kernels are built the same way and must give the same page.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSite } from "../site.js";
import { bundle, design, manifest, qmlc } from "./bundle.js";
import { building, expect, part, serve, shared, test } from "./served.js";

for (const kernel of ["solid", "wasm"]) {
  test.describe(`a prerendered site on the ${kernel} kernel`, () => {
    test.describe.configure({ mode: "serial" });
    let made;
    let server;
    let origin;

    test.beforeAll(shared("build the site and serve it", async () => {
      if (kernel === "wasm" && !existsSync(join(import.meta.dirname, "../kernel/ljos_web_kernel.wasm"))) {
        throw new Error("no wasm kernel beside the runtime: build it (`mise run build:kernel`)");
      }
      made = bundle("prerender");
      const was = process.env.LJOS_KERNEL;
      process.env.LJOS_KERNEL = kernel;
      try {
        await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
      } finally {
        if (was === undefined) delete process.env.LJOS_KERNEL;
        else process.env.LJOS_KERNEL = was;
      }
      server = await part("serve it", () => serve(made.out));
      origin = server.origin;
    }));
    test.afterAll(shared("stop serving it and remove the bundle", async () => {
      await part("stop serving it", () => server?.stop());
      made?.remove();
    }));

    test("the HTML the build wrote holds the page's text, link and count", () => {
      const html = readFileSync(join(made.out, "index.html"), "utf8");
      expect(html).toContain("Prerendered heading");
      expect(html).toContain("Static text a crawler reads.");
      expect(html).toContain("Read the docs");
      expect(html).toContain("https://example.com/docs");
      expect(html).toContain("Count 0");
      expect(html).toContain("Increment");
      expect(html).toContain("Made as the page settles");
      // What the page logged as it was made is the build's to hear,
      // not the reader's: it is not in the page, as text or as markup.
      expect(html).not.toContain("a page logging");
    });

    test("reads with JavaScript off: text, link and structure are the page's", async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const page = await context.newPage();
        await page.goto(`${origin}/`);
        await expect(page.getByText("Prerendered heading", { exact: true })).toBeVisible();
        await expect(page.getByText("Static text a crawler reads.", { exact: true })).toBeVisible();
        await expect(page.getByText("Count 0", { exact: true })).toBeVisible();
        await expect(page.getByText("Increment", { exact: true })).toBeVisible();
        const link = page.getByText("Read the docs", { exact: true });
        await expect(link).toBeVisible();
        // The link is a link in the markup, not a script's promise of one.
        const href = await link.evaluate((element) => element.closest("[data-link]")?.dataset.link ?? element.closest("a")?.getAttribute("href"));
        expect(href).toBe("https://example.com/docs");
        // Structure, not a flat string: the heading and the button's words
        // are in different elements under #app.
        expect(await page.locator("#app *").count()).toBeGreaterThan(5);
      } finally {
        await context.close();
      }
    });

    test("rich text's lines prerender as tall as the browser draws them, coloured by class", async ({ browser, page }) => {
      const code = (on) => on.getByText("a third line");
      const height = (on) => code(on).evaluate((words) => words.parentElement.getBoundingClientRect().height);
      const context = await browser.newContext({ javaScriptEnabled: false });
      let written;
      try {
        const still = await context.newPage();
        await still.goto(`${origin}/`);
        written = await height(still);
        expect(await code(still).locator(".tok-keyword").count()).toBe(1);
      } finally {
        await context.close();
      }
      await page.goto(`${origin}/`);
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      // Three lines, as the build wrote them and as the browser sets
      // them: nothing below moves when the page hydrates.
      expect(written).toBe(54);
      expect(await height(page)).toBe(written);
      expect(await code(page).locator(".tok-keyword").count()).toBe(1);
    });

    test("rich text's blocks are lines of their own in the prerender, though the text does not wrap", async ({ browser, page }) => {
      const placed = async (on) => {
        const block = await on.getByText("a block below it", { exact: true }).boundingBox();
        const under = await on.getByText("Under the blocks", { exact: true }).boundingBox();
        return under.y - (block.y + block.height);
      };
      const context = await browser.newContext({ javaScriptEnabled: false });
      let written;
      try {
        const still = await context.newPage();
        await still.goto(`${origin}/`);
        written = await placed(still);
      } finally {
        await context.close();
      }
      // The text under the blocks starts below the second, not on it,
      // and as far below as the hydrated page puts it. (Where the blocks
      // are is not compared: plain text above them is measured by an
      // estimate on the server.)
      expect(written).toBeGreaterThanOrEqual(0);
      await page.goto(`${origin}/`);
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      expect(await placed(page)).toBe(written);
    });

    test("what the page changed as it settled is in the page as written: a Repeater's rows, placed", async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const still = await context.newPage();
        await still.goto(`${origin}/`);
        const first = still.getByText("A first row", { exact: true });
        const second = still.getByText("A second row", { exact: true });
        await expect(first).toBeVisible();
        await expect(second).toBeVisible();
        const [above, below] = [await first.boundingBox(), await second.boundingBox()];
        expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
      } finally {
        await context.close();
      }
    });

    test("hydration adopts the prerendered nodes, and the counter then counts", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => {
        if (["warning", "error"].includes(message.type())) warnings.push(message.text());
      });
      page.on("pageerror", (error) => warnings.push(error.message));
      // Hold the page's script back until the prerendered nodes are tagged,
      // so that only hydration could keep or replace them.
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector("#app [data-hk]");
      const tagged = await page.evaluate(() => {
        window.__prerendered = [...document.querySelectorAll("#app [data-hk]")];
        for (const element of window.__prerendered) element.setAttribute("data-tag", "kept");
        return window.__prerendered.length;
      });
      expect(tagged).toBeGreaterThan(5);
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      const kept = await page.evaluate(() => ({
        same: window.__prerendered.filter((element) => document.contains(element) && element.getAttribute("data-tag") === "kept").length,
        total: window.__prerendered.length,
        // The heading the reader sees is the node that was tagged.
        heading: document.querySelector("#app")?.textContent.includes("Prerendered heading"),
      }));
      expect(kept.same).toBe(kept.total);
      expect(kept.heading).toBe(true);
      expect(warnings.filter((text) => /hydrat/i.test(text))).toEqual([]);
      expect(warnings).toEqual([]);
      // The MouseArea over the words is what takes the click, as a
      // reader's press lands on it: press there, not on the text.
      const box = await page.getByText("Increment", { exact: true }).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
      // Still the same nodes after the page has reacted.
      expect(await page.evaluate(() => window.__prerendered.every((element) => document.contains(element)))).toBe(true);
    });

    test("an item that is a link is an a in the HTML, followed with no script and taken over by hydration", async ({ browser, page }) => {
      const html = readFileSync(join(made.out, "index.html"), "utf8");
      expect(html).toMatch(/<a [^>]*href="\/elsewhere\/"/);
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const still = await context.newPage();
        await still.goto(`${origin}/`);
        const link = still.getByRole("link", { name: "Go elsewhere" });
        await expect(link).toHaveAttribute("href", "/elsewhere/");
        await link.click();
        await still.waitForURL(`${origin}/elsewhere/`);
      } finally {
        await context.close();
      }
      // Hydrated, it is the same element, and a plain press is the
      // program's: the page counts and stays where it is.
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector('#app a[href="/elsewhere/"]');
      await page.evaluate(() => (window.__link = document.querySelector('#app a[href="/elsewhere/"]')));
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      expect(await page.evaluate(() => document.contains(window.__link) && window.__link === document.querySelector('#app a[href="/elsewhere/"]'))).toBe(true);
      await page.getByRole("link", { name: "Go elsewhere" }).click();
      await expect(page.getByText("Followed 1", { exact: true })).toBeVisible();
      expect(page.url()).toBe(`${origin}/`);
    });

    test("a page that was not made as it was prerendered is made again from where they part", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => {
        if (message.type() === "warning") warnings.push(message.text());
      });
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector("#app [data-hk]");
      // The third element the page makes (a text's face, a div) is a
      // span in what was prerendered: from there the makings have
      // parted, and no later number names the same making.
      const before = await page.evaluate(() => {
        window.__prerendered = [...document.querySelectorAll("#app [data-hk]")];
        const third = document.querySelector('[data-hk^="3:"]');
        const other = document.createElement("span");
        other.setAttribute("data-hk", third.getAttribute("data-hk"));
        other.replaceChildren(...third.childNodes);
        third.replaceWith(other);
        return window.__prerendered.length;
      });
      expect(before).toBeGreaterThan(5);
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      expect(warnings.filter((text) => /hydration mismatch/.test(text))).toHaveLength(1);
      const heldNodes = await page.evaluate(() => ({
        // The two makings before the parting were taken over; the
        // span and everything after it was not, and is gone.
        kept: window.__prerendered.filter((element) => document.contains(element)).length,
        span: document.querySelector("#app span[data-hk]") !== null,
      }));
      expect(heldNodes.kept).toBe(2);
      expect(heldNodes.span).toBe(false);
      // And the page made again is the page, whole and working.
      await expect(page.getByText("Prerendered heading", { exact: true })).toBeVisible();
      const box = await page.getByText("Increment", { exact: true }).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
    });

    test("an element more in the prerender than the page makes is told of, though every tag is a div", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => {
        if (message.type() === "warning") warnings.push(message.text());
      });
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector("#app [data-hk]");
      // One element more was made when the page was prerendered than
      // this making makes (a row the visitor's own store would add,
      // a line only the server's measure wraps): put its copy in at
      // the fifth making and move every later key up one, as such a
      // prerender's keys would read.
      await page.evaluate(() => {
        window.__prerendered = [...document.querySelectorAll("#app [data-hk]")];
        for (const element of window.__prerendered) element.dataset.orig = element.getAttribute("data-hk").split(":")[0];
        const fifth = document.querySelector('[data-hk^="5:"]');
        const extra = fifth.cloneNode(true);
        for (const element of window.__prerendered) {
          const said = element.getAttribute("data-hk");
          const at = said.indexOf(":");
          if (Number(said.slice(0, at)) >= 5) element.setAttribute("data-hk", `${Number(said.slice(0, at)) + 1}${said.slice(at)}`);
        }
        fifth.before(extra);
      });
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      // The counts part where a Rectangle's element is asked for and a
      // Text's is what the key holds — the warning says which, since
      // every tag here is a div and a leftover left alone would warn
      // once too: this is the type check speaking, not the fallback.
      const told = warnings.filter((text) => /hydration mismatch/.test(text));
      expect(told).toHaveLength(1);
      expect(told[0]).toMatch(/an element for Rectangle where the prerendered page has one for Text/);
      // The makings before the parting (1–4, and the Text ones the
      // shift still names rightly, the old 5–8 as 6–9) were taken
      // over; from the Rectangle on, nothing was: its prerendered
      // node and every one after it are gone. Without the type in
      // the key they would all have been adopted shifted, and only
      // the last left over.
      expect(await page.evaluate(() => window.__prerendered.filter((element) => document.contains(element)).map((element) => element.dataset.orig))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      await expect(page.getByText("Prerendered heading", { exact: true })).toBeVisible();
      const box = await page.getByText("Increment", { exact: true }).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByText("Count 1", { exact: true })).toBeVisible();
    });

    test("a part made as the page settles is taken over as it was written", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => {
        if (message.type() === "warning") warnings.push(message.text());
      });
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector("#app [data-hk]");
      // The ShellLoader's fallback is in the page as written, numbered
      // after everything the root made.
      const before = await page.evaluate(() => {
        window.__prerendered = [...document.querySelectorAll("#app [data-hk]")];
        window.__settled = [...document.querySelectorAll("#app *")].find((element) => element.textContent === "Made as the page settles" && element.children.length === 0);
        return window.__prerendered.length;
      });
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      expect(warnings.filter((text) => /hydration mismatch/.test(text))).toEqual([]);
      const taken = await page.evaluate(() => ({
        kept: window.__prerendered.filter((element) => document.contains(element)).length,
        unclaimed: document.querySelectorAll("#app [data-hk]").length,
        settled: Boolean(window.__settled) && document.contains(window.__settled),
      }));
      expect(taken).toEqual({ kept: before, unclaimed: 0, settled: true });
      await expect(page.getByText("Made as the page settles", { exact: true })).toBeVisible();
    });

    test("a chunk the bundler preloads mid-hydration is no making: every prerendered node is kept", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => {
        if (message.type() === "warning") warnings.push(message.text());
      });
      // As the bundler does when a type imports a chunk: a
      // `<link rel="modulepreload">` made in the middle of the mount,
      // while hydration answers the document's createElement. The
      // prerender made no such element, so it must not take a number.
      await page.addInitScript(() => {
        const set = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (...args) {
          if (!globalThis.__preloaded && Object.hasOwn(document, "createElement")) {
            globalThis.__preloaded = true;
            const link = document.createElement("link");
            link.rel = "modulepreload";
            document.head.append(link);
          }
          return set.apply(this, args);
        };
      });
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/*.js", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${origin}/`, { waitUntil: "commit" });
      await page.waitForSelector("#app [data-hk]");
      const before = await page.evaluate(() => (window.__prerendered = [...document.querySelectorAll("#app [data-hk]")]).length);
      release();
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await page.unroute("**/*.js");
      expect(await page.evaluate(() => globalThis.__preloaded), "a link was made mid-hydration").toBe(true);
      expect(warnings.filter((text) => /hydration mismatch/.test(text))).toEqual([]);
      expect(await page.evaluate(() => window.__prerendered.filter((element) => document.contains(element)).length)).toBe(before);
    });
  });
}

// The bundle the site builder's other tests build: its own module, a
// design module's colours, a picture, a theme. Prerendering is of any
// site, not of the fixture above.
test("the project bundle prerenders too, and hydrates in its design colour", async ({ browser, page }) => {
  const made = bundle("project");
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, with: [design], prerender: true }));
    expect(readFileSync(join(made.out, "index.html"), "utf8")).toContain("Stopped");
    server = await part("serve it", () => serve(made.out));
    const { origin } = server;
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const still = await context.newPage();
      await still.goto(`${origin}/`);
      await expect(still.getByText("Stopped", { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
    await page.goto(`${origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const text = page.getByText("Stopped", { exact: true });
    await expect(text).toBeVisible();
    expect(await text.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(18, 52, 86)");
  } finally {
    await part("stop serving it", () => server?.stop());
    made.remove();
  }
});

// A page its head holds back to be made afresh (\`data-ljos-fresh\`) is
// emptied and made again under the page as written, which stands over
// it until the page says it is made. Should the making fail before then
// (a type that cannot be made, as it is made or as what that set going
// settles), the reader is given the page as written back, uncovered:
// not an empty page, nor a cover nothing will take away. A binding that
// throws is no such failure: it is told of, and the page is made.
test("a page made afresh that fails is the page as written again, uncovered", async ({ browser }) => {
  // A part of the page's own cannot be made as the page is made, or one
  // a Loader makes later (\`asynchronous\`), as the page asks (\`__fail\`),
  // and only in the reader's browser.
  const made = bundle("prerender", (dir, written) => {
    const shell = join(dir, "Shell.qml");
    const source = readFileSync(shell, "utf8");
    const failing = `
    Text {
        text: globalThis.__fail === "bound" ? (() => { throw new Error("bound wrong") })() : ""
    }
    Loader {
        active: globalThis.__fail === "made"
        sourceComponent: Compass {}
    }
    Loader {
        active: globalThis.__fail === "loaded"
        asynchronous: true
        source: "Failing.qml"
    }
`;
    writeFileSync(shell, source.replace("import QtQuick\n", "import QtQuick\nimport Ljos.Sensors\n").replace(/\n\}\s*$/u, `${failing}}\n`));
    writeFileSync(join(dir, "Failing.qml"), `import QtQuick\nimport Ljos.Sensors\n\nItem {\n    Magnetometer {}\n}\n`);
    written.imports = [...written.imports, "Ljos.Sensors"].sort();
    written.files = [...written.files.filter((file) => file.path !== "Failing.qml"), { path: "Failing.qml", bytes: 0 }];
    for (const file of written.files) if (file.path.endsWith(".qml")) file.bytes = statSync(join(dir, file.path)).size;
    written.files.sort((a, b) => (a.path < b.path ? -1 : 1));
  });
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    for (const [when, why] of [
      ["made", "Ljos.Sensors: Compass is not in ljos-web yet"],
      ["loaded", "Ljos.Sensors: Magnetometer is not in ljos-web yet"],
      ["bound", null],
    ]) {
      const context = await browser.newContext();
      try {
        const page = await context.newPage();
        const failed = [];
        const told = [];
        page.on("pageerror", (error) => failed.push(error.message));
        page.on("console", (message) => message.type() === "warning" && told.push(message.text()));
        await page.addInitScript((when) => {
          window.__fail = when;
          // As a head says it, on the root before the page's script runs.
          new MutationObserver((_, watching) => {
            if (!document.documentElement) return;
            watching.disconnect();
            document.documentElement.dataset.ljosFresh = "";
          }).observe(document, { childList: true });
        }, when);
        await page.goto(`${server.origin}/`);
        if (why) await expect.poll(() => failed.join("\n"), { message: `the making fails as it is ${when}` }).toContain(why);
        else {
          await expect.poll(() => told.join("\n"), { message: "the binding is told of" }).toContain("bound wrong");
          // The page made afresh, under the page as written: twice there.
          await expect(page.getByText("Count 0", { exact: true })).toHaveCount(2);
          expect(failed, "and fails nothing").toEqual([]);
          expect(await page.evaluate(() => "ljosFresh" in document.documentElement.dataset), "the page made afresh stands").toBe(true);
          // As a page says it is made.
          await page.evaluate(() => delete document.documentElement.dataset.ljosFresh);
        }
        await expect.poll(() => page.locator("[inert]").count(), { message: `${when}: nothing is left over the page` }).toBe(0);
        expect(await page.evaluate(() => "ljosFresh" in document.documentElement.dataset), `${when}: the page is no longer held to be made afresh`).toBe(false);
        const heading = page.getByText("Prerendered heading", { exact: true });
        await expect(heading, `${when}: the page as written is there`).toHaveCount(1);
        await expect(heading).toBeVisible();
        const link = page.getByText("Read the docs", { exact: true });
        expect(await link.evaluate((element) => element.closest("a")?.getAttribute("href")), `${when}: its link a link`).toBe("https://example.com/docs");
      } finally {
        await context.close();
      }
    }
  } finally {
    await part("stop serving it", () => server?.stop());
    made.remove();
  }
});

// Each part bounded on its own: this once hung for the test's whole two
// minutes, and a part that runs past its bound fails naming itself with
// time left to stop the server. A build's compiles run beside each other
// and hold no event loop, so the build's bound rings when it is passed.
//
// The page without its ShellLoader, so without `import Ljos.Blocks`: that
// import brings the page's compiler, and with it every module the page
// might compile, some 290 runs of qmlc and minutes of CPU, in Qt's own
// QML where a Qt is installed. In a full run that build stood beside the
// other builds of this page, every worker compiling the same modules,
// and passed its bound (#430); nothing here asks for the page's compiler.
test("a site built without prerender keeps its empty page and mounts as before", async ({ page }) => {
  const made = bundle("prerender", (dir, written) => {
    const shell = join(dir, "Shell.qml");
    const source = readFileSync(shell, "utf8");
    const plain = source.replace("import Ljos.Blocks\n", "").replace(/\n    \/\/ A part made as the page settles[^]*?\n    Component \{[^]*?\n    \}\n/u, "\n");
    if (plain.includes("Ljos.Blocks") || plain.includes("ShellLoader")) throw new Error("the fixture's ShellLoader part is not where this test takes it out: take it out as the fixture now has it");
    writeFileSync(shell, plain);
    Object.assign(written, manifest(dir));
  });
  let server;
  try {
    const timings = {};
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, timings }), { timeout: 60_000, within: building(timings) });
    server = await part("serve it", () => serve(made.out), { timeout: 10_000 });
    expect(readFileSync(join(made.out, "index.html"), "utf8")).not.toContain("Prerendered heading");
    await part("load the page", () => page.goto(`${server.origin}/`), { timeout: 20_000 });
    await expect(page.getByText("Prerendered heading", { exact: true })).toBeVisible();
  } finally {
    // The bundle goes even if the stop does not end in time.
    try {
      await part("stop serving it", () => server?.stop(), { timeout: 15_000 });
    } finally {
      made.remove();
    }
  }
});

test("a picture's load and a text's markup take no number: every prerendered node is kept", async ({ page }) => {
  const made = bundle("prerender-loads");
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    const warnings = [];
    page.on("console", (message) => {
      if (message.type() === "warning") warnings.push(message.text());
    });
    let release;
    const held = new Promise((done) => (release = done));
    await page.route("**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${server.origin}/`, { waitUntil: "commit" });
    await page.waitForSelector("#app [data-hk]");
    const before = await page.evaluate(() => (window.__prerendered = [...document.querySelectorAll("#app [data-hk]")]).length);
    // Numbered without a gap: nothing the prerender made for itself
    // took a number the page it wrote does not hold.
    const numbers = await page.evaluate(() => window.__prerendered.map((element) => Number(element.getAttribute("data-hk").split(":")[0])).sort((a, b) => a - b));
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
    release();
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.unroute("**/*.js");
    await expect(page.getByText("After the pictures and the markup", { exact: true })).toBeVisible();
    expect(warnings.filter((text) => /hydration mismatch/.test(text))).toEqual([]);
    expect(await page.evaluate(() => window.__prerendered.filter((element) => document.contains(element)).length)).toBe(before);
  } finally {
    await part("stop serving it", () => server?.stop());
    made.remove();
  }
});

test("a page with faces that paint prerenders as the elements they paint into", async ({ page }) => {
  // A View3D and a ShaderEffect draw into an offscreen surface
  // first; where there is no GPU that must not take the build
  // with it — the elements stand in the HTML, and the words do.
  const made = bundle("prerender-gpu");
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    const html = readFileSync(join(made.out, "index.html"), "utf8");
    expect(html).toContain("GPU faces prerendered");
    expect(html).toContain("Words beside what paints.");
    expect(html).toContain("<canvas");
    await page.goto(`${server.origin}/`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await expect(page.getByText("GPU faces prerendered", { exact: true })).toBeVisible();
  } finally {
    await part("stop serving it", () => server?.stop());
    made.remove();
  }
});

// A page is made as its reader first sees it, shown and theirs: a
// `Loader.active: Qt.application.active` prerenders its content. Two
// `hasFocus` in the document's class body would let the later win.
test("the prerender's document has the focus, and says so once", async () => {
  const { ServerDocument } = await import("../server/dom.js");
  expect(new ServerDocument().hasFocus()).toBe(true);
  const said = readFileSync(join(import.meta.dirname, "../server/dom.js"), "utf8").match(/^  hasFocus\(\)/gm) ?? [];
  expect(said).toHaveLength(1);
});

// In a process of its own: the prerender's globals are the process's.
test("the prerender sets a run in the size it is drawn at, and keeps the spaces white space keeps", () => {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    const c = (font, text, width) => [["c", font, "auto", "normal", text].join("\\u0000"), [width, 0, 0, 0, 0, 0, 0]];
    installPrerenderGlobals({ measured: [c("16px Inter", "Ab", 10), c("32px Inter", "Ab", 20), c("10px Inter", "A", 10), c("10px Inter", "B", 10), c("10px Inter", " ", 10), c("10px Inter", "Wide", 80)] });
    // Rich text: its root says the font, a <font size> a part of it.
    const root = document.createElement("div");
    root.style.setProperty("font", "16px Inter");
    root.style.setProperty("--qq-size", "16px");
    const big = document.createElement("span");
    big.style.setProperty("font-size", "calc(var(--qq-size) * 2)");
    big.textContent = "Ab";
    const plain = document.createElement("span");
    plain.textContent = "Ab";
    root.append(big, plain);
    document.body.append(root);
    const lines = (whiteSpace, words = "A    B") => {
      const text = document.createElement("div");
      for (const [name, value] of [["font", "10px Inter"], ["width", "40px"], ["line-height", "10px"], ["white-space", whiteSpace]]) text.style.setProperty(name, value);
      text.textContent = words;
      return text.getBoundingClientRect().height / 10;
    };
    console.log(JSON.stringify({ big: big.getBoundingClientRect().width, plain: plain.getBoundingClientRect().width, normal: lines("normal"), preWrap: lines("pre-wrap"), breakSpaces: lines("break-spaces"), filled: lines("normal", "Wide B") }));
  `;
  const said = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
  // Measured at 32px, as drawn, and the run that inherits its size as before.
  expect(said.big).toBe(20);
  expect(said.plain).toBe(10);
  // "A    B" in 40px of 10px letters: one line with its spaces collapsed;
  // kept, A and its spaces fill the first (hanging past it in pre-wrap,
  // wrapping in break-spaces) and B starts the second.
  expect(said).toMatchObject({ normal: 1, preWrap: 2, breakSpaces: 2 });
  // A word two lines wide fills both, and the next word starts a third.
  expect(said.filled).toBe(3);
});

// Rich text's runs are set in their own fonts, as the page sets them: a
// bold word in the bold face, inline code in the face, size and padding
// the site's sheet gives it (`inlineCode`). Measured in the text's own
// face, a paragraph the browser wraps onto one more line would be a line
// short in the render, and everything below it would move as the page
// went live (e2e/steady.spec.js, /start/ at 390).
test("the prerender sets rich text's bold and inline code in their own fonts", () => {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    const c = (font, text, width) => [["c", font, "auto", "normal", text].join("\\u0000"), [width, 0, 0, 0, 0, 0, 0]];
    installPrerenderGlobals({
      inlineCode: { family: "Mono", scale: 0.5, padding: 1 },
      measured: [c("10px Inter", "Ab", 10), c("10px Inter", "cd", 20), c("10px Inter", "ef", 10), c("10px Inter", "gh", 20), c("10px Inter", " ", 5), c("bold 10px Inter", "Ab", 30), c("bold 10px Inter", " ", 5), c("5px Mono", "ef", 10), c("5px Mono", " ", 3), c("10px Inter", " cd", 25), c("10px Inter", "cd ", 25)],
    });
    const rich = (html, width) => {
      const text = document.createElement("div");
      for (const [name, value] of [["font", "10px Inter"], ["line-height", "10px"], ...(width ? [["width", width + "px"]] : [])]) text.style.setProperty(name, value);
      text.innerHTML = html;
      document.body.append(text);
      return text.getBoundingClientRect();
    };
    console.log(JSON.stringify({
      code: rich("<b>Ab</b> cd <code>ef</code> gh", 90).height / 10,
      joined: rich("<b>Ab</b>cd", 50).height / 10,
      wide: rich("<b>Ab</b> cd").width,
      padded: rich("cd <code>ef</code>").width,
    }));
  `;
  const said = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
  // Ab (30, bold) cd (20) [5 ef 5] (20, code at half size, an em of its
  // own each side) gh (20), a space (5) between each: 105 in 90 wraps.
  // In the text's face alone (Ab 10, ef 10) it would be 75, one line.
  expect(said.code).toBe(2);
  // A word that runs from one run into the next is one word: 50 fits 50.
  expect(said.joined).toBe(1);
  // As wide as its runs, each in its own face, and the code's padding.
  expect(said.wide).toBe(55);
  expect(said.padded).toBe(45);
});

// A site's sheet that sets inline code otherwise sets `<code>` (site-ljos's
// `.qq-markup code`); `<kbd>`, `<samp>` and `<tt>` stay as the runtime's
// sheet sets them, `monospace` at the text's size with no padding, and
// the render sets them so too, or a paragraph with a key in it would break
// its lines where the page does not.
test("the prerender sets a site's inline code rule on code alone", () => {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    const c = (font, text, width) => [["c", font, "auto", "normal", text].join("\\u0000"), [width, 0, 0, 0, 0, 0, 0]];
    installPrerenderGlobals({
      inlineCode: { family: "Mono", scale: 0.5, padding: 1 },
      measured: [c("10px Inter", "cd ", 25), c("10px monospace", "ef", 30), c("5px Mono", "ef", 10)],
    });
    const rich = (html) => {
      const text = document.createElement("div");
      for (const [name, value] of [["font", "10px Inter"], ["line-height", "10px"]]) text.style.setProperty(name, value);
      text.innerHTML = html;
      document.body.append(text);
      return text.getBoundingClientRect().width;
    };
    console.log(JSON.stringify({
      kbd: rich("cd <kbd>ef</kbd>"),
      samp: rich("cd <samp>ef</samp>"),
      tt: rich("cd <tt>ef</tt>"),
      code: rich("cd <code>ef</code>"),
    }));
  `;
  const said = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
  // cd (25) and ef in monospace at the text's 10px (30), unpadded.
  expect(said.kbd).toBe(55);
  expect(said.samp).toBe(55);
  expect(said.tt).toBe(55);
  // cd (25) and ef in the site's face at half the size (10), with its
  // own em (5) at each end.
  expect(said.code).toBe(45);
});

// Inline code's padding is in the code's own ems, and its size is a part
// of the text's that what is inside it inherits: a run inside it that
// says its own size in pixels is drawn at that size, and one in ems at
// that part of the code's.
test("the prerender pads inline code by its own size, and keeps the sizes said inside it", () => {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    const c = (font, text, width) => [["c", font, "auto", "normal", text].join("\\u0000"), [width, 0, 0, 0, 0, 0, 0]];
    installPrerenderGlobals({
      inlineCode: { family: "Mono", scale: 0.5, padding: 1 },
      measured: [c("20px Mono", "XX", 40), c("10px Mono", "XX", 20), c("5px Mono", "XX", 10)],
    });
    const rich = (html) => {
      const text = document.createElement("div");
      for (const [name, value] of [["font", "10px Inter"], ["line-height", "10px"]]) text.style.setProperty(name, value);
      text.innerHTML = html;
      document.body.append(text);
      return text.getBoundingClientRect().width;
    };
    console.log(JSON.stringify({
      plain: rich("<code>XX</code>"),
      pixels: rich('<code><span style="font-size:20px">XX</span></code>'),
      ems: rich('<code><span style="font-size:2em">XX</span></code>'),
    }));
  `;
  const said = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
  // The code is 5px (half the text's 10): XX at 5px (10), 5 at each end.
  expect(said.plain).toBe(20);
  // XX at the 20px it says (40), still padded by the code's 5px ems.
  expect(said.pixels).toBe(50);
  // XX at two of the code's ems, 10px (20), padded by the code's 5.
  expect(said.ems).toBe(30);
});

// An XmlListModel prerenders its rows: the prerender's DOMParser reads
// XML as a browser's does, a document whose element is the one written,
// names kept as written, and walked as XmlListModel walks it; a drawing
// is written back as it was read. HTML is read as before, into the body.
// This once threw at the code blocks' prerender (`document.getElementsByTagName is not a function`).
test("the prerender reads XML as the document written, and HTML into its body", () => {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    installPrerenderGlobals({});
    const xml = new DOMParser().parseFromString('<?xml version="1.0"?>\\n<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item id="a1"><title>First</title></item><br/><item id="a2"><pubDate>Mon</pubDate><media:title>Second</media:title></item></channel></rss>', "text/xml");
    const root = xml.documentElement;
    const channel = root.firstElementChild;
    const first = channel.firstElementChild;
    const br = first.nextElementSibling;
    const second = br.nextElementSibling;
    const html = new DOMParser().parseFromString("<p>One<br>Two</p>", "text/html");
    const drawing = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 4"><linearGradient id="g"/><use xlink:href="#g"/><text><![CDATA[a < b]]></text></svg>', "image/svg+xml");
    console.log(JSON.stringify({
      drawing: [drawing.documentElement.localName, drawing.documentElement.getAttribute("viewBox"), new XMLSerializer().serializeToString(drawing)],
      complaints: xml.getElementsByTagName("parsererror").length,
      root: root.localName,
      rootParent: root.parentElement,
      items: xml.getElementsByTagName("item").map((item) => item.getAttribute("id")),
      all: root.getElementsByTagName("*").length,
      title: first.firstElementChild.textContent,
      brChildren: br.childNodes.length,
      second: second.getAttribute("id"),
      last: second.nextElementSibling,
      previous: second.previousElementSibling.localName,
      names: second.children.map((child) => [child.localName, child.tagName]),
      up: second.parentElement.parentElement.localName,
      html: [html.documentElement.localName, html.body.firstElementChild.localName, html.body.getElementsByTagName("BR").length, html.body.textContent],
    }));
  `;
  const said = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
  expect(said).toEqual({
    complaints: 0,
    root: "rss",
    rootParent: null,
    items: ["a1", "a2"],
    all: 7,
    title: "First",
    brChildren: 0,
    second: "a2",
    last: null,
    previous: "br",
    names: [
      ["pubDate", "pubDate"],
      ["title", "media:title"],
    ],
    up: "rss",
    html: ["html", "p", 1, "OneTwo"],
    drawing: ["svg", "0 0 4 4", '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 4"><linearGradient id="g"></linearGradient><use xlink:href="#g"></use><text>a &lt; b</text></svg>'],
  });
});

// The lines run in a process of their own, over the prerender's globals,
// and what they log is read back.
function inPrerender(lines) {
  const probe = `
    const { installPrerenderGlobals } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, "../server/dom.js")).href)});
    installPrerenderGlobals({});
    ${lines}
  `;
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8" }));
}

// A drawing's element is named as it was made, `linearGradient` as
// written: found by that name and not by another case, and written out
// by it, as a browser has it. An HTML element is found in any case.
test("the prerender keeps a drawing's element's name as made, and finds an HTML one in any case", () => {
  const said = inPrerender(`
    const SVG = "http://www.w3.org/2000/svg";
    const box = document.body.appendChild(document.createElement("div"));
    const svg = box.appendChild(document.createElementNS(SVG, "svg"));
    const gradient = svg.appendChild(document.createElementNS(SVG, "linearGradient"));
    console.log(JSON.stringify({
      names: [gradient.localName, gradient.tagName],
      byName: box.getElementsByTagName("linearGradient").length,
      otherCase: box.getElementsByTagName("lineargradient").length,
      selected: [box.querySelectorAll("linearGradient").length, box.querySelectorAll("lineargradient").length],
      html: [box.localName, box.tagName, document.getElementsByTagName("DIV").length, document.querySelectorAll("DIV").length],
      written: box.outerHTML,
    }));
  `);
  expect(said).toEqual({
    names: ["linearGradient", "linearGradient"],
    byName: 1,
    otherCase: 0,
    selected: [1, 0],
    html: ["div", "DIV", 1, 1],
    written: "<div><svg><linearGradient></linearGradient></svg></div>",
  });
});

// What a textarea writes in place of its content is an HTML textarea's
// spelling (`serialize`); an XML document's <textarea> is any element.
test("the prerender writes an XML document's textarea as it was read, and an HTML one by its value", () => {
  const said = inPrerender(`
    const form = new DOMParser().parseFromString('<form><textarea value="said">written</textarea></form>', "application/xml");
    const field = document.createElement("textarea");
    field.setAttribute("value", "typed");
    console.log(JSON.stringify({ xml: new XMLSerializer().serializeToString(form), html: field.outerHTML }));
  `);
  expect(said).toEqual({ xml: '<form><textarea value="said">written</textarea></form>', html: "<textarea>\ntyped</textarea>" });
});

// A copy of an element is named as the element is: a prefix, and the
// case of a name that is not HTML's, are kept.
test("the prerender copies an XML element with its prefix and its name's case", () => {
  const said = inPrerender(`
    const feed = new DOMParser().parseFromString('<feed xmlns:m="urn:example:m"><m:title lang="is">Fréttir</m:title><entry/></feed>', "text/xml");
    const copy = feed.documentElement.cloneNode(true);
    const title = copy.firstElementChild;
    const gradient = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient").cloneNode();
    console.log(JSON.stringify({
      title: [title.localName, title.tagName, title.namespaceURI],
      shallow: feed.documentElement.firstElementChild.cloneNode().tagName,
      gradient: [gradient.localName, gradient.tagName],
      written: new XMLSerializer().serializeToString(copy),
    }));
  `);
  expect(said).toEqual({
    title: ["title", "m:title", "urn:example:m"],
    shallow: "m:title",
    gradient: ["linearGradient", "linearGradient"],
    written: '<feed xmlns:m="urn:example:m"><m:title lang="is">Fréttir</m:title><entry></entry></feed>',
  });
});

// XML that is not well formed is no tree at all: a browser's DOMParser
// gives a document whose element is a <parsererror> saying what is wrong
// and where, which XmlListModel reports instead of rows (and VectorImage
// and Image refuse). HTML is read as before, whatever it is.
test("the prerender's DOMParser reads XML that is not well formed as a parsererror, and HTML however it is", () => {
  const broken = {
    unclosed: "<rss><channel><item/></rss>",
    crossed: "<a><b></a></b>",
    twoElements: "<a/><b/>",
    empty: "",
    textAfter: "<a/>more",
    lessThan: "<a>1 < 2</a>",
    undeclared: "<a><m:b/></a>",
    undeclaredAttribute: '<a m:x="1"/>',
    unquoted: "<a x=1/>",
    noValue: "<a hidden/>",
    twice: '<a x="1" x="2"/>',
    undefinedEntity: "<a>&nbsp;</a>",
    unendedComment: "<a><!-- no end</a>",
    lateDeclaration: '<a><?xml version="1.0"?></a>',
    unendedTag: '<a x="1"',
  };
  const said = inPrerender(`
    const read = (markup, type) => {
      const document = new DOMParser().parseFromString(markup, type);
      const complaint = document.getElementsByTagName("parsererror")[0] ?? null;
      return { root: document.documentElement.localName, selected: document.querySelector("parsererror") === complaint, said: complaint?.textContent ?? null };
    };
    const broken = ${JSON.stringify(broken)};
    console.log(JSON.stringify({
      broken: Object.fromEntries(Object.entries(broken).map(([name, markup]) => [name, read(markup, "text/xml")])),
      where: read("<rss>\\n  <channel>\\n</rss>", "text/xml").said,
      drawing: read("<svg><g></svg>", "image/svg+xml").root,
      whole: (() => {
        const document = new DOMParser().parseFromString('<?xml version="1.0" encoding="UTF-8"?>\\n<!DOCTYPE rss [<!ENTITY x "y">]>\\n<!-- a note --><rss a=\\'1 &amp; 2\\' b="&#65;&#x42;"><x>&lt;&#169;&x;</x></rss>\\n', "text/xml");
        const root = document.documentElement;
        return [root.localName, root.getAttribute("a"), root.getAttribute("b"), root.textContent, document.getElementsByTagName("parsererror").length];
      })(),
      html: (() => {
        const document = new DOMParser().parseFromString("<p><b>bold</p><i>more", "text/html");
        return [document.getElementsByTagName("parsererror").length, document.body.textContent];
      })(),
    }));
  `);
  for (const [name, read] of Object.entries(said.broken)) {
    expect(read, name).toMatchObject({ root: "parsererror", selected: true });
    expect(read.said, name).toMatch(/^error on line \d+ at column \d+: \S/);
  }
  expect(said.where).toMatch(/^error on line 3 at column 1: /);
  expect(said.drawing).toBe("parsererror");
  expect(said.whole).toEqual(["rss", "1 & 2", "AB", "<©y", 0]);
  expect(said.html).toEqual([0, "boldmore"]);
});
