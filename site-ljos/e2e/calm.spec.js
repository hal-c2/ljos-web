// The demos' motion policy. Rich motion is the default; a reader who
// asks for less (prefers-reduced-motion: reduce) gets less movement,
// slower, and never a frozen scene or a snap. The watch (the front
// page's 3D scene), Orbit and the shader effect (on /demos/) each run on
// a clock of their own, read here from the page: asked for less motion, the clock
// still goes on, and more slowly than with no preference. Hidden and
// shown again, the clock goes on from where it held, never back to its
// start.
import { animationFrames, centre, expect, open, playThrough, press, runButton, test } from "./fixtures.js";

// How many of the scene clock's frames a rate is read over: well under
// either clock's loop, at any frame's length a loaded machine gives.
const STEPS = 30;

const DEMOS = [
  {
    name: "the watch",
    route: "/",
    heading: "See it run",
    run: "Run the watch",
    canvas: "canvas.qq-view3d",
    // The turntable's `light`, from the View3D the canvas draws: its turn
    // and the light drifting round it, from 0. Asked for less motion, the
    // watch starts held and only the light goes on, slowly.
    clock: (canvas) => canvas.$view3d.view.parent.light,
    frames: (canvas) => canvas.$view3d.frames,
    start: 0,
    period: 360,
    // One turn in 24 s with no preference (WatchDemo's `turnSeconds`),
    // and the light's 12° a second (its `driftRate`).
    fastest: 360 / 24 + 12,
  },
  {
    name: "Orbit",
    route: "/demos/",
    heading: "3D you can orbit",
    run: "Run the 3D demo",
    canvas: "canvas.qq-view3d",
    // Orbit's `turn`, from the View3D the canvas draws: 55 to 415.
    clock: (canvas) => canvas.$view3d.view.parent.turn,
    frames: (canvas) => canvas.$view3d.frames,
    start: 55,
    period: 360,
    // Its pace with no preference, the fastest it goes, a second.
    fastest: 360 / 26,
  },
  {
    name: "the shader effect",
    route: "/demos/",
    heading: "A shader effect",
    run: "Run the shader demo",
    canvas: "canvas.qq-shader",
    // The effect's `time` uniform: 0 to 4π.
    clock: (canvas) => canvas.$effect.time,
    frames: (canvas) => canvas.$effect.$shader.drawn(),
    start: 0,
    period: 4 * Math.PI,
    // One loop in 12 s with no preference (Shader's `loopSeconds`).
    fastest: (4 * Math.PI) / 12,
  },
];

