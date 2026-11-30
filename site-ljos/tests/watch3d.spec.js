// The watch demo's 3D watch (bundle/Demos/WatchDemo.qml): its screen is
// the flat watch beside it, and its turntable turns or holds as the
// reader chooses, for the visit, held from the start for a reader who
// asks for less motion. Drawn on WebGL 2 with SwiftShader, as a machine
// without a GPU draws it (webgl2.spec.js).
import { expect, test } from "@playwright/test";

test.use({
  launchOptions: {
    args: ["--disable-features=WebGPU", "--enable-unsafe-swiftshader"],
  },
  viewport: { width: 1440, height: 900 },
});

const run = async (page, route = "/demos/watch/") => {
  await page.goto(route);
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  const button = page.getByRole("button", { name: "Run the watch" });
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await button.waitFor({ state: "hidden", timeout: 60_000 });
  await expect(
    page.locator("canvas.qq-view3d").filter({ visible: true }).first(),
  ).toBeVisible({ timeout: 30_000 });
};

// The turntable the View3D's canvas is under: its `spin`, `light`,
// `turning` and `table`, and the turn the reader sees (`yaw`: the
// scene's, and what a drag adds).
const turntable = (page) =>
  page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first()
    .evaluate((canvas) => {
      const view = canvas.$view3d.view;
      const solid = view.parent;
      return {
        spin: solid.spin,
        yaw: view.yaw + view.dragYaw,
        light: solid.light,
        turning: solid.turning,
        // What `turning` is made of, so a wait for it says which part
        // was not: the reader's choice, the demo shown, and a drag.
        wanted: solid.wanted,
        active: solid.parent.active,
        dragging: view.dragging,
        // A drag's turn let go is the turntable's at the next frame, and
        // it settles from there: until then it is still to settle.
        settling:
          solid.table.settle != null ||
          solid.table.rate !== 0 ||
          view.dragYaw !== 0,
      };
    });

const key = (page, name) =>
  page
    .getByRole("toolbar", { name: "The turntable" })
    .getByRole("button", { name, exact: true });

// The share of the two pictures' pixels that differ by more than
// antialiasing does.
function differing(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const read = async (shot) => {
        const picture = document.createElement("img");
        picture.src = `data:image/png;base64,${shot}`;
        await picture.decode();
        const paper = new OffscreenCanvas(
          picture.naturalWidth,
          picture.naturalHeight,
        );
        const context = paper.getContext("2d", { willReadFrequently: true });
        context.drawImage(picture, 0, 0);
        return context.getImageData(0, 0, paper.width, paper.height).data;
      };
      const [one, two] = [await read(a), await read(b)];
      let count = 0;
      for (let i = 0; i < Math.min(one.length, two.length); i += 4)
        if (
          Math.max(
            Math.abs(one[i] - two[i]),
            Math.abs(one[i + 1] - two[i + 1]),
            Math.abs(one[i + 2] - two[i + 2]),
          ) > 24
        )
          count++;
      return count / (Math.min(one.length, two.length) / 4);
    },
    [a, b],
  );
}

