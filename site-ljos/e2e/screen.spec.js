// Every demo that moves on its own keeps moving on the screen, with no
// input. A demo drawn on a canvas can draw every frame and still show the
// reader one picture: the page held its new pictures, and the screen
// showed them only when something else repainted it, so the shader demo
// moved only while the reader scrolled.
// Checks that read the page (its counters, a screenshot) passed through
// all of it; this one reads what the browser's compositor puts on the
// screen (`screenOver`).
//
// The demos are found, not listed: each page the site shows demos on
// (the front page, /demos/, each pro demo's own page from
// Demos/pro.json, the showcase), opened as a reader opens it, from the
// page as written through the live one taking over; on each, every
// control that runs or pauses something. Each is brought into view once,
// started, and left alone: no pointer, key or scroll. What the page's own
// clock or drawing runs is what moves on its own; one that runs nothing
// once started (springs at rest, an app that waits for a press) is not
// held to moving.
import { readFileSync } from "node:fs";
import { animationFrames, centre, clockOf, expect, open, press, screenOver, test, unexpected } from "./fixtures.js";
import { route as proRoute } from "../scripts/pro.mjs";
import { runsAway } from "./known.js";

const PRO = JSON.parse(readFileSync(new URL("../bundle/Demos/pro.json", import.meta.url), "utf8"));
const ROUTES = ["/", "/demos/", ...PRO.map(proRoute), "/showcase/"];
// How long each is watched, and the longest it may show one picture
// meanwhile: a clock that ticks each second (a watch's hand) changes
// every second, and a loaded machine is given half as long again.
const WATCH = 5_000;
const STILL = 1_500;
// What the page runs in that time to be moving: a picture drawn once as a
// demo starts is not.
const MOVING = 10;
// Its first frames after a start (a fade in, a first compile) are not
// counted.
const SETTLE = 60;
// A control that starts something, and one that pauses what started
// itself (the front page's replay).
const RUNS = /^(Run|Pause) /;

// The page scrolls in a Flickable of its own: where it stands, and to go
// there.
const scroller = () => [...document.querySelectorAll("#app *")].find((element) => element.scrollHeight > element.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(element).overflowY));
async function scrollTo(page, top) {
  await page.evaluate(([find, top]) => {
    const element = new Function(`return (${find})()`)();
    if (element) element.scrollTop = top;
  }, [scroller.toString(), top]);
  await animationFrames(page, 4);
}

// Every control on the page that runs a demo, by its name, with where the
// page stood when it was found: a framed demo is made only as it nears
// the window (DemoFrame), so the page is gone down a window at a time.
async function controlsOn(page) {
  const found = new Map();
  const height = await page.evaluate(([find]) => new Function(`return (${find})()`)()?.scrollHeight ?? 0, [scroller.toString()]);
  for (let top = 0; top <= height; top += 600) {
    await scrollTo(page, top);
    for (const name of await page.getByRole("button", { name: RUNS }).evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent.trim())))
      if (!found.has(name)) found.set(name, top);
  }
  return [...found];
}

// What the page says it runs: its clock's frames, and each canvas's own
// count of what it drew, in `region`.
async function running(page, region) {
  const clock = await clockOf(page);
  const drawn = await region.evaluate((element) =>
    [...element.querySelectorAll("canvas")].reduce((sum, canvas) => sum + (canvas.$effect?.$shader?.drawn?.() ?? 0) + (canvas.$view3d?.frames ?? 0), 0),
  );
  // A recording plays as a video: how far it has played.
  const played = await region.evaluate((element) => [...element.querySelectorAll("video")].reduce((sum, video) => sum + video.currentTime, 0));
  return { frames: clock.frames, drawn, played };
}

