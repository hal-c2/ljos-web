// ljos.dev as prerendered Ljós pages: the landing page leads with a
// shell of your own, a docs page reads whole with no script at all —
// its text, its navigation and its place in the sidebar — and with
// script the shell navigates, its contents list lands on a heading,
// and light and dark are the reader's to choose.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "@playwright/test";
import { demos as proDemos } from "../scripts/pro.mjs";
import { packRich, unpackRich } from "ljos-web/codeblock/rich";
import { highlight } from "ljos-web/markdown";
import { CONTROLS, LOOKS } from "../../packages/runtime/controls.js";
import { replaceEditor } from "./code-editor.js";

// The Pantry's own shell, as the build ships it and the editor starts
// from it: CodeMirror draws only the lines in view, so the text is read
// here, without the newline that ends the file (the editor shows none).
const APP_SHELL = readFileSync(new URL("../bundle/Demos/PantryShell.ljos", import.meta.url), "utf8").replace(/\n$/, "");

// The TypeScript beside the front page's app, as the app imports it.
// The board's board.ts, which the poster's app runs, and the list's, which
// the replay starts from.
const BOARD = readFileSync(new URL("../bundle/Demos/logic/after/board.ts", import.meta.url), "utf8");
const LIST = readFileSync(new URL("../bundle/Demos/logic/before/board.ts", import.meta.url), "utf8");

// The site reads the build's packed colouring with its own copy of
// `unpackRich` (a library file imports nothing): the two read alike.
test("the site reads a block's packed colouring as the runtime does", () => {
  const source = readFileSync(new URL("../bundle/Site/code-editor.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
  const richOf = new Function(`${source}\nreturn richOf;`)();
  for (const [code, lang] of [[APP_SHELL, "qml"], ["a.b()", "qml"], ["let x: number = 1 // c", "ts"], ["echo hi # there", "sh"], ["", "qml"]]) {
    const html = highlight(code, lang);
    expect(richOf(packRich(html))).toBe(unpackRich(packRich(html)));
    expect(richOf(packRich(html))).toBe(html);
  }
});

// A press lands where a reader's does: on the words' first line (a
// link that wraps leaves its box's middle between its lines).
async function press(page, locator) {
  await expect(locator, "the words to press are on the page").toBeVisible();
  const box = await locator.evaluate((element) => {
    const { x, y, width, height } = element.getClientRects()[0];
    return { x, y, width, height };
  });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// The same press, on the first of several matches that stands in
// the viewport with a size (a result's button, where an ancestor
// in the scene carries the same words and no box of its own, and
// later blocks on the page carry the same words below the fold).
async function pressWords(page, words) {
  const matches = page.getByText(words, { exact: true });
  const { width, height } = page.viewportSize();
  const standing = async () => {
    for (let i = 0; i < (await matches.count()); i++) {
      const box = await matches.nth(i).boundingBox().catch(() => null);
      if (box && box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height) return box;
    }
    return null;
  };
  // One reading, pressed as read: a second would race a layout
  // shift and fail on the box that is no longer there.
  let box = null;
  await expect.poll(async () => (box = await standing()) !== null, { timeout: 30_000 }).toBe(true);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// A code field (Site/CodeEditor), by its name: the code as the build
// highlighted it until the reader is in it, then CodeMirror, a textbox
// of the same name. A press on the field brings the editor in, and the
// editor is what this answers, focused.
async function codeEditor(page, name) {
  await page.getByRole("textbox", { name }).first().click();
  const editor = page.locator(`.cm-content[aria-label="${name}"]`).first();
  await expect(editor).toBeFocused({ timeout: 30_000 });
  return editor;
}

// The size the build prerenders at: with no script there is no
// relayout, and the page keeps the build's geometry (docs/LJOS_WEB.md
// A26 — hydration settles the exact numbers in place).
const BUILD_SIZE = { width: 1440, height: 900 };

// What the reader is shown: a page is prerendered at more than one size
// and in both schemes, and with no script every render stays in the
// page, all but one hidden by its stylesheet.
const shown = (locator) => locator.filter({ visible: true });

test("the landing page leads with its claim and the agent replay, and never pitches compatibility", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await expect(page).toHaveTitle("Ljós — software you can reshape while it runs");
  // The page opens on its claim, the one heading of the first rank,
  // with the replay's poster, the page's own drawing, under it; the
  // footer, at the page's end, says in a line what Ljós is.
  const claim = page.getByRole("heading", { level: 1 });
  await expect(claim).toHaveCount(1);
  await expect(claim).toHaveText("Software you can reshape while it runs.");
  await expect(shown(claim)).toBeInViewport();
  await expect(shown(page.getByText("North district dispatch", { exact: true })), "one replay, the hero's").toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "Your agent can use the app, too." })).toHaveCount(1);
  await expect(shown(page.getByRole("contentinfo").getByText("Malleable software, everywhere.", { exact: true })).first()).toBeAttached();
  // The page's own words: the code in a field is the reader's to
  // edit, and an `import QtQuick` there pitches nothing.
  const words = await page.locator("#app").evaluate((app) => {
    const fields = Array.from(app.querySelectorAll('[role="textbox"]'));
    for (const field of fields) field.style.visibility = "hidden";
    const text = app.innerText;
    for (const field of fields) field.style.visibility = "";
    return text;
  });
  expect(words.indexOf("Make it your own")).toBeGreaterThan(-1);
  expect(words.indexOf("Make it your own")).toBeLessThan(words.indexOf("TypeScript first"));
  expect(words).toContain("shell.ljos");
  expect(words).toContain("ShellLoader");
  expect(words).toContain("Slot");
  // The agent's stage names Ljós's own file, never a .qml one.
  expect(words).toContain("TaskList.ljos");
  expect(words).not.toMatch(/\w\.qml\b/);
  // The TypeScript it shows first is, word for word, the part of the file
  // the app runs that lays it out: from `lanes` to the file's end. The
  // poster's app is the board; the replay, once it plays, starts from the
  // list, so which it is depends on when it is read, but never both.
  expect(BOARD.indexOf("export function lanes(")).toBeGreaterThan(-1);
  expect(LIST.indexOf("export function lanes(")).toBeGreaterThan(-1);
  const board = BOARD.slice(BOARD.indexOf("export function lanes("));
  const list = LIST.slice(LIST.indexOf("export function lanes("));
  expect(board).toContain('title: "Crew assigned"');
  expect(list).not.toContain('title: "Crew assigned"');
  const flat = words.replace(/\s+/g, " ");
  const shows = [board, list].filter((file) => flat.includes(file.replace(/\s+/g, " ").trim()));
  expect(shows, "one board.ts, the running app's, word for word").toHaveLength(1);
  expect(words).not.toMatch(/Qt[\s-]?compatible|compatible with Qt/i);
  // Qt is named on the porting page, not on the front page.
  expect(words).not.toContain("Qt");
});