// The page's frames since `start`: how many, and the longest wait for
// one. The turntable steps at most a tenth of a second a frame
// (WatchDemo.qml), so frames seconds apart make it settle in slow
// motion: a wait that fails says whether that was so.
const frames = {
  start: (page) =>
    page.evaluate(() => {
      const meter = { frames: 0, longest: 0, since: performance.now() };
      globalThis.__ljosFrames = meter;
      let last = meter.since;
      const frame = (now) => {
        if (globalThis.__ljosFrames !== meter) return;
        meter.frames++;
        meter.longest = Math.max(meter.longest, now - last);
        last = now;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }),
  read: (page) =>
    page.evaluate(() => {
      const meter = globalThis.__ljosFrames;
      return `${meter.frames} frames in ${Math.round(performance.now() - meter.since)} ms (longest ${Math.round(meter.longest)} ms)`;
    }),
};

// Held, the watch settles facing the reader, three quarters on.
const settled = async (page) => {
  await frames.start(page);
  await expect(async () => {
    const { settling, spin, wanted, dragging } = await turntable(page);
    expect(
      settling,
      `the turntable settles: spin ${spin}, wanted ${wanted}, dragging ${dragging}; ${await frames.read(page)}`,
    ).toBe(false);
  }).toPass({ timeout: 20_000 });
  // As the reader sees it: a drag's turn too (the scene's yaw is
  // -24 + spin).
  const { yaw } = await turntable(page);
  const at = (((yaw + 24) % 360) + 360) % 360;
  expect(
    Math.min(Math.abs(at), Math.abs(at - 48), Math.abs(at - 360)),
    `held at a pleasing angle (yaw ${yaw})`,
  ).toBeLessThan(0.01);
};

test("the 3D watch's screen is the flat watch: another face there is another face here", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await run(page);
  await key(page, "Hold").click();
  await settled(page);
  // Paused, the light holds still too: what changes is the screen.
  await page.getByRole("button", { name: "Pause the watch" }).click();
  await expect(
    page.getByRole("button", { name: "Resume the watch" }),
  ).toBeVisible();
  const canvas = page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first();
  const shot = async () => (await canvas.screenshot()).toString("base64");
  // What a second of the watch's time changes, to hold the face's change
  // against, read once the screen has caught up with the pause: the
  // least that pictures a second apart differ by, over three such
  // seconds in a row, which is a tick. One pair alone can hold a frame
  // still being drawn, and three times that is a bar the other face,
  // small on a desk's canvas, may not clear.
  let before = await shot();
  const ticks = [];
  for (let tries = 0; tries < 12; tries++) {
    await page.waitForTimeout(1000);
    const now = await shot();
    const tick = await differing(page, before, now);
    before = now;
    if (tick > 0.01) ticks.length = 0;
    else if (ticks.push(tick) === 3) break;
  }
  expect(
    ticks.length,
    "the screen steadies once the watch is paused, but for its tick",
  ).toBe(3);
  const ticked = Math.min(...ticks);
  await page.getByRole("button", { name: "Other face", exact: true }).click();
  await expect
    .poll(async () => differing(page, before, await shot()), {
      message: `the 3D screen shows the other face too (a second's tick alone changes ${ticked}, of ${ticks.join(", ")})`,
      timeout: 30_000,
    })
    .toBeGreaterThan(Math.max(0.01, 3 * ticked));
  expect(errors).toEqual([]);
});

test("Rotate or Hold, from the keyboard, kept for the visit; held, a light still moves", async ({
  page,
}) => {
  await run(page);
  await expect(key(page, "Rotate")).toHaveAttribute("aria-pressed", "true");
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "false");
  // The whole turntable is read, so a failure names the part of
  // `turning` that was false. SwiftShader on a busy runner draws a frame
  // every second or two, and each read waits for one: the same 30 s as
  // this file's other waits on the scene, not the default 5 s.
  await expect
    .poll(
      async () => {
        const { turning, wanted, active, dragging } = await turntable(page);
        return { turning, wanted, active, dragging };
      },
      { message: "it turns from the start", timeout: 30_000 },
    )
    .toMatchObject({ turning: true });

  // Tab comes to it (its ring is 2px wide) and Enter presses it.
  const ringed = (name) =>
    key(page, name).evaluate(
      (node) =>
        / 2px inset/u.test(node.style.boxShadow) ||
        getComputedStyle(node).borderTopWidth === "2px",
    );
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
  await expect(
    key(page, "Hold"),
    "the choice kept for the visit",
  ).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  expect((await turntable(page)).spin, "a reload starts held").toBe(0);

  for (let n = 0; !(await ringed("Rotate")); n++) {
    expect(n, "Tab comes to Rotate").toBeLessThan(80);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await turntable(page)).spin, {
      message: "it turns again",
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
});

test("turned by a drag and then held, the watch settles facing the reader", async ({
  page,
}) => {
  await run(page);
  const canvas = page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first();
  const box = await canvas.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  // Half way round, and a little: its back to the reader.
  await page.mouse.move(x - 200, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++)
    await page.mouse.move(x - 200 + step * 42, y);
  await page.mouse.up();
  await key(page, "Hold").click();
  await settled(page);
});

test("held and then turned by a drag, let go it settles facing the reader", async ({
  page,
}) => {
  await run(page);
  await key(page, "Hold").click();
  await settled(page);
  const canvas = page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first();
  const box = await canvas.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  // Half way round, and a little: its back to the reader.
  await page.mouse.move(x - 200, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++)
    await page.mouse.move(x - 200 + step * 42, y);
  await page.mouse.up();
  await settled(page);
});

