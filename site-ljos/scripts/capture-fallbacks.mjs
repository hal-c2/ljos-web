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
// --check first asks whether the committed pictures drawn in software
// were drawn by the Chromium and renderer it runs in, as pictures.json
// records; where not (a new Playwright, say), it fails at once, naming
// both, since every picture would differ for that one cause. Then it draws them again into
// --out (test-results/pictures by default) and compares each with the
// committed one; where more of the picture
// differs than its tolerance, it writes <picture>.diff.png beside the new
// one (the new picture faded, what differs in magenta) and fails, naming
// it.
//
// Every machine draws alike: in software (SwiftShader's WebGL 2, WebGPU
// off, as on a runner with no GPU), at a fixed viewport and scale, in
// UTC and en-US, with the site's own fonts, and on a held clock. Time
// moves only a frame at a time, and only once the demo is made, what the
// page asked for has come and the GPU has drawn what it was given
// (picture-clock.mjs), so a demo is as far along in every drawing. Reduced
// motion is not asked for: it slows the site's motion rather than stopping
// it, and the clock is what holds the picture still. A picture with a glyph
// the face its text asks for lacks is refused, naming the text, the
// glyph and the machine's font it fell back to (picture-fonts.mjs),
// since each machine falls back to a font of its own.
//
// A recipe may say its demo is drawn on a GPU (made-pictures.mjs
// `ON_A_GPU`): what a reader sees of it, a 3D car say, is lit and shaded
// by their GPU, and software draws it otherwise. Those are drawn with the
// machine's GPU (ANGLE on Vulkan for WebGL 2, WebGPU on), the rest as
// above, and their entries say so (`drawn.gpu`, with the WebGPU adapter).
// A machine with no GPU leaves them as they were, and fails when asked
// for one by name; --check compares them only on the Chromium and GPU
// that drew them, and elsewhere says it left them out, and why.
//
// The browser encodes the WebP itself (a canvas), so no image tool is
// needed beside Playwright.
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { checkReport, digestOf, drawnByAnother, frameAround, gpuElsewhere, inputsOf, manifestPath, onAGpu, readManifest, recipes, shots as allShots, siteRoot } from "./made-pictures.mjs";
import { refusal, textInOtherFonts } from "./picture-fonts.mjs";
import { stepsUntilShown, stillDue, waitForTheGpu } from "./picture-clock.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
if (check) args.splice(args.indexOf("--check"), 1);
const outAt = args.indexOf("--out");
const outArg = outAt >= 0 ? args.splice(outAt, 2)[1] : null;
const unknown = args.filter((name) => !recipes.some((recipe) => recipe.name === name));
if (unknown.length) throw new Error(`no demo picture ${unknown.join(", ")}; there are ${recipes.map((recipe) => recipe.name).join(", ")}`);
const named = args.length > 0;
const shots = named ? allShots.filter((shot) => args.includes(shot.recipe.name)) : allShots;
// Drawn into bundle/assets, unless asked for elsewhere or checking.
const outDir = outArg ? resolve(outArg) : check ? join(siteRoot, "test-results/pictures") : null;
if (outDir) mkdirSync(outDir, { recursive: true });

