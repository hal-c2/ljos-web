// An animation in a part of the page the browser skips drawing
// (`content-visibility: auto`, off the screen) asks for no frame: what it
// writes nobody sees. Its time goes on, so what it does that can be told
// apart (it finishes, a script in it runs) happens when it would have, and
// once the part is shown again it is where its time says. Qt has no such
// part to skip and steps it all; what differs is only a value read while it
// is skipped, which is the last one written (docs/animation.md).
import { expect, open, test } from "./open.js";

const advance = (page, ms) => page.evaluate((ms) => window.objects.clock.advance(ms), ms);
const frames = (page) => page.evaluate(() => globalThis[Symbol.for("ljos-web/clock")].frames);

// Gives a shelf `content-visibility: auto` and waits for the browser to
// say what it skips (`contentvisibilityautostatechange`), or shows it.
const skip = (page, name = "shelf") =>
  page.evaluate(
    (name) =>
      new Promise((done) => {
        const shelf = window.objects[name].$node;
        shelf.addEventListener("contentvisibilityautostatechange", (event) => done(event.skipped), { once: true });
        shelf.style.contentVisibility = "auto";
      }),
    name,
  );
const show = (page, name = "shelf") =>
  page.evaluate(
    (name) =>
      new Promise((done) => {
        const shelf = window.objects[name].$node;
        shelf.addEventListener("contentvisibilityautostatechange", (event) => done(event.skipped), { once: true });
        shelf.scrollIntoView();
      }),
    name,
  );

// How many frames `run` made the page's clock step, and what it returned.
async function counting(page, run) {
  const from = await frames(page);
  const result = await run();
  return { frames: (await frames(page)) - from, result };
}

test("an endless animation in a skipped part takes no frame, and is where its time says once shown", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page), "the shelf, far down the page, is skipped").toBe(true);
  const held = await counting(page, async () => {
    await advance(page, 1000);
    await advance(page, 250);
    return page.evaluate(() => window.objects.turning.running);
  });
  expect(held, "frames stepped for 1.25 s of a turn nobody sees, and whether it still runs").toEqual({ frames: 2, result: true });
  expect(await show(page), "the shelf, scrolled to").toBe(false);
  const shown = await counting(page, async () => {
    await advance(page, 160);
    return page.evaluate(() => Math.round(window.objects.spinner.rotation * 10) / 10);
  });
  // 1.41 s into a 1 s turn: 41 % of the way round.
  expect(shown, "frames for 160 ms once shown, and where the turn is").toEqual({ frames: 10, result: 147.6 });
});

test("a skipped animation still finishes on time, and a script in a sequence runs when it is reached", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  const ran = await counting(page, async () => {
    await page.evaluate(() => {
      window.objects.pulse.start();
      window.objects.told.start();
    });
    await advance(page, 1000);
    return page.evaluate(() => [window.objects.log, window.objects.pulse.running, window.objects.told.running, window.objects.dot.x]);
  });
  // A step where the sequence's first animation ends and its script is
  // reached (200), where the pulse finishes (300), where the sequence does
  // (400), and the rest of the time in one.
  expect(ran, "frames for 1 s, what was said, and what is left running").toEqual({
    frames: 4,
    result: [["told at 200", "pulse finished 0"], false, false, 100],
  });
});

test("what is on the screen is stepped every frame beside a skipped part", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  const ran = await counting(page, async () => {
    await page.evaluate(() => window.objects.nearby.start());
    await advance(page, 160);
    return page.evaluate(() => window.objects.near.x);
  });
  expect(ran, "frames for 160 ms of an animation on the screen, and where it is").toEqual({ frames: 10, result: 80 });
});

// A frame stepped for what is on the screen is no frame for what is not:
// the skipped turn keeps its time and writes nothing until it is shown
// (the components page, #310: a spinner far up the page wrote on every
// frame a timer elsewhere asked for).
test("a skipped animation writes nothing on the frames something on the screen takes", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  const rotation = () => page.evaluate(() => Math.round(window.objects.spinner.rotation * 10) / 10);
  const before = await rotation();
  const ran = await counting(page, async () => {
    await page.evaluate(() => window.objects.nearby.start());
    await advance(page, 160);
    return [await page.evaluate(() => window.objects.near.x), await rotation()];
  });
  expect(ran, "frames for 160 ms of an animation on the screen, where it is, and where the skipped turn stands").toEqual({ frames: 10, result: [80, before] });
  expect(await show(page)).toBe(false);
  await advance(page, 16);
  // 176 ms into a 1 s turn, from where it stood.
  expect(await rotation(), "the turn, shown, where its time says").toBe(63.4);
});

// Paused while skipped, it stands where its time says, not where the
// clock last stepped it.
test("a skipped animation paused stands where its time says", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  await page.evaluate(() => window.objects.nearby.start());
  await advance(page, 160);
  await page.evaluate(() => window.objects.turning.pause());
  // 160 ms into a 1 s turn.
  expect(await page.evaluate(() => Math.round(window.objects.spinner.rotation * 10) / 10)).toBe(57.6);
});

