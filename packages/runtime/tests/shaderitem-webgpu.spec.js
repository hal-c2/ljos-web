// Ljos.Ui's shader items on WebGPU, from each shader's WGSL
// (shaderitem-scene.js). A browser is given a GPU for WebGPU only when it
// starts, so the whole file starts it so.
import { WRONG, drawnWith, drawsTheScene } from "./shaderitem-scene.js";
import { expect, open, test } from "./open.js";
import { WEBGPU, needsWebGPU } from "./webgpu.js";

test.use({ launchOptions: { args: WEBGPU } });
// Where it does not draw, shaderitem.spec.js draws the same on WebGL 2.
const drawsOnWebGPU = needsWebGPU();

test.describe("on WebGPU", () => {
  test.use({ told: [WRONG] });
  test.beforeEach(drawsOnWebGPU);

  test("a shader file draws from its WGSL, with its uniforms, grid and captures", async ({ page }) => {
    await open(page, "shaderitem");
    await drawsTheScene(page);
    expect(await drawnWith(page)).toEqual(["webgpu"]);
  });
});

