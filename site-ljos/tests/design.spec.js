// ljos.dev's design system, held to what it promises: every colour read
// against another meets WCAG AA in both schemes, the page's head says
// the very colours the app draws with, every page has what a reader and
// a crawler need before any script runs, the first paint does not move
// when the page comes to life, and what a reader picks is kept.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import * as pictures from "../scripts/pictures.mjs";
import { picturesOf, demos as proDemos } from "../scripts/pro.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const bundle = join(here, "../bundle");

// bundle/tokens.js is a QML library script: the default shell's two
// tables, and each shell's look, read as the build reads them.
const tokens = (() => {
  const source = readFileSync(join(bundle, "tokens.js"), "utf8").replace(/^\.pragma library$/m, "");
  return new Function(`${source}\nreturn { light, dark, looks };`)();
})();
const SHELLS = ["elegant", "cyberpunk", "workbench", "desktop"];

// WCAG 2.2's relative luminance and contrast ratio, of #rrggbb.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// What is read on what. Text is held to 4.5:1; a control's edge and
// the focus ring, which are not text, to 3:1.
const GROUNDS = ["canvas", "surface", "surfaceRaised", "surfaceHover", "surfacePressed", "surfaceSelected"];
function pairs(tone) {
  const all = [];
  for (const fg of ["text", "textMuted", "link", "danger", "accent2Text"]) for (const bg of GROUNDS) all.push([fg, bg, tone[fg], tone[bg], 4.5]);
  for (const bg of ["accent", "accentHover", "accentPressed"]) all.push(["textOnAccent", bg, tone.textOnAccent, tone[bg], 4.5]);
  for (const bg of ["canvas", "surface", "surfaceRaised"]) {
    all.push(["border", bg, tone.border, tone[bg], 3]);
    all.push(["focus", bg, tone.focus, tone[bg], 3]);
  }
  for (const [tag, colour] of Object.entries(tone.code)) {
    if (tag === "bg" || tag === "selection") continue;
    all.push([`code ${tag}`, "code bg", colour, tone.code.bg, 4.5]);
  }
  all.push(["code fg", "code selection", tone.code.fg, tone.code.selection, 4.5]);
  // A code editor's box rings it, against the code inside.
  all.push(["focus", "code bg", tone.focus, tone.code.bg, 3]);
  return all;
}

for (const [shell, scheme] of SHELLS.flatMap((shell) => [[shell, "light"], [shell, "dark"]])) {
  test(`every colour read on another meets WCAG AA in ${shell} ${scheme}`, () => {
    // Compared as it is, rounded only to be read: 4.499 is short of 4.5.
    expect(Object.keys(tokens.looks), "the shells with a look").toEqual(SHELLS);
    const short = pairs(tokens.looks[shell][scheme])
      .filter(([, , a, b, least]) => contrast(a, b) < least)
      .map(([fg, bg, a, b, least]) => ({ pair: `${fg} on ${bg}`, ratio: Math.round(contrast(a, b) * 1000) / 1000, least }));
    expect(short).toEqual([]);
  });
}

// Each scheme's window paper is the build's: an example's picture and
// the example running in that scheme are drawn on the same ground, read
// from tokens.js as Theme reads it, never a colour of the build's own.
test("an example's pictures are drawn on each scheme's window paper", () => {
  const stages = pictures.stagesOf(tokens);
  const grounds = (scheme) => [...stages[scheme].matchAll(/background:([^;}]+)/g)].map(([, colour]) => colour);
  expect(grounds("light")).toEqual([tokens.light.paper]);
  expect(grounds("dark")).toEqual([tokens.dark.paper]);
});

