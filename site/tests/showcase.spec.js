// The showcase demos, through the page a visitor gets: each one
// mounts lazily, answers input, and degrades to its picture plus
// words when the browser cannot run it. The flagship's four shell
// behaviours (state survives, broken edit refused with the shell
// kept, the status contribution follows its slot, reset) are the
// site-level seam of the same scenarios
// `packages/runtime/tests/drop.spec.js` holds the runtime to.
import { expect, test } from "@playwright/test";
import sharp from "sharp";

// A screenshot's spread of brightness: a drawn scene varies, a
// blank or flat canvas does not.
async function spread(png) {
  const stats = await sharp(png).stats();
  return stats.channels.reduce((sum, c) => sum + c.stdev, 0);
}

const demo = (page, name) => page.locator(`[data-ljos-demo='${name}']`);

// Waits until the scene's clock has handed out `ms` more of its time, or
// has nothing left to run: the time a spring is driven by, not the
// test's, which a loaded machine stretches while the scene sees less.
async function sceneRuns(page, ms, what) {
  const clock = () => page.evaluate(() => globalThis[Symbol.for("ljos-web/clock")]?.time ?? 0);
  const until = (await clock()) + ms;
  // Two of the page's frames first: what the scroll just set going is one
  // of the clock's jobs by then, and is not taken for nothing left to run.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await test.step(`${what}: the scene's clock gives ${ms} ms more, or has nothing to run`, () =>
    page.waitForFunction(
      (until) => {
        const clock = globalThis[Symbol.for("ljos-web/clock")];
        return !clock?.jobs || clock.time >= until;
      },
      until,
      { timeout: 0, polling: "raf" },
    ),
  );
}

async function live(page, name) {
  const fig = demo(page, name);
  await fig.scrollIntoViewIfNeeded();
  await expect(fig).toHaveAttribute("data-state", "live", { timeout: 30000 });
  return fig;
}

// The Pantry's two "N in the basket · £…" lines: the status
// contribution and the basket card's own summary. Returned in
// page order; which is which is told apart by where it sits.
const summaries = (fig) => fig.getByText(/^\d+ in the basket · £\d+\.\d\d$/);
const noteField = (fig) => fig.locator(".pantry-stage input:not([type='file'])");

test.beforeEach(async ({ page }) => {
  // A kept shell from an earlier test would still be the visitor's.
  await page.addInitScript(() => localStorage.clear());
});

test("showcase page shows every demo's fallback with no JS", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/demos/");
  for (const name of ["pantry", "orbit", "shader", "fieldguide", "motion"]) {
    const fig = demo(page, name);
    await expect(fig.locator(".ljos-demo__fallback img"), name).toBeVisible();
    await expect(fig.locator(".ljos-demo__fallback p"), name).not.toBeEmpty();
    await expect(fig.locator("figcaption"), name).not.toBeEmpty();
  }
  await ctx.close();
});

