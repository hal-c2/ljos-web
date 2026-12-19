// The site in the reader's language: the catalogues in bundle/i18n (one
// per language, read by the runtime's own parser), the picker in the
// header, and what a page does in a language: it changes where the
// reader is, without a reload, is laid out from the right in Arabic, and
// stays as the reader moves through the site.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { axe } from "./axe.js";
import { expect, test } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const i18n = join(here, "../bundle/i18n");
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const at = (route) => `${base}${route.replace(/^\//, "")}`;
const HYDRATED = '#app[data-ljos-hydrated="true"]';
const KEY = "ljos.dev:language";
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const HEADLINE = "Software you can reshape while it runs.";

// The runtime's catalogues, as the page reads them. Its module reads
// the browser's scheme as it loads, which Node has none of.
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
const { readPo } = await import("ljos-web/Ljos/Core");
const { checkCatalog } = await import("ljos-web/catalog-check");

const catalogues = readdirSync(i18n)
  .filter((name) => name.endsWith(".po"))
  .sort()
  .map((name) => ({ name, tag: name.slice(0, -3), text: readFileSync(join(i18n, name), "utf8") }));
// The template's messages, as `context\u0004message` like a catalogue's
// keys. A catalogue's reader leaves out what is not translated, which is
// everything in a template, so it is read here as PO writes it.
const template = (() => {
  const text = (lines) => lines.map((line) => JSON.parse(line.replace(/^(msgctxt|msgid)\s+/u, ""))).join("");
  const keys = [];
  for (const block of readFileSync(join(i18n, "messages.pot"), "utf8").split(/\n\s*\n/u)) {
    const lines = block.split("\n").filter((line) => !line.startsWith("#"));
    const field = (name) => {
      const at = lines.findIndex((line) => line.startsWith(`${name} `));
      if (at < 0) return undefined;
      const end = lines.findIndex((line, n) => n > at && !line.startsWith('"'));
      return text(lines.slice(at, end < 0 ? undefined : end));
    };
    const id = field("msgid");
    if (id) keys.push(`${field("msgctxt") ?? ""}\u0004${id}`);
  }
  return keys;
})();
const translated = (tag, message) => readPo(catalogues.find((one) => one.tag === tag).text, `${tag}.po`).messages.get(`\u0004${message}`)?.translation;

// What is never translated: the names of things (TRANSLATE.md's list).
const NAMES = ["Ljós", "QML", "TypeScript", "JavaScript", "MCP", "Qt Quick", "WebAssembly", "WebGPU", "WebGL", "glTF", "egui", "Rust", "GitHub", "Lottie", "Svala GT", "Kestrel"];
const tags = (text) => [...text.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gu)].map(([, name]) => name).sort();

