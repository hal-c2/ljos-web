// Ljos.Ui's shader items on WebGPU, from each shader's WGSL
// (shaderitem-scene.js). A browser is given a GPU for WebGPU only when it
// starts, so the whole file starts it so.
import { WEBGPU, WRONG, drawnWith, drawsTheScene } from "./shaderitem-scene.js";
import { expect, open, test } from "./open.js";

test.use({ launchOptions: { args: WEBGPU } });

test.describe("on WebGPU", () => {
  test.use({ told: [WRONG] });

  test("a shader file draws from its WGSL, with its uniforms, grid and captures", async ({ page }) => {
    await open(page, "shaderitem");
    const adapter = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
    test.skip(!adapter, "this machine gives a browser no WebGPU adapter: shaderitem.spec.js draws the same on WebGL 2");
    await drawsTheScene(page);
    expect(await drawnWith(page)).toEqual(["webgpu"]);
  });
});