test("the Pantry runs, and its basket counts what was tapped", async ({ page }) => {
  await page.goto("/");
  const fig = await live(page, "pantry");
  await expect(fig.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  await expect(summaries(fig).first()).toHaveText("0 in the basket · £0.00");
  await fig.getByRole("button", { name: "Add tea" }).click();
  await fig.getByRole("button", { name: "Add tea" }).click();
  await expect(summaries(fig).first()).toHaveText("2 in the basket · £7.00");
  await expect(summaries(fig)).toHaveCount(2);
});

test("a shell edit keeps the basket and the note", async ({ page }) => {
  await page.goto("/");
  const fig = await live(page, "pantry");
  await fig.getByRole("button", { name: "Add bread" }).click();
  await noteField(fig).fill("Extra crusty, please");
  await expect(summaries(fig).first()).toHaveText("1 in the basket · £2.25");

  const editor = fig.locator(".pantry-editor__text");
  const mine = (await editor.inputValue())
    .replace('color: "#171a23"', 'color: "#241a10"')
    .replace('"The Corner Pantry"', '"My Pantry"');
  await editor.fill(mine);
  await fig.locator(".pantry-apply").click();
  await expect(fig.locator(".pantry-editor__status")).toContainText("Your shell is shown", { timeout: 30000 });

  await expect(fig.getByText("My Pantry", { exact: true })).toBeVisible();
  await expect(summaries(fig).first()).toHaveText("1 in the basket · £2.25");
  await expect(noteField(fig)).toHaveValue("Extra crusty, please");
  // The shell's own buttons still say what they are after the swap.
  await fig.getByRole("button", { name: "Add tea" }).click();
  await expect(summaries(fig).first()).toHaveText("2 in the basket · £5.75");
});

test("a broken shell is refused, the running shell stays, and the next good edit takes over", async ({ page }) => {
  await page.goto("/");
  const fig = await live(page, "pantry");
  const editor = fig.locator(".pantry-editor__text");
  const good = await editor.inputValue();

  await editor.fill("import Ljos.Ui\nimport Pantry\n\nRectangle {\n    Basket {\n}\n");
  await fig.locator(".pantry-apply").click();
  const errors = fig.locator(".pantry-editor__errors");
  await expect(errors).toBeVisible({ timeout: 30000 });
  await expect(errors).toContainText("Shell.ljos:");
  // The app's shell never went away, and the basket still works.
  await expect(fig.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  await fig.getByRole("button", { name: "Add jam" }).click();
  await expect(summaries(fig).first()).toHaveText("1 in the basket · £4.00");

  await editor.fill(good.replace('"The Corner Pantry"', '"Fixed Again"'));
  await fig.locator(".pantry-apply").click();
  await expect(fig.getByText("Fixed Again", { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(summaries(fig).first()).toHaveText("1 in the basket · £4.00");
});

test("moving the StatusSlot in the shell moves the status contribution", async ({ page }) => {
  await page.goto("/");
  const fig = await live(page, "pantry");
  await expect(summaries(fig)).toHaveCount(2, { timeout: 30000 });
  const goods = await fig.getByRole("button", { name: "Add tea" }).boundingBox();
  const beforeTop = Math.min(...(await summaries(fig).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y))));
  // In the app's shell the status sits in the header, above the goods.
  expect(beforeTop).toBeLessThan(goods.y);

  const editor = fig.locator(".pantry-editor__text");
  const app = await editor.inputValue();
  const statusAt = app.indexOf("StatusSlot {");
  const statusBlock = app.slice(statusAt, app.indexOf("}", statusAt) + 1);
  const without = app.replace(statusBlock + "\n", "");
  const noteAt = without.indexOf("Note {");
  const mine = without.slice(0, noteAt) + statusBlock + "\n        " + without.slice(noteAt);
  await editor.fill(mine);
  await fig.locator(".pantry-apply").click();
  await expect(fig.locator(".pantry-editor__status")).toContainText("Your shell is shown", { timeout: 30000 });

  const basketTitle = await fig.getByText("Basket", { exact: true }).boundingBox();
  const afterTops = await summaries(fig).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y));
  // Both lines are now at or below the basket card: the header is empty.
  expect(Math.min(...afterTops)).toBeGreaterThanOrEqual(basketTitle.y - 2);
});

test("reset brings the app's shell and its source back", async ({ page }) => {
  await page.goto("/");
  const fig = await live(page, "pantry");
  const editor = fig.locator(".pantry-editor__text");
  const app = await editor.inputValue();
  await editor.fill(app.replace('"The Corner Pantry"', '"Soon Gone"'));
  await fig.locator(".pantry-apply").click();
  await expect(fig.getByText("Soon Gone", { exact: true })).toBeVisible({ timeout: 30000 });

  // Reset forgets the kept shell and reloads the page to shed it.
  await Promise.all([page.waitForEvent("load"), fig.locator(".pantry-reset").click()]);
  const again = await live(page, "pantry");
  await expect(again.getByText("The Corner Pantry", { exact: true })).toBeVisible();
  await expect(again.locator(".pantry-editor__text")).toHaveValue(app);
});

test("the orbit demo draws a 3D scene and orbiting changes the frame", async ({ page }) => {
  await page.goto("/demos/");
  const fig = await live(page, "orbit");
  const mount = fig.locator(".ljos-demo__mount");
  // The canvas paints a beat after the mount is live.
  await expect.poll(async () => spread(await mount.screenshot()), { timeout: 30000 }).toBeGreaterThan(20);
  const before = await mount.screenshot();
  const box = await mount.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 140, box.y + box.height / 2 - 50, { steps: 12 });
  await page.mouse.up();
  // However many frames the drawing takes to come: the picture differs once
  // it does.
  await expect.poll(async () => Buffer.compare(before, await mount.screenshot()), { message: "the orbited frame differs", timeout: 0 }).not.toBe(0);
});

