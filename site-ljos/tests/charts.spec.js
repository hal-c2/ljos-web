// The charts page (features/charts.feature): every chart of Ljos.Charts
// as Ljós code the page writes from its knobs, compiled in the page and
// drawn; each chart's code open to edit and run; a chart of many points
// that keeps moving, slower and never still with less motion asked for;
// and the charts' bench, its numbers as measured.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { chartsDir } from "../scripts/charts-dir.mjs";
import { benchOf } from "../scripts/charts.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(here, "dist");
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}charts/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
// The charts the page shows, by the name of each one's section.
const KINDS = ["Line", "Area", "Bar", "Scatter", "Pie", "Candlestick", "Boxplot", "Heatmap", "Radar", "Gauge", "Funnel", "Graph", "Tree", "Treemap", "Sunburst", "Sankey", "Parallel"];
const ALL = [...KINDS, "Many points"];
const section = (page, name) => page.getByRole("region", { name: `${name} chart`, exact: true });
const drawn = (page, name) => section(page, name).locator('[data-object-name="chartDrawn"]');
const knob = (page, name, label) => section(page, name).getByRole("group", { name: label, exact: true });
// A knob's choice, as a screen reader hears it: "Kind: Stacked".
const pick = (page, name, label, choice) => knob(page, name, label).getByRole("button", { name: `${label}: ${choice}`, exact: true });
// The press on a chart's code brings CodeMirror in (Site/code-editor.js
// imports it then), and keys sent before it has come reach the field it
// replaces, which takes no text. So a test types once CodeMirror holds
// the reader's focus, as a reader sees the caret before typing.
async function typeInto(page, name, text) {
  await section(page, name).getByRole("textbox", { name: `Edit the ${name} chart's code` }).click();
  await expect(section(page, name).locator(`.cm-content[aria-label="Edit the ${name} chart's code"]`), `${name}'s editor has come`).toBeFocused({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
}
// What the chart's frames-a-second line says, as a number.
async function fpsOf(page) {
  const text = await section(page, "Many points").locator('[data-object-name="chartFps"]').innerText();
  const match = /(\d+) frames a second/u.exec(text);
  return match ? Number(match[1]) : -1;
}
// What a drawn chart's axes show, read from its picture: the chart draws
// its labels and axis lines on a canvas, light grey on the dark page, and
// its points and lines in colour. Each pixel is light grey, background, or
// (where a point or the line covers it) left out. The picture stays in the
// page; this gives back its number in `window.axesSeen`.
const axesOf = (frame) =>
  frame.evaluate((node) => {
    const canvas = [...node.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const paper = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
    paper.drawImage(canvas, 0, 0);
    const { data: rgba } = paper.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < seen.length; i += 1) {
      const [r, g, b, a] = rgba.subarray(i * 4, i * 4 + 4);
      const grey = Math.max(r, g, b) - Math.min(r, g, b) < 30;
      seen[i] = a < 128 ? 1 : !grey ? 0 : Math.min(r, g, b) > 140 ? 2 : Math.max(r, g, b) < 90 ? 1 : 0;
    }
    window.axesSeen = window.axesSeen ?? [];
    window.axesSeen.push(seen);
    return window.axesSeen.length - 1;
  });
// How two pictures' axes differ: the pixels light grey in one and dark in
// the other, where neither has a point on it, against how many are light.
const axesApart = (page, a, b) =>
  page.evaluate(([a, b]) => {
    const [one, two] = [window.axesSeen[a], window.axesSeen[b]];
    let [apart, light] = [0, 0];
    for (let i = 0; i < one.length; i += 1) {
      if (one[i] === 2) light += 1;
      if (one[i] && two[i] && one[i] !== two[i]) apart += 1;
    }
    return { apart, light };
  }, [a, b]);
// The same axes: under 1 % of their light pixels apart, the few that a
// point's soft edge can tip. Axes that move or change their labels are
// hundreds of pixels apart.
const sameAxes = ({ apart, light }) => apart <= Math.max(20, light / 100);
// Everything the chart changes in a while: its nodes and what its canvases
// show. A chart that ticks changes one or the other.
async function changesOver(frame, ms) {
  return frame.evaluate(async (node, wait) => {
    const pixels = () => [...node.querySelectorAll("canvas")].map((c) => c.toDataURL());
    let changed = 0;
    const watch = new MutationObserver((records) => (changed += records.length));
    watch.observe(node, { subtree: true, childList: true, attributes: true, characterData: true });
    const before = pixels();
    await new Promise((done) => setTimeout(done, wait));
    watch.disconnect();
    const after = pixels();
    return changed + after.filter((p, i) => p !== before[i]).length;
  }, ms);
}
// The bench as ljos-charts measured it, read from its RESULTS.md at
// the pinned commit: the page's table, word for word.
const bench = benchOf(readFileSync(join(chartsDir("charts.spec.js"), "bench/RESULTS.md"), "utf8"));

test("before any script, the page names every chart and carries the bench's numbers as measured", () => {
  const html = readFileSync(join(dist, "charts/index.html"), "utf8");
  for (const name of ALL) expect(html).toContain(name);
  expect(bench.rows.length).toBeGreaterThan(0);
  for (const row of bench.rows) for (const cell of row) expect(html).toContain(cell.replace(/&/gu, "&amp;").replace(/</gu, "&lt;"));
  expect(html).not.toMatch(/Qt-compatible|compatible with Qt/iu);
});

test("every chart compiles in the page and is drawn, and none says it did not compile", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  for (const name of ALL) {
    await section(page, name).scrollIntoViewIfNeeded();
    await expect(drawn(page, name), `${name} is drawn`).toHaveCount(1, { timeout: 30_000 });
  }
  await expect(page.getByText("The code did not compile")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a knob writes the chart's code again and runs it; the code is open to edit, and Reset gives it back", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const bar = section(page, "Bar");
  await bar.scrollIntoViewIfNeeded();
  await expect(drawn(page, "Bar")).toHaveCount(1, { timeout: 30_000 });
  await bar.getByRole("button", { name: "Edit the Bar chart's code" }).click();
  const editor = bar.getByRole("textbox", { name: "Edit the Bar chart's code" });
  await expect(editor).toBeVisible();
  await expect(editor).not.toContainText("stack:");
  await pick(page, "Bar", "Kind", "Stacked").click();
  await expect(editor).toContainText("stack:");
  await expect(drawn(page, "Bar")).toHaveCount(1, { timeout: 30_000 });
  // The reader's own code: run as it is, and the knobs wait.
  await typeInto(page, "Bar", "\n// mine\n");
  await expect(bar.getByText("Edited", { exact: true })).toBeVisible();
  await expect(pick(page, "Bar", "Kind", "Grouped")).toBeDisabled();
  await bar.getByRole("button", { name: "Run the Bar chart" }).click();
  await expect(drawn(page, "Bar")).toHaveCount(1, { timeout: 30_000 });
  await bar.getByRole("button", { name: "Reset the Bar chart's code" }).click();
  await expect(bar.getByText("Edited", { exact: true })).toBeHidden();
  await expect(pick(page, "Bar", "Kind", "Grouped")).toBeEnabled();
  await expect(editor).not.toContainText("// mine");
});

test("a chart drawn once stays drawn: nothing makes it again, and its entrance plays once", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const frame = drawn(page, "Line");
  await expect(frame).toHaveCount(1, { timeout: 30_000 });
  // Tag what the chart drew; a chart made again draws untagged nodes.
  await frame.evaluate((node) => {
    for (const child of node.querySelectorAll("*")) child.dataset.first = "";
  });
  await page.waitForTimeout(3000);
  const fresh = await frame.evaluate((node) => [...node.querySelectorAll("*")].filter((child) => !("first" in child.dataset)).length);
  expect(fresh, "nodes the chart drew after its first draw").toBe(0);
});

test("opening a drawn chart's code runs nothing again: the editor saying its text back is not an edit", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const line = section(page, "Line");
  const frame = drawn(page, "Line");
  await expect(frame).toHaveCount(1, { timeout: 30_000 });
  await frame.evaluate((node) => {
    for (const child of node.querySelectorAll("*")) child.dataset.first = "";
  });
  await line.getByRole("button", { name: "Edit the Line chart's code" }).click();
  await expect(line.getByRole("textbox", { name: "Edit the Line chart's code" })).toBeVisible();
  // Longer than the editor's debounce, so a run it set off has drawn.
  await page.waitForTimeout(3000);
  await expect(line.getByText("Edited", { exact: true })).toBeHidden();
  const fresh = await frame.evaluate((node) => [...node.querySelectorAll("*")].filter((child) => !("first" in child.dataset)).length);
  expect(fresh, "nodes the chart drew after its editor opened").toBe(0);
});

