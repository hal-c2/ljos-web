// Ljos.Core's `Clock` and `Instant` (ljos-ui's docs/DIALECT.md §4.15 and
// `features/language/clock.feature`): the time as a value a binding reads,
// moved by one timer per resolution that only a reader arms.
import { expect, open, test } from "./open.js";

const AT = "2026-10-11T17:57:09.250Z";

// The page's clock is the test's, stopped at `AT` and moved only by
// `runFor`, so a slow load does not step it; each timer the page sets for a
// second or longer is counted in `window.longTimers`: what the clock arms,
// and nothing else of the runtime's at rest.
async function openAt(page) {
  await page.clock.install({ time: new Date(Date.parse(AT) - 1000) });
  await page.clock.pauseAt(new Date(AT));
  await page.addInitScript(() => {
    window.longTimers = 0;
    const set = window.setTimeout;
    window.setTimeout = (run, delay, ...rest) => {
      if (delay >= 500) window.longTimers += 1;
      return set(run, delay, ...rest);
    };
  });
  await open(page, "ljosclock");
}

const read = (page, ...names) => page.evaluate((names) => Object.fromEntries(names.map((name) => [name, window.scene[name]])), names);

test("the clock is the time at the start of its step", async ({ page }) => {
  await openAt(page);
  expect(await read(page, "second", "minute", "hourStep", "dayStep")).toEqual({
    second: "2026-10-11T17:57:09.000Z",
    minute: "2026-10-11T17:57:00.000Z",
    hourStep: 2,
    dayStep: 3,
  });
});

test("a binding on the clock moves as the clock does, once a step", async ({ page }) => {
  await openAt(page);
  const had = (await read(page, "seconds")).seconds;
  await page.clock.runFor(2000);
  expect(await read(page, "second", "minute")).toEqual({ second: "2026-10-11T17:57:11.000Z", minute: "2026-10-11T17:57:00.000Z" });
  await page.clock.runFor(8000);
  const { second, seconds } = await read(page, "second", "seconds");
  expect([second, seconds - had]).toEqual(["2026-10-11T17:57:19.000Z", 10]);
  await page.clock.runFor(41_000);
  expect((await read(page, "minute")).minute).toBe("2026-10-11T17:58:00.000Z");
});

// A timer armed while the clock was read still fires once, at that step:
// it finds no reader and arms nothing after it. The day stays read, so one
// timer, for midnight, is all that is left.
test("a clock nobody reads any more sets no timer after its step", async ({ page }) => {
  await openAt(page);
  await page.evaluate(() => {
    window.scene.reading = false;
    window.flush();
  });
  await page.clock.runFor(60_000);
  const before = await page.evaluate(() => window.longTimers);
  await page.clock.runFor(10 * 60_000);
  expect(await page.evaluate(() => window.longTimers)).toBe(before);
  expect(await read(page, "second", "minute")).toEqual({ second: "", minute: "" });
});

test("an Instant is read from text or milliseconds, and subtracts to a duration", async ({ page }) => {
  await openAt(page);
  expect(await read(page, "iso", "notIso", "rfc", "notRfc", "of", "days", "before", "refused")).toEqual({
    iso: 1772366400000,
    notIso: true,
    rfc: 1772366400000,
    notRfc: true,
    of: "1970-01-01T00:00:00.000Z",
    days: 3,
    before: true,
    refused: "RangeError",
  });
});

test("an Instant's local calendar is the local clock's", async ({ page }) => {
  await openAt(page);
  const [local, day] = await page.evaluate(() => {
    const at = new Date(Date.now());
    return [{ hours: at.getHours(), day: at.getDate() }, window.scene.day];
  });
  expect(day).toBe(local.day);
});
