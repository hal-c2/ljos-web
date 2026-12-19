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

// Hours and days on the local clock, in a zone that springs forward on
// 2026-03-29 at 02:00 local (01:00 UTC): that hour is one the local clock
// skips, and that day is 23 hours long.
test.describe("on the local clock", () => {
  test.use({ timezoneId: "Europe/Berlin" });

  async function openLocal(page) {
    // 01:30 local, CET.
    await page.clock.install({ time: new Date("2026-03-29T00:29:00Z") });
    await page.clock.pauseAt(new Date("2026-03-29T00:30:00Z"));
    await open(page, "ljosclocklocal");
  }

  test("an hour steps where the local clock turns, across a change of daylight saving time", async ({ page }) => {
    await openLocal(page);
    const { hour, localHour, hours: had } = await read(page, "hour", "localHour", "hours");
    expect({ hour, localHour }).toEqual({ hour: "2026-03-29T00:00:00.000Z", localHour: 1 });
    // 02:00 local is never shown: 01:59 CET is followed by 03:00 CEST.
    await page.clock.runFor(30 * 60_000 - 1);
    expect((await read(page, "hours")).hours - had).toBe(0);
    await page.clock.runFor(1);
    const after = await read(page, "hour", "localHour", "hours");
    expect({ ...after, hours: after.hours - had }).toEqual({ hour: "2026-03-29T01:00:00.000Z", localHour: 3, hours: 1 });
    await page.clock.runFor(60 * 60_000);
    const later = await read(page, "hour", "localHour", "hours");
    expect({ ...later, hours: later.hours - had }).toEqual({ hour: "2026-03-29T02:00:00.000Z", localHour: 4, hours: 2 });
  });

  test("a day steps at local midnight, and the day the clocks change is 23 hours", async ({ page }) => {
    await openLocal(page);
    // Midnight CET is 23:00 UTC the day before.
    const { day, localDay, days: had } = await read(page, "day", "localDay", "days");
    expect({ day, localDay }).toEqual({ day: "2026-03-28T23:00:00.000Z", localDay: 29 });
    // Midnight CEST, 21.5 hours on: 22:00 UTC.
    await page.clock.runFor(21.5 * 3_600_000 - 1);
    const before = await read(page, "localDay", "days");
    expect({ ...before, days: before.days - had }).toEqual({ localDay: 29, days: 0 });
    await page.clock.runFor(1);
    const after = await read(page, "day", "localDay", "days");
    expect({ ...after, days: after.days - had }).toEqual({ day: "2026-03-29T22:00:00.000Z", localDay: 30, days: 1 });
  });

  test("an instant is its milliseconds where a number is asked for, and ISO 8601 in JSON", async ({ page }) => {
    await openLocal(page);
    expect(await read(page, "number", "dated", "json")).toEqual({ number: 5, dated: 7, json: '{"at":"1970-01-01T00:00:00.000Z"}' });
  });
});

// Lord Howe Island moves its clocks by half an hour: on 2026-10-04 02:00
// LHST (+10:30) is followed by 02:30 LHDT (+11:00). Its hour that starts
// at 02:30 is half an hour long, so only stepping by the local clock ends
// it at 03:00; a fixed hour would end it at 03:30.
test.describe("on a clock that moves half an hour", () => {
  test.use({ timezoneId: "Australia/Lord_Howe" });

  test("an hour steps where the local clock turns, and the hour after the change is half an hour", async ({ page }) => {
    // 01:10 LHST.
    await page.clock.install({ time: new Date("2026-10-03T14:39:00Z") });
    await page.clock.pauseAt(new Date("2026-10-03T14:40:00Z"));
    await open(page, "ljosclocklocal");
    const { hour, localHour, hours: had } = await read(page, "hour", "localHour", "hours");
    expect({ hour, localHour }).toEqual({ hour: "2026-10-03T14:30:00.000Z", localHour: 1 });
    // 02:00 LHST does not happen: the next hour starts at 02:30 LHDT.
    await page.clock.runFor(50 * 60_000 - 1);
    expect((await read(page, "hours")).hours - had).toBe(0);
    await page.clock.runFor(1);
    const after = await read(page, "hour", "localHour", "hours");
    expect({ ...after, hours: after.hours - had }).toEqual({ hour: "2026-10-03T15:30:00.000Z", localHour: 2, hours: 1 });
    await page.clock.runFor(30 * 60_000);
    const later = await read(page, "hour", "localHour", "hours");
    expect({ ...later, hours: later.hours - had }).toEqual({ hour: "2026-10-03T16:00:00.000Z", localHour: 3, hours: 2 });
  });
});
