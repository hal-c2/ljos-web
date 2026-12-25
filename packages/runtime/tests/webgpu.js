// Whether WebGPU draws in the browser a spec started. An adapter is not
// enough: a runner's Chromium, with no GPU, offered one (SwiftShader) whose
// canvases stayed black and whose instance went.
import { test } from "./open.js";
import { pixels } from "./pixels.js";

// What such a browser says of itself, whatever the page did.
const INSTANCE_GONE = /^A valid external Instance reference no longer exists\.$/;

// Asks it once a worker, for a spec that starts its browser with WebGPU, and
// gives the test's `beforeEach` that skips where WebGPU does not draw, saying
// what was asked and what was got; where it does, the test runs, so a
// renderer that stops drawing on a GPU that draws fails.
//
// A test that does not need WebGPU to draw runs where it does not, and its
// page still asks that WebGPU: that its instance went is the browser's to
// say, not the page's. Where WebGPU draws, it is the page's, and fails.
export function needsWebGPU() {
  let webgpu = null;
  test.beforeAll(async ({ browser }, testInfo) => {
    webgpu ??= await webgpuDraws(browser, testInfo.project.use.baseURL);
  });
  test.use({ itself: async ({}, use) => use(webgpu?.draws === false ? [INSTANCE_GONE] : []) });
  return () => test.skip(!webgpu.draws, `WebGPU does not draw here: ${webgpu.why}`);
}

// Asked of WebGPU alone and none of the renderer: a canvas cleared red, read
// back from the page as the tests read their pictures.
async function webgpuDraws(browser, baseURL) {
  const page = await browser.newPage({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
  const said = [];
  try {
    // On the tests' own origin: WebGPU is only a secure context's, and
    // about:blank's document, as setContent writes it, has no navigator.gpu.
    // What the browser says is heard from then on: the address is any.
    await page.goto(new URL("/favicon.ico", baseURL).href);
    page.on("console", (message) => message.type() === "error" && said.push(message.text()));
    page.on("pageerror", (error) => said.push(error.message));
    await page.setContent('<body style="margin:0;background:#000"><canvas width="64" height="64"></canvas></body>');
    const asked = await page.evaluate(async () => {
      if (!navigator.gpu) return { why: "the page has no navigator.gpu" };
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return { why: "WebGPU has no adapter" };
      const { vendor, architecture, description } = adapter.info ?? {};
      const name = [vendor, architecture, description].filter(Boolean).join(", ") || "an adapter that gives no name";
      const device = await adapter.requestDevice();
      const context = document.querySelector("canvas").getContext("webgpu");
      context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: "opaque" });
      const encoder = device.createCommandEncoder();
      const view = context.getCurrentTexture().createView();
      encoder.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" }] }).end();
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return { name };
    });
    if (asked.why) return { draws: false, why: asked.why };
    const [got] = await pixels(page, [[32, 32]]);
    const [red, green, blue] = got.split(" ").map(Number);
    if (red >= 252 && green <= 3 && blue <= 3 && !said.length) return { draws: true };
    const told = said.length ? `, and the browser said: ${said.join(" | ")}` : "";
    return { draws: false, why: `a canvas ${asked.name} cleared red shows ${got}${told}` };
  } catch (error) {
    return { draws: false, why: `clearing a canvas threw: ${error.message}${said.length ? `, and the browser said: ${said.join(" | ")}` : ""}` };
  } finally {
    await page.close();
  }
}