// A running example is a window on a stage, and reads as one: what the
// window shows stands out from the stage around it, whether that is the
// window's own paper or a ground the app paints (Basic's window colour,
// #ffffff in light and #000000 in dark, which a window nobody coloured has
// as in ljos-ui), the stage stands out from the
// page, and the window's hairline from the stage. None of these is text;
// they are told apart, not read, so the bar is lower than 3:1.
for (const scheme of ["light", "dark"]) {
  test(`an app's window stands out from its stage in ${scheme}`, () => {
    const tone = tokens[scheme];
    const basicWindow = scheme === "light" ? "#ffffff" : "#000000";
    const ratio = (a, b) => Math.round(contrast(a, b) * 1000) / 1000;
    const short = [
      ["paper on stage", tone.paper, tone.stage, 1.2],
      ["Basic's window on stage", basicWindow, tone.stage, 1.2],
      ["stage on canvas", tone.stage, tone.canvas, 1.15],
      ["stageEdge on stage", tone.stageEdge, tone.stage, 1.5],
    ]
      .filter(([, a, b, least]) => contrast(a, b) < least)
      .map(([pair, a, b, least]) => ({ pair, ratio: ratio(a, b), least }));
    expect(short).toEqual([]);
    // What an app draws in its own text where it says no colour reads
    // on the window it runs in.
    const text = scheme === "light" ? "#000000" : "#d4d6d8";
    expect(ratio(text, tone.paper), "an app's own text on its window").toBeGreaterThanOrEqual(4.5);
  });
}

// Every tag the code blocks' highlighter names (`.tok-<tag>`) has a
// colour in both schemes, and so do the parts of a code block around it.
const CODE_TAGS = ["keyword", "string", "number", "bool", "null", "regexp", "comment", "typeName", "propertyName", "variableName", "function", "operator", "punctuation", "meta", "invalid", "topic"];
const CODE_PARTS = ["bg", "fg", "selection", "gutter", "diagnostic-error", "diagnostic-warning"];

test("the code theme colours every tag and every part of a code block, in every shell and both schemes", () => {
  for (const shell of SHELLS)
    for (const scheme of ["light", "dark"]) {
      expect(Object.keys(tokens.looks[shell][scheme].code).sort(), `${shell} ${scheme}`).toEqual([...CODE_TAGS, ...CODE_PARTS].sort());
    }
  // The default shell's tables are the ones every page is written in.
  expect(tokens.looks.elegant.light).toBe(tokens.light);
  expect(tokens.looks.elegant.dark).toBe(tokens.dark);
});

// Each shell's look is whole: a family for each part of its words, a
// size for each step, and its shape, so content never has to know which
// shell frames it ($S/site7/shells-tokens.md).
const STEPS = ["hero", "compactHero", "display", "compactDisplay", "headline", "title", "subtitle", "body", "caption", "ui", "code"];
test("every shell's look names its fonts, its type steps and its shape", () => {
  for (const shell of SHELLS) {
    const { type, shape, fonts } = tokens.looks[shell];
    for (const family of ["display", "sans", "mono"]) expect(typeof fonts[family], `${shell} ${family}`).toBe("string");
    for (const step of STEPS) {
      const [size, line] = type[step];
      expect(line, `${shell} ${step}`).toBeGreaterThanOrEqual(size);
    }
    for (const part of ["radiusSmall", "radius", "radiusLarge"]) expect(typeof shape[part], `${shell} ${part}`).toBe("number");
  }
  // Elegant's headline is set at 56 to 72 on a desktop and
  // 36 to 40 on a phone.
  const elegant = tokens.looks.elegant.type;
  expect(elegant.hero[0]).toBeGreaterThanOrEqual(56);
  expect(elegant.hero[0]).toBeLessThanOrEqual(72);
  expect(elegant.compactHero[0]).toBeGreaterThanOrEqual(36);
  expect(elegant.compactHero[0]).toBeLessThanOrEqual(40);
});