// The whole watch stands in its pane, at a desk's width and a phone's,
// and its caption has its own room under it: no pixel of the model
// reaches the canvas's edge, and the caption is not on the canvas.
for (const [width, height, name] of [
  [1440, 900, "a desk's"],
  [390, 844, "a phone's"],
]) {
  test(`at ${name} width, the whole watch fits its pane and its caption is under it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await run(page);
    const canvas = page
      .locator("canvas.qq-view3d")
      .filter({ visible: true })
      .first();
    const caption = page.getByText("Drag to turn it", { exact: true });
    const [box, under] = [
      await canvas.boundingBox(),
      await caption.boundingBox(),
    ];
    expect(
      under.y,
      `the caption (${JSON.stringify(under)}) is under the 3D view (${JSON.stringify(box)})`,
    ).toBeGreaterThanOrEqual(box.y + box.height - 0.5);
    // Turning, the watch shows every side: read its edge as it goes round.
    for (let look = 0; look < 4; look++) {
      const shot = (await canvas.screenshot()).toString("base64");
      const touching = await page.evaluate(async (shot) => {
        const picture = document.createElement("img");
        picture.src = `data:image/png;base64,${shot}`;
        await picture.decode();
        const [w, h] = [picture.naturalWidth, picture.naturalHeight];
        const paper = new OffscreenCanvas(w, h);
        const pen = paper.getContext("2d", { willReadFrequently: true });
        pen.drawImage(picture, 0, 0);
        const { data } = pen.getImageData(0, 0, w, h);
        const at = (x, y) => data.slice((y * w + x) * 4, (y * w + x) * 4 + 3);
        // The pane's own colour, in its corner.
        const ground = at(0, 0);
        const off = (x, y) => {
          const c = at(x, y);
          return (
            Math.max(...[0, 1, 2].map((i) => Math.abs(c[i] - ground[i]))) > 24
          );
        };
        const hits = [];
        for (let x = 0; x < w; x++)
          for (const y of [1, h - 2]) if (off(x, y)) hits.push([x, y]);
        for (let y = 0; y < h; y++)
          for (const x of [1, w - 2]) if (off(x, y)) hits.push([x, y]);
        return hits.slice(0, 5);
      }, shot);
      expect(
        touching,
        `nothing of the watch at the view's edge (look ${look})`,
      ).toEqual([]);
      await page.waitForTimeout(1500);
    }
  });
}

test("asked for less motion, the watch starts held, its light still drifting", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await run(page);
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");
  const first = await turntable(page);
  await page.waitForTimeout(1000);
  const later = await turntable(page);
  expect(later.spin, "held").toBe(0);
  expect(later.light, "the light drifts").toBeGreaterThan(first.light);
});

