// The watch demo's 3D watch (bundle/Demos/WatchDemo.ljos): its screen is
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

// The middle of the watch's canvas, where a drag starts. `run` saw the
// canvas in sight, but a box is read later: a canvas that went away or out
// of sight in between has none, so say what the page's View3D canvases are
// then, rather than fail on reading `x` of nothing.
async function aim(page) {
  const box = await page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first()
    .boundingBox();
  if (!box) {
    const canvases = await page.evaluate(() =>
      [...document.querySelectorAll("canvas.qq-view3d")].map((canvas) => {
        const at = canvas.getBoundingClientRect();
        const style = getComputedStyle(canvas);
        return `${at.width}x${at.height} at ${at.x},${at.y}, display ${style.display}, visibility ${style.visibility}`;
      }),
    );
    expect(
      box,
      `no View3D canvas in sight to drag; the page has ${canvases.length}: ${canvases.join("; ")}`,
    ).not.toBeNull();
  }
  return [box.x + box.width / 2, box.y + box.height / 2];
}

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

// The turntable the View3D's canvas is under: its `spin`, `light`,
// `turning` and `table`, and the turn the reader sees (`yaw`: the
// scene's, and what a drag adds). With `frame`, read at the page's next
// frame, so reads one after another each see the turntable a step on.
const turntable = (page, frame = false) =>
  page
    .locator("canvas.qq-view3d")
    .filter({ visible: true })
    .first()
    .evaluate(async (canvas, frame) => {
      if (frame) await new Promise((next) => requestAnimationFrame(next));
      const view = canvas.$view3d.view;
      const solid = view.parent;
      const settle = solid.table.settle;
      return {
        spin: solid.spin,
        yaw: view.yaw + view.dragYaw,
        light: solid.light,
        // The light's own clock (WatchDemo.ljos): `drift` goes on at
        // `driftRate` degrees for each second the turntable's frames give
        // it, turning or held, so it is the turntable's time.
        drift: solid.drift,
        driftRate: solid.driftRate,
        turning: solid.turning,
        // What `turning` is made of, so a wait for it says which part
        // was not: the reader's choice, the demo shown, and a drag.
        wanted: solid.wanted,
        active: solid.parent.active,
        dragging: view.dragging,
        dragYaw: view.dragYaw,
        rate: solid.table.rate,
        // The stop under way (kestrel.ts Settle): `t` of its `T` seconds.
        settle:
          settle == null
            ? null
            : { from: settle.from, to: settle.to, t: settle.t, T: settle.T },
        // A drag's turn let go is the turntable's at the next frame, and
        // it settles from there: until then it is still to settle.
        settling: settle != null || solid.table.rate !== 0 || view.dragYaw !== 0,
      };
    }, frame);

// A turntable as a failure says it.
const told = (s) =>
  `spin ${s.spin}, rate ${s.rate}, ` +
  (s.settle
    ? `settling from ${s.settle.from} to ${s.settle.to}, ${s.settle.t} of ${s.settle.T} s in`
    : "no settle under way") +
  `, light ${s.light}, wanted ${s.wanted}, active ${s.active}, ` +
  `dragging ${s.dragging}, drag ${s.dragYaw}`;

// What the test waits on now, and the last turntable it read, for a test
// that runs out of time to say where it was (an afterEach attaches it).
let waiting;
test.beforeEach(() => {
  waiting = undefined;
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus && waiting !== undefined)
    await info.attach("what it was waiting for", {
      body: waiting(),
      contentType: "text/plain",
    });
});

