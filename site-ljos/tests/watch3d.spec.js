// The watch demo's 3D watch (bundle/Demos/WatchDemo.qml): its screen is
// the flat watch beside it, and its turntable turns or holds as the
// reader chooses, for the visit, held from the start for a reader who
// asks for less motion. Drawn on WebGL 2 with SwiftShader, as a machine
// without a GPU draws it (webgl2.spec.js).
import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-features=WebGPU", "--enable-unsafe-swiftshader"] }, viewport: { width: 1440, height: 900 } });

const run = async (page) => {
  await page.goto("/demos/watch/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const button = page.getByRole("button", { name: "Run the watch" });
  await button.click();
  await button.waitFor({ state: "hidden", timeout: 60_000 });
  await expect(page.locator("canvas.qq-view3d").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
};

// The turntable the View3D's canvas is under: its `spin`, `light`,
// `turning` and `table`.
const turntable = (page) =>
  page.locator("canvas.qq-view3d").filter({ visible: true }).first().evaluate((canvas) => {
    const solid = canvas.$view3d.view.parent;
    return { spin: solid.spin, light: solid.light, turning: solid.turning, settling: solid.table.settle !== null || solid.table.rate !== 0 };
  });

const key = (page, name) => page.getByRole("toolbar", { name: "The turntable" }).getByRole("button", { name, exact: true });

// The share of the two pictures' pixels that differ by more than
// antialiasing does.
function differing(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const read = async (shot) => {
        const picture = document.createElement("img");
        picture.src = `data:image/png;base64,${shot}`;
        await picture.decode();
        const paper = new OffscreenCanvas(picture.naturalWidth, picture.naturalHeight);
        const context = paper.getContext("2d", { willReadFrequently: true });
        context.drawImage(picture, 0, 0);
        return context.getImageData(0, 0, paper.width, paper.height).data;
      };
      const [one, two] = [await read(a), await read(b)];
      let count = 0;
      for (let i = 0; i < Math.min(one.length, two.length); i += 4)
        if (Math.max(Math.abs(one[i] - two[i]), Math.abs(one[i + 1] - two[i + 1]), Math.abs(one[i + 2] - two[i + 2])) > 24) count++;
      return count / (Math.min(one.length, two.length) / 4);
    },
    [a, b],
  );
}

// Held, the watch settles facing the reader, three quarters on.
const settled = async (page) => {
  await expect.poll(async () => (await turntable(page)).settling, { message: "the turntable settles", timeout: 20_000 }).toBe(false);
  const { spin } = await turntable(page);
  const at = ((spin % 360) + 360) % 360;
  expect(Math.min(Math.abs(at), Math.abs(at - 48), Math.abs(at - 360)), `held at a pleasing angle (spin ${spin})`).toBeLessThan(0.01);
};

test("the 3D watch's screen is the flat watch: another face there is another face here", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await run(page);
  await key(page, "Hold").click();
  await settled(page);
  // Paused, the light holds still too: what changes is the screen.
  await page.getByRole("button", { name: "Pause the watch" }).click();
  await expect(page.getByRole("button", { name: "Resume the watch" })).toBeVisible();
  const canvas = page.locator("canvas.qq-view3d").filter({ visible: true }).first();
  const shot = async () => (await canvas.screenshot()).toString("base64");
  // What a second of the watch's time changes, to hold the face's change
  // against, read once the screen has caught up with the pause: two
  // pictures a second apart that differ by a tick, not by a screen still
  // being drawn.
  let before = await shot();
  let ticked = 1;
  for (let tries = 0; tries < 10 && ticked > 0.01; tries++) {
    await page.waitForTimeout(1000);
    const now = await shot();
    ticked = await differing(page, before, now);
    before = now;
  }
  await page.getByRole("button", { name: "Other face", exact: true }).click();
  await expect
    .poll(async () => differing(page, before, await shot()), { message: `the 3D screen shows the other face too (a second's tick alone changes ${ticked})`, timeout: 30_000 })
    .toBeGreaterThan(Math.max(0.01, 3 * ticked));
  expect(errors).toEqual([]);
});

test("Rotate or Hold, from the keyboard, kept for the visit; held, a light still moves", async ({ page }) => {
  await run(page);
  await expect(key(page, "Rotate")).toHaveAttribute("aria-pressed", "true");
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await turntable(page)).turning).toBe(true);

  // Tab comes to it (its ring is 2px wide) and Enter presses it.
  const ringed = (name) => key(page, name).evaluate((node) => / 2px inset/u.test(node.style.boxShadow) || getComputedStyle(node).borderTopWidth === "2px");
  for (let n = 0; !(await ringed("Hold")); n++) {
    expect(n, "Tab comes to Hold").toBeLessThan(80);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");
  await expect(key(page, "Rotate")).toHaveAttribute("aria-pressed", "false");
  await settled(page);
  const held = await turntable(page);
  await page.waitForTimeout(500);
  const later = await turntable(page);
  expect(later.spin, "held, it stays").toBe(held.spin);
  expect(later.light, "held, the light drifts on").toBeGreaterThan(held.light);

  await run(page);
  await expect(key(page, "Hold"), "the choice kept for the visit").toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  expect((await turntable(page)).spin, "a reload starts held").toBe(0);

  for (let n = 0; !(await ringed("Rotate")); n++) {
    expect(n, "Tab comes to Rotate").toBeLessThan(80);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Space");
  await expect.poll(async () => (await turntable(page)).spin, { message: "it turns again" }).toBeGreaterThan(0);
});

test("asked for less motion, the watch starts held, its light still drifting", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await run(page);
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");
  const first = await turntable(page);
  await page.waitForTimeout(1000);
  const later = await turntable(page);
  expect(later.spin, "held").toBe(0);
  expect(later.light, "the light drifts").toBeGreaterThan(first.light);
});