// The DOM changes a second hand's turns make in `ms`, and in at least
// `least` of the page's frames. Each tick writes the hand's rotation, and
// the watch's timers keep the animations' clock: while the turntable
// moves, that clock is advanced only at a frame. A frame of the 3D watch
// drawn without a GPU (SwiftShader) on a busy machine takes seconds, and
// a window of `ms` alone, which ends before the next frame comes, would
// see no tick for that. The second hand (FacePulse.qml) is the box that
// turns whose first child, the hand, is 2.5 wide: not the light, the
// turntable or anything else that turns.
//
// What it gives says why, when nothing turned: the frames the window
// saw and the longest wait for one, whether the tab is shown, and the
// watch's own reasons to tick (Main.qml `tick`): `shown`, as the demo
// (`active`) hands it on, and `ticking`, awake on a face that changes.
const turns = (page, ms, least = 2) =>
  page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first()
    .evaluate(
      (canvas, [ms, least]) =>
        new Promise((done) => {
          let count = 0;
          let frames = 0;
          let longest = 0;
          const seen = new MutationObserver((changes) => {
            for (const change of changes)
              if (
                /rotate\(/u.test(change.target.getAttribute?.("style") ?? "") &&
                change.target.firstElementChild?.style.width === "2.5px"
              )
                count++;
          });
          seen.observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ["style"],
          });
          const start = performance.now();
          let last = start;
          const state = () => {
            let demo = canvas.$view3d.view;
            while (demo && !("pictured" in demo)) demo = demo.parent;
            let display = demo?.pages;
            while (display && !("sleeps" in display)) display = display.parent;
            const watch = demo?.watch;
            return {
              tab: document.visibilityState,
              active: demo?.active,
              shown: display?.shown,
              ticking: watch?.ticking,
              ambient: watch?.ambient,
              page: watch?.page,
            };
          };
          const end = () => {
            seen.disconnect();
            done({
              count,
              frames,
              ms: Math.round(performance.now() - start),
              longest: Math.round(longest),
              ...state(),
            });
          };
          // Counted at the frame after: the clock's own frame callback,
          // asked for before this one, has run by then.
          const frame = (now) => {
            frames++;
            longest = Math.max(longest, now - last);
            last = now;
            if (now - start >= ms && frames > least)
              setTimeout(end); // what the frame wrote is observed first
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
      [ms, least],
    );

// Why a window saw what it saw, for a failure to say.
const why = (seen) =>
  `${seen.count} turns in ${seen.ms} ms over ${seen.frames} frames ` +
  `(longest ${seen.longest} ms); tab ${seen.tab}, demo active ${seen.active}, ` +
  `watch shown ${seen.shown}, ticking ${seen.ticking}, asleep ${seen.ambient}, ` +
  `on ${seen.page}`;

const tab = (page, hidden) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

// On its own page and where the front page embeds it, the watch's
// second hand stops for a reader who cannot see it.
for (const route of ["/demos/watch/", "/"]) {
  test(`on ${route}, out of sight the watch's second hand holds still, and seen again it goes on`, async ({
    page,
  }) => {
    // Its windows are counted in frames too, and drawn without a GPU on a
    // busy machine a frame takes seconds.
    test.slow();
    await run(page, route);
    // Left alone for fifteen seconds the watch sleeps, and its second hand
    // stops for that: what is watched here is sight alone, so it does not.
    expect(
      await page
        .locator("canvas.qq-view3d")
        .filter({ visible: true })
        .first()
        .evaluate((canvas) => {
          let up = canvas.$view3d.view.parent.parent.pages;
          while (up && !("sleeps" in up)) up = up.parent;
          if (up) up.sleeps = false;
          return !!up;
        }),
      "the watch's app, to keep it awake",
    ).toBe(true);
    // Seen, it turns: in a few windows, each of a second and a half and
    // two frames at the least.
    const shown = async () => {
      await expect(async () => {
        const seen = await turns(page, 1500);
        expect(
          seen.count,
          `seen, the second hand turns: ${why(seen)}`,
        ).toBeGreaterThan(0);
      }).toPass({ timeout: 20_000, intervals: [0] });
    };
    // Unseen, nothing turns it: once the hand's last turn, under way as
    // the watch went out of sight, has finished (two frames, half a
    // second at the least).
    const still = async (what) => {
      await turns(page, 500);
      const seen = await turns(page, 2000);
      expect(
        seen.count,
        `${what}, nothing turns the second hand: ${why(seen)}`,
      ).toBe(0);
    };
    await shown();

    await tab(page, true);
    await still("in a hidden tab");
    await tab(page, false);
    await shown();

    // Scrolled away: the page's scroller (the outermost box round the
    // watch that scrolls) as far as it goes from the watch.
    const canvas = page
      .locator("canvas.qq-view3d")
      .filter({ visible: true })
      .first();
    await canvas.evaluate((node) => {
      let scroller = document.scrollingElement;
      for (let up = node.parentElement; up; up = up.parentElement) {
        const overflow = getComputedStyle(up).overflowY;
        if (
          (overflow === "auto" || overflow === "scroll") &&
          up.scrollHeight > up.clientHeight
        )
          scroller = up;
      }
      const below = node.getBoundingClientRect().top + scroller.scrollTop;
      scroller.scrollTop =
        below > scroller.scrollHeight / 2 ? 0 : scroller.scrollHeight;
    });
    await expect
      .poll(
        () =>
          canvas.evaluate(
            (node) =>
              node.getBoundingClientRect().bottom < 0 ||
              node.getBoundingClientRect().top > innerHeight,
          ),
        { message: "the watch is scrolled out of sight" },
      )
      .toBe(true);
    await still("scrolled away");
    await canvas.scrollIntoViewIfNeeded();
    await shown();
  });
}