test.describe("the catalogues", () => {
  test("the template has the site's messages", () => {
    expect(template.length).toBeGreaterThan(500);
    expect(template).toContain(`\u0004${HEADLINE}`);
  });

  test("the site's languages are the catalogues there are", () => {
    const preferences = readFileSync(join(here, "../bundle/Site/Preferences.ljos"), "utf8");
    const listed = [...preferences.matchAll(/\{ tag: "([^"]+)", name:/gu)].map(([, tag]) => tag);
    expect(listed.filter((tag) => tag !== "en").sort()).toEqual(catalogues.map(({ tag }) => tag));
  });

  for (const { name, tag, text } of catalogues) {
    test(`${name} is read as the page reads it, and fits its messages`, () => {
      expect(readPo(text, name).language).toBe(tag);
      expect(checkCatalog(text, name)).toEqual([]);
    });

    test(`${name} translates every message, keeps the names of things and the markup`, () => {
      const catalogue = readPo(text, name).messages;
      const missing = [];
      const changed = [];
      for (const key of template) {
        const message = key.slice(key.indexOf("\u0004") + 1);
        const entry = catalogue.get(key);
        if (!entry?.translation) {
          missing.push(message);
          continue;
        }
        for (const thing of NAMES) {
          const count = (s) => s.split(thing).length - 1;
          if (count(entry.translation) < count(message)) changed.push(`${message}: ${thing}`);
        }
        if (tags(entry.translation).join(" ") !== tags(message).join(" ")) changed.push(`${message}: its markup`);
      }
      expect({ missing, changed }).toEqual({ missing: [], changed: [] });
    });
  }
});

// Every error the page says, to be none.
function listen(page) {
  const said = [];
  page.on("pageerror", (error) => said.push(`pageerror: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && said.push(`error: ${message.text()}`));
  return said;
}

async function open(page, route) {
  await page.goto(at(route));
  await page.waitForSelector(HYDRATED, { timeout: 40_000 });
}

const language = (page) => page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));
// The page's heading, in whatever language: where a line breaks in a
// text written with no spaces (Chinese, Japanese), the accessibility
// tree has one, so a break may stand between any two letters.
const headline = (page, text) =>
  page.getByRole("heading", {
    level: 1,
    name: new RegExp(`^${[...text].map((it) => it.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("\\s?")}$`, "u"),
  });

// The one a reader sees: a phone's page keeps the wide header's
// controls, hidden, beside its menu's.
const visible = (locator) => locator.filter({ visible: true }).first();

const ringed = (item) => item.evaluate((node) => /inset/u.test(node.style.boxShadow));

// Presses `key` until `item` has the keyboard.
async function press(page, key, item) {
  for (let n = 0; n < 40 && !(await ringed(item)); n++) {
    await page.keyboard.press(key);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  expect(await ringed(item), `${key} comes to it`).toBe(true);
}

// A click that waits out the test retries a choice something covers until
// the test's own timeout, which names nothing: a shorter one fails naming
// what covers it (a Workbench tip over the Appearance popover, 2026-12-19).
const CHOOSE = { timeout: 15_000 };

async function pick(page, name) {
  await visible(page.getByRole("button", { name: /^[A-Z]+ · [^:]+: (English|Español|简体中文|हिन्दी|العربية|Português \(Brasil\)|Français|Deutsch|日本語|Русский|Íslenska)$/u })).click(CHOOSE);
  await page.getByRole("radio", { name, exact: true }).click(CHOOSE);
}

test.describe("a page in the reader's language", () => {
  test("picking a language changes the page where the reader is, without a reload", async ({ page }) => {
    const said = listen(page);
    await page.setViewportSize(DESKTOP);
    await open(page, "/");
    await expect(headline(page, HEADLINE)).toBeVisible();
    await page.evaluate(() => (window.__stayed = true));
    await pick(page, "Deutsch");
    await expect(headline(page, translated("de", HEADLINE))).toBeVisible();
    expect(await language(page)).toEqual({ lang: "de", dir: "ltr" });
    expect(await page.evaluate(() => window.__stayed)).toBe(true);
    await pick(page, "English");
    await expect(headline(page, HEADLINE)).toBeVisible();
    expect(await language(page)).toEqual({ lang: "en", dir: "ltr" });
    expect(said).toEqual([]);
  });

  // The front page's shop is read in the reader's language too: its line,
  // its products and its buttons, not only the page around it.
  test("the front page's shop is in the reader's language", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await open(page, "/?lang=de");
    await expect(headline(page, translated("de", HEADLINE))).toBeVisible();
    for (const message of ["Add an item, then edit the code. Your basket stays.", "Add bread"]) {
      expect(translated("de", message), `${message} has a translation`).toBeTruthy();
    }
    await expect(page.getByText(translated("de", "Add an item, then edit the code. Your basket stays."), { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: translated("de", "Add bread"), exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText("Add an item, then edit the code. Your basket stays.", { exact: true }).filter({ visible: true })).toHaveCount(0);
  });

  // A product's name is longer in some languages ("Marmelade · £4.00")
  // than its card is wide: it is set smaller, its letters stay inside.
  for (const tag of ["de", "es", "fr"]) {
    test(`the shop's products fit their cards in ${tag}`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await open(page, `/?lang=${tag}`);
      await expect(headline(page, translated(tag, HEADLINE))).toBeVisible();
      const name = translated(tag, "Jam · £{0}").replace("{0}", "4.00");
      const label = page.getByText(name, { exact: true }).filter({ visible: true });
      await expect(label).toHaveCount(1);
      const over = await label.evaluate((text) => {
        const range = document.createRange();
        range.selectNodeContents(text);
        const glyphs = range.getBoundingClientRect();
        // The card: the first box around the name that starts left of it
        // (the name is set 10 px in); the boxes between are the name's own.
        let card = text.parentElement;
        while (card && card.getBoundingClientRect().left >= glyphs.left - 1) card = card.parentElement;
        return Math.round(glyphs.right - card.getBoundingClientRect().right);
      });
      expect(over, `${name} past its card's right edge, in px`).toBeLessThanOrEqual(0);
    });
  }

  test("the address names the language, and the browser's own is taken where it names none", async ({ browser }) => {
    const asked = await browser.newPage();
    await open(asked, "/?lang=ja");
    await expect(headline(asked, translated("ja", HEADLINE))).toBeVisible();
    expect(await language(asked)).toEqual({ lang: "ja", dir: "ltr" });
    await asked.close();
    const context = await browser.newContext({ locale: "pt-PT" });
    const browsed = await context.newPage();
    await open(browsed, "/");
    await expect(headline(browsed, translated("pt-BR", HEADLINE))).toBeVisible();
    expect(await language(browsed)).toEqual({ lang: "pt-BR", dir: "ltr" });
    await context.close();
  });

  // On a slow link the page is the reader's before the catalogue of the
  // browser's language is in: what they pick meanwhile is what it stays in.
  test("a language picked while the browser's is still coming is the one kept", async ({ browser }) => {
    const context = await browser.newContext({ locale: "de-DE", viewport: DESKTOP });
    const page = await context.newPage();
    let release;
    const held = new Promise((done) => (release = done));
    let asked = false;
    await page.route(/\/de(?:\.po)?-[\w-]+\.js$/u, async (route) => {
      asked = true;
      await held;
      await route.continue();
    });
    await open(page, "/");
    await expect.poll(() => asked).toBe(true);
    await pick(page, "English");
    // Kept at once: a start that never finishes waiting loses no pick.
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), KEY), "kept while the catalogue is held").toBe("en");
    release();
    await page.waitForLoadState("networkidle");
    await expect(headline(page, HEADLINE)).toBeVisible();
    expect(await language(page)).toEqual({ lang: "en", dir: "ltr" });
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe("en");
    await open(page, "/");
    await expect(headline(page, HEADLINE)).toBeVisible();
    await context.close();
  });

  test("Arabic is laid out from the right", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await open(page, "/");
    const brand = visible(page.getByRole("link", { name: /Ljós/u }));
    const before = await brand.boundingBox();
    expect(before.x + before.width / 2).toBeLessThan(DESKTOP.width / 2);
    await pick(page, "العربية");
    await expect(headline(page, translated("ar", HEADLINE))).toBeVisible();
    expect(await language(page)).toEqual({ lang: "ar", dir: "rtl" });
    await expect.poll(async () => {
      const box = await brand.boundingBox();
      return box.x + box.width / 2;
    }).toBeGreaterThan(DESKTOP.width / 2);
  });

  test("the language is kept as the reader moves through the site", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await open(page, "/");
    await pick(page, "Íslenska");
    await expect(headline(page, translated("is", HEADLINE))).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe("is");
    await open(page, "/demos/");
    await expect.poll(() => language(page)).toEqual({ lang: "is", dir: "ltr" });
    await open(page, "/");
    await expect(headline(page, translated("is", HEADLINE))).toBeVisible();
  });

  for (const [name, viewport] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    test(`the picker is a button and a list of radios, by keyboard too, on a ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, "/");
      if (viewport === PHONE) await visible(page.getByRole("button", { name: "Menu", exact: true })).click();
      // The keyboard is the runtime's, as an item's is in Qt: only keys
      // move it, and it shows as the ring an item draws.
      const button = visible(page.getByRole("button", { name: "Language: English" }));
      await press(page, "Tab", button);
      await page.keyboard.press("Enter");
      const english = page.getByRole("radio", { name: "English", exact: true });
      await expect(english).toHaveAttribute("aria-checked", "true");
      await expect.poll(() => ringed(english), "the language shown has the keyboard").toBe(true);
      await press(page, "ArrowDown", page.getByRole("radio", { name: "Deutsch", exact: true }));
      await page.keyboard.press("Enter");
      await expect(headline(page, translated("de", HEADLINE))).toBeVisible();
      const again = visible(page.getByRole("button", { name: translated("de", "Language: {0}").replace("{0}", "Deutsch") }));
      await expect.poll(() => ringed(again), "the button has the keyboard back").toBe(true);
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio", { name: "Deutsch", exact: true })).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect.poll(() => ringed(again), "Escape gives the button the keyboard back").toBe(true);
      // Opened by a pointer and left by keys, the button has the keyboard
      // back all the same.
      await again.click();
      await press(page, "Tab", page.getByRole("radio", { name: "Deutsch", exact: true }));
      await page.keyboard.press("Escape");
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect.poll(() => ringed(again), "the button has the keyboard back after a pointer's opening").toBe(true);
      // The page in the language picked gives a reader all WCAG A and AA
      // ask (tests/a11y.spec.js says why a scroller is left out).
      const results = await axe(page, { tags: ["wcag2a", "wcag2aa"], disable: ["scrollable-region-focusable"] });
      expect(results.violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.target.join(" ")}`))).toEqual([]);
    });
  }
});