// Each shell's colours reach the HTML drawn parts too: a code block in
// Cyberpunk is Cyberpunk's. DESIGN CHANGE: they were in every page's
// head; they are a stylesheet the head names, asked for once another
// shell is kept or shown (shells.js `dress`), so a first load in the
// default shell carries only its own.
test("the page's head names a stylesheet with each shell's colours under that shell's name", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const head = html.slice(0, html.indexOf("</head>"));
  expect(head).not.toContain("data-ljos-shell-showing=");
  const link = head.match(/<meta name="ljos-looks" content="([^"]+)"/)?.[1];
  expect(link).toBeTruthy();
  const response = await request.get(link);
  expect(response.ok()).toBe(true);
  const sheet = await response.text();
  for (const shell of SHELLS.slice(1)) {
    const light = sheet.match(new RegExp(`:root\\[data-ljos-shell-showing="${shell}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
    expect(light, shell).toContain(`--ljos-canvas: ${tokens.looks[shell].light.canvas};`);
    expect(light, shell).toContain(`--ljos-code-keyword: ${tokens.looks[shell].light.code.keyword};`);
    const dark = sheet.match(new RegExp(`:root\\[data-ljos-scheme="dark"\\]\\[data-ljos-shell-showing="${shell}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
    expect(dark, shell).toContain(`--ljos-canvas: ${tokens.looks[shell].dark.canvas};`);
  }
});

test("the page's head says tokens.js's colours, for both schemes and for the reader's pick", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const head = html.slice(0, html.indexOf("</head>"));
  const light = head.match(/:root \{([^}]*)\}/)[1];
  const asked = head.match(/@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-ljos-scheme="light"\]\) \{([^}]*)\}/)[1];
  const picked = head.match(/:root\[data-ljos-scheme="dark"\] \{([^}]*)\}/)[1];
  const said = (block, name) => block.match(new RegExp(`--${name}: (#[0-9a-f]+);`))?.[1];
  for (const [block, tone] of [
    [light, tokens.light],
    [asked, tokens.dark],
    [picked, tokens.dark],
  ]) {
    expect(said(block, "ljos-canvas")).toBe(tone.canvas);
    expect(said(block, "ljos-text")).toBe(tone.text);
    expect(said(block, "ljos-text-muted")).toBe(tone.textMuted);
    expect(said(block, "ljos-focus")).toBe(tone.focus);
    expect(said(block, "ljos-codeblock-border")).toBe(tone.divider);
    for (const [tag, colour] of Object.entries(tone.code)) expect(said(block, `ljos-code-${tag}`), tag).toBe(colour);
  }
  for (const tag of CODE_TAGS) expect(head).toContain(`.tok-${tag} { color: var(--ljos-code-${tag})`);
});

// What every page has before any script runs: a language, a title and
// a description of its own, a viewport, the site's icon and colours,
// and exactly one render shown — the one for the reader's window.
const PAGES = ["/", "/demos/", "/showcase/", "/review/", "/components/", "/charts/", "/light/", "/start/", "/start/mcp/"];
for (const route of PAGES) {
  test(`${route} has a reader's and a crawler's basics, with no script`, async ({ browser }) => {
    for (const [width, scheme] of [
      [390, "light"],
      [1440, "dark"],
    ]) {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 }, colorScheme: scheme });
      try {
        const page = await context.newPage();
        const response = await page.goto(route);
        expect(response.ok()).toBe(true);
        const basics = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.content ?? "",
          viewport: document.querySelector('meta[name="viewport"]')?.content ?? "",
          icon: document.querySelector('link[rel="icon"]')?.getAttribute("href") ?? "",
          themeColor: document.querySelectorAll('meta[name="theme-color"]').length,
          colorScheme: document.querySelector('meta[name="color-scheme"]')?.content ?? "",
          shown: [...document.querySelectorAll("[data-ljos-render]")].filter((render) => getComputedStyle(render).display !== "none").length,
          ground: getComputedStyle(document.body).backgroundColor,
          unnamedImages: [...document.querySelectorAll("img")].filter((img) => !img.hasAttribute("alt")).length,
          links: document.querySelectorAll("a[href]").length,
        }));
        expect(basics.lang).toBe("en");
        expect(basics.title).toMatch(/Ljós/);
        expect(basics.description.length, `${route}'s description`).toBeGreaterThan(40);
        expect(basics.description.length, `${route}'s description`).toBeLessThanOrEqual(200);
        expect(basics.viewport).toContain("width=device-width");
        expect(basics.icon).toMatch(/favicon\.svg$/);
        expect(basics.themeColor).toBe(2);
        expect(basics.colorScheme).toBe("light dark");
        expect(basics.shown, `one render shown at ${width} in ${scheme}`).toBe(1);
        // Elegant's warm paper, and its graphite in dark.
        expect(basics.ground).toBe(scheme === "dark" ? "rgb(14, 14, 16)" : "rgb(247, 245, 240)");
        expect(basics.unnamedImages).toBe(0);
        expect(basics.links).toBeGreaterThan(3);
        // The icon and the picture a shared link shows are there.
        for (const name of ["favicon.svg", "apple-touch-icon.png", "og-image.png"]) expect((await page.request.get(`/${name}`)).ok(), name).toBe(true);
      } finally {
        await context.close();
      }
    }
  });
}

