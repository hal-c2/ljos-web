// Ljos.Ui's shader items where a browser has no WebGPU: drawn on WebGL 2
// from the GLSL, or failed where it has neither (shaderitem-scene.js;
// shaderitem-webgpu.spec.js draws the same on WebGPU).
import { GRAY, NO_GPU, NO_WEBGPU, WRONG, drawnWith, drawsTheScene, statuses } from "./shaderitem-scene.js";
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

test.describe("on WebGL 2", () => {
  test.use({ told: [WRONG] });

  test("a browser without WebGPU draws the same from the GLSL", async ({ page }) => {
    await page.addInitScript(NO_WEBGPU);
    await open(page, "shaderitem");
    await drawsTheScene(page);
    expect(await drawnWith(page)).toEqual(["webgl2"]);
  });
});

test.describe("with neither", () => {
  test.use({ told: [[WRONG, /^ShaderItem: the browser has neither WebGPU nor WebGL 2/], { option: true }] });

  test("each shader item says it failed, and why", async ({ page }) => {
    await page.addInitScript(NO_GPU);
    await open(page, "shaderitem");
    await expect.poll(() => statuses(page)).toEqual(["failed", "failed", "failed", "failed", "failed"]);
    // A shader that does not compile says so before anything is asked of a GPU.
    expect(await page.evaluate(() => window.scene.wrongLog)).toMatch(/nothing/);
    expect(await page.evaluate(() => window.scene.splitLog)).toMatch(/neither WebGPU nor WebGL 2/);
    expect(await drawnWith(page)).toEqual([]);
    expect(await pixels(page, [[260, 20]])).toEqual([GRAY]);
  });
});