// The shell kept is the one shown. One the head's watchdog gave up on (a
// busy machine took the page over after 2500 ms) leaves the page in
// Elegant (Main.ljos's late()): the reader then picks it, as
// tests/shells.spec.js's open() does.
async function inShell(page, shell, lang) {
  await page.waitForFunction(() => {
    const said = document.documentElement.dataset;
    return "ljosShellLate" in said || ("ljosShellShown" in said && said.ljosShellShowing);
  });
  if (shell !== "elegant" && (await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset))) {
    test.info().annotations.push({ type: "late", description: `${new URL(page.url()).pathname} in ${lang}: the head's watchdog showed Elegant; ${shell} was then picked` });
    const say = (message) => (lang === "en" ? message : translated(lang, message));
    const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const [now] = say("Current shell: {label}").split("{label}");
    await visible(page.getByRole("button", { name: new RegExp(`^(${escape(say("Switch shell"))}|${escape(now)}.+)$`, "u") })).click();
    const label = shell[0].toUpperCase() + shell.slice(1);
    await page.getByRole("radio", { name: say(label), exact: true }).click();
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.ljosShellShowing ?? "elegant"), { message: `${shell} is shown, not given up on by the head's watchdog`, timeout: 30_000 })
    .toBe(shell);
}

// What stands apart in English stands apart in Arabic: each part of the
// page (a landmark, a group, a list, a toolbar) is mirrored with what is
// beside it, never left where the mirrored one now is.
// The front page's agent replay plays itself on screen, from the dispatch
// app as one list ("Tickets") to the same app as a board of two lanes
// ("Needs a crew", "Crew assigned"), at the pace the machine gives it. Read
// mid-way, one language's page holds the list and the other's the board,
// or neither while the edit swaps the app's module: other parts, more or
// fewer, so compared one by one they are no longer the same parts (#260).
// Both are read once it has ended, as the app the replay leaves.
async function replayEnded(page, lang) {
  const say = (message) => (lang === "en" ? message : translated(lang, message));
  const what = say("the agent replay");
  const replay = page.getByRole("button", { name: what, exact: false });
  if ((await replay.count()) === 0) return;
  await expect(page.getByRole("button", { name: say("Run again: {0}").replace("{0}", what), exact: true }), "the agent replay ran to its end").toBeVisible({ timeout: 60_000 });
}
const PARTS = '[role="main"],[role="navigation"],[role="complementary"],[role="region"],[role="group"],[role="contentinfo"],[role="toolbar"],[role="list"],[role="tablist"]';
async function parts(browser, shell, route, lang) {
  const context = await browser.newContext({ viewport: DESKTOP });
  await context.addInitScript((tag) => localStorage.setItem("ljos.dev:shell", tag), shell);
  const page = await context.newPage();
  try {
    await open(page, `${route}?lang=${lang}`);
    await expect.poll(() => language(page)).toEqual({ lang, dir: lang === "ar" ? "rtl" : "ltr" });
    await inShell(page, shell, lang);
    // Down the whole page, so what is made where it shows is there.
    for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 600) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await replayEnded(page, lang);
    return await page.evaluate((selector) =>
      [...document.querySelectorAll(selector)]
        .filter((node) => node.checkVisibility?.() ?? true)
        .map((node) => {
          const box = node.getBoundingClientRect();
          return { at: node.getAttribute("aria-label") ?? node.getAttribute("role"), x: box.left + scrollX, y: box.top + scrollY, w: box.width, h: box.height };
        })
        .filter((box) => box.w > 1 && box.h > 1),
    PARTS);
  } finally {
    await context.close();
  }
}
const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
const holds = (a, b) => a.x <= b.x + 2 && a.y <= b.y + 2 && a.x + a.w >= b.x + b.w - 2 && a.y + a.h >= b.y + b.h - 2;
for (const [shell, route] of [["elegant", "/"], ["elegant", "/demos/"], ["cyberpunk", "/"], ["workbench", "/"], ["desktop", "/"]]) {
  test(`in ${shell} on ${route}, what stands apart in English stands apart in Arabic`, async ({ browser }) => {
    test.setTimeout(120_000);
    const english = await parts(browser, shell, route, "en");
    const arabic = await parts(browser, shell, route, "ar");
    expect(arabic.length, "the same parts").toBe(english.length);
    const covered = [];
    for (let i = 0; i < english.length; i++)
      for (let j = i + 1; j < english.length; j++) {
        const [a, b] = [english[i], english[j]];
        if (overlap(a, b) || holds(a, b) || holds(b, a)) continue;
        if (overlap(arabic[i], arabic[j])) covered.push(`${arabic[i].at} / ${arabic[j].at}`);
      }
    expect(covered).toEqual([]);
  });
}