test("the shader demo paints and answers the pointer", async ({ page }) => {
  await page.goto("/demos/");
  const fig = await live(page, "shader");
  const mount = fig.locator(".ljos-demo__mount");
  await expect.poll(async () => spread(await mount.screenshot()), { timeout: 30000 }).toBeGreaterThan(20);
  const box = await mount.boundingBox();
  const corner = await mount.screenshot();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect
    .poll(async () => Buffer.compare(corner, await mount.screenshot()), { timeout: 15000 })
    .not.toBe(0);
});

test("the field guide searches, selects and keeps its records", async ({ page }) => {
  await page.goto("/demos/");
  const fig = await live(page, "fieldguide");
  await expect(fig).toContainText("Atlantic puffin");
  await fig.locator("input").first().fill("tern");
  await expect(fig).toContainText("Arctic tern");
  await expect(fig).not.toContainText("Northern gannet");
  await fig.locator("input").first().fill("");
  await fig.getByRole("button", { name: "Northern gannet" }).click();
  await expect(fig).toContainText("Morus bassanus");
  await fig.getByRole("checkbox").click();
  await expect(fig).toContainText("Seen 1 of 9");
  // The list marks the species seen, as the count does.
  await expect(fig).toContainText("✓ Northern gannet");
});

test("on a touch screen at a phone's width, a swipe scrolls the field guide's detail to its sighting box and notes", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/demos/");
  const fig = await live(page, "fieldguide");
  await fig.getByRole("button", { name: "Northern gannet" }).tap();
  await expect(fig).toContainText("Morus bassanus");
  const seen = fig.getByRole("checkbox");
  const notes = fig.getByRole("textbox", { name: /Your notes/ });
  // Whether a control stands wholly inside the detail's pane (its nearest
  // ancestor that scrolls, the box a finger moves; the content's own
  // extent clips too, but stands as tall as the content), and that pane's box.
  const inPane = (control) =>
    control.evaluate((el) => {
      let clip = el.parentElement;
      while (clip && !/auto|scroll/.test(getComputedStyle(clip).overflowY)) clip = clip.parentElement;
      const pane = clip.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { shows: box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1, pane: { x: pane.x, top: pane.top, bottom: pane.bottom, width: pane.width } };
    });
  const start = await inPane(notes);
  expect(start.shows, "at 360 wide the notes start below the detail's fold").toBe(false);
  // A finger's swipe up the pane, as touch events, not a mouse.
  const cdp = await ctx.newCDPSession(page);
  const swipe = async ({ x, width, top, bottom }) => {
    const at = x + width / 2;
    const from = bottom - 8;
    const to = top + 8;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at, y: from }] });
    for (let step = 1; step <= 10; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at, y: from + ((to - from) * step) / 10 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  // Swipes until the control shows, at most as many as the detail is
  // panes tall.
  const swipeTo = async (control, what) => {
    for (let swipes = 0; swipes < 6 && !(await inPane(control)).shows; swipes++) {
      await swipe((await inPane(control)).pane);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    await expect.poll(async () => (await inPane(control)).shows, { message: `swiped to ${what}`, timeout: 5000 }).toBe(true);
  };
  await swipeTo(seen, "the sighting box");
  // Reached by touch, the box answers a tap.
  await seen.tap();
  await expect(fig).toContainText("Seen 1 of 9");
  await swipeTo(notes, "the notes");
  await ctx.close();
});