test("on a phone, a chart on axes gives its plot the tile, with its labels inside it", async ({ page }) => {
  // The default margins are a desktop's: on a phone's tile they leave the
  // plot a strip. The code the page writes keeps them to what it shows.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  for (const name of ["Line", "Area", "Bar", "Scatter", "Candlestick", "Boxplot", "Many points"]) {
    const tile = section(page, name);
    await tile.scrollIntoViewIfNeeded();
    await tile.getByRole("button", { name: `Edit the ${name} chart's code` }).click();
    const editor = tile.getByRole("textbox", { name: `Edit the ${name} chart's code` });
    await expect(editor, `${name} writes its plot area`).toContainText("PlotArea {");
    await expect(editor, `${name} keeps its labels inside`).toContainText("containLabel: true");
  }
});

test("on a phone, a chart off axes keeps its legend to one line and its labels clear of it", async ({ page }) => {
  // A plain legend wraps on a phone's tile and lands on the chart under
  // it; a parallel chart's default margins leave its axes on each other.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const wants = {
    Pie: [`kind: "scroll"`, `center: ["50%", "56%"]`],
    Radar: [`kind: "scroll"`, `center: ["50%", "56%"]`, `radius: "55%"`],
    Funnel: [`kind: "scroll"`, `minSize: "46%"`],
    Parallel: ["ParallelArea {"],
  };
  for (const [name, lines] of Object.entries(wants)) {
    const tile = section(page, name);
    await tile.scrollIntoViewIfNeeded();
    await expect(drawn(page, name), `${name} is drawn`).toHaveCount(1, { timeout: 30_000 });
    await tile.getByRole("button", { name: `Edit the ${name} chart's code` }).click();
    const editor = tile.getByRole("textbox", { name: `Edit the ${name} chart's code` });
    for (const line of lines) await expect(editor, `${name} writes ${line}`).toContainText(line);
  }
  // The legend at the bottom, or none: the chart leaves room where it is.
  const moves = {
    Pie: { Bottom: [`bottom: "8"`, `center: ["50%", "44%"]`], Off: [`center: ["50%", "50%"]`] },
    Funnel: { Bottom: [`bottom: "8"`, `top: "16"`, `bottom: "40"`], Off: [`top: "16"`, `bottom: "16"`] },
  };
  for (const [name, by] of Object.entries(moves)) {
    const editor = section(page, name).getByRole("textbox", { name: `Edit the ${name} chart's code` });
    for (const [where, lines] of Object.entries(by)) {
      await pick(page, name, "Legend", where).click();
      for (const line of lines) await expect(editor, `${name}, legend ${where}, writes ${line}`).toContainText(line);
    }
    await expect(editor, `${name} with no legend writes none`).not.toContainText("Legend {");
  }
});