// The page's own clock, not one a test moves: nothing asks the browser for
// frames while all that runs is skipped, and they come again once shown.
test("the page's clock sleeps while all that runs is skipped, and wakes when it is shown", async ({ page }) => {
  await open(page, "unseen");
  expect(await skip(page)).toBe(true);
  const slept = await counting(page, () => page.waitForTimeout(500));
  expect(slept.frames, "frames the clock asked the browser for in 0.5 s, with only the skipped turn running").toBe(0);
  const before = await page.evaluate(() => window.objects.spinner.rotation);
  const asleep = await frames(page);
  expect(await show(page)).toBe(false);
  await expect.poll(() => frames(page), "the clock steps again once the turn is shown").toBeGreaterThan(asleep);
  await expect.poll(() => page.evaluate(() => window.objects.spinner.rotation), "the turn moves on").not.toBe(before);
});

// A group with no end of its own, as a child of it turns for ever, waits
// for ever too: its length is unknown only because that child has none.
test("a skipped group whose child turns for ever takes no frame either", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  const held = await counting(page, async () => {
    await page.evaluate(() => window.objects.grouped.start());
    await advance(page, 1000);
    return page.evaluate(() => window.objects.grouped.running);
  });
  expect(held, "frames stepped for 1 s of a group nobody sees whose child turns for ever, and whether it still runs").toEqual({ frames: 1, result: true });
  expect(await show(page)).toBe(false);
  const shown = await counting(page, async () => {
    await advance(page, 16);
    return page.evaluate(() => Math.round(window.objects.spinner.scale * 100) / 100);
  });
  // 1016 ms into 500 ms loops from 1 to 2: 16 ms into the third.
  expect(shown, "frames for 16 ms once shown, and where the scale is").toEqual({ frames: 1, result: 1.03 });
});

// The page's own clock sleeps until a skipped animation ends, so nothing
// has stepped it when it is paused: the time it slept is its own all the
// same.
test("a skipped animation paused while the page's clock sleeps stands where its time says", async ({ page }) => {
  await open(page, "unseen");
  expect(await skip(page)).toBe(true);
  const at = await page.evaluate(
    () =>
      new Promise((done) => {
        const { pulse, dot } = window.objects;
        pulse.duration = 10000;
        const from = performance.now();
        pulse.start();
        setTimeout(() => {
          pulse.pause();
          done({ opacity: dot.opacity, waited: performance.now() - from, running: pulse.running, paused: pulse.paused });
        }, 200);
      }),
  );
  // From 1 to 0 in 10 s: as far down as the time it ran says, give or
  // take the moment between starting it and reading the time.
  const said = `the pulse after ${Math.round(at.waited)} ms of 10 s, running ${at.running}, paused ${at.paused}`;
  expect(at.opacity, said).toBeLessThanOrEqual(1 - (at.waited - 20) / 10000);
  expect(at.opacity, said).toBeGreaterThanOrEqual(1 - (at.waited + 20) / 10000);
});

// A sequence keeps the time it was held back while it was silent. Partly
// shown again, it waits only for what is left of the child it is in, not
// for all of it, so the next child starts on time.
test("a sequence partly shown again waits only for what is left of the child it is in", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page), "the first shelf skipped").toBe(true);
  expect(await skip(page, "shelf2"), "the second shelf skipped").toBe(true);
  await page.evaluate(() => {
    const { nearby, across } = window.objects;
    nearby.duration = 150;
    nearby.start();
    across.start();
  });
  // The frames are the one on the screen's; the sequence keeps its 150 ms.
  await advance(page, 150);
  expect(await show(page, "shelf2"), "the second shelf, scrolled to").toBe(false);
  const after = await counting(page, async () => {
    await advance(page, 60);
    return page.evaluate(() => Math.round(window.objects.far.x));
  });
  // A step at 50 ms, where the first child (hidden) ends and the second
  // (shown) starts, then a frame for the 10 ms it has gone: 10 of 200 on
  // its way to 200.
  expect(after, "frames for 60 ms, and where the shown child is").toEqual({ frames: 2, result: 10 });
});

// The browser tells when a part starts or stops being skipped, not when an
// item is moved out of one: moving it is told apart by itself.
test("an animation whose item is moved out of a skipped part is stepped again at once", async ({ page }) => {
  await open(page, "unseen&still");
  expect(await skip(page)).toBe(true);
  await page.evaluate(() => {
    const { pulse } = window.objects;
    pulse.duration = 10000;
    pulse.start();
  });
  await advance(page, 100);
  const moved = await counting(page, async () => {
    await page.evaluate(() => {
      const { dot, root } = window.objects;
      dot.parent = root;
    });
    await advance(page, 16);
    return page.evaluate(() => {
      const { dot, root } = window.objects;
      return [dot.$node.parentElement === root.$node, Math.round(dot.opacity * 10000) / 10000];
    });
  });
  // 116 ms of 10 s, written once its item is where it is seen.
  expect(moved, "frames for 16 ms after the move, whether the dot is out of the shelf, and its opacity").toEqual({ frames: 1, result: [true, 0.9884] });
});