// Every page's description fits a search result: cut at a word, or
// mid-word where one word runs past the limit.
test("every page's description is at most 160 characters and an ellipsis", () => {
  const dist = join(here, "../dist");
  const long = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else if (entry.name === "index.html") {
        const said = /<meta name="description" content="([^"]*)"/.exec(readFileSync(join(dir, entry.name), "utf8"))?.[1] ?? "";
        const plain = said.replace(/&(amp|lt|gt|quot|#39);/g, "&");
        if (plain.length > 161) long.push([join(dir, entry.name), plain.length]);
      }
    }
  };
  walk(dist);
  expect(long).toEqual([]);
});

// A page's outline, as a reader moving by heading hears it: its title
// is the one heading of the first level, and each heading below it is
// at most one level deeper than the one before.
for (const route of ["/", "/demos/", "/showcase/", "/start/", "/controls/overview/"]) {
  test(`${route} is an outline under one title`, async ({ page }) => {
    await page.goto(route);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const levels = await page.evaluate(() =>
      [...document.querySelectorAll('#app [role="heading"]')]
        .filter((heading) => heading.checkVisibility())
        // An h1..h6 is its own level; `aria-level` says one only past the sixth.
        .map((heading) => [Number(heading.getAttribute("aria-level") ?? heading.localName.slice(1)), heading.textContent.trim().slice(0, 40)]),
    );
    expect(levels.filter(([level]) => level === 1).length, JSON.stringify(levels)).toBe(1);
    expect(levels[0][0]).toBe(1);
    const skips = levels.filter(([level], i) => i > 0 && level > levels[i - 1][0] + 1);
    expect(skips).toEqual([]);
  });
}