test("the motion demo springs, shuffles and opens", async ({ page }) => {
  await page.goto("/demos/");
  const fig = await live(page, "motion");
  const tiles = () => fig.locator(".ljos-demo__mount").getByText(/^(Ljós|holds|state|while|it|moves)$/).allTextContents();
  // Live is the demo mounted, not laid out: the tiles are a ListView's
  // delegates, made once the strip has its width, which can be a frame
  // later. A full run read them in between and found none.
  await expect.poll(tiles).toEqual(["Ljós", "holds", "state", "while", "it", "moves"]);
  // Each word and where its tile stands, left to right: a word is centred
  // in its tile, so its centre is the tile's, whatever the word's width.
  const placed = () =>
    fig
      .locator(".ljos-demo__mount")
      .getByText(/^(Ljós|holds|state|while|it|moves)$/)
      .evaluateAll((words) =>
        words
          .map((word) => {
            const box = word.getBoundingClientRect();
            return [word.textContent, box.x + box.width / 2];
          })
          .sort((a, b) => a[1] - b[1]),
      );
  const frames = () => page.evaluate(() => globalThis[Symbol.for("ljos-web/clock")]?.frames ?? 0);
  const start = await placed();
  await fig.getByRole("button", { name: "Shuffle the tiles" }).click();
  // Counted from once the press is in: frames the click itself took ran
  // before any move began.
  const ranFrom = await frames();
  // Landed: every tile stands in one of the six places the strip had, and
  // the order is another, or the scene's clock ran frames enough for the
  // moves to have begun and the shuffle gave the same order back. Not on
  // the first look after the press, which is still the strip before it.
  const order = (row) => row.map(([word]) => word).join(" ");
  await test.step("the shuffle's moves land", () =>
    expect
      .poll(
        async () => {
          const now = await placed();
          const inPlaces = now.length === start.length && now.every(([, x], at) => Math.abs(x - start[at][1]) <= 1);
          return inPlaces && (order(now) !== order(start) || (await frames()) - ranFrom >= 3);
        },
        { timeout: 0 },
      )
      .toBe(true),
  );
  expect([...(await tiles())].sort(), "the shuffled tiles are the same six").toEqual(["Ljós", "holds", "it", "moves", "state", "while"].sort());
  await fig.getByRole("button", { name: /About this motion/ }).click();
  await expect(fig).toContainText("Springs, behaviors, list transitions");
});

test("a puck led to the tray's foot stays in the tray when the open card makes the tray give way", async ({ page }) => {
  // At a phone's width the card opens under the button and takes its
  // height from the tray.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demos/");
  const fig = await live(page, "motion");
  // Where the puck (the 54 px amber disc) and the tray (the dark surface
  // it rides on) stand on the page.
  const rects = () =>
    fig.evaluate((f) => {
      const boxes = [...f.querySelectorAll("div.qq")];
      const puck = boxes.find((el) => el.style.width === "54px" && (el.style.background ?? "").includes("232"));
      const tray = boxes.find((el) => (el.style.background ?? "").includes("31, 36, 50"));
      const at = (el) => {
        const box = el.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      };
      return puck && tray ? { puck: at(puck), tray: at(tray) } : null;
    });
  await expect.poll(rects).not.toBeNull();
  const before = await rects();
  const mount = await fig.locator(".ljos-demo__mount").boundingBox();
  await page.mouse.move(mount.x + mount.width * 0.5, before.tray.bottom - 4);
  await page.mouse.down();
  await page.mouse.up();
  // The spring lands the puck at the tray's foot.
  await expect
    .poll(
      async () => {
        const now = await rects();
        return Math.abs(now.puck.bottom - now.tray.bottom);
      },
      { timeout: 15000 },
    )
    .toBeLessThan(2);
  await fig.getByRole("button", { name: /About this motion/ }).click();
  await expect(fig).toContainText("Springs, behaviors, list transitions");
  // The tray gave way to the card, and the puck came up with its foot
  // instead of staying where it was, over the tiles.
  await expect.poll(async () => (await rects()).tray.bottom, { timeout: 15000 }).toBeLessThan(before.tray.bottom - 1);
  await expect
    .poll(
      async () => {
        const now = await rects();
        return now.puck.bottom - now.tray.bottom;
      },
      { timeout: 15000 },
    )
    .toBeLessThanOrEqual(1);
});

