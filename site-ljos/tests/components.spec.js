// The components page (features/components.feature): every component of
// Ljos.Components, read from its registry, each with an example shown
// live with controls for its knobs and the code that makes it, under one
// theme the reader picks for the whole page.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { findComponentsDir } from "../scripts/components-dir.mjs";
import { readCatalogue, withPartBindings } from "../scripts/components.mjs";
import { controlled } from "../bundle/Site/logic/components.ts";

const found = findComponentsDir();
if (found.problem) throw new Error(found.problem);
const catalogue = readCatalogue(found.dir);
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}components/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
// The cards that run: a component with an example, the look's aside
// (the page's theme panel is its card).
const live = catalogue.components.filter((one) => one.example !== "" && one.id !== catalogue.look?.id);
const sampled = live.filter((one) => one.sampled);
const cardOf = (page, one) => page.getByRole("region", { name: one.name, exact: true });
const sampleOf = (page, one) => page.locator(`[data-object-name="componentSample-${one.id}"]`);
const controlsOf = (card, one) => card.getByRole("group", { name: `Set ${one.name}`, exact: true });
// The names of the nodes an accessibility snapshot holds, of the roles
// asked for. A card's knobs are read so, a table or a group in one read,
// not a query a knob: each query searches the whole page, which grows to
// some 78,000 elements as the cards are made, at 100 to 400 ms a query.
// A query a row and a control came to some 1,500 of them in the phone
// walk below, ten of its fifteen minutes on a quiet machine, and past
// fifteen on a busy CI runner (#436).
const namedIn = (snapshot, roleWanted) => {
  const names = new Set();
  for (const [, role, quoted] of snapshot.matchAll(/^\s*- '?([a-z]+) "((?:[^"\\]|\\.)*)"/gm)) {
    if (!roleWanted(role)) continue;
    try {
      names.add(JSON.parse(`"${quoted}"`));
    } catch {
      names.add(quoted);
    }
  }
  return names;
};
// The page's own switch: ThemeController's card, once made, has a "Theme"
// too, for its sample alone.
const themes = (page) => page.getByRole("combobox", { name: "Theme for every component", exact: true });
const tileOf = (page, one) => page.locator(`[data-object-name="componentTile-${one.id}"]`);
// How many things a tile draws besides its name: none until its sample
// is made.
const drawnIn = (tile) => tile.evaluate((el) => [...el.querySelectorAll("*")].filter((at) => at.getBoundingClientRect().width > 0 && !at.closest("[data-ljos-text]")).length).catch(() => 0);
// How far across a card what its sample draws goes, from the card's side.
const drawnAcross = (sample) =>
  sample.evaluate((el) => {
    const card = el.getBoundingClientRect();
    const boxes = [...el.querySelectorAll("*")].map((at) => at.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
    return { width: Math.round(card.width), left: Math.round(Math.min(...boxes.map((box) => box.left)) - card.left), right: Math.round(Math.max(...boxes.map((box) => box.right)) - card.left) };
  });

async function open(browser, { width = 1440, colorScheme = "light" } = {}) {
  // A phone's screen is a phone's height.
  const context = await browser.newContext({ viewport: { width, height: width < 1000 ? 844 : 900 }, colorScheme, reducedMotion: "reduce" });
  const page = await context.newPage();
  // What the runtime warns of: a layout that never settles, say.
  const told = [];
  page.on("console", (message) => message.text().startsWith("ljos-web:") && told.push(message.text()));
  await page.goto(route);
  await page.waitForSelector(hydrated);
  return { context, page, told };
}

// A card is made as the reader nears it, after those above it, one at a
// time: scrolled to, it is whole once they are. The page as written has
// a region of each name too, until the deck comes in and hides it: a
// region found before then is gone from view under the scroll, which
// waits on it until the test's time is up (CI, 2026-12-04: 15 minutes
// on the as-written Tooltip). So the deck first, and a region hidden
// while it is scrolled to (its card made in its place) is found again.
const gallery = (page) => page.locator('[data-object-name="componentGallery"]');
const reveal = async (page, one, { within = 60_000 } = {}) => {
  await expect(gallery(page), "the deck is in").toBeAttached({ timeout: 60_000 });
  const card = cardOf(page, one);
  await expect(() => card.scrollIntoViewIfNeeded({ timeout: 5_000 }), one.id).toPass({ timeout: within });
  await expect(card.getByRole("table", { name: `What ${one.name} takes`, exact: true }), one.id).toBeAttached({ timeout: within });
  return card;
};

// The picture of a sample, to tell whether something changed it.
const pictureOf = async (page, one) => {
  await reveal(page, one);
  const sample = sampleOf(page, one);
  await sample.scrollIntoViewIfNeeded();
  return (await sample.screenshot({ animations: "disabled" })).toString("base64");
};

// A row of a combo box: opened, then by the keys, Home to the first and
// down to it. Its popup's list scrolls inside it, out of a pointer's reach
// for the rows past its height.
async function choose(page, combobox, values, option) {
  const at = values.indexOf(option);
  expect(at, `${option} is one of ${values.join(", ")}`).toBeGreaterThanOrEqual(0);
  await combobox.click();
  await page.keyboard.press("Home");
  for (let i = 0; i < at; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
}

// A test that goes through every card makes each as it reaches it.
test.describe.configure({ timeout: 900_000 });

test("the registry has a component the page can run", () => {
  expect(catalogue.components.length).toBeGreaterThan(0);
  expect(sampled.length, "a component placed live").toBeGreaterThan(0);
  expect(catalogue.look, "the look the theme switch sets").not.toBeNull();
});

// Every card at a phone's width in dark, each with a control for every
// knob it has a control for; the other three, the first few (one further
// down is made with every one above it). components-use.spec.js makes
// and uses every card at a desktop's width in light, so a second whole
// walk there, and a third for the controls alone, checked again what it
// does (11.3 and 7.9 minutes of the suite on CI).
const WHOLE = new Set(["390 dark"]);
for (const width of [390, 1440]) {
  for (const colorScheme of ["light", "dark"]) {
    const whole = WHOLE.has(`${width} ${colorScheme}`);
    const shown = whole ? live : live.slice(0, 4);
    test(`at ${width} in ${colorScheme}, every component is on the page and ${whole ? "the live ones run" : "the first run"}`, async ({ browser }) => {
      const { context, page, told } = await open(browser, { width, colorScheme });
      try {
        await expect(page).toHaveTitle("Components — Ljós");
        await expect(page.getByRole("heading", { level: 1, name: "Components", exact: true })).toBeVisible();
        // Every component in the gallery, each one drawn: its tile holds
        // the running sample, not its name alone. The first screen's are
        // drawn without a scroll.
        const gallery = page.getByRole("list", { name: "Every component", exact: true });
        await expect(tileOf(page, live[0])).toBeInViewport({ ratio: 1 });
        await expect.poll(() => drawnIn(tileOf(page, live[0])), { message: "the first screen's first component drawn", timeout: 30_000 }).toBeGreaterThan(1);
        for (const one of live) {
          const item = gallery.getByRole("listitem", { name: one.name, exact: true });
          await expect(item.getByRole("button", { name: one.name, exact: true, description: "Opens its card, with its controls and code" }), one.id).toBeAttached();
          await expect.poll(() => drawnIn(tileOf(page, one)), { message: `${one.id} drawn in its tile`, timeout: 30_000 }).toBeGreaterThan(1);
        }
        // Far down the page, a card waits as its heading alone.
        const last = live.at(-1);
        await expect(cardOf(page, last).getByRole("heading", { level: 2, name: last.name, exact: true })).toBeAttached();
        await expect(cardOf(page, last).getByRole("table")).toHaveCount(0);
        const cut = [];
        for (const one of shown) {
          const card = await reveal(page, one);
          await expect(card.getByRole("heading", { level: 2, name: one.name, exact: true }), one.id).toBeAttached();
          // Run and Edit, as every live block has them.
          await expect(card.getByRole("button", { name: `Run ${one.name}`, exact: true }), one.id).toBeAttached();
          await expect(card.getByRole("button", { name: "Edit Main.ljos", exact: true }), one.id).toBeAttached();
          // Its code is Ljós's own, and its card says so: the file is
          // Main.ljos and the chip reads Ljós, never QML.
          await expect(card.getByText("Main.ljos", { exact: true }).first(), one.id).toBeAttached();
          await expect(card.getByText("Ljós", { exact: true }).first(), one.id).toBeAttached();
          await expect(card.getByText(/^(Qt )?QML$|\.qml$/), one.id).toHaveCount(0);
          // The knob table, a row for each knob.
          const table = card.getByRole("table", { name: `What ${one.name} takes`, exact: true });
          const rows = namedIn(await table.ariaSnapshot(), (role) => role === "row");
          expect(one.knobs.map((knob) => knob.name).filter((name) => !rows.has(name)), `${one.id}: knobs with no row`).toEqual([]);
          if (one.sampled) await expect(sampleOf(page, one), one.id).toBeVisible();
          // Every controlled knob has its control, among the card's controls.
          if (one.sampled && whole) {
            const controls = namedIn(await controlsOf(card, one).ariaSnapshot(), (role) => role !== "row");
            // The knobs the card sets: a part's only where its example
            // makes the part (ScrollArea's shows no ScrollAreaBar).
            const wanted = controlled({ knobs: one.knobs, example: one.body }).map((knob) => knob.name);
            expect(wanted.filter((name) => !controls.has(name)), `${one.id}: knobs with no control`).toEqual([]);
            const drawn = await drawnAcross(sampleOf(page, one));
            if (drawn.left < 0 || (one.id === "breadcrumb" && drawn.right > drawn.width)) cut.push(`${one.id}: ${drawn.left} to ${drawn.right} of ${drawn.width}`);
          }
        }
        // A sample is given no more width than its card has: one that can
        // be narrower is (a breadcrumb wraps), and one that cannot is cut
        // at its end, never at its start.
        expect(cut, "samples cut at their card's side").toEqual([]);
        // Nothing wider than the window.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        // Every card made, and every layout settled.
        expect(told).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

// A popup's sample draws only once opened, and a toaster's only with a
// notice: in its card each is the button that opens it, which does. A
// control that has an open() or a show() of its own and draws itself in
// place is no opener.
const byId = (id) => {
  const one = live.find((each) => each.id === id);
  expect(one, `${id} is in the registry and runs`).toBeDefined();
  return one;
};
const OPENERS = /^Open |^Show a toast$/;

// A reader's edit at the top of a card's code, the keyboard then given back.
async function edited(page, card) {
  await card.getByRole("textbox", { name: "Edit Main.ljos", exact: true }).click();
  await expect(card.locator(".cm-editor.cm-focused"), "the code editor has the keyboard").toBeVisible({ timeout: 30000 });
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.type("// as edited\n");
  await page.keyboard.press("Escape");
}
test("a popup's card opens it, a toaster's shows a toast, and a control that draws itself is no opener", async ({ browser }) => {
  const { context, page } = await open(browser);
  try {
    for (const id of ["dialog", "sheet", "command-palette", "dropdown-menu"]) {
      const one = byId(id);
      const card = await reveal(page, one);
      const before = await page.getByRole("dialog").or(page.getByRole("menu")).count();
      // The file a reader runs opens it too, with the same button.
      const editor = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
      await expect(editor, id).toContainText(`text: t\`Open ${one.name}\``);
      await edited(page, card);
      await sampleOf(page, one).getByRole("button", { name: `Open ${one.name}`, exact: true }).click();
      await expect.poll(() => page.getByRole("dialog").or(page.getByRole("menu")).count(), { message: `${id} open` }).toBeGreaterThan(before);
      // Opening it leaves the code as the reader has it.
      await expect(editor, `${id} edits kept open`).toContainText("// as edited");
      await expect(editor, `${id} code kept open`).toContainText(`text: t\`Open ${one.name}\``);
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByRole("dialog").or(page.getByRole("menu")).count(), { message: `${id} shut` }).toBe(before);
    }
    const toast = byId("toast");
    const card = await reveal(page, toast);
    // The example's own delegate gives a toast its title and the line
    // under it, and a reader hears both.
    const notice = page.getByRole("status", { name: "Saved. Your changes are kept.", exact: true });
    await expect(notice).toHaveCount(0);
    const editor = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    await expect(editor).toContainText("text: t`Show a toast`");
    await edited(page, card);
    await sampleOf(page, toast).getByRole("button", { name: "Show a toast", exact: true }).click();
    await expect(notice).toBeVisible();
    // A toaster with a toast showing has a size; its code keeps the
    // reader's edits and the button, and so does its sample.
    await expect(editor, "toast edits kept").toContainText("// as edited");
    await expect(editor, "toast code kept").toContainText("text: t`Show a toast`");
    await expect(sampleOf(page, toast).getByRole("button", { name: "Show a toast", exact: true })).toBeVisible();
    // A desktop draws the sidebar in place, a column beside the page.
    for (const id of ["combobox", "file-input", "sidebar"]) {
      const one = byId(id);
      await reveal(page, one);
      const sample = sampleOf(page, one);
      await expect(sample, id).toBeVisible();
      await expect(sample.getByRole("button", { name: OPENERS }), `${id} draws itself`).toHaveCount(0);
      await expect.poll(() => drawnIn(sample), { message: `${id} drawn in its card` }).toBeGreaterThan(1);
    }
  } finally {
    await context.close();
  }
});

// On a phone a sidebar is a sheet, drawing nothing in its place until it
// opens: in its tile and its card it is the button that opens it.
test("on a phone, what draws only once opened is the button that opens it", async ({ browser }) => {
  const { context, page } = await open(browser, { width: 390 });
  try {
    const one = byId("sidebar");
    const opener = (where) => where.getByRole("button", { name: "Open Sidebar", exact: true });
    await tileOf(page, one).scrollIntoViewIfNeeded();
    await expect(tileOf(page, one).getByText("Open Sidebar", { exact: true }), "the tile's opener").toBeVisible({ timeout: 60_000 });
    const card = await reveal(page, one);
    const before = await page.getByRole("dialog").count();
    await card.scrollIntoViewIfNeeded();
    await opener(sampleOf(page, one)).click();
    await expect.poll(() => page.getByRole("dialog").count(), { message: "its sheet open" }).toBeGreaterThan(before);
    await page.keyboard.press("Escape");
    await expect.poll(() => page.getByRole("dialog").count(), { message: "its sheet shut" }).toBe(before);
  } finally {
    await context.close();
  }
});

test("the page says what it is in a sentence or two, as Ljós's component library", async ({ browser }) => {
  const { context, page } = await open(browser);
  try {
    await expect(page.getByRole("heading", { level: 1, name: "Components", exact: true })).toBeVisible();
    // The words right under the heading, before the pin's line.
    const intro = await page.evaluate(() => {
      const words = [...document.querySelectorAll(".qq-text")].map((el) => el.textContent.trim()).filter(Boolean);
      return words[words.indexOf("Components", words.indexOf("Components") + 1) + 1] ?? words[words.indexOf("Components") + 1] ?? "";
    });
    expect(intro).toContain("Ljós's component library");
    expect(intro).not.toMatch(/QML module/i);
    expect(intro.split(/(?<=[.!?])\s+/).filter(Boolean).length, intro).toBeLessThanOrEqual(2);
  } finally {
    await context.close();
  }
});

// What a tile's sample draws, as a reader sees it: each word's height
// with every scale over it, and each ground a quarter of the tile or
// larger with its lightness. The tile's name, under the sample, is the
// page's own text.
const tileReading = (tile, name) =>
  tile.evaluate((el, name) => {
    const box = el.getBoundingClientRect();
    const seen = (at) => {
      for (let up = at; up && up !== el; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.1) return false;
      }
      const r = at.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
    };
    const words = [...el.querySelectorAll(".qq-text")]
      .filter((at) => at.textContent.trim() !== "" && seen(at) && !(at.textContent.trim() === name && at.getBoundingClientRect().bottom > box.bottom - 40))
      .map((at) => {
        const r = at.getBoundingClientRect();
        const scale = at.offsetHeight > 0 ? r.height / at.offsetHeight : 1;
        return { text: at.textContent.trim().slice(0, 24), px: parseFloat(getComputedStyle(at).fontSize) * scale };
      });
    const light = (colour) => {
      const m = colour.match(/[\d.]+/g)?.map(Number);
      if (!m || m.length < 3 || (m.length > 3 && m[3] < 0.5)) return 0;
      const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * lin(m[0]) + 0.7152 * lin(m[1]) + 0.0722 * lin(m[2]);
    };
    const grounds = [...el.querySelectorAll("*")]
      .filter((at) => seen(at))
      .map((at) => {
        const r = at.getBoundingClientRect();
        const area = Math.max(0, Math.min(r.right, box.right) - Math.max(r.left, box.left)) * Math.max(0, Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top));
        const fill = at instanceof SVGElement ? getComputedStyle(at).fill : getComputedStyle(at).backgroundColor;
        return { area: area / (box.width * box.height), light: light(fill ?? "") };
      })
      .filter((ground) => ground.area >= 0.25);
    return { words, grounds };
  }, name);

for (const width of [390, 1440]) {
  test(`at ${width} in dark, every tile's words read and no tile lays a light ground`, async ({ browser }) => {
    const { context, page } = await open(browser, { width, colorScheme: "dark" });
    try {
      const small = [];
      const lit = [];
      for (const one of live) {
        const tile = tileOf(page, one);
        await tile.scrollIntoViewIfNeeded();
        await expect.poll(() => drawnIn(tile), { message: `${one.id} drawn in its tile`, timeout: 30_000 }).toBeGreaterThan(1);
        const { words, grounds } = await tileReading(tile, one.name);
        for (const word of words) if (word.px < 10.9) small.push(`${one.id}: "${word.text}" at ${word.px.toFixed(1)} px`);
        if (grounds.some((ground) => ground.light > 0.5)) lit.push(one.id);
      }
      expect(small, "words drawn under 11 px").toEqual([]);
      expect(lit, "tiles with a light ground in dark").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test("the look's table says how many themes there are, not every one", async ({ browser }) => {
  const { context, page } = await open(browser);
  try {
    const own = catalogue.components.find((one) => one.id === catalogue.look.id);
    const look = page.getByRole("table", { name: `What ${own.name} takes`, exact: true });
    await look.scrollIntoViewIfNeeded();
    const takes = (await look.getByRole("row", { name: "theme", exact: true }).getByRole("cell").first().textContent()).trim();
    const named = own.knobs.find((knob) => knob.name === "theme").values.filter((value) => value !== "");
    expect(takes).toContain(`one of ${named.length}`);
    expect(takes.length, takes).toBeLessThanOrEqual(60);
    expect(takes).not.toMatch(/: ,|^, /);
  } finally {
    await context.close();
  }
});

test("light and dark draw a sample on its own ground", async ({ browser }) => {
  const one = sampled[0];
  const pictures = [];
  for (const colorScheme of ["light", "dark"]) {
    const { context, page } = await open(browser, { colorScheme });
    try {
      pictures.push(await pictureOf(page, one));
    } finally {
      await context.close();
    }
  }
  expect(pictures[0]).not.toEqual(pictures[1]);
});

// TextRotate's word is drawn in the theme's ink, and reads against the
// card behind it (hal-c2/ljos-web#291: on the dark card the word came
// out dark, and on a light one as the look's blue). The ink is the
// shell's text, per scheme (the components page takes the shell's look:
// features/control-look.feature), read from bundle/tokens.js for the
// shell a reader who kept none sees; a word is found by what it is, the
// one of the sample's words that has a width (the others wait, off the
// screen).
const INK = (() => {
  const source = readFileSync(new URL("../bundle/tokens.js", import.meta.url), "utf8").replace(/^\.pragma library$/m, "");
  const { looks } = new Function(`${source}\nreturn { looks };`)();
  const rgb = (hex) => {
    const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  };
  return { light: rgb(looks.elegant.light.text), dark: rgb(looks.elegant.dark.text) };
})();
for (const colorScheme of ["light", "dark"]) {
  test(`in ${colorScheme}, TextRotate's word is the theme's ink and reads against its card`, async ({ browser }) => {
    const one = live.find((card) => card.id === "text-rotate");
    if (one === undefined) throw new Error("the catalogue has no text-rotate: the spec has nothing to read");
    const { context, page } = await open(browser, { colorScheme });
    try {
      // Far down the page: the cards above it are made first.
      await reveal(page, one, { within: 240_000 });
      const sample = sampleOf(page, one);
      await sample.scrollIntoViewIfNeeded();
      // The example's words as it lists them, a t`` text or a quoted one.
      const listed = one.example.match(/words: \[([^\]]*)\]/);
      if (listed === null) throw new Error(`TextRotate's example lists no words as "words: [...]":\n${one.example}`);
      const words = listed[1]
        .split(",")
        .map((word) => word.trim().replace(/^(?:t`|"|')|(?:`|"|')$/g, ""))
        .filter((word) => word !== "");
      const word = await sample.evaluate((el, names) => {
        const channels = (css) => css.match(/[\d.]+/g).map(Number);
        const light = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        // The ground is the nearest one that is drawn: a card that is
        // transparent shows what is under it.
        const ground = (at) => {
          for (; at; at = at.parentElement) {
            const css = getComputedStyle(at).backgroundColor;
            if (channels(css).length < 4 || channels(css)[3] > 0) return css;
          }
          return "rgb(255, 255, 255)";
        };
        const shown = [...el.querySelectorAll("*")].filter((at) => at.children.length === 0 && names.includes(at.textContent.trim()) && at.getBoundingClientRect().width > 0);
        if (shown.length === 0) return null;
        const at = shown[0];
        const ink = getComputedStyle(at).color;
        const [hi, lo] = [light(channels(ink)), light(channels(ground(at)))].sort((a, b) => b - a);
        return { text: at.textContent.trim(), ink, ground: ground(at), contrast: (hi + 0.05) / (lo + 0.05) };
      }, words);
      expect(word, `a word of ${words.join(", ")} is shown`).not.toBeNull();
      expect(word.ink, `the word "${word.text}" over ${word.ground}`).toBe(INK[colorScheme]);
      expect(word.contrast, `the word's contrast with ${word.ground}`).toBeGreaterThanOrEqual(4.5);
    } finally {
      await context.close();
    }
  });
}

// Each choice is set from its control and written into the code; what one
// changes can be hidden by what the example sets (a ground over a colour),
// so it is enough that some choice redraws the sample.
test("a knob's control changes the live component and the code that makes it", async ({ browser }) => {
  const isChoice = (knob) => knob.kind === "choice" && knob.how !== "look" && knob.values?.length > 1;
  const one = sampled.find((card) => card.knobs.some(isChoice));
  test.skip(one === undefined, "no sampled component has a choice knob");
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    const code =card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    let redrawn = false;
    for (const knob of one.knobs.filter(isChoice)) {
      const before = await pictureOf(page, one);
      const control = card.getByRole("combobox", { name: knob.name, exact: true });
      // A value the sample does not have now: its control shows that one.
      const now = (await control.textContent()).trim();
      const value = knob.values.find((v) => v !== "" && v !== now);
      await choose(page, control, knob.values, value);
      await expect(control).toHaveText(value);
      // The code beside it, which the reader edits and runs, sets it too.
      await expect(code).toContainText(`${knob.name}: ${codeOfWord(value)}`);
      if ((await pictureOf(page, one)) !== before) redrawn = true;
    }
    expect(redrawn, "a choice redraws the sample").toBe(true);
  } finally {
    await context.close();
  }
});

// A field the reader typed in shows what the knob holds once they are
// out of it, as its swatch does: Back to the example takes back the
// text too, and the same value typed again is a change again. A colour
// and a text knob each keep their field (ComponentKnob.ljos).
const typedFor = {
  color: (example) => (example.toLowerCase() === "#d1307a" ? "#2a7fd4" : "#d1307a"),
  text: (example) => (example === "Typed by the reader" ? "Typed again" : "Typed by the reader"),
};
const codeOfTyped = { color: (typed) => `"${typed}"`, text: (typed) => `t\`${typed}\`` };
for (const [kind, named] of [["color", "colour"], ["text", "text"]]) {
  const isKind = (knob) => knob.kind === kind && !knob.name.includes(".");
  test(`back to the example takes back what was typed in a ${named} knob`, async ({ browser }) => {
    const one = sampled.find((card) => card.knobs.some(isKind));
    test.skip(one === undefined, `no sampled component has a ${named} knob`);
    const knob = one.knobs.find(isKind);
    const { context, page } = await open(browser);
    try {
      const card = await reveal(page, one);
      const code = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
      const field = card.getByRole("group", { name: `Set ${one.name}`, exact: true }).getByRole("textbox", { name: knob.name, exact: true });
      const example = await field.inputValue();
      const typed = typedFor[kind](example);
      const written = `${knob.name}: ${codeOfTyped[kind](typed)}`;
      const back = card.getByRole("button", { name: "Back to the example", exact: true });
      for (const time of ["first", "again"]) {
        await field.click();
        await field.fill(typed);
        await expect(code, `typed the ${time} time`).toContainText(written);
        await back.click();
        await expect(code).not.toContainText(written);
        await expect(field, `${one.name}'s ${knob.name} reads the example's after Back`).toHaveValue(example);
      }
    } finally {
      await context.close();
    }
  });
}

// The tile at the top of the page and the card are two samples of one
// example: a knob set on the card sets it on the tile too.
test("a knob set on a card is set on its tile in the gallery", async ({ browser }) => {
  const isChoice = (knob) => knob.kind === "choice" && knob.how !== "look" && !knob.name.includes(".") && knob.values?.length > 1;
  const one = sampled.find((card) => card.knobs.some(isChoice));
  test.skip(one === undefined, "no sampled component has a choice knob");
  const { context, page } = await open(browser);
  try {
    const tile = tileOf(page, one);
    const pictureOfTile = async () => {
      await tile.scrollIntoViewIfNeeded();
      return (await tile.screenshot({ animations: "disabled" })).toString("base64");
    };
    let moved = false;
    for (const knob of one.knobs.filter(isChoice)) {
      const tileBefore = await pictureOfTile();
      const before = await pictureOf(page, one);
      const card = cardOf(page, one);
      const control = card.getByRole("combobox", { name: knob.name, exact: true });
      const now = (await control.textContent()).trim();
      await choose(page, control, knob.values, knob.values.find((v) => v !== "" && v !== now));
      if ((await pictureOf(page, one)) === before) continue;
      expect(await pictureOfTile(), `${knob.name} redraws the tile as it does the card`).not.toEqual(tileBefore);
      moved = true;
      break;
    }
    expect(moved, "a choice redraws the sample").toBe(true);
  } finally {
    await context.close();
  }
});

// An example may hold its component in another that shows it (a Button
// with its Tooltip): the component's knob is set on the component, in
// the code, not on what holds it.
test("a knob of a component an example holds in another is set on the component", async ({ browser }) => {
  const isHeld = (knob) => knob.kind === "choice" && knob.on?.length === 1 && knob.values?.length > 1;
  const one = sampled.find((card) => !card.types.includes(card.root) && card.knobs.some(isHeld));
  test.skip(one === undefined, "no example holds its component in another");
  const knob = one.knobs.find(isHeld);
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    const code = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    const control = card.getByRole("combobox", { name: knob.name, exact: true });
    const now = (await control.textContent()).trim();
    const value = knob.values.find((v) => v !== "" && v !== now);
    await choose(page, control, knob.values, value);
    await expect(control).toHaveText(value);
    await expect(code).toContainText(`${knob.name}: ${codeOfWord(value)}`);
    const written = await code.textContent();
    const at = written.indexOf(`${knob.on[0]} {`);
    expect(at, `the code holds ${knob.on[0]}`).toBeGreaterThan(0);
    // Between the example's root and the component: the window the card
    // wraps it in has a colour of its own.
    const root = written.indexOf(`${one.root} {`);
    expect(root, `the code holds ${one.root}`).toBeGreaterThan(0);
    expect(written.slice(root, at), `${knob.name} is not set on ${one.root}`).not.toContain(`${knob.name}:`);
    expect(written.slice(at)).toContain(`${knob.name}: ${codeOfWord(value)}`);
  } finally {
    await context.close();
  }
});

// A list's example holds its rows (an ItemList of ListRows): a row's
// knob is set on the first row, which draws it, not on the list, which
// has no such property and would take it as nothing (hal-c2/ljos-web#270).
test("a knob of the rows a list holds is set on its first row and redraws it", async ({ browser }) => {
  const one = sampled.find((card) => card.id === "item");
  test.skip(one === undefined, "no Item card");
  const isRow = (knob) => knob.kind === "choice" && knob.on?.[0] === "ListRow" && knob.values?.length > 1;
  const knob = one.knobs.find((each) => isRow(each) && each.name === "variant") ?? one.knobs.find(isRow);
  expect(knob, "Item's variant is the row's").toBeDefined();
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    const code = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    const before = await pictureOf(page, one);
    const control = card.getByRole("combobox", { name: knob.name, exact: true });
    const now = (await control.textContent()).trim();
    const value = knob.values.findLast((v) => v !== "" && v !== now);
    await choose(page, control, knob.values, value);
    await expect(code).toContainText(`${knob.name}: ${codeOfWord(value)}`);
    const written = await code.textContent();
    const at = written.indexOf("ListRow {");
    expect(at, "the code holds a ListRow").toBeGreaterThan(0);
    expect(written.slice(0, at), `${knob.name} is not set on the ItemList`).not.toContain(`${knob.name}:`);
    expect(written.slice(at)).toContain(`${knob.name}: ${codeOfWord(value)}`);
    await expect.poll(() => pictureOf(page, one), { message: "the row is drawn anew", timeout: 10_000 }).not.toEqual(before);
  } finally {
    await context.close();
  }
});

// Card's `dashed` draws its line in dashes (Rectangle's `border.dash`):
// a card is bordered unless told not to be, so a solid line in place of
// the dashes would leave the picture as it was.
test("a dashed card draws its line in dashes", async ({ browser }) => {
  const one = sampled.find((card) => card.id === "card");
  test.skip(one === undefined, "no Card card");
  expect(one.knobs.some((knob) => knob.name === "dashed" && knob.kind === "bool"), "Card has a dashed switch").toBe(true);
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    const code = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    const before = await pictureOf(page, one);
    const control = card.getByRole("switch", { name: "dashed", exact: true });
    await expect(control).toHaveAttribute("aria-checked", "false");
    await control.click();
    await expect(code).toContainText("dashed: true");
    await expect(sampleOf(page, one).locator("svg.qq-dash path[stroke-dasharray]").first(), "the line is dashes").toBeAttached({ timeout: 10_000 });
    await expect.poll(() => pictureOf(page, one), { message: "the line is drawn in dashes", timeout: 10_000 }).not.toEqual(before);
  } finally {
    await context.close();
  }
});

// The registry's `on` says which of an example's blocks a knob is set
// on; the page keeps it, where it would otherwise guess from what each
// type's file declares (an InlineCode's radius is its Rectangle's, which
// InlineCode.qml does not declare, and the guess was the Heading above
// it: hal-c2/ljos-web#270).
test("a knob the registry puts on some of an example's blocks is set on those", () => {
  const registry = JSON.parse(readFileSync(join(found.dir, "registry.json"), "utf8")).components;
  const said = catalogue.components.flatMap((one) => one.knobs.filter((knob) => registry[one.id]?.knobs?.find((k) => k.name === knob.name)?.on).map((knob) => [one.id, knob]));
  test.skip(said.length === 0, "no knob in the registry names its blocks");
  for (const [id, knob] of said) expect(knob.on, `${id} ${knob.name}`).toEqual(registry[id].knobs.find((k) => k.name === knob.name).on);
});

// A sample whose knobs are on more blocks than its root (an ItemList's
// rows) says what each is now through its root's `knobbed`, the root's
// own knobs too: a control reads its start from it.
test("a sample's knobbed answers for its root's own knobs beside its rows'", () => {
  const one = {
    id: "list",
    knobs: [
      { name: "variant", kind: "choice", how: "variant", on: ["ListRow"], values: ["a", "b"] },
      { name: "bordered", kind: "bool", how: "variant" },
    ],
    body: 'ItemList {\n    ListRow { text: "Ada" }\n}',
  };
  const made = withPartBindings(one);
  expect(made).toMatch(/case "variant": return \w+\.variant/);
  expect(made).toMatch(/case "bordered": return \w+\.bordered/);
});

// A list's own knob, beside its rows' knobs, starts its control from what
// the list has: bordered is on for a bordered list (#270).
test("a list's own switch starts from the list, beside its rows' knobs", async ({ browser }) => {
  const one = sampled.find((card) => card.id === "item");
  test.skip(one === undefined, "no Item card");
  const knob = one.knobs.find((each) => each.name === "bordered" && each.kind === "bool" && !(each.on?.length > 0));
  test.skip(knob === undefined, "Item's list has no bordered switch of its own");
  test.skip(!one.knobs.some((each) => each.on?.[0] === "ListRow"), "no knob of Item's is its rows'");
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    await expect(card.getByRole("switch", { name: "bordered", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(card.getByRole("textbox", { name: "Edit Main.ljos", exact: true })).not.toContainText("bordered:");
  } finally {
    await context.close();
  }
});

// A word that names an enum's key is that key in code, not a string.
const isEnum = (word) => /^[A-Z]\w*\.[A-Z]\w*$/.test(word);
const codeOfWord = (word) => (isEnum(word) ? word : `"${word}"`);

// A choice of an enum's key (`TextInput.Password`) is set on the sample
// as what the key names: the control reads the sample back, so it shows
// the key only if the sample took it.
test("a choice of an enum's key sets the key, in the code and live", async ({ browser }) => {
  const isEnumChoice = (knob) => knob.kind === "choice" && knob.how !== "look" && knob.values?.filter(isEnum).length > 1 && !knob.name.includes(".");
  const one = sampled.find((card) => card.knobs.some(isEnumChoice));
  test.skip(one === undefined, "no sampled component has a choice of an enum's keys");
  const knob = one.knobs.find(isEnumChoice);
  const { context, page } = await open(browser);
  try {
    const card = await reveal(page, one);
    const code = card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
    const control = card.getByRole("combobox", { name: knob.name, exact: true });
    const now = (await control.textContent()).trim();
    const value = knob.values.find((v) => isEnum(v) && v !== now);
    await choose(page, control, knob.values, value);
    await expect(control).toHaveText(value);
    await expect(code).toContainText(`${knob.name}: ${value}`);
    await expect(code).not.toContainText(`"${value}"`);
  } finally {
    await context.close();
  }
});

// The first few, made: the switch is one, and the cards further down are
// the same components under it.
test("the theme switch redraws the components", async ({ browser }) => {
  const { context, page } = await open(browser);
  try {
    const shown = sampled.slice(0, 6);
    const before = [];
    for (const one of shown) before.push(await pictureOf(page, one));
    const look = catalogue.components.find((one) => one.id === catalogue.look?.id);
    const theme = look.knobs.find((knob) => knob.name === "theme");
    await choose(page, themes(page), theme.values, "synthwave");
    for (const [i, one] of shown.entries()) await expect.poll(() => pictureOf(page, one), one.id).not.toEqual(before[i]);
  } finally {
    await context.close();
  }
});

// A reader far down the page, every card above made and its samples
// running (a spinner, a pulse, rotating text never stop): what is off the
// screen costs no frame. When every frame repainted them, laying out the
// layers of the whole page took ~23 ms of each 16 ms frame, the page never
// idled, and every input waited behind it: components-use.spec.js ran two
// hours on CI (the site workflow's astro job, from 2026-12-02). Chromium
// alone says how long its main thread was busy.
//
// The page's busy time is its own tasks, not the test's DevTools traffic.
// The trace Playwright records for every test (playwright.config.js)
// filmstrips the page through DevTools commands that run on the page's
// main thread: with the page's clock stopped and nothing else running,
// they alone were 12 % of a 2 s window here, against the page's own 6 %
// with its clock running, and counted in, they took CI's share to 31 %
// (#309).
//
// A failure says what moved: what was written in each part the page's
// head draws only near the screen (head.html), whether that part was on
// the screen, the animations the browser itself ran, and how many frames
// the page's clock stepped.
test("far down the page, what is off the screen costs no frame", async ({ browser, browserName }) => {
  test.skip(browserName !== "chromium", "the main thread's busy time is Chromium's to say");
  const { context, page } = await open(browser);
  try {
    // Not the page's heading for it, which the deck hides once it is in.
    await expect(gallery(page)).toBeAttached({ timeout: 60_000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
    const last = sampled.at(-1);
    const card = cardOf(page, last);
    const asked = await metrics();
    const askedAt = Date.now();
    await card.scrollIntoViewIfNeeded();
    // Each card is made on a turn of its own, and a loaded machine makes
    // them slowly: a card that is late says how far the making got, and
    // whether the page was busy making (the machine) or idle (the page
    // waiting on nothing).
    await expect(card.getByRole("table", { name: `What ${last.name} takes`, exact: true }), last.id)
      .toBeAttached({ timeout: 120_000 })
      .catch(async (error) => {
        const got = await page.evaluate(() => {
          const cards = [...document.querySelectorAll('[data-object-name^="componentCard-"]')];
          return `${cards.length} cards made, the last ${cards.at(-1)?.getAttribute("data-object-name") ?? "none"}, the clock at ${globalThis[Symbol.for("ljos-web/clock")]?.frames} frames`;
        });
        const now = await metrics();
        const busy = (now.TaskDuration - asked.TaskDuration) / ((Date.now() - askedAt) / 1000);
        throw new Error(`${last.id}'s card not made: ${got}, of ${sampled.length} sampled; the page's main thread busy ${Math.round(busy * 100)} % of the wait`, { cause: error });
      });
    const made = await page.locator('[data-object-name^="componentCard-"]').count();
    expect(made, "the cards above the last were made on the way down").toBeGreaterThan(sampled.length / 2);
    // Settled first: what making the last card started is not the page's
    // resting cost.
    await page.waitForTimeout(2_000);
    // The watcher starts after `from` and stops before `to`, so the time
    // it takes lies inside the script part it is reported under.
    const from = await metrics();
    const started = Date.now();
    await page.evaluate(watchWrites);
    await page.waitForTimeout(2_000);
    const watching = await page.evaluate(stopWatching);
    const to = await metrics();
    const seconds = (Date.now() - started) / 1000;
    const moved = await page.evaluate(writesSeen);
    const spent = (name) => (to[name] - from[name]) / seconds;
    const share = spent("TaskDuration") - spent("DevToolsCommandDuration");
    const percent = (value) => `${Math.round(value * 100)} %`;
    // V8CompileDuration is its own part: the headline counts it, and the
    // parts add up to the headline.
    const parts = [
      `script ${percent(spent("ScriptDuration"))}, of which the test's watcher ${percent(watching / 1000 / seconds)}`,
      `compiling script ${percent(spent("V8CompileDuration"))}`,
      `style ${percent(spent("RecalcStyleDuration"))}`,
      `layout ${percent(spent("LayoutDuration"))}`,
      `the rest (frames, paint, layers) ${percent(spent("TaskOtherDuration"))}`,
    ].join(", ");
    const said = [
      `the page's main thread was busy ${percent(share)} of the time (${parts}; the test's own DevTools traffic, ${percent(spent("DevToolsCommandDuration"))}, not counted) while the reader only read, with ${made} cards made`,
      `its clock stepped ${moved.frames} frames in ${seconds.toFixed(1)} s`,
      `written: ${moved.writes.length > 0 ? moved.writes.join("; ") : "nothing"}`,
      `the browser's own animations running: ${moved.animations.length > 0 ? moved.animations.join("; ") : "none"}`,
    ].join("; ");
    test.info().annotations.push({ type: "the page at rest", description: said });
    expect(share, said).toBeLessThan(0.3);
    // Off the screen only the turning word moves on, and only when its
    // timer runs out: a timer's frame, its fade's start and its end
    // (#310). The spinner, the pulse and every other sample there write
    // nothing, the frames the turning word takes included.
    const turning = moved.offScreen.filter(({ named }) => named.endsWith("-text-rotate"));
    expect(
      moved.offScreen.filter((write) => !turning.includes(write)),
      said,
    ).toEqual([]);
    // The frames the clock may take: each frame that wrote something on
    // the screen (the last card's sample may run), and up to three for each
    // turn of each turning word off the screen, written or not, as its timer
    // runs out on a frame of its own. A window of the word's 2 s holds up to
    // two of its turns.
    const allowed = moved.framesOnScreen + 3 * moved.turningOffScreen * (Math.floor(seconds / 2) + 1);
    expect(moved.frames, `${said}; ${moved.framesOnScreen} of the frames wrote on the screen, ${moved.turningOffScreen} turning words off it`).toBeLessThanOrEqual(allowed);
  } finally {
    await context.close();
  }
});

// Run in the page: from now on, count what is written, by the part the
// page's head draws only near the screen (head.html) and the named item
// inside it. Nothing here lays the page out, so watching costs no frame,
// but the counting is script the page's main thread runs in the measured
// window: it only adds to the share, never takes from it, and it times
// itself so the failure says how much of the script part is its own.
function watchWrites() {
  const held = '[data-object-name="componentGallery"], [data-object-name^="componentCard-"]';
  const counts = new Map();
  const framesOf = new Map();
  const clock = globalThis[Symbol.for("ljos-web/clock")];
  const count = (records) => {
    for (const record of records) {
      const at = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      const part = at?.closest(held)?.getAttribute("data-object-name") ?? "";
      // A tile of the gallery by the component it is of, not by its parts.
      const named = (at?.closest('[data-object-name^="componentTile-"]') ?? at?.closest("[data-object-name]"))?.getAttribute("data-object-name") ?? at?.tagName ?? "?";
      const what = record.type === "attributes" ? record.attributeName : record.type;
      const key = JSON.stringify([part, named, what]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      // The frame it was written on: which part is on the screen is asked
      // once the watching is done, as asking now would lay the page out.
      if (!framesOf.has(key)) framesOf.set(key, new Set());
      framesOf.get(key).add(clock?.frames ?? 0);
    }
  };
  const state = { count, counts, framesOf, frames: clock?.frames ?? 0, held, watching: 0 };
  state.watcher = new MutationObserver((records) => {
    const started = performance.now();
    count(records);
    state.watching += performance.now() - started;
  });
  state.watcher.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  window.__restingWrites = state;
}

// Run in the page, still inside the measured window: stop counting, and
// say how long the counting took in all, the records left queued included.
function stopWatching() {
  const state = window.__restingWrites;
  const started = performance.now();
  state.count(state.watcher.takeRecords());
  state.watcher.disconnect();
  state.watching += performance.now() - started;
  return state.watching;
}

// Run in the page: what `watchWrites` counted, most written first, each
// part said to be on or off the screen, and the browser's own animations.
function writesSeen() {
  const { counts, framesOf, frames, held } = window.__restingWrites;
  const where = (element) => {
    if (element === null) return "";
    const box = element.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight ? " (on the screen)" : " (off the screen)";
  };
  const partNamed = (name) => (name === "" ? null : document.querySelector(`[data-object-name="${CSS.escape(name)}"]`));
  const offScreen = [...counts.entries()]
    .map(([key, count]) => {
      const [part, named, what] = JSON.parse(key);
      return { part, named, what, count };
    })
    .filter(({ part }) => where(partNamed(part)) === " (off the screen)");
  const writes = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([key, count]) => {
      const [part, named, what] = JSON.parse(key);
      const inside = part === "" ? "outside the parts drawn near the screen" : `${part}${where(partNamed(part))}`;
      return `${inside} > ${named} ${what} ×${count}`;
    });
  const animations = document
    .getAnimations()
    .filter((one) => one.playState === "running")
    .slice(0, 12)
    .map((one) => {
      const target = one.effect?.target ?? null;
      const part = target?.closest?.(held) ?? null;
      const name = one.animationName ?? one.transitionProperty ?? one.id ?? "";
      return `${one.constructor.name} ${name} on ${target?.closest?.("[data-object-name]")?.getAttribute("data-object-name") ?? target?.tagName ?? "?"} in ${part?.getAttribute("data-object-name") ?? "the page"}${where(part)}`;
    });
  const onScreen = new Set();
  for (const [key, at] of framesOf) {
    const [part] = JSON.parse(key);
    // Outside the parts drawn near the screen is the page's own frame.
    if (where(partNamed(part)) !== " (off the screen)") for (const frame of at) onScreen.add(frame);
  }
  const turningOffScreen = [...document.querySelectorAll('[data-object-name$="-text-rotate"]')].filter(
    (element) => where(element.closest(held)) === " (off the screen)",
  ).length;
  const clock = globalThis[Symbol.for("ljos-web/clock")];
  return { writes, offScreen, animations, frames: (clock?.frames ?? 0) - frames, framesOnScreen: onScreen.size, turningOffScreen };
}

test("with no script, the page stands whole", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1, name: "Components", exact: true })).toBeVisible();
    for (const one of live) await expect(cardOf(page, one).getByRole("heading", { level: 2, name: one.name, exact: true }), one.id).toBeAttached();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Components", exact: true })).toHaveAttribute("href", route);
  } finally {
    await context.close();
  }
});
