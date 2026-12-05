// Draws the pictures of the site's own demos from the demos themselves,
// running in the built site, so what a reader sees before a demo runs,
// and instead of it where it cannot, is the demo as the site ships it:
//   mise run site:pictures [name…] [--check]
// or, with the site built in dist:
//   node scripts/capture-fallbacks.mjs [name…] [--check] [--out dir]
// The recipes (which demo, where on which page, at what sizes, from which
// files) are in made-pictures.mjs: the pro demos of Demos/pro.json on
// their own pages, wide and, where they have one, compact, and the frames
// on /demos/. Each is drawn light and dark.
//
// Drawing writes bundle/assets/<picture>[-compact][-dark].webp and the
// picture's entry in pictures.json: the commit and the ljos-ui pin it was
// drawn at, the renderer, and a digest of every file it was drawn from,
// which tests/made-pictures.spec.js holds the sources to. Look at them
// before committing.
//
// --check first asks whether the committed pictures were drawn by the
// Chromium and renderer it runs in, as pictures.json records; where not
// (a new Playwright, say), it fails at once, naming both, since every
// picture would differ for that one cause. Then it draws them again into
// --out (test-results/pictures by default) and compares each with the
// committed one; where more of the picture
// differs than its tolerance, it writes <picture>.diff.png beside the new
// one (the new picture faded, what differs in magenta) and fails, naming
// it.
//
// Every machine draws alike: in software (SwiftShader's WebGL 2, WebGPU
// off, as on a runner with no GPU), at a fixed viewport and scale, in
// UTC and en-US, with the site's own fonts, and on a held clock. Time
// moves only a frame at a time, and only once what the page asked for
// has come, so a demo is as far along in every drawing. Reduced motion
// is not asked for: it slows the site's motion rather than stopping it,
// and the clock is what holds the picture still.
//
// The browser encodes the WebP itself (a canvas), so no image tool is
// needed beside Playwright.
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { digestOf, drawnByAnother, inputsOf, manifestPath, readManifest, recipes, shots as allShots, siteRoot } from "./made-pictures.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
if (check) args.splice(args.indexOf("--check"), 1);
const outAt = args.indexOf("--out");
const outArg = outAt >= 0 ? args.splice(outAt, 2)[1] : null;
const unknown = args.filter((name) => !recipes.some((recipe) => recipe.name === name));
if (unknown.length) throw new Error(`no demo picture ${unknown.join(", ")}; there are ${recipes.map((recipe) => recipe.name).join(", ")}`);
const shots = args.length ? allShots.filter((shot) => args.includes(shot.recipe.name)) : allShots;
// Drawn into bundle/assets, unless asked for elsewhere or checking.
const outDir = outArg ? resolve(outArg) : check ? join(siteRoot, "test-results/pictures") : null;
if (outDir) mkdirSync(outDir, { recursive: true });