// Waits, a frame at a time, until `done` holds of the turntable.
//
// The turntable's time is not the wall's: a frame gives it at most a
// tenth of a second (WatchDemo.ljos), and SwiftShader on a busy runner
// draws a frame every few seconds, so ten seconds of the wall can be two
// of the turntable's (#250, #342). The wait is held to the turntable's
// time instead: `overdue` is given each read and the seconds of its time
// since the wait began, and says why the wait has failed, if it has. A
// turntable whose time stands still over 30 frames fails it too, as a
// clock that has stopped. Otherwise the wait goes on as long as the
// frames take, under the test's own timeout.
const until = async (page, what, done, overdue = () => false) => {
  const first = await turntable(page);
  const start = Date.now();
  let [last, frames, still, longest, before] = [first, 0, 0, 0, start];
  const ran = (s) => (s.drift - first.drift) / s.driftRate;
  const where = () =>
    `${what}: ${told(last)}; ${ran(last).toFixed(2)} s of the ` +
    `turntable's time over ${frames} frames in ${Date.now() - start} ms ` +
    `(longest ${longest} ms between reads)`;
  waiting = where;
  while (!done(last)) {
    const why = overdue(last, ran(last));
    expect(why, where()).toBe(false);
    const next = await turntable(page, true);
    const now = Date.now();
    [frames, longest, before] = [frames + 1, Math.max(longest, now - before), now];
    still = next.drift === last.drift ? still + 1 : 0;
    last = next;
    expect(still, `${where()}: the turntable's clock stands still`).toBeLessThan(30);
  }
  waiting = undefined;
  return last;
};

// The turntable once `seconds` of its own time have gone by.
const elapse = (page, seconds, what) => {
  let from;
  return until(page, what, (s) => {
    from ??= s.drift;
    return (s.drift - from) / s.driftRate >= seconds;
  });
};

// Held, the watch settles facing the reader, three quarters on: in the
// settle's own `T` seconds of the turntable's time (kestrel.ts settleFrom),
// and a second more for the frames before it starts (a drag let go is
// taken up at the next frame).
const settled = async (page) => {
  let longest = 0;
  const { yaw } = await until(
    page,
    "the turntable settles",
    (s) => !s.settling,
    (s, ran) => {
      longest = Math.max(longest, s.settle?.T ?? 0);
      if (s.wanted) return "it is not held";
      if (s.dragging) return "it is being dragged";
      if (ran > longest + 1)
        return `it still moves after ${ran} s of its time, and its settle takes ${longest || "none"}`;
      return false;
    },
  );
  // As the reader sees it: a drag's turn too (the scene's yaw is
  // -24 + spin).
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

// Tab comes to a key of the turntable (its ring is 2px wide), from
// wherever the keyboard is.
const tabTo = async (page, name) => {
  const ringed = () =>
    key(page, name).evaluate(
      (node) =>
        / 2px inset/u.test(node.style.boxShadow) ||
        getComputedStyle(node).borderTopWidth === "2px",
    );
  for (let n = 0; !(await ringed()); n++) {
    expect(n, `Tab comes to ${name}`).toBeLessThan(80);
    await page.keyboard.press("Tab");
  }
};

test("Rotate or Hold, from the keyboard; held, a light still moves", async ({
  page,
}) => {
  await run(page);
  await expect(key(page, "Rotate")).toHaveAttribute("aria-pressed", "true");
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "false");
  // The whole turntable is read, so a failure names the part of
  // `turning` that was false.
  await until(
    page,
    "it turns from the start",
    (s) => s.turning,
    (_, ran) => ran > 0.5 && "half a second of its time went by",
  );

  await tabTo(page, "Hold");
  await page.keyboard.press("Enter");
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");
  await expect(key(page, "Rotate")).toHaveAttribute("aria-pressed", "false");
  await settled(page);
  const held = await turntable(page);
  const later = await elapse(page, 0.5, "held, half a second of its time");
  expect(later.spin, "held, it stays").toBe(held.spin);
  expect(later.light, "held, the light drifts on").toBeGreaterThan(held.light);
});

// The keyboard's way to Hold is the test above's; here the choice is made
// with the pointer, so this test's time goes to the visit.
test("Rotate or Hold is kept for the visit; held, Rotate from the keyboard turns it again", async ({
  page,
}) => {
  await run(page);
  await key(page, "Hold").click();
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");

  await run(page);
  await expect(
    key(page, "Hold"),
    "the choice kept for the visit",
  ).toHaveAttribute("aria-pressed", "true");
  // Turning, half a second of the turntable's time would have moved it.
  const started = await elapse(page, 0.5, "half a second of its time");
  expect(started.spin, "a reload starts held").toBe(0);

  await tabTo(page, "Rotate");
  await page.keyboard.press("Space");
  await until(
    page,
    "it turns again",
    (s) => s.spin > 0,
    (_, ran) => ran > 1 && "a second of its time went by",
  );
});