// The numbers of an ordered list are its steps' order, and are heard;
// a bullet is only a mark, and is not.
test("an ordered list's numbers are said, a bullet is not", async ({ page }) => {
  await page.goto("/controls/overview/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const number = page.getByText("1.", { exact: true }).first();
  await expect(number).toBeVisible();
  expect(await number.evaluate((node) => node.closest('[aria-hidden="true"]') === null)).toBe(true);
  const bullet = page.getByText("•", { exact: true }).first();
  expect(await bullet.evaluate((node) => node.closest('[aria-hidden="true"]') !== null)).toBe(true);
});

// The pictures stand in the page as written: the mark in the header and
// the footer, and each demo's picture, drawn before any script runs and
// where none ever does, at the size the page gives them.
for (const [route, demos] of [
  // The watch, and the Lottie player under it.
  ["/", 2],
  // Five demos framed in the page, and each pro demo's card.
  ["/demos/", 5 + proDemos.length],
]) {
  test(`${route}'s mark and demo pictures are drawn with no script`, async ({ browser }) => {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
      try {
        const page = await context.newPage();
        await page.goto(route);
        // Every picture of the render shown, once each has loaded.
        await page.waitForFunction(() => [...document.images].every((img) => img.complete));
        const drawn = await page.evaluate(() =>
          [...document.images]
            // Seen: laid out, and neither hidden nor see-through.
            .filter((img) => img.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
            .map((img) => {
              const box = img.getBoundingClientRect();
              return { file: img.src.split("/").pop(), loaded: img.naturalWidth > 0, width: Math.round(box.width), height: Math.round(box.height) };
            }),
        );
        const logos = drawn.filter(({ file }) => file === "ljos.svg");
        expect(logos, `the header's logo and the footer's at ${width}`).toEqual([
          { file: "ljos.svg", loaded: true, width: 90, height: 40 },
          { file: "ljos.svg", loaded: true, width: 72, height: 32 },
        ]);
        const pictures = drawn.filter(({ file }) => /^demo-.*\.webp$/.test(file));
        expect(pictures.length, `the demo pictures at ${width}`).toBe(demos);
        for (const picture of pictures) {
          expect(picture.loaded, picture.file).toBe(true);
          // Its frame's shape, inside the frame's edge: 420 by 720 for a
          // demo framed in the page; a pro demo's own (Demos/pro.json,
          // its compact shape for a -compact picture), on its card with
          // no edge, or framed with one where the front page shows it.
          const pro = proDemos.flatMap(picturesOf).find(({ file }) => file === picture.file);
          const [tall, wide] = pro ? [pro.height, pro.width] : [420, 720];
          const edge = pro && route !== "/" ? 0 : 2;
          expect(Math.abs(picture.height - Math.round(((picture.width + edge) * tall) / wide) + edge), picture.file).toBeLessThanOrEqual(1);
          expect(picture.width, picture.file).toBeGreaterThan(300);
        }
      } finally {
        await context.close();
      }
    }
  });
}

// The first paint is the page: nothing moves as the script takes it
// over, as a demo comes, or as pictures load.
for (const route of ["/", "/demos/", "/showcase/", "/start/first-app/"]) {
  for (const width of [390, 1440]) {
    test(`${route} at ${width} does not shift as it comes to life`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: width < 800 ? 844 : 900 } });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => {
          globalThis.__shifts = [];
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) if (!entry.hadRecentInput) globalThis.__shifts.push(entry.value);
          }).observe({ type: "layout-shift", buffered: true });
        });
        await page.goto(route);
        await page.waitForSelector('#app[data-ljos-hydrated="true"]');
        await page.waitForTimeout(1500);
        const shifted = await page.evaluate(() => globalThis.__shifts.reduce((sum, value) => sum + value, 0));
        expect(shifted).toBeLessThan(0.01);
      } finally {
        await context.close();
      }
    });
  }
}