for (const demo of DEMOS) {
  test.describe(demo.name, () => {
    const canvas = (page) => page.locator(demo.canvas).first();
    const clockOf = (page) => canvas(page).evaluate(demo.clock);
    // How far the clock went on from `from` to `to`, round a wrap.
    const onFrom = (from, to) => (((to - from) % demo.period) + demo.period) % demo.period;

    async function reach(page) {
      await open(page, demo.route);
      await centre(page.locator("#app div.qq-text").filter({ hasText: new RegExp(`^${demo.heading}$`) }).first());
      await press(runButton(page, demo.run));
      await expect(canvas(page), "the demo is made once it is on screen").toBeAttached({ timeout: 30_000 });
      await expect.poll(() => canvas(page).evaluate(demo.frames), { message: "the demo draws", timeout: 30_000 }).toBeGreaterThan(0);
    }

    // The clock's pace, per second of the scene's own time, and the frames
    // drawn, over STEPS of the scene clock's frames and at least one drawn,
    // read in the page while the test does nothing. The demo's clock moves
    // by the time the scene's clock hands out (`ljos-web/clock`), so its
    // pace read against that is its pace, however few frames a second a
    // loaded machine runs; against the test's time it was the machine's.
    // How far it went is added up a frame at a time: at a frame or two a
    // second, STEPS frames can outlast a whole loop, and the clock read
    // only at either end would then wrap and say it went less.
    function pace(page) {
      return canvas(page).evaluate(
        (element, [clock, frames, period, steps]) =>
          new Promise((resolve) => {
            const read = new Function("canvas", `return (${clock})(canvas)`);
            const count = new Function("canvas", `return (${frames})(canvas)`);
            const counted = globalThis[Symbol.for("ljos-web/clock")];
            const [f0, s0, t0] = [count(element), counted.frames, counted.time];
            let [last, went] = [read(element), 0];
            const look = () => {
              const now = read(element);
              went += (((now - last) % period) + period) % period;
              last = now;
              if (counted.frames - s0 < steps || count(element) === f0) return void requestAnimationFrame(look);
              const seconds = (counted.time - t0) / 1000;
              resolve({ rate: went / seconds, frames: count(element) - f0, seconds });
            };
            look();
          }),
        [demo.clock.toString(), demo.frames.toString(), demo.period, STEPS],
      );
    }

    test("asked for less motion, it still moves, more slowly than with no preference", async ({ page }) => {
      await reach(page);
      const full = await pace(page);
      expect(full.frames, "with no preference, frames are drawn").toBeGreaterThan(0);
      expect(full.rate, "with no preference, the clock goes on").toBeGreaterThan(0);

      // A new load asking for less: the pace is set as the clock starts.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await reach(page);
      const calm = await pace(page);
      expect(calm.frames, "asked for less motion, frames are still drawn").toBeGreaterThan(0);
      expect(calm.rate, "asked for less motion, the clock still goes on").toBeGreaterThan(0);
      expect(
        calm.rate,
        `asked for less motion, it goes on more slowly (${calm.rate.toFixed(3)} a second over ${calm.seconds.toFixed(2)} s, against ${full.rate.toFixed(3)} over ${full.seconds.toFixed(2)} s)`,
      ).toBeLessThan(full.rate);

      // The preference changed while the demo runs is taken at once,
      // not at the end of a loop: a quick pace again, from where it is.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const again = await pace(page);
      expect(again.rate, "with no preference again, it goes on faster than calm").toBeGreaterThan(calm.rate);
    });

    test("in a hidden tab its clock holds, and shown again goes on from there", async ({ page }) => {
      await reach(page);
      // Held in the first half of its loop: a restart then lands more
      // than half a loop ahead of where it held, which the resume bound
      // below refuses. Read past halfway, it waits for the wrap: up to a
      // whole loop at its pace.
      await expect
        .poll(
          async () => {
            const went = onFrom(demo.start, await clockOf(page));
            return went > demo.period / 18 && went < demo.period / 2;
          },
          // However long the scene's clock takes to get there.
          { message: "the clock leaves its start, in the first half of its loop", timeout: 0 },
        )
        .toBe(true);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      const held = await clockOf(page);
      await animationFrames(page, 60);
      expect(await clockOf(page), "hidden, the clock holds still over 60 of the page's frames").toBe(held);
      const shown = await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
        document.dispatchEvent(new Event("visibilitychange"));
        return performance.now();
      });
      await expect.poll(async () => onFrom(held, await clockOf(page)), { message: "shown again, the clock goes on" }).toBeGreaterThan(0);
      // No further than the time since it was shown lets it go: a slow
      // first frame is time passing, and a restart would put it back at
      // its start, most of a loop round from where it held.
      const [clock, seconds] = await canvas(page).evaluate(
        (element, [read, since]) => [new Function("canvas", `return (${read})(canvas)`)(element), (performance.now() - since) / 1000],
        [demo.clock.toString(), shown],
      );
      const went = onFrom(held, clock);
      expect(
        went,
        `shown again, it goes on from where it held, not from its start: held at ${held.toFixed(3)}, now ${clock.toFixed(3)}, ` +
          `${went.toFixed(3)} on in the ${seconds.toFixed(2)} s since it was shown, where its pace allows ${(demo.fastest * seconds).toFixed(3)}`,
      ).toBeLessThanOrEqual(demo.fastest * seconds + demo.period / 360);
    });
  });
}

// The Lottie demo has no clock of its own to read: its pace is how long
// its genie takes to play through, in the scene's time. Asked for less
// motion it plays at half its pace: slower, and through to its end.
test.describe("the Lottie demo", () => {
  async function reach(page) {
    await open(page, "/demos/");
    const heading = page.locator("#app div.qq-text").filter({ hasText: /^Lottie animations$/ }).first();
    await centre(heading);
    const slot = heading.locator("xpath=../..");
    await press(runButton(slot, "Run the Lottie demo"));
    await expect(slot.locator("svg.qq-lottie").nth(1), "the genie is drawn").toBeVisible({ timeout: 30_000 });
    return slot;
  }

  test("asked for less motion, the avatars play more slowly and never stand still", async ({ page }) => {
    const full = await playThrough(page, await reach(page));
    await page.emulateMedia({ reducedMotion: "reduce" });
    const calm = await playThrough(page, await reach(page));
    expect(calm, "asked for less motion, it plays through, more slowly").toBeGreaterThan(full * 1.6);
    expect(calm, "at half its pace, not stopped").toBeLessThan(full * 2.6);
  });
});