// On a mirrored menu bar the arrows go the way they point: Left to the
// title on the left, which is the next one in Arabic.
test("the arrows go along Desktop's menu bar the way they point in Arabic", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  await context.addInitScript(() => localStorage.setItem("ljos.dev:shell", "desktop"));
  const page = await context.newPage();
  try {
    await open(page, "/start/first-app/?lang=ar");
    await expect.poll(() => language(page)).toEqual({ lang: "ar", dir: "rtl" });
    await inShell(page, "desktop", "ar");
    const bar = readPo(catalogues.find((one) => one.tag === "ar").text, "ar.po").messages;
    const [file, view, go, help] = ["File", "View", "Go", "Help"].map((title) => bar.get(`menu bar\u0004${title}`)?.translation);
    const titles = page.getByRole("menubar", { name: translated("ar", "Menu bar"), exact: true }).getByRole("menuitem");
    await expect(titles).toHaveText([file, view, go, help]);
    const lefts = await titles.evaluateAll((all) => all.map((title) => title.getBoundingClientRect().left));
    expect(lefts[1], "View is left of File").toBeLessThan(lefts[0]);
    const ringed = () => titles.evaluateAll((all) => all.filter((title) => !/^(transparent|rgba\(0, 0, 0, 0\))/.test(title.style.boxShadow)).map((title) => title.getAttribute("aria-label")));
    for (let tabs = 0; (await ringed()).length === 0; tabs++) {
      expect(tabs, "Tab comes to the menu bar").toBeLessThan(40);
      await page.keyboard.press("Tab");
    }
    expect(await ringed()).toEqual([file]);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(ringed, { message: "Left goes to the title on the left" }).toEqual([view]);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(ringed, { message: "Right goes round to the last" }).toEqual([help]);
  } finally {
    await context.close();
  }
});