test("code that does not compile says where, and the chart it replaced stays", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const line = section(page, "Line");
  await expect(drawn(page, "Line")).toHaveCount(1, { timeout: 30_000 });
  await line.getByRole("button", { name: "Edit the Line chart's code" }).click();
  await typeInto(page, "Line", "\n}}\n");
  await expect(line.getByText("Edited", { exact: true }), "the broken code is the reader's").toBeVisible();
  await line.getByRole("button", { name: "Run the Line chart" }).click();
  await expect(line.getByText(/Main\.ljos:\d+:\d+:/u)).toBeVisible({ timeout: 30_000 });
  await expect(drawn(page, "Line")).toHaveCount(1);
});

test("the many points keep moving: 10 000, 100 000 and a growing line", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const many = section(page, "Many points");
  await many.scrollIntoViewIfNeeded();
  for (const choice of ["10 000 points", "100 000 points", "Streaming"]) {
    await pick(page, "Many points", "Points", choice).click();
    await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => fpsOf(page), { message: `${choice} moves`, timeout: 15_000 }).toBeGreaterThan(2);
  }
});

test("with less motion asked for, the many points move slower and never stop", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  await section(page, "Many points").scrollIntoViewIfNeeded();
  await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => fpsOf(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect(await fpsOf(page)).toBeLessThanOrEqual(3);
  await expect(section(page, "Many points").getByRole("button", { name: "Pause the Many points chart", exact: true })).toBeVisible();
});