// Software rendering: WebGL 2 on SwiftShader, which Chromium carries, so
// a runner and a desktop draw the same; without WebGPU the 3D demos draw
// with wgpu on WebGL 2, as for a reader whose browser has no WebGPU.
const SOFTWARE = ["--disable-features=WebGPU", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
// The moment the page believes it is, at load; held from a minute on.
const HELD_AT = Date.UTC(2026, 0, 1, 9, 41);
// How long a demo runs on its held clock after it is drawn, before the
// picture is taken: its first frames have settled, and the watch has not
// yet rested on its always-on face (fifteen seconds).
const SETTLE = 1500;
// What a picture may differ from the committed one by, as a share of its
// pixels, and how far a pixel's channel may move before it counts: the
// encoder's loss and SwiftShader's rounding stay under these, a demo that
// has changed does not.
const TOLERANCE = 0.01;
const CHANNEL = 24;

const port = 4479;
const origin = `http://127.0.0.1:${port}`;
const git = (...rest) => execFileSync("git", rest, { cwd: siteRoot, encoding: "utf8" }).trim();

const server = spawn(process.execPath, [join(siteRoot, "scripts/serve.mjs"), join(siteRoot, "dist"), String(port), "/"], { stdio: "ignore" });
const differing = [];
const drawn = [];
let browserVersion = null;
let drawnElsewhere = null;
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/`)).ok) break;
    } catch {}
    if (i > 60) throw new Error("the site's server did not start; is it built (pnpm --filter ljos-site-ljos build)?");
    await new Promise((done) => setTimeout(done, 250));
  }
  const browser = await chromium.launch({ args: SOFTWARE });
  browserVersion = browser.version();
  if (check) {
    const made = readManifest().made ?? {};
    const committed = shots.map(({ file }) => made[file]).filter(Boolean);
    drawnElsewhere = drawnByAnother(committed, { chromium: browserVersion, renderer: await inPage(browser, rendererOf) });
  }
  for (const shot of drawnElsewhere ? [] : shots) {
    const started = Date.now();
    const { png, renderer, frames } = await draw(browser, shot);
    const webp = await encode(browser, png, shot.at.width);
    const name = basename(shot.file);
    if (check) {
      writeFileSync(join(outDir, name), webp);
      const found = await compare(browser, readFileSync(join(siteRoot, shot.file)), webp);
      const tolerance = readManifest().made?.[shot.file]?.tolerance ?? TOLERANCE;
      const line = `${name}: ${(found.share * 100).toFixed(2)} % of its pixels differ (tolerance ${(tolerance * 100).toFixed(2)} %)`;
      if (found.sized && found.share <= tolerance) console.log(`same   ${line}`);
      else {
        const diff = join(outDir, name.replace(/\.webp$/, ".diff.png"));
        writeFileSync(diff, found.diff);
        differing.push(found.sized ? `${line}; the difference: ${relative(process.cwd(), diff)}` : `${name}: drawn ${found.now}, committed ${found.was}`);
        console.log(`DIFFER ${differing.at(-1)}`);
      }
    } else {
      writeFileSync(outDir ? join(outDir, name) : join(siteRoot, shot.file), webp);
      drawn.push({ shot, renderer });
      console.log(`drew ${name} in ${((Date.now() - started) / 1000).toFixed(1)} s (${frames} frames to draw it)`);
    }
  }
  await browser.close();
} finally {
  server.kill();
}

// The manifest's entry for each picture drawn into bundle/assets; the
// rest of it (the other pictures, the external ones) stays as it was.
if (!check && !outDir && drawn.length) {
  const manifest = readManifest();
  const head = git("rev-parse", "HEAD");
  const pin = readFileSync(join(siteRoot, "ljos-ui.sha"), "utf8").trim();
  for (const { shot, renderer } of drawn) {
    const changed = git("status", "--porcelain", "--", ...shot.recipe.inputs) !== "";
    manifest.made[shot.file] = {
      recipe: shot.recipe.name,
      size: shot.size,
      scheme: shot.scheme,
      drawn: { commit: head, uncommitted: changed, ljosUi: pin, renderer, chromium: browserVersion },
      from: inputsOf(shot.recipe),
      digest: digestOf(join(siteRoot, shot.file)),
      tolerance: manifest.made[shot.file]?.tolerance ?? TOLERANCE,
    };
  }
  manifest.made = Object.fromEntries(Object.entries(manifest.made).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`wrote ${relative(process.cwd(), manifestPath)}`);
}

if (drawnElsewhere) {
  console.error(`site:pictures --check: ${drawnElsewhere}`);
  process.exit(1);
}
if (differing.length) {
  console.error(`\nsite:pictures --check: ${differing.length} of ${shots.length} pictures differ from what the build draws now:\n  ${differing.join("\n  ")}`);
  console.error("Draw them again with `mise run site:pictures`, look at them, and commit them with pictures.json.");
  process.exit(1);
}
if (check) console.log(`site:pictures --check: all ${shots.length} pictures are what the build draws`);

// One picture: the demo run in its frame on a held clock, the frame's
// picture area cut from the page, as a PNG at the shot's scale.
async function draw(browser, { recipe, at, shape, scheme }) {
  const context = await browser.newContext({
    viewport: at.viewport,
    deviceScaleFactor: at.scale,
    colorScheme: scheme,
    reducedMotion: "no-preference",
    timezoneId: "UTC",
    locale: "en-US",
  });
  const said = [];
  try {
    await context.clock.install({ time: HELD_AT });
    await context.addInitScript((picked) => localStorage.setItem("ljos.dev:scheme", picked), scheme);
    const page = await context.newPage();
    page.on("console", (message) => message.type() === "error" && said.push(message.text()));
    page.on("pageerror", (error) => said.push(error.message));
    // What the page has asked for and not yet had: time is held while
    // any of it is under way, so it comes at the same moment of the
    // demo's every drawing however fast the machine fetches it.
    const pending = new Set();
    page.on("request", (request) => pending.add(request));
    for (const done of ["requestfinished", "requestfailed"]) page.on(done, (request) => pending.delete(request));
    const quiet = async () => {
      for (let i = 0; pending.size; i++) {
        if (i > 1200) throw new Error(`still waiting for ${[...pending].map((request) => request.url()).join(", ")}`);
        await page.waitForTimeout(50);
      }
      // What came is read (a model parsed, a module compiled) in the
      // page's own tasks, which run on real time.
      await page.waitForTimeout(30);
    };
    await page.goto(`${origin}${recipe.route}`);
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.clock.pauseAt(HELD_AT + 60_000);
    const run = page.getByRole("button", { name: `Run ${recipe.what}` });
    await run.scrollIntoViewIfNeeded();
    // The demo's frame is the box around Run: the demo's own shape over
    // the toolbar Run is in. The picture is the part above the toolbar;
    // the page does not move once it is laid out. A shot is cut at the
    // viewport, so the frame is scrolled to just below the site's bar
    // first, and must then be wholly in view. The page scrolls in its own
    // Flickable, not the window.
    const frame = await run.evaluate(
      (node, { width, height }) => {
        for (let box = node.parentElement; box; box = box.parentElement) {
          const found = box.getBoundingClientRect();
          const surface = (found.width * height) / width;
          if (found.width > 300 && found.height > surface && found.height - surface < 120) {
            let scroller = box.parentElement;
            while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
            (scroller || document.scrollingElement).scrollTop += found.top - 72;
            const shown = box.getBoundingClientRect();
            if (shown.top < 64 || shown.top + surface > window.innerHeight) throw new Error(`the demo's frame (${Math.round(surface)} high) does not fit in the viewport`);
            return { x: shown.x, y: shown.y, width: shown.width, height: Math.round(surface) };
          }
        }
        throw new Error("no frame of the demo's shape around its Run");
      },
      { width: shape.width, height: shape.height },
    );
    await run.click();
    // Once it is drawn the toolbar's Run is its Pause; until then the
    // clock moves a frame at a time, once what was asked for has come.
    const pause = page.getByRole("button", { name: `Pause ${recipe.what}` });
    let frames = 0;
    for (;;) {
      await quiet();
      if (await pause.isVisible()) break;
      if (++frames > 3000) throw new Error(`${recipe.what} was not drawn in ${frames} frames`);
      await page.clock.runFor(16);
    }
    for (let ran = 0; ran < SETTLE; ran += 16, frames++) {
      await page.clock.runFor(16);
      await quiet();
    }
    // A 3D view still owes a frame (a model came in the last one): it is
    // drawn before the picture is taken.
    for (let more = 0; await page.evaluate(() => [...document.querySelectorAll(".qq-view3d")].some(({ $view3d }) => $view3d?.due)); more++, frames++) {
      if (more > 300) throw new Error(`${recipe.what}'s 3D view is still due a frame after ${more} more`);
      await page.clock.runFor(16);
      await quiet();
    }
    const renderer = await page.evaluate(rendererOf);
    const png = await page.screenshot({ clip: frame, animations: "allow" });
    return { png, renderer, frames };
  } catch (error) {
    throw new Error(`${recipe.name} (${scheme}, ${at.viewport.width} wide): ${error.message}${said.length ? `\nwhat the page said:\n${said.slice(-20).join("\n")}` : ""}`, { cause: error });
  } finally {
    await context.close();
  }
}