// Workbench's open files are a strip of tabs over the page, read from
// the side the page starts on: in Arabic the first file opened is at the
// editor's right edge and each one after it to its left, each close at
// its tab's left end, as English has them from the left (#265). Five
// files are more than the strip has room for, so it scrolls: in Arabic
// it starts scrolled to its right end, where the first file is.
//
// `from` is the language the files are opened in: another one is then
// picked in place, after the strip has been scrolled with the wheel away
// from where it starts, as a reader who has looked along it would.
async function openFiles(browser, lang, { from = lang } = {}) {
  const sayIn = (tag) => (message) => (tag === "en" ? message : translated(tag, message));
  const say = sayIn(lang);
  const dir = (tag) => (tag === "ar" ? "rtl" : "ltr");
  const context = await browser.newContext({ viewport: DESKTOP });
  await context.addInitScript(() => localStorage.setItem("ljos.dev:shell", "workbench"));
  const page = await context.newPage();
  try {
    await open(page, `/start/first-app/?lang=${from}`);
    await expect.poll(() => language(page)).toEqual({ lang: from, dir: dir(from) });
    await inShell(page, "workbench", from);
    const explorer = visible(page.getByRole("complementary", { name: sayIn(from)("Explorer"), exact: true }));
    const opened = page.getByRole("tablist", { name: sayIn(from)("Open files"), exact: true });
    const names = ["first-app.md", "Landing.ljos", "DemosPage.ljos", "ShowcasePage.ljos", "ReviewPage.ljos"];
    for (const [n, name] of names.entries()) {
      if (n > 0) await explorer.getByRole("link", { name, exact: true }).click();
      await expect(opened.getByRole("tab")).toHaveCount(n + 1);
      await expect(opened.getByRole("tab").nth(n)).toHaveAttribute("aria-selected", "true");
    }
    if (from !== lang) {
      const first = opened.getByRole("tab").first();
      const before = await first.evaluate((node) => node.getBoundingClientRect().left);
      await opened.getByRole("tab").nth(2).hover();
      await page.mouse.wheel(400, 0);
      await expect.poll(() => first.evaluate((node) => node.getBoundingClientRect().left), { message: "the wheel scrolls the strip" }).toBeLessThan(before - 100);
      // Workbench keeps the language with its appearance settings.
      await visible(page.getByRole("button", { name: sayIn(from)("Appearance settings"), exact: true })).click();
      await pick(page, { ar: "العربية", en: "English" }[lang]);
      await expect.poll(() => language(page)).toEqual({ lang, dir: dir(lang) });
    }
    const strip = page.getByRole("tablist", { name: say("Open files"), exact: true });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const editor = await page.getByRole("region", { name: say("Editor"), exact: true }).boundingBox();
    const box = (locator) => locator.evaluateAll((all) => all.map((node) => { const { left, right } = node.getBoundingClientRect(); return { left, right }; }));
    const tabs = await box(strip.getByRole("tab"));
    const closes = await box(page.getByRole("button", { name: new RegExp(`^${say("Close {0}").replace("{0}", "")}(${names.join("|").replace(/\./gu, "\\.")})$`, "u") }));
    // Each from the editor's start, the side the page starts on.
    const fromStart = ({ left, right }) => (lang === "ar" ? { near: editor.x + editor.width - right, far: editor.x + editor.width - left } : { near: left - editor.x, far: right - editor.x });
    return { tabs: tabs.map(fromStart), closes: closes.map(fromStart), names: await strip.getByRole("tab").allTextContents() };
  } finally {
    await context.close();
  }
}
test("Workbench's open files start on the side the page starts on, in Arabic from the right", async ({ browser }) => {
  test.setTimeout(120_000);
  const english = await openFiles(browser, "en");
  const arabic = await openFiles(browser, "ar");
  expect(arabic.names).toEqual(english.names);
  expect(Math.abs(english.tabs[0].near), "in English the first file opened is at the editor's left edge").toBeLessThan(2);
  const round = ({ near, far }) => ({ near: Math.round(near), far: Math.round(far) });
  expect(arabic.tabs.map(round), "in Arabic each tab stands as far from the editor's right edge as it does from its left in English").toEqual(english.tabs.map(round));
  expect(arabic.closes.map(round), "and so does each tab's close").toEqual(english.closes.map(round));
});