test("turned by a drag and then held, the watch settles facing the reader", async ({
  page,
}) => {
  await run(page);
  const [x, y] = await aim(page);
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
  // Held for this visit already (WatchDemo.ljos keeps the choice in the
  // session's storage), so it stands facing the reader from the start:
  // the settle after the drag is the one this test is about.
  await page.addInitScript(() =>
    sessionStorage.setItem("ljos.kestrel.turn", "hold"),
  );
  await run(page);
  await expect(key(page, "Hold")).toHaveAttribute("aria-pressed", "true");
  await settled(page);
  const [x, y] = await aim(page);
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
  const later = await elapse(page, 1, "a second of its time");
  expect(later.spin, "held").toBe(0);
  expect(later.light, "the light drifts").toBeGreaterThan(first.light);
});

// The DOM changes a second hand's turns make in `ms`, and in at least
// `least` of the page's frames. Each tick writes the hand's rotation, and
// the watch's timers keep the animations' clock: while the turntable
// moves, that clock is advanced only at a frame. A frame of the 3D watch
// drawn without a GPU (SwiftShader) on a busy machine takes seconds, and
// a window of `ms` alone, which ends before the next frame comes, would
// see no tick for that. Nor does a tick write its turn in the frame it
// fires in: the hand's Behavior starts an animation there, and a job one
// job starts is first given time at the next frame (clock.js `step`). On
// SwiftShader the clock jumps seconds in the one long frame of a window,
// the tick fires in it, and a window ended at that frame saw the fire and
// not its turn, which came in the gap before the next window. So a window
// ends only at a frame with no fire since the frame before it. The
// second hand (FacePulse.ljos) is the box that turns whose first child,
// the hand, is 2.5 wide: not the light, the turntable or anything else
// that turns.
//
// What it gives says why, when nothing turned: the frames the window
// saw and the longest wait for one, whether the tab is shown, and the
// watch's own reasons to tick (Main.ljos `tick`): `shown`, as the demo
// (`active`) hands it on, and `ticking`, awake on a face that changes.
// And what came of them: whether `tick` ran and how often it fired, and
// the time the page's clock (animation/clock.js) handed out meanwhile. A
// clock that handed out a second while `tick` ran has fired it, so a
// window with no turn then is a tick whose turn was not written, not a
// window too short for a slow machine.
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
          let demo = canvas.$view3d.view;
          while (demo && !("pictured" in demo)) demo = demo.parent;
          let display = demo?.pages;
          while (display && !("sleeps" in display)) display = display.parent;
          const tick = [...(display?.resources ?? [])].find((object) => object?.objectName === "tick");
          let fired = 0;
          const fire = () => fired++;
          tick?.triggered.connect(fire);
          const clock = globalThis[Symbol.for("ljos-web/clock")];
          const from = { time: clock?.time ?? 0, frames: clock?.frames ?? 0 };
          const start = performance.now();
          let last = start;
          const state = () => {
            const watch = demo?.watch;
            return {
              tab: document.visibilityState,
              active: demo?.active,
              shown: display?.shown,
              ticking: watch?.ticking,
              ambient: watch?.ambient,
              page: watch?.page,
              tick: tick ? tick.running : "missing",
              fired,
              handed: Math.round((clock?.time ?? 0) - from.time),
              steps: (clock?.frames ?? 0) - from.frames,
            };
          };
          const end = () => {
            seen.disconnect();
            tick?.triggered.disconnect(fire);
            done({
              count,
              frames,
              ms: Math.round(performance.now() - start),
              longest: Math.round(longest),
              ...state(),
            });
          };
          // Counted at the frame after: the clock's own frame callback,
          // asked for before this one, has run by then. A tick that fired
          // since the frame before has its turn written at the next one,
          // so the window goes on to it; past three times `ms` it ends
          // all the same, for a tick that fires in every frame, but not
          // before `least` frames: on SwiftShader one frame can outlast
          // the cap, and a window of one frame settles nothing.
          let firedBefore = 0;
          const frame = (now) => {
            frames++;
            longest = Math.max(longest, now - last);
            last = now;
            const firing = fired !== firedBefore;
            firedBefore = fired;
            const over = now - start >= ms && frames > least;
            if ((over && !firing) || (now - start >= 3 * ms && frames > least))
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
  `on ${seen.page}; tick running ${seen.tick}, fired ${seen.fired} times, ` +
  `the clock handed out ${seen.handed} ms in ${seen.steps} steps`;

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
