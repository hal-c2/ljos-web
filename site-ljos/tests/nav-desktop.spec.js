// nav.js's back and forward on the desktop (`mise run site:native`),
// where host.native.js keeps the list of pages: run in node, with a
// shell and the files it reads made up here, as no browser loads it.
import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
// QML JavaScript libraries; their pragma and imports are no JavaScript.
// nav.js's `Host` is host.native.js, as in the desktop's copy of the
// bundle (mise-tasks/site/native).
const library = (name) => readFileSync(join(here, "../bundle", name), "utf8").replace(/^\.(pragma|import) .*$/gm, "");
const source = library("nav.js");
const hostSource = library("host.native.js");

// The site at /site/: each page's reading is a file there, and a page
// named in `missing` has none. Each read answers when `answer` is called,
// so a test says in which order reads come back.
function desktop({ missing = [] } = {}) {
  const waiting = [];
  const warned = [];
  const shown = [];
  // Qt.callLater's turns, run when the test says (`later`).
  const laters = [];
  let scrolled = 0;
  // Ljós's API reads a file with `fetch` (DIALECT §4.19); it has no
  // XMLHttpRequest, so none is given here.
  const fetch = (file) =>
    new Promise((resolve) => {
      waiting.push(() => {
        const route = String(file).replace("file:///site", "").replace(/page\.json$/, "");
        resolve(
          missing.includes(route)
            ? { ok: false, status: 404, statusText: "Not Found", json: () => Promise.reject(new SyntaxError("no body")) }
            : { ok: true, status: 200, statusText: "OK", json: () => Promise.resolve({ route }) },
        );
      });
    });
  const shell = {
    title: (route) => (["/", "/a/", "/b/", "/c/"].includes(route) ? route : null),
    reading: () => "page.json",
    show: (route, fragment, offset) => shown.push({ route, fragment, offset }),
    offset: () => scrolled,
  };
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Error,
    fetch,
    console: { warn: (said) => warned.push(said), log() {} },
    Qt: {
      application: { arguments: ["ljos", "--site=/site"] },
      openUrlExternally() {},
      resolvedUrl: (name) => `file:///bundle/${name}`,
      callLater: (fn, ...args) => laters.push(() => fn(...args)),
    },
  });
  const host = vm.createContext({ ...context });
  vm.runInContext(hostSource, host);
  context.Host = { desktop: host.desktop };
  vm.runInContext(source, context);
  let site;
  const settle = () => new Promise((done) => setTimeout(done, 0));
  const later = () => {
    while (laters.length) laters.shift()();
  };
  context.follow("/", shell);
  later();
  site = {
    nav: context,
    step: (by) => host.desktop.step(by),
    list: () => {
      const list = host.desktop.list();
      return { routes: list.stack.map((entry) => entry.route), at: list.at, aim: list.aim };
    },
    shown,
    warned,
    scroll: (to) => (scrolled = to),
    laters,
    later,
    // Answers the reads asked for so far, oldest first, then lets the
    // promises run, and the turns they asked for.
    async answer(count = waiting.length) {
      await site.read(count);
      later();
    },
    // Answers the reads and lets the promises run, but not the turns
    // they asked for.
    async read(count = waiting.length) {
      for (const read of waiting.splice(0, count)) read();
      await settle();
    },
  };
  return site;
}

// A promise job may run for one slice of JavaScript, with the native
// work it asks for counted in it: Ljós cuts a job off there, where a
// turn of its own gives native work back. Building a page is mostly
// native work, so on a slow machine a page built in the job that read
// it was cut off half made, and Back never got there (web #209's
// site-native run).
test("on the desktop a page is built in a turn of its own, not in the promise job that read it", async () => {
  const site = desktop();
  site.nav.go("/a/");
  await site.read();
  expect(site.shown).toEqual([]);
  expect(site.laters.length).toBe(1);
  site.later();
  expect(site.shown.map((page) => page.route)).toEqual(["/a/"]);
  expect(site.list()).toEqual({ routes: ["/", "/a/"], at: 1, aim: 1 });
});

test("on the desktop a page that cannot be read leaves the list as it was, and is warned about", async () => {
  const site = desktop({ missing: ["/b/"] });
  site.nav.go("/a/");
  await site.answer();
  expect(site.list()).toEqual({ routes: ["/", "/a/"], at: 1, aim: 1 });
  site.nav.go("/b/");
  await site.answer();
  expect(site.list()).toEqual({ routes: ["/", "/a/"], at: 1, aim: 1 });
  expect(site.warned.join("\n")).toContain("file:///site/b/page.json");
  expect(site.shown.map((page) => page.route)).toEqual(["/a/"]);
  // Back still goes where it went before.
  expect(site.step(-1)).toBe(true);
  await site.answer();
  expect(site.list()).toEqual({ routes: ["/", "/a/"], at: 0, aim: 0 });
  expect(site.shown.at(-1).route).toBe("/");
});

test("on the desktop a link to the page and fragment shown makes no new entry; another fragment does", async () => {
  const site = desktop();
  site.nav.go("/a/");
  await site.answer();
  site.nav.go("/a/");
  await site.answer();
  expect(site.list().routes).toEqual(["/", "/a/"]);
  site.nav.go("/a/#more");
  await site.answer();
  expect(site.list().routes).toEqual(["/", "/a/", "/a/"]);
  expect(site.shown.at(-1)).toEqual({ route: "/a/", fragment: "#more", offset: null });
});

test("on the desktop two quick Back presses go back two pages", async () => {
  const site = desktop();
  for (const route of ["/a/", "/b/"]) {
    site.nav.go(route);
    await site.answer();
  }
  expect(site.step(-1)).toBe(true);
  expect(site.step(-1)).toBe(true);
  // The first press is overtaken by the second; there is none further back.
  expect(site.step(-1)).toBe(false);
  await site.answer();
  expect(site.list()).toEqual({ routes: ["/", "/a/", "/b/"], at: 0, aim: 0 });
  expect(site.shown.at(-1).route).toBe("/");
});

test("on the desktop the page left keeps where it was, even when Back and Forward come before a read", async () => {
  const site = desktop();
  site.nav.go("/a/");
  await site.answer();
  site.scroll(120);
  site.step(-1);
  site.step(1);
  await site.answer();
  expect(site.list().at).toBe(1);
  expect(site.shown.at(-1)).toEqual({ route: "/a/", fragment: "", offset: 120 });
});

test("on the desktop a file named from the site's root, and the search, are in the site's directory", async () => {
  const site = desktop();
  expect(site.nav.fromPage("/a/", "/pictures/built-hof")).toBe("file:///site/pictures/built-hof");
  let got = null;
  site.nav.searchIndex("/").then((value) => (got = value));
  await site.answer();
  expect(got).toEqual({ route: "/search.json" });
});

// Ljós's checker refuses `XMLHttpRequest` in any script a file of its API
// reaches (`` use `fetch` ``), and the desktop runs the bundle's scripts
// under it: one left there stopped `site:native` at its first read.
test("no script the desktop's bundle runs reads a file with XMLHttpRequest", () => {
  const bundle = join(here, "../bundle");
  const scripts = readdirSync(bundle, { recursive: true })
    .map(String)
    .filter((file) => /\.(js|mjs|ts)$/.test(file) && !/(^|\/)(node_modules|target)\//.test(file));
  expect(scripts.length).toBeGreaterThan(0);
  const using = scripts.filter((file) => readFileSync(join(bundle, file), "utf8").includes("XMLHttpRequest"));
  expect(using).toEqual([]);
});