test("a docs page reads with JavaScript off: title, prose, table, code, sidebar and contents", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: BUILD_SIZE });
  try {
    const page = await context.newPage();
    await page.goto("/start/mcp/");
    await expect(shown(page.getByText("MCP Servers for Agents", { exact: false })).first()).toBeVisible();
    await expect(shown(page.getByText("Two servers, one model", { exact: true })).first()).toBeVisible();
    // A table's cell, a fenced block's code, the sidebar's order and
    // the page's own contents list are the page's, not a script's.
    await expect(shown(page.getByText("Authoring server", { exact: false })).first()).toBeVisible();
    await expect(shown(page.getByText("ljos mcp --project .", { exact: false })).first()).toBeVisible();
    await expect(shown(page.getByText("What is Ljós?", { exact: true })).first()).toBeVisible();
    await expect(shown(page.getByText("On this page", { exact: true }))).toBeVisible();
    await expect(shown(page.getByText("Search docs and demos", { exact: true }))).toBeVisible();
  } finally {
    await context.close();
  }
});

test("the demos page names what stands there, the cockpit and the watch first, the Lottie player under them, readable with no script", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: BUILD_SIZE });
  try {
    const page = await context.newPage();
    await page.goto("/demos/");
    // The page's own words: the code in a field is the reader's to
    // edit, and an `import QtQuick` there pitches nothing.
    const words = await page.locator("#app").evaluate((app) => {
      const fields = Array.from(app.querySelectorAll('[role="textbox"]'));
      for (const field of fields) field.style.visibility = "hidden";
      const text = app.innerText;
      for (const field of fields) field.style.visibility = "";
      return text;
    });
    const order = [...proDemos.map((demo) => demo.card), "Lottie animations", "3D you can orbit"];
    for (const title of order) expect(words.indexOf(title), title).toBeGreaterThan(-1);
    for (const [index, title] of order.slice(1).entries()) expect(words.indexOf(order[index]), `${order[index]} before ${title}`).toBeLessThan(words.indexOf(title));
    // The shop whose shell a reader rewrites is the front page's: one
    // copy of it on the site, linked from here.
    await expect(page.getByText("The Corner Pantry", { exact: true })).toHaveCount(0);
    expect(words).not.toContain("A shell you rewrite");
    await expect(page.getByRole("link", { name: "front page", exact: true })).toHaveAttribute("href", `${(process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/")}`);
    await expect(page.getByText("This demo mounts here.")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("with script, the sidebar navigates and the contents list lands on its heading", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto("/start/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await press(page, page.getByText("MCP Servers for Agents", { exact: true }).first());
  await page.waitForURL("**/start/mcp/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await expect(page.getByText("Two servers, one model", { exact: true }).first()).toBeVisible();
  // The contents entry for a later heading brings it into view.
  const late = page.getByText("The authoring server (ljos mcp)", { exact: true }).last();
  await press(page, late);
  await expect(page.getByText("The authoring server (ljos mcp)", { exact: true }).first()).toBeInViewport();
  expect(errors).toEqual([]);
});

test("a link in a docs page's text to a heading on it whose name is not ASCII lands on that heading", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto("/language/porting-from-qt/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const named = "Where Ljós and Qt differ";
    const heading = page.getByRole("heading", { name: named, exact: true }).filter({ visible: true }).first();
    await expect(heading, "the heading starts out of view").not.toBeInViewport();
    // Its anchor as the page has it, written into an address as markdown
    // writes one: what is not ASCII in it percent-encoded.
    const at = `${(process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/")}search.json`;
    const { anchor } = await page.evaluate(
      async ([named, at]) => {
        const all = await (await fetch(at)).json();
        return all.find((one) => one.route === "/language/porting-from-qt/").headings.find((one) => one.plain === named);
      },
      [named, at],
    );
    expect(anchor).toMatch(/[^\x00-\x7f]/);
    const link = page.getByRole("main", { name: "Bringing existing QML", exact: true }).locator("a[data-link]").first();
    await link.evaluate((element, to) => {
      element.dataset.link = to;
      element.click();
    }, `#${encodeURIComponent(anchor)}`);
    await expect(heading).toBeInViewport();
  } finally {
    await context.close();
  }
});

test("search finds the demos it says it searches, and says a query with markup as written", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto("/start/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const field = page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true }).first();
    await field.click();
    await page.keyboard.type("Svala GT cockpit");
    await expect(page.getByRole("list", { name: "Search results" }).getByText("Svala GT cockpit", { exact: true })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("<b>AbsentType</b>");
    await expect(page.getByText("Nothing matches “<b>AbsentType</b>”. Try a type name, like ListView.", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("on a phone the footer's words wrap inside the page", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    // The footer's own: the hero says the same words.
    const tagline = page.getByRole("contentinfo").getByText("Malleable software, everywhere.", { exact: true }).filter({ visible: true });
    await tagline.scrollIntoViewIfNeeded();
    const box = await tagline.boundingBox();
    expect(box, "the tagline is laid out").toBeTruthy();
    expect(box.x, "its start").toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "its end, inside the window").toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});

test("a code block is its picture until the reader reaches for it, then runs beside its code, edits keep its state, and a broken edit keeps the last good result", { tag: "@gate" }, async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Tall enough that the first block's editor and its result stand
  // together without scrolling the page's own Flickable: at the look's
  // 17 px body the card starts near 860 and its picture, under the
  // code, ends past 1600.
  await page.setViewportSize({ width: 1440, height: 1800 });
  // The language overview's first block is a counter that runs on the
  // web; the first app's counter waits on Ljos.Controls there.
  // Since ljos-ui 2dafe70a the block is Main.ljos and counts with
  // plural(): one press reads "Pressed 1 time", so that is matched whole
  // and not as the start of "times".
  await page.goto("/language/overview/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  // Until the reader reaches for it, the block is its picture: the
  // compiler that runs it is not fetched for a reader who only reads.
  const picture = page.locator('img[src*="Examples/"][src$=".png"]').first();
  await expect(picture).toBeVisible();
  await expect(page.getByText("Pressed 0 times")).toHaveCount(0);
  // A press on the picture (the block's, over it) runs the example
  // in its place.
  await press(page, picture);
  await expect(page.getByText("Pressed 0 times").first()).toBeVisible({ timeout: 30_000 });
  await pressWords(page, "Pressed 0 times");
  await expect(page.getByText("Pressed 1 time", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  // Edit the code in its editor: the result takes the edit and
  // keeps its state.
  const editor = await codeEditor(page, "Edit Main.ljos");
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("// edited\n");
  await expect(page.getByText("Pressed 1 time", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  // A broken edit says why, and the last good result still stands.
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("Broken {");
  await expect(page.getByText(/Main\.ljos:\d+/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Pressed 1 time", { exact: true }).first()).toBeVisible();
  // The editor marks where, and says it is wrong to a screen reader,
  // pointing at the words that say why.
  await expect(editor.locator(".cm-lintRange-error").first()).toBeVisible();
  await expect(editor).toHaveAttribute("aria-invalid", "true");
  const why = await editor.getAttribute("aria-errormessage");
  await expect(page.locator(`[id="${why}"]`)).toContainText(/Main\.ljos:\d+/);
  // Edited, the toolbar says so and offers to put it back as written,
  // which takes the edits and the complaint away.
  const reset = page.getByRole("button", { name: "Reset this example to as written" });
  await expect(shown(page.getByText("Edited", { exact: true })).first()).toBeVisible();
  await press(page, reset);
  await expect(editor, "as written again").not.toContainText("Broken");
  await expect(editor).not.toContainText("// edited");
  await expect(reset, "nothing left to reset").toHaveCount(0);
  await expect(page.getByText(/Main\.ljos:\d+/), "nothing wrong to say").toHaveCount(0, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

// What an example shows of itself besides what it draws (observed.js),
// read as the strip under its stage reads it: plain functions, so the
// page is not needed to hold them.
function observed() {
  const source = readFileSync(new URL("../bundle/observed.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
  return new Function(`${source}\nreturn { lines, watch, unwatch, forget, say, reset, show, inspectFor, declared, written, shown, connectSignals, KEPT };`)();
}

test("an example's lines are kept, the last few, and told to who watches", () => {
  const o = observed();
  const told = [];
  const watcher = (lines) => told.push(lines.map((line) => line.message));
  o.watch("a", watcher);
  o.reset("a", ["as the build heard it"]);
  o.say("a", "log", "one");
  o.say("b", "log", "elsewhere");
  expect(told).toEqual([["as the build heard it"], ["as the build heard it", "one"]]);
  o.unwatch("a", watcher);
  for (let i = 0; i < o.KEPT + 5; i++) o.say("a", "warn", `line ${i}`);
  expect(o.lines("a")).toHaveLength(o.KEPT);
  expect(o.lines("a").at(-1)).toMatchObject({ level: "warn", message: `line ${o.KEPT + 4}` });
  expect(told, "one unwatched hears no more").toHaveLength(2);
});

test("an example's console says its lines as the page's does, and keeps them", () => {
  const o = observed();
  const printed = [];
  const page = { $console: (place) => ({ place, log: (...args) => printed.push([place, ...args]), debug() {}, info() {}, warn() {}, error() {} }) };
  const own = o.inspectFor("ex", page);
  expect(o.inspectFor("ex", page), "one per example, so the compiler bridges it once").toBe(own);
  own.$console(["Main.qml", 5, 28]).log("count", 3, [1, "two"]);
  expect(printed, "the page's console still prints it, where it was").toEqual([[["Main.qml", 5, 28], "count", 3, [1, "two"]]]);
  expect(o.lines("ex")).toMatchObject([{ level: "log", message: "count 3 [1, two]" }]);
});

test("an array that holds itself is said to, and the line it is in still prints", () => {
  const o = observed();
  const printed = [];
  const page = { $console: () => ({ log: (...args) => printed.push(args.length), debug() {}, info() {}, warn() {}, error() {} }) };
  const own = o.inspectFor("loop", page);
  const loop = [1];
  loop.push(loop);
  own.$console(["Main.qml", 1, 1]).log("it", loop, [loop]);
  expect(o.lines("loop")).toMatchObject([{ level: "log", message: "it [1, [circular]] [[1, [circular]]]" }]);
  expect(printed, "the page's console printed it too").toEqual([3]);
  expect(o.show([[1], [1]]), "the same array twice, side by side, is not a loop").toBe("[[1], [1]]");
});

// live.js as the page loads it, its imports answered by `pull`: what it
// does with the compiler, not the compiler. Its `Host` is a browser's
// (bundle/host.js), with no desktop.
function liveWith(pull) {
  const source = readFileSync(new URL("../bundle/live.js", import.meta.url), "utf8")
    .replace(/^\.pragma library\n/, "")
    .replace(/^\.import .*$/gm, "")
    .replace(/\bimport\(/g, "pull(");
  const gives = "setExample, compileWith, examples, keyFor, forget, sourceFor, reload, shown, stopped, diagnosticsFor";
  return new Function("pull", "Host", "Dress", `${source}\nreturn { ${gives} };`)(pull, { desktop: undefined }, { dressed: (made) => made });
}

// A block's files are those of the version its stage runs. Each compile is a
// trial until the stage has made what came of it, or could not: `settled`
// says of each, by its number, whether it was taken (null: not said yet).
test("a live block's compile is taken once its stage has made it, and refused when it has not", async () => {
  const settled = [];
  let hold = null;
  const compile = async () => {
    const mine = settled.push(null) - 1;
    await hold;
    // Said once, as the runtime takes it: the first word stands.
    return { component: () => mine, settle: (taken) => void (settled[mine] ??= taken) };
  };
  const answers = {
    "ljos-web/compiler": { createCompiler: () => ({ compile }) },
    "ljos-web/compiler/modules": { modules: {} },
    "ljos-web/codeblocks/parse": { exampleFiles: () => ({ files: {}, entry: "Main.qml" }) },
  };
  const live = liveWith((name) => Promise.resolve(answers[name] ?? {}));
  live.setExample("a", [{ name: "Main.qml", code: "Item {}" }]);
  // A stage as ShellLoader is one: `reload` asks its source again, and says
  // why what came was not made ("" also where another came before it).
  const stage = {
    source: "",
    why: "",
    reload: async () => {
      await stage.source();
      return stage.why;
    },
  };

  // The first: compiled is not made, and one that could not be is refused.
  stage.source = live.sourceFor("a");
  await stage.source();
  expect(settled, "compiled, and not yet on its stage").toEqual([null]);
  live.shown("a", false);
  expect(settled, "the stage could not make it").toEqual([false]);
  expect(await live.reload("a", stage)).toBe("");
  expect(settled, "the edit that mends it runs").toEqual([false, true]);
  stage.why = "no such type";
  expect(await live.reload("a", stage)).toBe("no such type");
  expect(settled, "an edit the stage could not make").toEqual([false, true, false]);
  stage.why = "";
  live.stopped("a");

  // One that is made.
  stage.source = live.sourceFor("a");
  await stage.source();
  live.shown("a", true);
  expect(settled.slice(3), "on its stage").toEqual([true]);

  // An edit while one compiles: what came of the older is not shown, though
  // its reload says nothing went wrong.
  let go;
  hold = new Promise((resolve) => (go = resolve));
  const [older, newer] = [live.reload("a", stage), live.reload("a", stage)];
  // What runs meanwhile failing on its stage says nothing of either.
  live.shown("a", false);
  go();
  await Promise.all([older, newer]);
  expect(settled.slice(4), "the newest is the one that runs").toEqual([false, true]);

  // Stopped as an edit compiles, or once it has and before it is made: it
  // never comes on the stage.
  hold = new Promise((resolve) => (go = resolve));
  const compiling = live.reload("a", stage);
  live.stopped("a");
  go();
  await compiling;
  expect(settled.slice(6), "stopped while it compiled").toEqual([false]);
  stage.source = live.sourceFor("a");
  await stage.source();
  live.stopped("a");
  live.shown("a", true);
  expect(settled.slice(7), "stopped before it was made").toEqual([false]);

  // A block that has gone, likewise, and what its stage says then is no one's.
  stage.source = live.sourceFor("a");
  await stage.source();
  live.forget("a");
  live.shown("a", true);
  expect(settled.slice(8), "gone before it was made").toEqual([false]);
});

// A block that has gone asks for its example no more: the page lets go of the
// example's files, where it had been given any, once nothing that compiles
// still stands on them.
test("a live block that has gone lets its example's files go", async () => {
  const released = [];
  const compiles = [];
  let hold = null;
  let answer = { component: () => {}, settle: () => {} };
  const compile = async (request) => {
    compiles.push(request);
    await hold;
    return answer;
  };
  const answers = {
    "ljos-web/compiler": { createCompiler: () => ({ compile }), release: (root, missing) => released.push([root, missing]) },
    "ljos-web/compiler/modules": { modules: {} },
    "ljos-web/codeblocks/parse": { exampleFiles: () => ({ files: {}, entry: "Main.qml" }), displayPosition: () => ({ index: 0, line: 1 }) },
  };
  const asked = [];
  const live = liveWith((name) => {
    asked.push(name);
    return Promise.resolve(answers[name] ?? {});
  });
  const turn = () => new Promise((resolve) => setTimeout(resolve));
  const block = (id) => {
    live.setExample(id, [{ name: "Main.qml", code: "Item {}" }]);
    return live.sourceFor(id);
  };

  block("read");
  live.forget("read");
  live.forget("read");
  await turn();
  expect([asked, released], "one nobody ran loads no compiler to say so").toEqual([[], []]);

  // By the `missing` its project was given, which says the project is its.
  const ran = block("ran");
  await ran();
  await ran();
  live.shown("ran", true);
  expect(compiles[1].missing, "every version's").toBe(compiles[0].missing);
  expect(released).toEqual([]);
  live.forget("ran");
  await turn();
  expect(released.splice(0)).toEqual([["ljos-example://ran/", compiles[0].missing]]);

  // Gone as two compile: once the last has come, whatever comes of it.
  for (const [id, comes] of [["late", answer], ["wrong", { diagnostics: [{ message: "no such type" }] }]]) {
    answer = comes;
    const goes = [];
    const late = block(id);
    const both = [];
    for (let at = 0; at < 2; at++) {
      hold = new Promise((resolve) => goes.push(resolve));
      both.push(late().catch(() => {}));
      await turn();
    }
    live.forget(id);
    goes[0]();
    await both[0];
    await turn();
    expect(released, `${id}: the other still compiles`).toEqual([]);
    goes[1]();
    await both[1];
    await turn();
    expect(released.splice(0), id).toEqual([[`ljos-example://${id}/`, compiles.at(-1).missing]]);
    expect(live.diagnosticsFor(id, 0), "and nothing of it is kept").toEqual([]);
    hold = null;
  }
});

test("blocks that compile while the compiler loads get all its modules, and a load that failed is tried again", async () => {
  const asked = [];
  let refuse = true;
  const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 20));
  const live = liveWith((name) => {
    asked.push(name);
    if (name === "ljos-web/compiler") return Promise.resolve({ createCompiler: ({ modules }) => ({ compile: modules }) });
    if (name === "ljos-web/compiler/modules") return refuse ? Promise.reject(new Error("offline")) : later({ modules: { "ljos-web/QtQuick": "page" } });
    return Promise.resolve({});
  });
  live.setExample("a", []);
  live.setExample("b", [], "", "", "", null, "", (namespace) => namespace);
  await expect(live.compileWith(live.examples.a), "the failed load is said").rejects.toThrow("offline");
  refuse = false;
  const [a, b] = await Promise.all([live.compileWith(live.examples.a), live.compileWith(live.examples.b)]);
  for (const modules of [a, b]) {
    expect(Object.keys(modules)).toEqual(expect.arrayContaining(["ljos-web/QtQuick", "ljos-web/QtQuick/Controls", "ljos-web/Ljos/Design"]));
  }
  expect(Object.keys(b), "an inspected example has its own inspect").toContain("ljos-web/inspect");
  expect(Object.keys(a)).not.toContain("ljos-web/inspect");
  expect(asked.filter((name) => name === "ljos-web/compiler"), "loaded again after it failed, then once for both").toHaveLength(2);
  expect(await live.compileWith(live.examples.a), "an example keeps its compiler").toBe(a);
});

// Ljós's modules that are QML (its controls, Ljos.Design, the
// Observer, and its looks of its API, `controls/` and `looks/` of the
// runtime) come only with a page built with them, which gives them to
// its compiler (`createCompiler({ modules })`): a live block that
// imports one compiles here as natively. A look's `impl` is the look's
// own, which its QML imports, not a module a reader's example names.
function ljosQmlModules() {
  const found = new Set();
  const walk = (root, folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(root, join(folder, entry.name));
      else if (entry.name === "qmldir") found.add(relative(root, folder).split(sep).join("/"));
    }
  };
  for (const root of [CONTROLS, LOOKS]) walk(root, join(root, "Ljos"));
  return [...found].filter((module) => !module.endsWith("/impl")).sort();
}

test("a live block compiles against every module of Ljós's that is QML, each loaded only when one asks", async () => {
  const asked = [];
  const live = liveWith((name) => {
    asked.push(name);
    if (name === "ljos-web/compiler") return Promise.resolve({ createCompiler: ({ modules }) => ({ compile: modules }) });
    if (name === "ljos-web/compiler/modules") return Promise.resolve({ modules: {} });
    return Promise.resolve({});
  });
  live.setExample("a", []);
  const modules = await live.compileWith(live.examples.a);
  const wanted = ljosQmlModules();
  expect(wanted, "the runtime holds Ljós's QML and its looks").toEqual(expect.arrayContaining(["Ljos/Controls", "Ljos/Controls/Material", "Ljos/Observer"]));
  expect(Object.keys(modules).filter((name) => name.startsWith("ljos-web/Ljos/")).sort()).toEqual(wanted.map((module) => `ljos-web/${module}`));
  expect(asked.filter((name) => name.startsWith("ljos-web/Ljos/")), "none is loaded before a block imports it").toEqual([]);
});

// Two blocks of the same code have the same hash: each is kept by a key
// of its own, and what a block that has gone kept goes with it.
test("blocks of the same code are kept apart, and a block that goes takes what it kept", () => {
  const live = liveWith(() => Promise.resolve({}));
  const o = observed();
  const [a, b] = [live.keyFor("761d32fb"), live.keyFor("761d32fb")];
  expect(a, "two keys for one code").not.toBe(b);
  live.setExample(a, [{ name: "Main.qml", code: "Item {}" }]);
  live.setExample(b, [{ name: "Main.qml", code: "Item {}" }]);
  o.reset(a, []);
  o.reset(b, []);
  const told = [];
  o.watch(b, (lines) => told.push(lines.length));
  o.say(a, "log", "only a's");
  expect(o.lines(b), "b heard nothing of a").toEqual([]);
  expect(told).toEqual([]);
  const page = { $console: () => ({ log() {}, debug() {}, info() {}, warn() {}, error() {} }) };
  const own = o.inspectFor(a, page);
  o.forget(a);
  live.forget(a);
  expect(o.lines(a), "a's lines went with it").toEqual([]);
  expect(o.inspectFor(a, page), "and its console").not.toBe(own);
  expect(Object.keys(live.examples), "and its example").toEqual([b]);
});

test("a root's own properties and signals are read from what declared them, and its signals are said as they fire", () => {
  const o = observed();
  const handlers = [];
  const signal = { connect: (fn) => handlers.push(fn), disconnect: (fn) => handlers.splice(handlers.indexOf(fn), 1) };
  const root = {
    $props: { $levels: [{ $declare: { properties: { total: 0 }, signals: ["ping"] } }, { $declare: [{ properties: { total: 0, label: "" }, signals: [] }] }] },
    ping: signal,
  };
  expect(o.declared(root)).toEqual({ properties: ["total", "label"], signals: ["ping"] });
  expect(o.declared({}), "a root made by no file of the example's declares nothing").toEqual({ properties: [], signals: [] });
  const disconnect = o.connectSignals("sig", root);
  handlers.forEach((fn) => fn(3, "start"));
  handlers.forEach((fn) => fn(4, [5, 6]));
  expect(o.lines("sig")).toMatchObject([
    { level: "signal", message: "ping(3, start)" },
    { level: "signal", message: "ping(4, [5, 6])" },
  ]);
  disconnect();
  expect(handlers, "stopped, it listens no more").toEqual([]);
});

// A root that declares nothing of its own (a Rectangle as the example
// wrote it) still has a strip: what its example wrote on it, as it is
// now, never its handlers, what it holds, or the type's own files'.
test("a root that declares nothing shows what its example wrote on it, not its handlers or what it holds", () => {
  const o = observed();
  const child = { $props: {} };
  const root = {
    $props: {
      $levels: [
        { radius: 4, implicitWidth: 10 },
        { width: 120, objectName: "panel", color: { toString: () => "#ff0000" }, onWidthChanged: () => {}, children: [child], anchor: child, $is: true },
      ],
    },
    radius: 4,
    implicitWidth: 10,
    width: 120,
    objectName: "panel",
    color: { toString: () => "#ff0000" },
    onWidthChanged: () => {},
    children: [child],
    anchor: child,
  };
  expect(o.written(root)).toEqual(["width", "objectName", "color"]);
  expect(o.shown(root), "with nothing declared, what was written").toEqual(["width", "objectName", "color"]);
  root.$props.$levels.push({ $declare: { properties: { total: 0 }, signals: [] } });
  expect(o.shown(root), "what it declares, when it declares anything").toEqual(["total"]);
  expect(o.written({ $props: { $levels: [{ radius: 4 }, {}] }, radius: 4 }), "an example that writes nothing: the type's own").toEqual(["radius"]);
  expect(o.written({}), "a root of no file's").toEqual([]);
});

// The build's own run of an example is what its strip says until the
// reader runs it: true with no script at all.
test("an example's strip says what the build's run of it logged, with no script", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: BUILD_SIZE });
  const page = await context.newPage();
  await page.goto("/ui/items/");
  await expect(shown(page.getByText("› hit: under", { exact: true })).first()).toBeVisible();
  await context.close();
});

// Run, Edit and Reset sit in a toolbar between the code and the stage,
// never over what the example draws; once it runs, its strip shows its
// root's own properties as they are.
test("an example's toolbar stands clear of its stage, and its strip shows what it holds once run", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1600 });
  await page.goto("/language/signals-and-handlers/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const picture = page.locator('img[alt="What this example draws"]').first();
  const run = page.getByRole("button", { name: "Run this example" }).first();
  await run.scrollIntoViewIfNeeded();
  const [toolbar, stage] = [await run.boundingBox(), await picture.boundingBox()];
  expect(toolbar.y + toolbar.height, "Run is above the window, not on it").toBeLessThanOrEqual(stage.y);
  await expect(page.getByRole("button", { name: "Reset this example to as written" }), "nothing to reset before an edit").toHaveCount(0);
  await press(page, run);
  await expect(page.getByRole("button", { name: "Stop this example" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(shown(page.getByText("total: 3", { exact: true })).first(), "its own property, as its run left it").toBeVisible({ timeout: 30_000 });
});

test("a block whose first edit does not compile stays its picture and says why", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1600 });
  await page.goto("/language/overview/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const picture = page.locator('img[src*="Examples/"][src$=".png"]').first();
  await expect(picture).toBeVisible();
  // The first thing the reader does is break it: nothing has run, so
  // there is no last good result, and the build's picture stands.
  await codeEditor(page, "Edit Main.ljos");
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("Broken {");
  await expect(page.getByText(/Main\.ljos:\d+/).first()).toBeVisible({ timeout: 30_000 });
  await expect(picture).toBeVisible();
  // Its toolbar does not go on Starting: it offers to stop, back to
  // the picture, and Edit takes the reader to the code to mend.
  const stop = page.getByRole("button", { name: "Stop this example" });
  await expect(stop, "the toolbar offers to stop").toHaveCount(1);
  await expect(page.getByRole("button", { name: "Starting this example…" }), "no Starting that never ends").toHaveCount(0);
});

test("an editor goes with its page: the next page keeps none of its views or listeners", async ({ page }) => {
  // CodeMirror listens on the document until its view is destroyed:
  // the count of those listeners is what a view left behind would show.
  await page.addInitScript(() => {
    const live = (globalThis.__selectionListeners = new Set());
    const add = Document.prototype.addEventListener;
    const remove = Document.prototype.removeEventListener;
    Document.prototype.addEventListener = function (type, listener, options) {
      if (type === "selectionchange") live.add(listener);
      return add.call(this, type, listener, options);
    };
    Document.prototype.removeEventListener = function (type, listener, options) {
      if (type === "selectionchange") live.delete(listener);
      return remove.call(this, type, listener, options);
    };
  });
  const listening = () => page.evaluate(() => globalThis.__selectionListeners.size);
  await page.setViewportSize({ width: 1440, height: 1600 });
  // A page whose blocks run on the web, as the one above.
  await page.goto("/language/overview/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const before = await listening();
  await codeEditor(page, "Edit Main.ljos");
  expect(await listening()).toBeGreaterThan(before);
  await press(page, page.getByText("MCP Servers for Agents", { exact: true }).first());
  await page.waitForURL("**/start/mcp/");
  await expect(page.getByText("Two servers, one model", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".cm-editor")).toHaveCount(0);
  await expect.poll(listening).toBe(before);
});

test("a reader who moves on while the editor loads keeps their focus where they took it", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(/\/assets\/attach-[^/]*\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 1600 });
  // A page whose blocks run on the web, as the one above.
  await page.goto("/language/overview/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  // In with a press, and on with Tab before the editor has come.
  await page.getByRole("textbox", { name: "Edit Main.ljos" }).first().click();
  await page.keyboard.press("Tab");
  await page.evaluate(() => (window.away = document.activeElement));
  release();
  const editor = page.locator('.cm-content[aria-label="Edit Main.ljos"]');
  await expect(editor).toHaveCount(1, { timeout: 30_000 });
  await expect(editor).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement === window.away)).toBe(true);
});

// The compiler is 4 MB of wasm, and the text a reader is first shown is
// what the page already holds compiled (the Pantry's own shell) or
// pictured (a code block's result): it is fetched once a reader edits,
// and not before.
for (const [route, fallback, name] of [
  ["/", "The Corner Pantry", "Edit the Pantry's Shell.ljos"],
  ["/language/overview/", null, "Edit Main.ljos"],
]) {
  test(`${route} fetches the compiler only once a reader edits`, async ({ page }) => {
    const compilers = [];
    page.on("request", (request) => /ljos_web_compiler[^/]*\.wasm$/.test(new URL(request.url()).pathname) && compilers.push(request.url()));
    await page.setViewportSize({ width: 1440, height: 1600 });
    await page.goto(route);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    if (fallback) await expect(page.getByText(fallback, { exact: true })).toBeVisible();
    // Past the debounce of any edit the page might think it had.
    await page.waitForTimeout(1500);
    expect(compilers, "the compiler, before an edit").toEqual([]);
    await codeEditor(page, name);
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n// mine\n");
    await expect.poll(() => compilers.length, { message: "the compiler, once edited", timeout: 30_000 }).toBeGreaterThan(0);
  });
}

test("with JavaScript off a runnable block is its code beside a picture of its result", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: BUILD_SIZE });
  try {
    const page = await context.newPage();
    await page.goto("/language/overview/");
    // The code stands in its editor field, readable as written.
    await expect(page.getByRole("textbox", { name: "Edit Main.ljos" }).first()).toContainText("property int count: 0");
    // The stage's picture: the example's prerendered result as an
    // image in the page, not words promising one.
    const pictured = shown(page.locator('img[src*="Examples/"][src$=".png"]')).first();
    await expect(pictured).toBeVisible();
    await pictured.scrollIntoViewIfNeeded();
    await expect.poll(() => pictured.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
  } finally {
    await context.close();
  }
});

test("light and dark are the reader's", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/start/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  // The header's own ground, above its controls (each 40 high in its
  // 64), where nothing else covers it whatever the header holds.
  const ground = () => page.evaluate(() => getComputedStyle(document.elementFromPoint(700, 4)).backgroundColor);
  const before = await ground();
  expect(before).not.toBe("rgba(0, 0, 0, 0)");
  await page.getByRole("button", { name: "Use the dark theme" }).click();
  await expect(page.getByRole("button", { name: "Use the light theme" })).toBeVisible();
  await expect.poll(ground).not.toBe(before);
});

// How many shells the Pantry demo has applied: its pantry-live.js
// counts each apply as it starts, so a second one shows at once,
// not only when its compile lands. It counts only on a page the
// test has opted in, by putting `__ljosTest` there before the page
// loads; a visitor's page has no such object.
const applies = (page) => page.evaluate(() => globalThis.__ljosTest.pantryApplies);

// Where the reset probes' page keeps its time: stopped before the
// page exists, so nothing the test does waits on wall time passing.
const HELD_AT = Date.UTC(2026, 0, 1);

// In a held page, time moves only when the test moves it. One step
// past the editor's debounce runs each timer that falls due in it
// once, so an apply still armed has started when this returns.
const pastDebounce = (page) => page.clock.fastForward(1000);

// And what the page is waiting on (a compile, a frame) lands a
// step at a time, each step running what has fallen due, until the
// test sees it.
async function shownInHeldTime(page, locator) {
  await expect
    .poll(
      async () => {
        await page.clock.fastForward(50);
        return locator.isVisible();
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

// The same, for what leaves the page.
async function goneInHeldTime(page, locator, message) {
  await expect
    .poll(
      async () => {
        await page.clock.fastForward(50);
        return locator.count();
      },
      { message, timeout: 30_000 },
    )
    .toBe(0);
}

// Shift+Tab walks back from the editor through the scene's tab stops
// and Return presses each, until one applies: that one is Reset. How
// many stops lie between is the page's business. A press that
// applies does so as it is handled, so the count says at once.
async function resetFromKeyboard(page, before) {
  for (let n = 0; n < 12; n++) {
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    if ((await applies(page)) > before) return;
  }
  expect(await applies(page), "Shift+Tab from the editor reaches Reset, and Return resets").toBeGreaterThan(before);
}

// The Pantry's stage: where the running app stands, under whichever
// shell. A shell's button is looked for there and nowhere else, and
// must be the only one of its name, so a shell that grows a second
// fails here instead of having the wrong one pressed.
async function stageButton(page, name) {
  const button = page.getByRole("group", { name: "The Pantry, running" }).getByRole("button", { name });
  await expect(button, `one "${name}" on the Pantry's stage`).toHaveCount(1);
  return button;
}

// A visitor's own shell over the Pantry's blocks: its own title, the
// basket, one button that adds tea, the status and the note.
const MY_SHELL = [
  "import Ljos.Ui",
  "import Ljos.Layout",
  "import Pantry",
  "",
  "Rectangle {",
  "    width: 480",
  "    height: 400",
  '    fill: "#241a10"',
  "    Column {",
  "        x: 18",
  "        y: 14",
  "        spacing: 12",
  '        Text { text: "My Pantry"; color: "#f0ead8"; font.size: 24 }',
  "        Basket { id: basket; width: 444 }",
  "        Row {",
  "            spacing: 10",
  '            Rectangle { width: 140; height: 58; radius: 8; fill: "#232839"',
  '                Text { x: 10; y: 8; color: "#e8eaf0"; font.size: 15; text: "Tea" }',
  '                PointerArea { anchors.fill: parent; Accessible.name: "Add tea"; Accessible.role: Accessible.Button; onClicked: basket.addTea() } }',
  "        }",
  "        StatusSlot {}",
  "        Note { id: note; width: 444 }",
  "    }",
  "}",
  "",
].join("\n");

test("the flagship: rewrite the Pantry's shell and its state survives", { tag: "@gate" }, async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await expect(page.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  await (await stageButton(page, "Add tea")).click();
  await expect(page.getByText("1 in the basket · £3.50").first()).toBeVisible();

  // The note is a bare TextInput with a drawn placeholder (Pantry/
  // Note.ljos): typed into, the placeholder goes; and it is a tab stop,
  // so a reader on keys comes back to it from the stop before it.
  const stage = page.getByRole("group", { name: "The Pantry, running" });
  const note = stage.getByRole("textbox", { name: "Note for the baker" });
  const placeholder = stage.getByText("Note for the baker…", { exact: true });
  await expect(placeholder).toBeVisible();
  await note.fill("Two loaves, please");
  await expect(note).toHaveValue("Two loaves, please");
  await expect(placeholder).toBeHidden();
  await page.keyboard.press("Shift+Tab");
  await expect(note, "the stop before the note has the keys").not.toBeFocused();
  await page.keyboard.press("Tab");
  await expect(note, "Tab comes back to the note").toBeFocused();

  const editor = await codeEditor(page, "Edit the Pantry's Shell.ljos");
  const app = APP_SHELL;
  await replaceEditor(page, editor, MY_SHELL);
  await expect(page.getByText("My Pantry", { exact: true })).toBeVisible({ timeout: 30_000 });
  // What the app held, it still holds — and still works.
  await expect(page.getByText("1 in the basket · £3.50").first()).toBeVisible();
  await expect(note, "the note keeps what was typed across the shell").toHaveValue("Two loaves, please");
  await expect(placeholder).toBeHidden();
  await (await stageButton(page, "Add tea")).click();
  await expect(page.getByText("2 in the basket · £7.00").first()).toBeVisible();

  // A broken shell is refused with what broke and where, and the
  // running shell stands; the next good edit takes over again.
  await replaceEditor(page, editor, "import Ljos.Ui\nimport Pantry\n\nRectangle {\n    Basket {\n}\n");
  await expect(page.getByText(/Shell\.ljos:\d+:\d+:/)).toBeVisible({ timeout: 30_000 });
  await expect(editor.locator(".cm-lintRange-error").first()).toBeVisible();
  await expect(editor).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("My Pantry", { exact: true })).toBeVisible();
  await expect(page.getByText("2 in the basket · £7.00").first()).toBeVisible();

  await replaceEditor(page, editor, MY_SHELL.replace('"My Pantry"', '"Fixed Again"'));
  await expect(page.getByText("Fixed Again", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(editor.locator(".cm-lintRange-error")).toHaveCount(0);
  await expect(page.getByText("2 in the basket · £7.00").first()).toBeVisible();

  // Undoing back to the app's own text applies like any edit: the
  // guard compares with the text last applied, not with the app's
  // shell forever.
  await replaceEditor(page, editor, app);
  await expect(page.getByText("The Corner Pantry", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("2 in the basket · £7.00").first()).toBeVisible();
  // A broken edit refused, then undone: the refusal clears and
  // the good shell stands again.
  await replaceEditor(page, editor, "import Ljos.Ui\nimport Pantry\n\nRectangle {\n    Basket {\n}\n");
  await expect(page.getByText(/Shell\.ljos:\d+:\d+:/)).toBeVisible({ timeout: 30_000 });
  await replaceEditor(page, editor, app);
  await expect(page.getByText("The Corner Pantry", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Shell\.ljos:\d+:\d+:/)).toHaveCount(0);
});

// Reset restores the app's shell, its source and its words, in one
// apply, by a press and from the keyboard, and stops an edit still
// waiting on the debounce. It does so over what a visitor has made:
// their own shell standing, and a basket two shells have filled,
// which the reset keeps. The count is read against time only the
// test moves: the page's clock stops before the page opens, so the
// debounce a fill arms is still armed when the reset comes, on any
// runner, and moves on only by fastForward.
test("Reset applies the app's shell once over the visitor's, keeps the basket, and stops an edit still waiting to apply", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    await context.clock.pauseAt(HELD_AT);
    await context.addInitScript(() => {
      globalThis.__ljosTest = { pantryApplies: 0 };
    });
    const page = await context.newPage();
    await page.goto("/");
    await shownInHeldTime(page, page.locator('#app[data-ljos-hydrated="true"]'));
    await shownInHeldTime(page, page.getByText("The Corner Pantry", { exact: true }));
    // Loading the demo applies nothing: the app's shell the build
    // compiled stands until the visitor's first edit, and the demo's
    // own writing into the editor arms nothing: past the debounce it
    // is still none.
    await pastDebounce(page);
    expect(await applies(page), "loading the demo applies no shell").toBe(0);
    await (await stageButton(page, "Add tea")).click();
    await shownInHeldTime(page, page.getByText("1 in the basket · £3.50").first());

    const editor = await codeEditor(page, "Edit the Pantry's Shell.ljos");
    const app = APP_SHELL;
    const typed = app.replace('"The Corner Pantry"', '"Never Landed"');
    const resetWords = page.getByText("Reset", { exact: true });
    // The visitor's shell lands over the basket the app's shell
    // filled, and shows it.
    let basket = "1 in the basket · £3.50";
    const landedEdit = async () => {
      await replaceEditor(page, editor, MY_SHELL);
      await pastDebounce(page);
      await shownInHeldTime(page, page.getByText("My Pantry", { exact: true }));
      await shownInHeldTime(page, page.getByText(basket).first());
    };
    // After a reset the editor holds the app's shell, the stage shows
    // it and not the visitor's, and the basket is as the visitor left
    // it.
    const resetStands = async () => {
      await shownInHeldTime(page, page.getByText("The Corner Pantry", { exact: true }));
      // CodeMirror writes only the lines near the window into the page,
      // so the app's shell is known by its name near its top, where the
      // visitor's has none: its title is further down than that.
      await expect(editor, "the reset puts the app's shell back in the editor").toContainText('objectName: "appShell"');
      await expect(editor, "and none of the visitor's").not.toContainText("My Pantry");
      await goneInHeldTime(page, page.getByText("My Pantry", { exact: true }), "the visitor's shell is gone from the stage");
      await shownInHeldTime(page, page.getByText(basket).first());
    };

    // The visitor's shell, and a second tea added through its own
    // button: the basket now holds what two shells put there.
    await landedEdit();
    await (await stageButton(page, "Add tea")).click();
    basket = "2 in the basket · £7.00";
    await shownInHeldTime(page, page.getByText(basket).first());

    // A press on Reset, after an edit has landed. The reset's own
    // writing into the editor is not an edit: the guard compares the
    // text, so whenever the change is heard, what the demo wrote
    // itself restarts nothing.
    let before = await applies(page);
    await resetWords.scrollIntoViewIfNeeded();
    await pressWords(page, "Reset");
    expect(await applies(page), "a press on Reset applies the app's shell").toBe(before + 1);
    await pastDebounce(page);
    expect(await applies(page), "the reset's own write into the editor applies nothing more").toBe(before + 1);
    await resetStands();

    // A visitor's edit after a reset still applies; then Return on
    // Reset, which runs outside any flush, so the change is heard
    // during the assignment itself. It still applies once. The
    // accessible press action takes this same path; Playwright has
    // no assistive-technology client to press it with, so the
    // keyboard stands for both.
    await landedEdit();
    await editor.click();
    before = await applies(page);
    await resetFromKeyboard(page, before);
    expect(await applies(page), "Return on Reset applies the app's shell").toBe(before + 1);
    await pastDebounce(page);
    expect(await applies(page), "the reset's own write into the editor applies nothing more").toBe(before + 1);
    await resetStands();

    // Typing, then resetting inside the debounce, by a press and from
    // the keyboard: the armed apply is stopped, the reset applies
    // once, and the typed edit never lands.
    before = await applies(page);
    await replaceEditor(page, editor, typed);
    // Measured after the fill, which may scroll the page.
    await resetWords.scrollIntoViewIfNeeded();
    await pressWords(page, "Reset");
    expect(await applies(page), "a press on Reset, with an edit pending, applies the app's shell").toBe(before + 1);
    await pastDebounce(page);
    expect(await applies(page), "the reset stopped the typed edit's debounce").toBe(before + 1);
    await resetStands();
    await expect(page.getByText("Never Landed", { exact: true })).toHaveCount(0);

    before = await applies(page);
    await replaceEditor(page, editor, typed);
    await resetFromKeyboard(page, before);
    expect(await applies(page), "Return on Reset, with an edit pending, applies the app's shell").toBe(before + 1);
    await pastDebounce(page);
    expect(await applies(page), "the reset stopped the typed edit's debounce").toBe(before + 1);
    await resetStands();
    await expect(page.getByText("Never Landed", { exact: true })).toHaveCount(0);

    // The app's shell, back, works on the basket it kept.
    await (await stageButton(page, "Add tea")).click();
    await shownInHeldTime(page, page.getByText("3 in the basket · £10.50").first());
  } finally {
    await context.close();
  }
});

// A reader who selects all in the Pantry's shell and types over it
// replaces the whole shell, the lines CodeMirror has not drawn too. The
// editor grows with its text and the page scrolls it, so a reader in
// the editor's middle has neither of its ends drawn (#367: a DOM fill
// from there kept the 56 lines above the drawn ones).
test("typed over a select-all, the Pantry's shell is replaced whole, its undrawn lines too", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await expect(page.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  const editor = await codeEditor(page, "Edit the Pantry's Shell.ljos");
  // The reader wheels the page to the shell's middle and clicks there:
  // CodeMirror also draws the lines that hold the caret.
  const box = await editor.boundingBox();
  const { height } = page.viewportSize();
  await page.mouse.move(box.x + box.width / 2, height / 2);
  await page.mouse.wheel(0, box.y + box.height / 2 - height / 2);
  await expect.poll(async () => (await editor.boundingBox()).y, { message: "the page wheeled to the shell's middle" }).toBeLessThan(0);
  await page.mouse.click(box.x + box.width / 2, height / 2);
  const ends = () => editor.evaluate((content) => [content.firstElementChild, content.lastElementChild].map((end) => end?.classList.contains("cm-gap") ?? false));
  await expect.poll(ends, { message: "from the editor's middle, neither of its ends is drawn" }).toEqual([true, true]);
  await replaceEditor(page, editor, MY_SHELL);
  await expect(page.getByText("My Pantry", { exact: true })).toBeVisible({ timeout: 30_000 });
});

// The count is the test's, never the visitor's: a page loaded with
// no `__ljosTest` put there first runs the demo and holds no global
// of the demo's.
test("a visitor's front page holds no test hook", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  // The basket answers in the app's own shell, as the build made it.
  await (await stageButton(page, "Add tea")).click();
  await expect(page.getByText("1 in the basket · £3.50").first()).toBeVisible();
  // An edit applies a shell, the path that would count.
  await replaceEditor(page, await codeEditor(page, "Edit the Pantry's Shell.ljos"), MY_SHELL);
  await expect(page.getByText("My Pantry", { exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => ["__ljosTest", "ljosPantryApplies"].filter((name) => name in globalThis))).toEqual([]);
});

// What stands in a demo's frame: a scene it draws, its picture, or for a
// demo drawn as the page is (`drawn`, its own words) the app itself,
// shown (the page keeps no hidden render once it runs, and a canvas of
// another part does not count), between the demo's heading and what
// comes after it on the page.
// A demo's Run pressed, as a reader presses it.
async function runDemo(page, name) {
  const button = page.getByRole("button", { name });
  await expect(button, `"${name}" is on the page`).toBeAttached();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await expect(button, `"${name}" goes once the demo runs`).toBeHidden({ timeout: 30_000 });
}

async function demoIn(page, heading, picture, next, drawn = null) {
  const top = (await heading.boundingBox()).y;
  const bottom = next ? (await next.boundingBox()).y : Infinity;
  const stands = page.locator(`canvas, img[src$="${picture}"]`);
  const boxes = await shown(drawn ? stands.or(page.getByText(drawn, { exact: true })) : stands).evaluateAll((all) => all.map((node) => node.getBoundingClientRect()).map((box) => ({ y: box.y, width: box.width, height: box.height })));
  return boxes.filter((box) => box.y > top && box.y < bottom && box.width > 0 && box.height > 0).length;
}

test("the landing's showcase demo stands in its slot", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await expect(page.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  // The landing's showcase is the watch, made once the reader presses
  // its Run: drawn where the browser can draw it, its picture where it
  // cannot, and its picture, with the button under it, until then.
  const run = shown(page.getByText("See it run", { exact: true }));
  await run.scrollIntoViewIfNeeded();
  // Its slot is in the section the heading names: beside the words on a
  // wide page, so level with them, and under them on a phone.
  const section = shown(page.getByRole("region", { name: "See it run", exact: true }));
  const picture = shown(section.locator('img[src*="pictures/demo-watch"]')).first();
  await expect(picture, "the watch's picture stands in the slot before Run").toBeVisible({ timeout: 30_000 });
  const stands = shown(section.locator('canvas, img[src*="pictures/demo-watch"]')).first();
  // Asked as the page asks (Nav.canRun "webgl2"), not by what stands:
  // the picture stands before the frame may run as well as after.
  const runs = await page.evaluate(() => typeof WebGL2RenderingContext === "function" && typeof OffscreenCanvas === "function");
  if (runs) await runDemo(page, "Run the watch");
  else await expect(page.getByRole("button", { name: "Run the watch" }), "where it cannot run, there is no Run").toHaveCount(0);
  await expect(stands, "the watch stands in its slot").toBeVisible({ timeout: 30_000 });
  // Made, it is the watch: its software's keys, and its view in 3D.
  if (runs) {
    await expect(section.getByRole("button", { name: "Side button" }), "the watch's software runs in the slot").toBeVisible({ timeout: 30_000 });
    // Its first frames may be the JS renderer's, handing over to wgpu's
    // canvas: for that moment there are two.
    await expect(section.locator("canvas.qq-view3d").first(), "the watch in 3D stands beside it").toBeVisible({ timeout: 30_000 });
  }
});

// A page of its own, apart from the landing. Each demo is paused once
// it is seen, as a reader moving on leaves it: one drawing in software
// (a browser with no GPU) takes the page's every frame, and the next
// demo's steps would wait behind it.
test("every showcase demo stands in its slot on the demos page", async ({ page }) => {
  await page.goto("/demos/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  // Each framed demo is made once its Run is pressed, so the
  // reader scrolls to it and presses it, as a reader would; what it
  // shows is in its own frame, and what it says is on screen. The
  // whole app, the motion demo and the Lottie demo draw as the page does, so once one
  // runs its frame holds its own words, not a canvas, and its picture
  // is gone.
  const demos = [
    ...proDemos.map((demo) => [demo.card, null, null]),
    ["Lottie animations", "demo-lottie.webp", "Genie (plays once)", "Dance (loops)", "Run the Lottie demo"],
    ["3D you can orbit", "demo-orbit.webp", "Drag to orbit · scroll or pinch to zoom", null, "Run the 3D demo"],
    ["A shader effect", "demo-shader.webp", "Drag to swirl the light · tap for a ripple", null, "Run the shader demo"],
    ["A whole app", "demo-app.webp", "Field guide", "Field guide", "Run the field guide"],
    ["Springs you drag", "demo-motion.webp", "Drag the ring · three springs chase it", "Snappy", "Run the motion demo"],
  ];
  const headingOf = (title) => shown(page.getByText(title, { exact: true }));
  for (const [index, [title, picture, inside, drawn, label]] of demos.entries()) {
    const heading = headingOf(title);
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeVisible();
    if (!picture) continue;
    await runDemo(page, label);
    const next = demos[index + 1] ? headingOf(demos[index + 1][0]) : null;
    await expect.poll(() => demoIn(page, heading, picture, next, drawn), { timeout: 30_000, message: `${title} stands in its frame` }).toBeGreaterThan(0);
    await shown(page.getByText(inside)).first().scrollIntoViewIfNeeded({ timeout: 30_000 });
    await expect(shown(page.getByText(inside)).first()).toBeVisible();
    const pause = page.getByRole("button", { name: label.replace(/^Run /, "Pause ") });
    await pause.click();
    await expect(page.getByRole("button", { name: label.replace(/^Run /, "Resume ") }), `${title} paused offers to resume`).toBeVisible();
  }
});

test("the demos page reads with JavaScript off: its words and pictures stand", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: BUILD_SIZE });
  try {
    const page = await context.newPage();
    await page.goto("/demos/");
    await expect(shown(page.getByText("Live demos", { exact: true })).first()).toBeVisible();
    await expect(shown(page.getByText("Lottie animations", { exact: true }))).toBeVisible();
    await expect(shown(page.getByText(/complete Ljós app that passes ljos check/))).toBeVisible();
  } finally {
    await context.close();
  }
});