// A strip scrolled along in English and then turned to Arabic in place
// starts again from its right end, where the first file now is: what the
// reader had scrolled past on the left is no distance from the right.
test("Workbench's open files start on the right when the page turns to Arabic in place", async ({ browser }) => {
  test.setTimeout(120_000);
  const english = await openFiles(browser, "en");
  const turned = await openFiles(browser, "ar", { from: "en" });
  expect(turned.names).toEqual(english.names);
  const round = ({ near, far }) => ({ near: Math.round(near), far: Math.round(far) });
  expect(Math.abs(turned.tabs[0].near), "the first file opened is at the editor's right edge").toBeLessThan(2);
  expect(turned.tabs.map(round), "each tab stands as far from the editor's right edge as it does from its left in English").toEqual(english.tabs.map(round));
});

// Workbench's Source has a tab for each file of the page shown, read
// from the side the page starts on. At a desktop's width its inspector is
// narrower than the charts page's four tabs, so the strip scrolls: it
// starts where the chosen file's tab is, at its right end in Arabic, as
// the files come and as the page turns in place. `from` is the language
// the page is opened in; another one is then picked in place.
async function chosenSourceTab(browser, lang, { from = lang } = {}) {
  const sayIn = (tag) => (message) => (tag === "en" ? message : translated(tag, message) ?? message);
  const dir = (tag) => (tag === "ar" ? "rtl" : "ltr");
  const context = await browser.newContext({ viewport: DESKTOP });
  await context.addInitScript(() => localStorage.setItem("ljos.dev:shell", "workbench"));
  const page = await context.newPage();
  try {
    await open(page, `/charts/?lang=${from}`);
    await expect.poll(() => language(page)).toEqual({ lang: from, dir: dir(from) });
    await inShell(page, "workbench", from);
    const files = page.getByRole("tablist", { name: "Files of this page", exact: true }).getByRole("tab");
    await expect(files).toHaveText(["ChartsPage.ljos", "place.ts", "charts.ts", "charts-live.js"], { timeout: 30_000 });
    if (from !== lang) {
      await visible(page.getByRole("button", { name: sayIn(from)("Appearance settings"), exact: true })).click();
      await pick(page, { ar: "العربية", en: "English" }[lang]);
      await expect.poll(() => language(page)).toEqual({ lang, dir: dir(lang) });
    }
    const chosen = files.and(page.locator('[aria-selected="true"]'));
    await expect(chosen).toHaveText("ChartsPage.ljos");
    const inspector = page.getByRole("complementary", { name: sayIn(lang)("Inspector"), exact: true });
    const span = (locator) => locator.evaluate((node) => { const { left, right } = node.getBoundingClientRect(); return { left: Math.round(left), right: Math.round(right) }; });
    // Where the chosen tab stands, as far as it is out of the inspector on
    // either side: 0 and 0 once it is whole inside it.
    const outside = async () => {
      const [tab, pane] = [await span(chosen), await span(inspector)];
      return { left: Math.max(0, pane.left - tab.left), right: Math.max(0, tab.right - pane.right) };
    };
    await expect.poll(outside, { message: `${from} → ${lang}: the chosen file's tab stands whole inside the inspector` }).toEqual({ left: 0, right: 0 });
    // The strip does scroll here: not every tab is inside.
    const last = await span(files.last());
    const pane = await span(inspector);
    expect(last.left < pane.left || last.right > pane.right, "the last file's tab is not whole inside the inspector").toBe(true);
  } finally {
    await context.close();
  }
}
test("Workbench's Source starts at the chosen file's tab, in Arabic from the right", async ({ browser }) => {
  test.setTimeout(120_000);
  await chosenSourceTab(browser, "en");
  await chosenSourceTab(browser, "ar");
});
test("Workbench's Source keeps the chosen file's tab in view as the page turns to Arabic in place", async ({ browser }) => {
  test.setTimeout(120_000);
  await chosenSourceTab(browser, "ar", { from: "en" });
});

// A catalogue is fetched only when its language is: the first load of a
// page in English holds none.
test("no catalogue is in an English page's first load", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await open(page, "/");
  await page.waitForLoadState("networkidle");
  const before = asked.length;
  expect(asked.filter((path) => /\/(ar|de|es|fr|hi|is|ja|pt-BR|ru|zh-Hans)(?:\.po)?-[\w-]+\.js$/u.test(path))).toEqual([]);
  await pick(page, "Русский");
  await expect(headline(page, translated("ru", HEADLINE))).toBeVisible();
  expect(asked.slice(before).filter((path) => /\/ru(?:\.po)?-[\w-]+\.js$/u.test(path))).toHaveLength(1);
});