test("the reader's pick of light or dark is kept, and is the first paint next time", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light", viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto("/start/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("button", { name: "Use the dark theme" }).click();
    await expect(page.getByRole("button", { name: "Use the light theme" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.ljosScheme)).toBe("dark");
    // Kept under the one key the head's script reads, and no other. The
    // head reads the kept shell's key too, so the key is the one read by
    // the script that sets the scheme.
    const asked = /localStorage\.getItem\(("[^"]+")\)[^<]*ljosScheme/.exec(await (await page.request.get("/start/mcp/")).text());
    expect(asked, "the head reads a key").not.toBeNull();
    const kept = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    const key = JSON.parse(asked[1]);
    expect(kept[key]).toBe("dark");
    expect(Object.keys(kept).filter((name) => /scheme/i.test(name))).toEqual([key]);
    // The next page is dark before its script is asked for.
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("/start/mcp/");
    expect(await page.evaluate(() => [document.documentElement.dataset.ljosScheme, getComputedStyle(document.body).backgroundColor])).toEqual(["dark", "rgb(14, 14, 16)"]);
    await expect(page.getByText("Use the light theme", { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("on a phone the menu holds the docs, and search finds a page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("button", { name: "Close menu", exact: true })).toBeVisible();
    const search = page.getByRole("textbox", { name: "Search", exact: true });
    await search.click();
    await page.keyboard.type("mcp servers");
    await expect(page.getByRole("list", { name: "Search results" }).getByText("MCP Servers for Agents", { exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/start/mcp/");
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

// Both GPU demos draw with WebGL 2 (the 3D scene's renderer as the site
// is built, and ShaderEffect's), so a browser without WebGPU runs them.
// A result is a link: a modified press is the browser's (a new tab),
// not the row's, which would go there in this one.
test("a result opened in a new tab leaves the page where it was", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("textbox", { name: "Search", exact: true }).click();
    await page.keyboard.type("mcp servers");
    const result = page.getByRole("list", { name: "Search results" }).getByRole("link", { name: "MCP Servers for Agents" });
    await expect(result).toBeVisible();
    const opened = context.waitForEvent("page");
    await result.click({ modifiers: ["ControlOrMeta"] });
    const tab = await opened;
    await tab.waitForLoadState("domcontentloaded");
    expect(new URL(tab.url()).pathname).toBe("/start/mcp/");
    // A moment for a navigation the row would have started.
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe("/");
  } finally {
    await context.close();
  }
});

// Below the width the contents stand beside the page, the menu holds
// them: each heading of the page being read, landed on from there.
test("on a phone the menu holds the page's headings", async ({ browser }) => {
  const html = readFileSync(join(here, "../dist/start/mcp/index.html"), "utf8");
  const { headings } = JSON.parse(html.match(/<script type="application\/json" id="ljos-props">([\s\S]*?)<\/script>/)[1]).page;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/start/mcp/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    const menu = page.getByRole("region", { name: "Menu" });
    const contents = menu.getByRole("region", { name: "On this page" });
    for (const { plain } of headings) await expect(contents.getByRole("link", { name: plain, exact: true })).toBeAttached();
    const last = headings.at(-1);
    await contents.getByRole("link", { name: last.plain, exact: true }).click();
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    await expect(page.locator("#app [role=heading]").filter({ hasText: last.plain }).filter({ visible: true }).first()).toBeInViewport();
  } finally {
    await context.close();
  }
});

test("a browser with no WebGPU runs the 3D scene and the shader", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      delete Navigator.prototype.gpu;
    });
    await page.goto("/demos/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    for (const [heading, picture, run] of [
      ["3D you can orbit", /^A lit 3D scene/, "Run the 3D demo"],
      ["A shader effect", /^Bands of liquid light/, "Run the shader demo"],
    ]) {
      await page.getByText(heading, { exact: true }).scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: run }).click();
      // The demo, drawn, stands where its picture stood.
      await expect(page.getByRole("img", { name: picture }), heading).toBeHidden({ timeout: 30_000 });
    }
    await expect(page.getByText(/A picture of the demo: it runs in a browser with/).filter({ visible: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("a browser with no WebGL 2 keeps each GPU demo's picture, and says why", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      delete globalThis.WebGL2RenderingContext;
    });
    const shown = page.waitForResponse((response) => response.url().endsWith("/pictures/demo-orbit.webp") && response.ok());
    await page.goto("/demos/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The picture, named for what it shows, stands where the 3D scene
    // would, with the reason beside it.
    const picture = page.getByRole("img", { name: /^A lit 3D scene/ }).first();
    await picture.scrollIntoViewIfNeeded();
    await expect(picture).toBeVisible();
    await shown;
    await expect(page.getByText(/A picture of the demo: it runs in a browser with WebGL 2/).filter({ visible: true })).toHaveCount(2);
  } finally {
    await context.close();
  }
});

// A demo is made before it has drawn: its renderer starts after, and
// may fail to. Its picture stands until it has drawn, and stays where
// it never does, so a frame is never left empty.
test("a demo whose renderer cannot start keeps its picture", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    // WebGL 2 is offered, but gives no context to draw with, on any
    // canvas, and there is no WebGPU: neither renderer (the JavaScript
    // one draws on an OffscreenCanvas, wgpu's on the page's canvas)
    // can start.
    await page.addInitScript(() => {
      for (const Canvas of [OffscreenCanvas, HTMLCanvasElement]) {
        const given = Canvas.prototype.getContext;
        Canvas.prototype.getContext = function (kind, ...rest) {
          return kind === "webgl2" || kind === "webgpu" ? null : given.call(this, kind, ...rest);
        };
      }
      Object.defineProperty(Navigator.prototype, "gpu", { configurable: true, get: () => undefined });
    });
    await page.goto("/demos/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.getByText("3D you can orbit", { exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Run the 3D demo" }).click();
    // The scene is made (its own words are in the page) ...
    await expect(page.getByText("Drag to orbit · scroll or pinch to zoom").first()).toBeAttached({ timeout: 30_000 });
    // ... and, past the time it would take to fade in, has drawn nothing.
    await page.waitForTimeout(1500);
    await expect(page.getByRole("img", { name: /^A lit 3D scene/ })).toBeVisible();
  } finally {
    await context.close();
  }
});