test("the many points pause and play from the keyboard, and nothing ticks while they are paused", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const many = section(page, "Many points");
  await many.scrollIntoViewIfNeeded();
  await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => fpsOf(page), { timeout: 15_000 }).toBeGreaterThan(2);
  expect(await changesOver(drawn(page, "Many points"), 500), "changes to the moving chart").toBeGreaterThan(0);
  // The keyboard's stop shows as the button's ring. Tab walks the page
  // from its top to the Pause button: it is one of the page's stops. A
  // tile far off the screen is not in the page's tree, so the button is
  // looked for without waiting.
  const pause = many.getByRole("button", { name: "Pause the Many points chart", exact: true });
  const ringed = (button) => button.evaluateAll((nodes) => nodes.some((node) => [...node.children].some((ring) => / 2px inset/u.test(ring.style.boxShadow) && ring.style.display !== "none")));
  for (let n = 0; !(await ringed(pause)); n++) {
    expect(n, "Tab comes to the Pause button").toBeLessThan(600);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Space");
  const play = many.getByRole("button", { name: "Play the Many points chart", exact: true });
  await expect(play).toBeVisible();
  expect(await ringed(play), "the keyboard stays on the button, now Play").toBe(true);
  await expect(many.locator('[data-object-name="chartFps"]')).toHaveText("Paused");
  // A frame that was on its way when the press came may still land.
  await page.waitForTimeout(300);
  expect(await changesOver(drawn(page, "Many points"), 2000), "changes to the paused chart").toBe(0);
  await page.keyboard.press("Enter");
  await expect(pause).toBeVisible();
  await expect.poll(() => fpsOf(page), { message: "moving again", timeout: 15_000 }).toBeGreaterThan(2);
});

test("the many points stop while they are off the screen, and move again when they are back", async ({ page }) => {
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  const many = section(page, "Many points");
  await many.scrollIntoViewIfNeeded();
  await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => fpsOf(page), { timeout: 15_000 }).toBeGreaterThan(2);
  await section(page, "Line").scrollIntoViewIfNeeded();
  await expect.poll(async () => (await drawn(page, "Many points").boundingBox()).y > page.viewportSize().height || (await drawn(page, "Many points").boundingBox()).y + (await drawn(page, "Many points").boundingBox()).height < 0).toBe(true);
  await page.waitForTimeout(300);
  expect(await changesOver(drawn(page, "Many points"), 2000), "changes to the chart off the screen").toBe(0);
  await many.scrollIntoViewIfNeeded();
  await expect.poll(() => fpsOf(page), { message: "moving again", timeout: 15_000 }).toBeGreaterThan(2);
});

