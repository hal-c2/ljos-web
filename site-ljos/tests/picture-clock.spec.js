// What the held clock of a demo's picture waits for (scripts/picture-clock.mjs).
// In software one picture may take longer than a step of that clock: a 3D
// view saw it done a step late, owed the next at every step's end, and the
// nightly gave the turning watch up after 301 more; and a demo still being
// made on a busy machine was given a step it does not have on another (#527).
// In the gate, as the pictures are drawn nightly: it needs no built page,
// only a canvas.
import { expect, test } from "@playwright/test";
import { stepsUntilShown, stillDue, waitForTheGpu } from "../scripts/picture-clock.mjs";

test.use({ launchOptions: { args: ["--disable-features=WebGPU", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("a picture given to the GPU is done when it is first asked about, however long it takes", async ({ page }) => {
  await page.addInitScript(waitForTheGpu);
  await page.goto("about:blank");
  const said = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    let finishes = 0;
    const { finish } = gl;
    gl.finish = function () {
      finishes++;
      finish.call(this);
    };
    gl.clear(gl.COLOR_BUFFER_BIT);
    const first = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    const kind = gl.getSyncParameter(first, gl.OBJECT_TYPE) === gl.SYNC_FENCE;
    const before = finishes;
    // In the task that drew it, where a browser's own answer is always that
    // it is not done yet.
    const done = [gl.getSyncParameter(first, gl.SYNC_STATUS), gl.getSyncParameter(first, gl.SYNC_STATUS)].map((status) => status === gl.SIGNALED);
    const once = finishes;
    const second = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    const next = gl.getSyncParameter(second, gl.SYNC_STATUS) === gl.SIGNALED;
    return { kind, before, done, once, next, finishes };
  });
  expect(said).toEqual({ kind: true, before: 0, done: [true, true], once: 1, next: true, finishes: 2 });
});

test("a view that still owes a picture is said to draw without end or, where it drew none, to be stuck", () => {
  expect(stillDue("the watch", 301, 40, 341)).toBe("the watch's 3D view is still due a frame after 301 more: it drew 301 pictures meanwhile, so something asks for the next as each is drawn");
  expect(stillDue("the watch", 301, 40, 41)).toBe("the watch's 3D view is still due a frame after 301 more: it drew 1 picture meanwhile, so something asks for the next as each is drawn");
  expect(stillDue("the watch", 301, 40, 40)).toBe("the watch's 3D view is still due a frame after 301 more: it drew none meanwhile, so what it owes is never drawn");
});

// A demo shown at the look `at`, or once it has had `pictures` frames, which
// it counts from the look `framedFrom`.
const making = ({ at = Infinity, pictures = Infinity, framedFrom = Infinity }) => {
  const seen = { looks: 0, steps: 0 };
  return {
    seen,
    what: "the demo",
    shown: async () => ++seen.looks >= at || seen.steps >= pictures,
    framed: async () => seen.looks >= framedFrom,
    quiet: async () => {},
    step: async () => void seen.steps++,
    rest: async () => {},
  };
};

test("the clock stands while a demo is being made, however long that takes", async () => {
  expect(await stepsUntilShown(making({ at: 1 }))).toBe(0);
  expect(await stepsUntilShown(making({ at: 400 }))).toBe(0);
});

test("a demo shown by its own frames is given them once its 3D view is there, and no more", async () => {
  expect(await stepsUntilShown(making({ framedFrom: 1, pictures: 13 }))).toBe(13);
  expect(await stepsUntilShown(making({ framedFrom: 30, pictures: 13 }))).toBe(13);
});

test("a demo that is never drawn is given up by name", async () => {
  await expect(stepsUntilShown({ ...making({}), looks: 5 })).rejects.toThrow("the demo was not drawn on a clock that stands");
  await expect(stepsUntilShown({ ...making({ framedFrom: 1 }), looks: 5 })).rejects.toThrow("the demo was not drawn in 3001 frames");
});
