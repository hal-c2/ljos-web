import { test } from "../open.js";
import { needsWebGPU } from "../webgpu.js";

// Started without the arguments that give a browser with no screen a GPU for
// WebGPU, so it has none.
const drawsOnWebGPU = needsWebGPU({ limit: 3000 });

test("draws on WebGL 2", async ({ page }) => {
  await page.setContent("<canvas></canvas>");
});

test.describe("on WebGPU", () => {
  test.beforeEach(drawsOnWebGPU);
  test("draws", () => {});
});