for (const choice of ["10 000 points", "100 000 points"]) {
  test(`the axes of ${choice} stand still while the points move`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(route);
    await page.locator(hydrated).waitFor();
    await section(page, "Many points").scrollIntoViewIfNeeded();
    await pick(page, "Many points", "Points", choice).click();
    await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => fpsOf(page), { timeout: 15_000 }).toBeGreaterThan(2);
    const frame = drawn(page, "Many points");
    const first = await axesOf(frame);
    expect((await axesApart(page, first, first)).light, "light pixels of the axes").toBeGreaterThan(500);
    for (let n = 0; n < 4; n += 1) {
      await page.waitForTimeout(1000);
      const later = await axesOf(frame);
      expect(sameAxes(await axesApart(page, first, later)), `the axes ${n + 1} s later: ${JSON.stringify(await axesApart(page, first, later))}`).toBe(true);
    }
  });
}

test("a growing line's axes only widen, until the line starts again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(route);
  await page.locator(hydrated).waitFor();
  await section(page, "Many points").scrollIntoViewIfNeeded();
  await pick(page, "Many points", "Points", "Streaming").click();
  await expect(drawn(page, "Many points")).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => fpsOf(page), { timeout: 15_000 }).toBeGreaterThan(2);
  // The line starts again only at 100 000 points, 990 frames from its
  // first 1 000: the first seconds of it only grow. Axes that only widen
  // never come back to what they showed before; axes worked out again
  // each frame go back and forth (-90..120, then -100..100, then -90..120).
  const frame = drawn(page, "Many points");
  const seen = [await axesOf(frame)];
  for (let n = 0; n < 20; n += 1) {
    await page.waitForTimeout(100);
    seen.push(await axesOf(frame));
  }
  // Each run of the same axes, as the first picture of it.
  const runs = [seen[0]];
  for (const now of seen.slice(1)) if (!sameAxes(await axesApart(page, runs.at(-1), now))) runs.push(now);
  for (let i = 0; i < runs.length; i += 1)
    for (let j = i + 2; j < runs.length; j += 1) expect(sameAxes(await axesApart(page, runs[i], runs[j])), `the axes went back to what they were ${j - i} changes before`).toBe(false);
});

for (const width of [390, 768, 1440, 2000]) {
  test(`at ${width} wide, no chart runs past the page's edge`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    await page.locator(hydrated).waitFor();
    for (const name of ALL) {
      const tile = section(page, name);
      await tile.scrollIntoViewIfNeeded();
      await expect(drawn(page, name), `${name} is drawn`).toHaveCount(1, { timeout: 30_000 });
      for (const [what, part] of [["tile", tile], ["frame", drawn(page, name)]]) {
        const box = await part.boundingBox();
        expect(box.x, `${name}'s ${what} starts inside the page`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${name}'s ${what} ends inside the page`).toBeLessThanOrEqual(width);
      }
      // What the chart drew stays in its frame, and the frame clips it.
      const over = await drawn(page, name).evaluate((node) => {
        const box = node.getBoundingClientRect();
        return [...node.children].filter((el) => el.getBoundingClientRect().right > box.right + 1).length;
      });
      expect(over, `${name}'s drawing past its frame`).toBe(0);
    }
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, "the page scrolls sideways").toBeLessThanOrEqual(0);
  });
}

for (const scheme of ["light", "dark"]) {
  test(`in ${scheme}, the charts are drawn on the page's own colours`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(route);
    await page.locator(hydrated).waitFor();
    await expect(drawn(page, "Line")).toHaveCount(1, { timeout: 30_000 });
    const [frame, body] = await Promise.all([drawn(page, "Line").evaluate((node) => getComputedStyle(node).backgroundColor), page.evaluate(() => getComputedStyle(document.body).backgroundColor)]);
    const light = (color) => {
      const [r, g, b] = color.match(/\d+/gu).map(Number);
      return (r + g + b) / 3 > 128;
    };
    expect(light(frame)).toBe(scheme === "light");
    expect(light(body)).toBe(scheme === "light");
  });
}