// Software rendering: WebGL 2 on SwiftShader, which Chromium carries, so
// a runner and a desktop draw the same; without WebGPU the 3D demos draw
// with wgpu on WebGL 2, as for a reader whose browser has no WebGPU.
const SOFTWARE = ["--disable-features=WebGPU", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
// The machine's GPU, as a reader's browser uses theirs: WebGL 2 through
// ANGLE on Vulkan, and WebGPU, which Chromium on Linux keeps behind these
// flags, on.
const GPU = ["--use-angle=vulkan", "--enable-features=Vulkan,WebGPU", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist"];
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
const refused = [];
const drawn = [];
const leftOut = [];
const cannot = [];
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
  const software = await chromium.launch({ args: SOFTWARE });
  browserVersion = software.version();
  // The GPU's browser, for the recipes drawn on one, where this machine
  // has a GPU: null where its WebGL 2 or WebGPU is software's.
  let gpu = null;
  let onGpu = null;
  if (shots.some(({ recipe }) => recipe.gpu)) {
    gpu = await chromium.launch({ args: GPU });
    onGpu = { chromium: gpu.version(), ...(await inPage(gpu, renderersOf)) };
    if (!onAGpu(onGpu)) {
      console.log(`no GPU here: WebGL 2 is drawn by ${onGpu.renderer ?? "nothing"}, and WebGPU's adapter is ${onGpu.webgpu ?? "none"}`);
      await gpu.close();
      gpu = null;
      onGpu = null;
    }
  }
  const made = readManifest().made ?? {};
  if (check) {
    const committed = shots.map(({ file }) => made[file]).filter(Boolean);
    drawnElsewhere = drawnByAnother(committed, { chromium: browserVersion, renderer: (await inPage(software, renderersOf)).renderer });
  }
  for (const shot of drawnElsewhere ? [] : shots) {
    const name = basename(shot.file);
    if (shot.recipe.gpu && check) {
      const why = gpuElsewhere(made[shot.file]?.drawn, onGpu);
      if (why) {
        leftOut.push(`${name}: ${why}`);
        console.log(`left   ${leftOut.at(-1)}`);
        continue;
      }
    } else if (shot.recipe.gpu && !gpu) {
      (named ? cannot : leftOut).push(`${name}: it is drawn on a GPU, and this machine draws in software only`);
      console.log(`${named ? "CANNOT" : "left  "} ${name}, as it was: it is drawn on a GPU, and this machine has none`);
      continue;
    }
    const browser = shot.recipe.gpu ? gpu : software;
    const started = Date.now();
    const { png, renderer, frames, strays } = await draw(browser, shot);
    // Neither written nor compared: it would differ on the next machine.
    if (strays.length) {
      refused.push(`${name}: ${refusal(strays)}`);
      console.log(`REFUSE ${refused.at(-1)}`);
      continue;
    }
    const webp = await encode(software, png, shot.at.width);
    if (check) {
      writeFileSync(join(outDir, name), webp);
      const found = await compare(software, readFileSync(join(siteRoot, shot.file)), webp);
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
      drawn.push({ shot, renderer, on: shot.recipe.gpu ? onGpu : null });
      console.log(`drew ${name}${shot.recipe.gpu ? ` on ${onGpu.renderer}` : ""} in ${((Date.now() - started) / 1000).toFixed(1)} s (${frames} frames to draw it)`);
    }
  }
  await software.close();
  await gpu?.close();
} finally {
  server.kill();
}

// The manifest's entry for each picture drawn into bundle/assets; the
// rest of it (the other pictures, the external ones) stays as it was.
if (!check && !outDir && drawn.length) {
  const manifest = readManifest();
  const head = git("rev-parse", "HEAD");
  const pin = readFileSync(join(siteRoot, "ljos-ui.sha"), "utf8").trim();
  for (const { shot, renderer, on } of drawn) {
    const changed = git("status", "--porcelain", "--", ...shot.recipe.inputs) !== "";
    manifest.made[shot.file] = {
      recipe: shot.recipe.name,
      size: shot.size,
      scheme: shot.scheme,
      drawn: on
        ? { commit: head, uncommitted: changed, ljosUi: pin, gpu: true, renderer, webgpu: on.webgpu, chromium: on.chromium }
        : { commit: head, uncommitted: changed, ljosUi: pin, renderer, chromium: browserVersion },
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
if (leftOut.length) {
  console.log(`\nsite:pictures: ${leftOut.length} of ${shots.length} pictures, drawn on a GPU, left as they were${check ? " and not compared" : ""} (their sources are still held by tests/made-pictures.spec.js):\n  ${leftOut.join("\n  ")}`);
  // A pass that compared fewer pictures must not read as one that
  // compared them all: on a runner the job's page says which were not.
  if (check && process.env.GITHUB_ACTIONS) {
    const { notices, summary } = checkReport({ total: shots.length, leftOut });
    for (const notice of notices) console.log(notice);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
}
if (cannot.length) {
  console.error(`\nsite:pictures: ${cannot.length} of ${shots.length} pictures asked for by name cannot be drawn here; draw them on a machine with a GPU:\n  ${cannot.join("\n  ")}`);
}
if (refused.length) {
  console.error(`\nsite:pictures: ${refused.length} of ${shots.length} pictures refused, their text drawn in a font the site does not ship:\n  ${refused.join("\n  ")}`);
}
if (differing.length) {
  console.error(`\nsite:pictures --check: ${differing.length} of ${shots.length} pictures differ from what the build draws now:\n  ${differing.join("\n  ")}`);
  console.error("Draw them again with `mise run site:pictures`, look at them, and commit them with pictures.json.");
}
if (refused.length || differing.length || cannot.length) process.exit(1);
if (check) console.log(checkReport({ total: shots.length, leftOut }).pass);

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
    await context.addInitScript(waitForTheGpu);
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
    // The picture is the demo's frame above its toolbar (frameAround),
    // in view; the page does not move once it is laid out.
    const frame = await run.evaluate(frameAround, { width: shape.width, height: shape.height });
    await run.click();
    const views = () =>
      page.evaluate(() => {
        const all = [...document.querySelectorAll(".qq-view3d")].map(({ $view3d }) => $view3d).filter(Boolean);
        return { there: all.length, due: all.some(({ due }) => due), drawn: all.reduce((sum, { frames }) => sum + frames, 0) };
      });
    // Once it is drawn the toolbar's Run is its Pause.
    const pause = page.getByRole("button", { name: `Pause ${recipe.what}` });
    let frames = await stepsUntilShown({
      what: recipe.what,
      shown: () => pause.isVisible(),
      framed: async () => Boolean(recipe.framed) && (await views()).there > 0,
      quiet,
      step: () => page.clock.runFor(16),
      rest: () => page.waitForTimeout(50),
    });
    for (let ran = 0; ran < SETTLE; ran += 16, frames++) {
      await page.clock.runFor(16);
      await quiet();
    }
    // A 3D view still owes a frame (a model came in the last one): it is
    // drawn before the picture is taken.
    const settled = await views();
    for (let more = 0, now = settled; now.due; more++, frames++, now = await views()) {
      if (more > 300) throw new Error(stillDue(recipe.what, more, settled.drawn, now.drawn));
      await page.clock.runFor(16);
      await quiet();
    }
    const renderer = await page.evaluate(rendererOf);
    // A demo drawn on a GPU is drawn as a reader's browser with WebGPU
    // draws it: a 3D view that fell back to WebGL 2 is not that picture.
    if (recipe.gpu) {
      const backends = await page.evaluate(() => [...document.querySelectorAll(".qq-view3d")].map(({ $view3d }) => $view3d?.backend ?? null));
      const off = backends.filter((backend) => backend !== "webgpu");
      if (off.length) throw new Error(`its 3D views drew on ${backends.join(", ")}, not all on WebGPU`);
    }
    const png = await page.screenshot({ clip: frame, animations: "allow" });
    // A glyph that fell back to a font of this machine's is drawn
    // otherwise on the next, so the picture would never match a drawing
    // elsewhere.
    const strays = await textInOtherFonts(page, frame);
    return { png, renderer, frames, strays };
  } catch (error) {
    throw new Error(`${recipe.name} (${scheme}, ${at.viewport.width} wide): ${error.message}${said.length ? `\nwhat the page said:\n${said.slice(-20).join("\n")}` : ""}`, { cause: error });
  } finally {
    await context.close();
  }
}

// What draws WebGL 2 in the page: SwiftShader, through ANGLE, or the
// machine's GPU.
function rendererOf() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
}

// What draws WebGL 2 and WebGPU in a browser: WebGPU's adapter by its
// vendor and architecture, "fallback" for its software one.
async function renderersOf() {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  const adapter = await globalThis.navigator.gpu?.requestAdapter().catch(() => null);
  const said = adapter?.info;
  return {
    renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null,
    webgpu: said ? [said.vendor, said.architecture, said.device, said.isFallbackAdapter ? "fallback" : ""].filter(Boolean).join(" ") : null,
  };
}

// A page of its own for the canvas work, so it runs on real time. It is
// the site's robots.txt, not a blank page: WebGPU is only offered to a
// page of a secure origin, which a local server's is.
async function inPage(browser, work, arg) {
  const page = await browser.newPage();
  try {
    await page.goto(`${origin}/robots.txt`);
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