// What the page runs, frame by frame, from now until `sampled`: each of
// the page's animation frames, when it came (ms since the epoch), and
// the clock's frames and the region's pictures by then. Read in the page,
// and drawing nothing: the screen is not made to repaint.
async function sample(region) {
  await region.evaluate((element) => {
    const samples = (window.__samples = []);
    const look = () => {
      if (window.__samples !== samples) return;
      const drawn = [...element.querySelectorAll("canvas")].reduce((sum, canvas) => sum + (canvas.$effect?.$shader?.drawn?.() ?? 0) + (canvas.$view3d?.frames ?? 0), 0);
      samples.push([performance.timeOrigin + performance.now(), globalThis[Symbol.for("ljos-web/clock")]?.frames ?? 0, drawn]);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
const sampled = (page) => page.evaluate(() => [window.__samples, (window.__samples = null)][0]);
// What the page ran from `from` to `until`.
function within(samples, from, until) {
  const inside = samples.filter(([at]) => at >= from && at <= until);
  if (inside.length < 2) return { frames: 0, drawn: 0 };
  const [first, last] = [inside[0], inside.at(-1)];
  return { frames: last[1] - first[1], drawn: last[2] - first[2] };
}

// The demo a control runs: the nearest box round it that holds a picture
// of its own (a canvas, a video, an image, a drawing) beside the
// control's, kept no taller than the window.
async function mark(button) {
  await button.evaluate((button) => {
    const pictures = "canvas, video, img, svg";
    const own = (element) => [...element.querySelectorAll(pictures)].some((picture) => !button.contains(picture));
    let region = button.parentElement;
    while (region.parentElement && !(own(region) && region.getBoundingClientRect().height >= 200)) region = region.parentElement;
    // Too tall to watch whole (a page's content): the outermost box inside
    // it round the control that fits the window, holding a picture of its
    // own if one does.
    if (region.getBoundingClientRect().height > innerHeight) {
      const fits = [...region.querySelectorAll("*")].filter((inner) => inner.contains(button) && inner.getBoundingClientRect().height <= innerHeight);
      region = fits.find(own) ?? fits[0] ?? region;
    }
    document.querySelector("[data-watched]")?.removeAttribute("data-watched");
    region.dataset.watched = "true";
  });
}

// What `region` does over `ms`: the pictures its canvases draw, the time
// its videos play, the changes made to what it is made of, and the page's
// clock frames meanwhile.
async function idleOver(region, ms) {
  return region.evaluate(
    (element, ms) =>
      new Promise((done) => {
        const drawn = () => [...element.querySelectorAll("canvas")].reduce((sum, canvas) => sum + (canvas.$effect?.$shader?.drawn?.() ?? 0) + (canvas.$view3d?.frames ?? 0), 0);
        const played = () => [...element.querySelectorAll("video")].reduce((sum, video) => sum + video.currentTime, 0);
        const frames = () => globalThis[Symbol.for("ljos-web/clock")]?.frames ?? 0;
        const from = { drawn: drawn(), played: played(), frames: frames() };
        let changed = 0;
        // What changed, for a failure to name: the part, and how.
        const what = new Map();
        const watch = new MutationObserver((records) => {
          changed += records.length;
          for (const record of records) {
            const part = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            const how = record.type === "attributes" ? `${record.attributeName}: ${part.getAttribute(record.attributeName)?.slice(0, 80)}` : record.type;
            const key = `${part.tagName.toLowerCase()}${part.getAttribute("aria-label") ? `[${part.getAttribute("aria-label")}]` : ""} ${how}`;
            what.set(key, (what.get(key) ?? 0) + 1);
          }
        });
        watch.observe(element, { subtree: true, attributes: true, childList: true, characterData: true });
        setTimeout(() => {
          watch.disconnect();
          done({ drawn: drawn() - from.drawn, played: played() - from.played, changed, frames: frames() - from.frames, what: [...what].slice(0, 6).map(([key, count]) => `${count}× ${key}`) });
        }, ms);
      }),
    ms,
  );
}

// Until the page's clock has nothing left to run, over at most `most` of
// the page's frames: what a scroll set going (its Behavior) ends first.
// What it still runs after is returned, for a failure to name.
async function rested(page, most = 120) {
  return page.evaluate(
    (most) =>
      new Promise((done) => {
        let left = most;
        const look = () => {
          const clock = globalThis[Symbol.for("ljos-web/clock")];
          if (!clock?.jobs || --left <= 0) return done(clock?.jobs ?? 0);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    most,
  );
}

// Until no view in the region has a picture still to draw (one asked
// for before, still behind the GPU), over at most `most` frames: what is
// drawn after it was asked for since.
async function drawnOut(region, most = 120) {
  await region.evaluate(
    (element, most) =>
      new Promise((done) => {
        let left = most;
        const look = () => {
          const due = [...element.querySelectorAll("canvas")].some((canvas) => canvas.$view3d?.due);
          if (!due || --left <= 0) return done();
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    most,
  );
}

for (const route of ROUTES) {
  test(`${route}: every demo that moves on its own moves on the screen, with no input, and stops out of view`, async ({ page, errors }) => {
    await open(page, route);
    const controls = await controlsOn(page);
    test.skip(controls.length === 0, "nothing runs here without WebAssembly");
    // Each is watched for `WATCH` and then for two seconds away, on a page
    // opened afresh: half a minute each, on a loaded machine.
    test.setTimeout(60_000 + controls.length * 30_000);
    const report = [];
    for (const [name, top] of controls) {
      await open(page, route);
      await scrollTo(page, top);
      const button = page.getByRole("button", { name, exact: true }).first();
      await mark(button);
      const watched = page.locator("[data-watched]");
      await centre(watched);
      const box = await watched.boundingBox();
      if (name.startsWith("Run ")) {
        // The one input: Run, pressed as a reader presses it; then the
        // pointer leaves for the window's corner, so it rests over no demo
        // and nothing is hovered from there on.
        await press(button);
        await page.mouse.move(0, page.viewportSize().height - 1);
        await expect(button, `${name}: it starts`).toBeHidden({ timeout: 30_000 });
      }
      await animationFrames(page, SETTLE);
      const before = await running(page, watched);
      await sample(watched);
      const screen = await screenOver(watched, WATCH);
      const samples = await sampled(page);
      const after = await running(page, watched);
      const ran = { frames: after.frames - before.frames, drawn: after.drawn - before.drawn, played: after.played - before.played };
      // Moving on its own is going on drawing: a picture drawn once as it
      // starts is not.
      const moves = ran.frames >= MOVING || ran.drawn >= MOVING || ran.played > 0;
      report.push(`${name}: ${moves ? "moves" : "at rest"}; the clock ran ${ran.frames} frames and its canvases drew ${ran.drawn}; the screen showed ${screen.changes} changes in ${screen.shots} frames over ${screen.ms} ms, unchanged at most ${screen.still} ms (box ${Math.round(box.width)}×${Math.round(box.height)})`);
      if (!moves) continue;
      const said = `${name}: the page ran ${ran.frames} clock frames, drew ${ran.drawn} pictures and played ${ran.played.toFixed(1)} s of video in ${screen.ms} ms, and the screen showed ${screen.changes} changes of it in ${screen.shots} frames; it stood still for ${screen.still} ms`;
      // What moves shows on the screen moving. A recording can stand still
      // a while (an app waiting), a replay waits between its steps, and an
      // eased move's last fractions of a pixel change nothing on the
      // screen, so what the browser draws itself (boxes, text, SVG, video)
      // is held to that; a loaded machine slows the page, and the screen
      // with it, so no rate is asked of the time it took.
      expect.soft(screen.changes, said).toBeGreaterThan(0);
      // A picture a canvas draws is handed to the compositor, which can hold
      // it back until something else repaints: that is the fault this
      // guards, held to frame by frame. No stretch of one picture longer
      // than `STILL` while the demo's canvases went on drawing; it is
      // measured in what they drew, so a slow page asks less of the screen.
      const stuck = screen.stills
        .filter(({ from, until }) => until - from > STILL)
        .map(({ from, until }) => ({ ms: Math.round(until - from), ...within(samples, from, until) }))
        .filter(({ drawn }) => drawn >= MOVING);
      expect.soft(stuck, `${said}; the stretches that stood still while its canvases drew`).toEqual([]);

      // Scrolled away, it runs nothing: neither the page's clock nor its
      // canvases, with nothing else started. Away is the end of the page
      // the demo is furthest from.
      await watched.evaluate((element) => {
        let scroller = element.parentElement;
        while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
        const box = element.getBoundingClientRect();
        // To the end of the page it is furthest from.
        if (scroller) scroller.scrollTop = box.top + scroller.scrollTop > scroller.scrollHeight / 2 ? 0 : scroller.scrollHeight;
      });
      await animationFrames(page, 4);
      const away = await watched.boundingBox();
      if (!(away && (away.y + away.height <= 0 || away.y >= page.viewportSize().height))) {
        expect.soft(away, `${name}: scrolled out of view`).toBe("out of view");
        continue;
      }
      const left = await rested(page);
      // What the demo itself does: the page's clock is the whole page's,
      // and scrolled to either end another demo may be in view and running
      // (the showcase's other recording), so what is held to nothing is the
      // demo's own: its canvases' pictures, its video's time, and any change
      // to what it is made of (a Lottie drawn in SVG).
      // A demo known to run out of view is not held to stopping, and says
      // so in the report: until it sleeps, the watch ticks, so whether a
      // check sees it run is a matter of time, not of the fix.
      const known = runsAway(name);
      if (known) {
        test.info().annotations.push({ type: "known", description: `${name}: ${known}` });
        report.push(`${name}: not held to stopping out of view: ${known}`);
        continue;
      }
      const quiet = await idleOver(watched, 1_000);
      expect.soft(quiet, `${name}: out of view, it runs nothing (the page's clock ran ${quiet.frames} frames and holds ${left} jobs; what changed: ${quiet.what.join("; ") || "nothing"})`).toMatchObject({ drawn: 0, played: 0, changed: 0 });
      // Back in view in a hidden tab, it runs nothing either. The page's
      // clock is not held to no frame: a timer of the page's own still
      // wakes it, as a hidden tab's throttled timers do.
      await centre(watched);
      await animationFrames(page, 4);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await animationFrames(page, 6);
      const held = await rested(page);
      await drawnOut(watched);
      const shut = await idleOver(watched, 1_000);
      expect.soft(shut, `${name}: in a hidden tab, it runs nothing (the page's clock ran ${shut.frames} frames and holds ${held} jobs; what changed: ${shut.what.join("; ") || "nothing"})`).toMatchObject({ drawn: 0, played: 0, changed: 0 });
    }
    test.info().annotations.push({ type: "demos", description: report.join("\n") });
    console.log(`${route}\n  ${report.join("\n  ")}`);
    expect(unexpected(errors)).toEqual([]);
  });
}