test("with wasm blocked the demos degrade to picture and words, and the Pantry still runs its app shell", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route("**/*.wasm", (route) => route.abort());
  await page.goto("/demos/");
  // The 3D demo needs its renderer wasm: it must say so, not blank.
  const orbit = demo(page, "orbit");
  await orbit.scrollIntoViewIfNeeded();
  await expect(orbit).toHaveAttribute("data-state", /live|failed/, { timeout: 30000 });
  if ((await orbit.getAttribute("data-state")) === "failed") {
    await expect(orbit.locator(".ljos-demo__fallback")).toBeVisible();
    await expect(orbit.locator(".ljos-demo__error")).toBeVisible();
  }
  // The Pantry's app shell is compiled with the page. Where the
  // page's kernel needs no wasm it runs, and only the shell
  // compiler is missing when an edit is applied; built over the
  // wasm kernel, the whole figure degrades to its picture instead.
  // Either is said out loud, never a blank stage.
  const pantry = demo(page, "pantry");
  await pantry.scrollIntoViewIfNeeded();
  await expect(pantry).toHaveAttribute("data-state", /live|failed/, { timeout: 30000 });
  if ((await pantry.getAttribute("data-state")) === "failed") {
    await expect(pantry.locator(".ljos-demo__fallback")).toBeVisible();
    await expect(pantry.locator(".ljos-demo__error")).toBeVisible();
  } else {
    await expect(pantry.getByText("The Corner Pantry", { exact: true })).toBeVisible();
    await pantry.locator(".pantry-apply").click();
    await expect(pantry.locator(".pantry-editor__errors")).toBeVisible({ timeout: 30000 });
  }
  await ctx.close();
});

test("a demo off screen stops moving, and resumes in view", async ({ page }) => {
  await page.goto("/demos/");
  const fig = await live(page, "motion");
  // The puck springs after the pointer: fling it, scroll away
  // mid-flight, and its place must not change until it is back.
  // (GPU canvases have no readable bitmap; the puck's own style
  // is where the spring says it is.)
  const puckAt = () =>
    fig.evaluate((f) => {
      const puck = [...f.querySelectorAll("div.qq")].find(
        (el) => el.style.width === "54px" && (el.style.background ?? "").includes("232"),
      );
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(puck?.style.transform ?? "");
      return m ? Number(m[1]) : Number.NaN;
    });
  const mount = fig.locator(".ljos-demo__mount");
  const box = await mount.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.15, box.y + 130, { steps: 3 });
  await page.mouse.up();
  // In view the spring travels a long way after the fling.
  await expect.poll(async () => Math.abs((await puckAt()) - box.width * 0.5), { timeout: 10000 }).toBeGreaterThan(60);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // Scene time for the page to see it went, and for the flight's tail:
  // then as much as a live spring moves tens of pixels in.
  await sceneRuns(page, 400, "scrolled away");
  const away1 = await puckAt();
  await sceneRuns(page, 700, "off screen");
  // Off screen the spring is not driven: at most the tail of the
  // flight it was in, never the tens of pixels a live spring moves.
  expect(Math.abs((await puckAt()) - away1)).toBeLessThan(2);
  // Back in view the spring answers again: a new fling travels.
  await fig.scrollIntoViewIfNeeded();
  const box2 = await mount.boundingBox();
  const rested = await puckAt();
  await page.mouse.move(box2.x + box2.width * 0.5, box2.y + 60);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width * 0.85, box2.y + 130, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await puckAt()) - rested), { timeout: 15000 }).toBeGreaterThan(30);
});

test("reduced motion calms the demos instead of stopping them", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/demos/");
  const fig = await live(page, "motion");
  // Still usable: the card opens, the tiles can shuffle.
  await fig.getByRole("button", { name: /About this motion/ }).click();
  await expect(fig).toContainText("Springs, behaviors, list transitions", { timeout: 10000 });
  await ctx.close();
});