// A 3D scene costs a GPU device and its frames, so on /demos/ it is made
// only once a reader asks for it with its Run, not for a reader who reads
// the page's top and leaves, nor for one who scrolls past it. Its own words
// stand in the page only once it is.
for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`on /demos/ at ${viewport.width} the 3D scene is made only once a reader runs it`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      await page.goto("/demos/");
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      await expect(page.getByText("Live demos", { exact: true }).first()).toBeVisible();
      // The scene's heading, over its frame.
      const heading = page.getByText("3D you can orbit", { exact: true });
      expect((await heading.boundingBox()).y, "the scene starts below the first view").toBeGreaterThan(viewport.height * 1.25);
      // What made the scene would have made it by now: a frame of the page
      // comes to life on the first tick after hydration.
      await page.waitForTimeout(1000);
      const hint = page.getByText("Drag to orbit · scroll or pinch to zoom");
      expect(await hint.count(), "not made in the first view").toBe(0);
      await heading.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1000);
      expect(await hint.count(), "not made as it is scrolled to").toBe(0);
      await page.getByRole("button", { name: "Run the 3D demo" }).click();
      await expect(hint.first()).toBeAttached({ timeout: 30_000 });
    } finally {
      await context.close();
    }
  });
}

// The editor shows where the reader is with one ring, around its box,
// clear of the code: a ring around the text itself would cross the
// first column. Which editor of the page: /quality/motion/'s first
// example is taller than the window, whose edge would cut its ring
// wherever it was scrolled to, so its second is read, in a window tall
// enough to hold it whole at any of the shells' code sizes.
for (const [route, name, nth, colorScheme, width] of [
  ["/quality/motion/", "Edit Main.ljos", 1, "light", 1440],
  ["/quality/motion/", "Edit Main.ljos", 1, "dark", 390],
  ["/", "Edit the Pantry's Shell.ljos", 0, "dark", 1440],
  ["/", "Edit the Pantry's Shell.ljos", 0, "light", 390],
]) {
  test(`${route}'s code editor's focus ring stands clear of its code at ${width} in ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 1100 }, colorScheme });
    try {
      const page = await context.newPage();
      await page.goto(route);
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      const field = page.getByRole("textbox", { name }).nth(nth);
      // Wholly on screen, so only a box that clips its ring can cut it:
      // the page scrolls, and the editor's own scroller stays at its top.
      await field.evaluate((node) => {
        let page = null;
        for (let up = node.parentElement; up; up = up.parentElement) {
          const overflow = getComputedStyle(up).overflowY;
          if ((overflow === "auto" || overflow === "scroll") && up.scrollHeight > up.clientHeight) page = up;
        }
        page.scrollTop += node.getBoundingClientRect().top - 120;
      });
      // The front page's sections rise into place as they come into
      // view: the field is read once it has stopped moving.
      await expect
        .poll(() => field.evaluate((node) => new Promise((done) => {
          const top = node.getBoundingClientRect().top;
          requestAnimationFrame(() => requestAnimationFrame(() => done(node.getBoundingClientRect().top === top)));
        })), { message: "the field has risen into place" })
        .toBe(true);
      // Near its first line: the middle of a long file is out of sight,
      // and a click there would scroll the editor to it.
      await field.click({ position: { x: 24, y: 12 } });
      await page.waitForSelector(".cm-content:focus", { timeout: 30_000 });
      // A ring is an outline, or a box's edge (a Rectangle's border, an
      // inset shadow) in the focus colour.
      const rings = await page.evaluate(() => {
        const focus = getComputedStyle(document.documentElement).getPropertyValue("--ljos-focus").trim().toLowerCase();
        const rgb = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
        const content = document.querySelector(".cm-content:focus");
        const line = document.createRange();
        line.setStart(content.querySelector(".cm-line").firstChild, 0);
        line.setEnd(content.querySelector(".cm-line").firstChild, 1);
        const text = line.getBoundingClientRect();
        const found = [];
        for (let node = content; node && node !== document.body; node = node.parentElement) {
          const style = getComputedStyle(node);
          let inner, outer;
          if (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) {
            inner = parseFloat(style.outlineOffset);
            outer = inner + parseFloat(style.outlineWidth);
          } else {
            const edge = style.boxShadow.match(/^(rgb\([^)]*\)) 0px 0px 0px (\d+(?:\.\d+)?)px inset$/);
            if (!edge || edge[1] !== rgb(focus)) continue;
            inner = -parseFloat(edge[2]);
            outer = 0;
          }
          const box = node.getBoundingClientRect();
          // An ancestor that clips cuts the ring off where it reaches.
          let clipped = null;
          for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
            if (getComputedStyle(up).overflow === "visible") continue;
            const edge = up.getBoundingClientRect();
            if (box.left - outer < edge.left || box.top - outer < edge.top || box.right + outer > edge.right || box.bottom + outer > edge.bottom) clipped = String(up.className);
          }
          // How far inside the ring's inner edge the code starts.
          found.push({ left: Math.round(text.left - (box.left - inner)), top: Math.round(text.top - (box.top - inner)), clipped });
        }
        return found;
      });
      expect(rings.length, "one ring").toBe(1);
      expect(rings[0].left, "clear of the first column").toBeGreaterThanOrEqual(4);
      expect(rings[0].top, "clear of the first line").toBeGreaterThanOrEqual(4);
      expect(rings[0].clipped, "drawn whole").toBeNull();
    } finally {
      await context.close();
    }
  });
}

// The box of the one match the reader is shown, or null.
const shownBox = (locator) => async () => {
  const shown = locator.filter({ visible: true });
  return (await shown.count()) ? shown.first().boundingBox() : null;
};

// The Pantry is a 480-wide app as its shell is written; on a phone it
// is shown whole, smaller, not cut off at the page's edge.
test("on a phone the Pantry stands whole inside the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The Pantry's own shell, once it is made in the page.
    const jam = shownBox(page.getByText(/^Jam · £/));
    const tea = shownBox(page.getByText(/^Tea · £/));
    await expect.poll(async () => (await jam()) !== null, { timeout: 30_000 }).toBe(true);
    expect((await tea()).x).toBeGreaterThanOrEqual(20);
    expect((await jam()).x + (await jam()).width).toBeLessThanOrEqual(370);
  } finally {
    await context.close();
  }
});

// A live example may be a whole ApplicationWindow: it runs in its
// block, where its picture stood, never floating over the page's top.
test("a live example that is a window stands in its block, not over the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto("/quality/motion/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The example runs once a reader edits it; until then its picture
    // stands, and there is no window.
    const code = page.getByRole("textbox", { name: "Edit Main.ljos" }).filter({ hasText: "Fades in without moving" });
    await code.click();
    const editor = page.locator('.cm-content[aria-label="Edit Main.ljos"]').filter({ hasText: "Fades in without moving" });
    await expect(editor).toBeFocused({ timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("\n// edited");
    // Where the page has it, not where the screen has it (the page
    // scrolls in a flickable of its own, and the edit scrolled it), and
    // how far under its code.
    const place = () =>
      page.evaluate(() => {
        const held = [...document.querySelectorAll(".qq-window")].find((window) => !window.querySelector(".qq-window") && /Fades in without moving/.test(window.textContent));
        const code = [...document.querySelectorAll('.cm-content[aria-label="Edit Main.ljos"]')].find((node) => /Fades in without moving/.test(node.textContent));
        if (!held || !code) return null;
        let scroller = held.parentElement;
        while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
        const base = scroller ? scroller.getBoundingClientRect().top - scroller.scrollTop : -scrollY;
        const top = held.getBoundingClientRect().top;
        return { onPage: Math.round(top - base) > 900, underCode: top >= code.getBoundingClientRect().bottom };
      });
    await expect.poll(place, { timeout: 30_000 }).toEqual({ onPage: true, underCode: true });
  } finally {
    await context.close();
  }
});
