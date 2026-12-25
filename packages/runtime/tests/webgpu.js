// A browser that draws on WebGPU, and whether it does.
import { test } from "./open.js";
import { pixels } from "./pixels.js";

// What a spec that draws on WebGPU starts its browser with: without a screen
// Chromium gives a page no GPU for WebGPU of itself. On a CI runner, which
// has none, and with LJOS_SOFTWARE_GPU=1, it draws in software (SwiftShader).
// All three are told so: where only WebGPU's adapter is SwiftShader's,
// Chromium cannot make the texture a canvas shows ("Could not find
// SharedImageBackingFactory"), and the page's WebGPU instance goes.
const software = process.env.LJOS_SOFTWARE_GPU ? process.env.LJOS_SOFTWARE_GPU === "1" : Boolean(process.env.CI);
export const WEBGPU = [
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  ...(software
    ? ["--use-vulkan=swiftshader", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader"]
    : ["--use-angle=vulkan", "--ignore-gpu-blocklist"]),
];
const TRY = software ? "" : " (LJOS_SOFTWARE_GPU=1 draws it in software)";

// How long the browser has to answer, beside what a test is given.
const LIMIT = 20_000;

// For a spec that starts its browser with WEBGPU: gives the `beforeEach` of
// its tests that draw on it, or what one awaits first. On a machine whose
// GPU does not draw WebGPU it skips them, saying what was asked and what was
// got. In software it is there to be drawn on, so not drawing is a failure:
// a runner's night is not green with WebGPU untested. Where it draws they
// run, so a renderer that stops drawing fails; and where asking went wrong
// they fail with why, as that says nothing of the GPU.
//
// Only what needs the answer asks, once a worker: a test that draws on
// WebGL 2, or not at all, does not wait for WebGPU.
export function needsWebGPU({ limit = LIMIT } = {}) {
  let asked = null;
  return async ({ page }) => {
    const info = test.info();
    // For `skips.js`, which says how many of these ran.
    const counted = { type: "webgpu", description: "did not run" };
    info.annotations.push(counted);
    if (!asked) info.setTimeout(info.timeout && info.timeout + limit);
    const { draws, why } = await (asked ??= webgpuDraws(page.context().browser(), info.project.use.baseURL, limit));
    const not = `WebGPU does not draw here: ${why}${TRY}`;
    if (!draws && software) throw new Error(not);
    test.skip(!draws, not);
    counted.description = "ran";
  };
}

// Asked of WebGPU alone and none of the renderer: a canvas cleared red, read
// back from the page as the tests read their pictures. That it has no
// adapter, or that the canvas stays black, is an answer. Anything else that
// is not red is thrown, with what was being done.
async function webgpuDraws(browser, baseURL, limit) {
  let page = null;
  let doing = "opening a page";
  const said = [];
  const told = () => (said.length ? `; the browser said: ${[...new Set(said)].join(" | ")}` : "");
  const answer = async () => {
    page = await browser.newPage({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
    // On the tests' own origin: WebGPU is only a secure context's, and
    // about:blank's document, as setContent writes it, has no navigator.gpu.
    // What the browser says is heard from then on: the address is any.
    await page.goto(new URL("/favicon.ico", baseURL).href);
    page.on("console", (message) => (message.type() === "error" || message.type() === "warning") && said.push(message.text()));
    page.on("pageerror", (error) => said.push(error.message));
    await page.setContent('<body style="margin:0;background:#000"><canvas width="64" height="64"></canvas></body>');
    doing = "asking for an adapter";
    const { none, name } = await page.evaluate(async () => {
      if (!isSecureContext) throw new Error(`${location.href} is no secure context`);
      if (!navigator.gpu) return { none: "the page has no navigator.gpu" };
      const adapter = (window.adapter = await navigator.gpu.requestAdapter());
      if (!adapter) return { none: "WebGPU has no adapter" };
      const { vendor, architecture, description } = adapter.info ?? {};
      return { name: [vendor, architecture, description].filter(Boolean).join(", ") || "an adapter that gives no name" };
    });
    if (none) return { draws: false, why: none };
    doing = `asking ${name} for a device`;
    await page.evaluate(async () => {
      const device = (window.device = await window.adapter.requestDevice());
      document.querySelector("canvas").getContext("webgpu").configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: "opaque" });
    });
    // A busy machine may show a picture late: black is what it still is
    // after a few.
    let got;
    for (let look = 0; look < 10; look++) {
      doing = `clearing a canvas on ${name}`;
      await page.evaluate(async () => {
        const encoder = window.device.createCommandEncoder();
        const view = document.querySelector("canvas").getContext("webgpu").getCurrentTexture().createView();
        encoder.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }] }).end();
        window.device.queue.submit([encoder.finish()]);
        await window.device.queue.onSubmittedWorkDone();
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      doing = `reading back what ${name} cleared red`;
      [got] = await pixels(page, [[32, 32]]);
      const [red, green, blue] = got.split(" ").map(Number);
      if (red >= 252 && green <= 3 && blue <= 3) return { draws: true };
      if (Math.max(red, green, blue) > 3) throw new Error(`it shows ${got}, neither red nor black`);
    }
    return { draws: false, why: `a canvas ${name} cleared red shows ${got}${told()}` };
  };
  let late;
  try {
    return await Promise.race([
      answer(),
      new Promise((_, fail) => (late = setTimeout(() => fail(new Error(`no answer in ${limit / 1000} s`)), limit))),
    ]);
  } catch (error) {
    throw new Error(`whether WebGPU draws here is not known${TRY}: ${doing}: ${error.message}${told()}`, { cause: error });
  } finally {
    clearTimeout(late);
    // Not waited for: a browser that gave no answer may not close it either.
    page?.close().catch(() => {});
  }
}