// What draws WebGL 2 in the page: SwiftShader, through ANGLE.
function rendererOf() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
}

// A page of its own for the canvas work, so it runs on real time.
async function inPage(browser, work, arg) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(work, arg);
  } finally {
    await page.close();
  }
}

// The PNG scaled to the file's width (the browser's best filter) and
// encoded as WebP.
async function encode(browser, png, width) {
  const bytes = await inPage(
    browser,
    async ({ data, width }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(width, Math.round((image.height * width) / image.width));
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.82 });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    },
    { data: png.toString("base64"), width },
  );
  return Uint8Array.from(bytes);
}

// The share of the pictures' pixels that differ (a channel by more than
// CHANNEL), and the difference as a PNG: the new picture faded, each
// differing pixel magenta.
async function compare(browser, was, now) {
  const found = await inPage(
    browser,
    async ({ was, now, channel }) => {
      const read = async (data) => {
        const image = await createImageBitmap(await (await fetch(`data:image/webp;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        return { canvas, context, pixels: context.getImageData(0, 0, image.width, image.height) };
      };
      const [a, b] = [await read(was), await read(now)];
      const size = ({ pixels }) => `${pixels.width}×${pixels.height}`;
      const sized = a.pixels.width === b.pixels.width && a.pixels.height === b.pixels.height;
      const out = b.context.createImageData(b.pixels.width, b.pixels.height);
      let count = 0;
      for (let i = 0; i < out.data.length; i += 4) {
        const one = a.pixels.data;
        const two = b.pixels.data;
        const off = sized && Math.max(Math.abs(one[i] - two[i]), Math.abs(one[i + 1] - two[i + 1]), Math.abs(one[i + 2] - two[i + 2])) > channel;
        if (off || !sized) count++;
        if (off) out.data.set([255, 0, 255, 255], i);
        else out.data.set([two[i] / 4 + 191, two[i + 1] / 4 + 191, two[i + 2] / 4 + 191, 255], i);
      }
      b.context.putImageData(out, 0, 0);
      const blob = await b.canvas.convertToBlob({ type: "image/png" });
      return { sized, share: count / (out.data.length / 4), was: size(a), now: size(b), diff: Array.from(new Uint8Array(await blob.arrayBuffer())) };
    },
    { was: Buffer.from(was).toString("base64"), now: Buffer.from(now).toString("base64"), channel: CHANNEL },
  );
  return { ...found, diff: Uint8Array.from(found.diff) };
}
