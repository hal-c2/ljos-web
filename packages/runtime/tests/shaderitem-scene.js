// What the shader item specs share (shaderitem.spec.js, shaderitem-webgpu.spec.js):
// Ljos.Ui's shader items on the web (scenes/shaderitem.ljos,
// site-ljos/features/shader-items.feature): a shader file imported as a type draws
// where the item is, on WebGPU from its WGSL and on WebGL 2 from its GLSL
// where a browser has no WebGPU, and says it failed where it has neither.
// What each is to look like is what ljos-ui draws of the same files.
import { expect } from "./open.js";
import { pixels } from "./pixels.js";

export const RED = "255 0 0";
export const GREEN = "0 255 0";
export const BLUE = "0 0 255";
export const WHITE = "255 255 255";
export const GRAY = "128 128 128";

// What a browser with a GPU for WebGPU is started with to give it to a
// page without a screen (tests/wgpu.config.js).
export const WEBGPU = ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-angle=vulkan", "--ignore-gpu-blocklist"];
// A browser without WebGPU, as most still are.
export const NO_WEBGPU = () => {
  delete Navigator.prototype.gpu;
  if (self.WorkerNavigator) delete WorkerNavigator.prototype.gpu;
};
// Nor WebGL 2.
export const NO_GPU = () => {
  delete Navigator.prototype.gpu;
  if (self.WorkerNavigator) delete WorkerNavigator.prototype.gpu;
  for (const kind of [HTMLCanvasElement, OffscreenCanvas]) {
    const context = kind.prototype.getContext;
    kind.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" || type === "webgl" ? null : context.call(this, type, ...rest);
    };
  }
};

// `wrong.wgsl` is there to fail, and the item says so.
export const WRONG = /^ShaderItem: .*nothing/s;

export const statuses = (page) => page.evaluate(() => [...window.scene.statuses]);
export const drawnWith = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll("canvas")].map((canvas) => canvas.dataset.drawnWith).filter(Boolean))]);

// The scene as both backends are to draw it.
export async function drawsTheScene(page) {
  await expect.poll(() => statuses(page)).toEqual(["ready", "ready", "failed", "ready", "ready"]);
  expect(await page.evaluate(() => window.scene.wrongLog)).toMatch(/nothing/);
  const points = {
    // A WGSL file's uniforms, and a Qt GLSL file's with the default vertex stage.
    split: [
      [10, 20],
      [90, 20],
    ],
    tint: [
      [130, 20],
      [210, 20],
    ],
    // What the page shows where a shader failed.
    fallback: [[260, 20]],
    // A uniform named as the item's own `scale`: split where the file's
    // says, the item at its own size (half as big, it would miss 250).
    named: [
      [250, 80],
      [330, 80],
    ],
    // A curve a grid of one cell cannot show, and one of eight rows does.
    grid: [
      [95, 80],
      [215, 80],
      [160, 80],
    ],
    // A picture, and the part of it a Capture's area is.
    picture: [
      [10, 140],
      [90, 140],
      [130, 140],
      [210, 140],
    ],
    // Repeated and clamped twice over.
    wrap: [
      [10, 200],
      [40, 200],
      [60, 200],
      [130, 200],
      [180, 200],
    ],
    // An item the page draws, taken where it is hidden.
    dom: [
      [10, 260],
      [70, 260],
      [150, 260],
    ],
    // The sizes of what was taken: a size asked for, and a picture's own.
    sizes: [
      [300, 260],
      [350, 260],
    ],
  };
  const read = async () => Object.fromEntries(await Promise.all(Object.entries(points).map(async ([name, at]) => [name, await pixels(page, at)])));
  await expect
    .poll(read)
    .toEqual({
      split: [RED, BLUE],
      tint: [GREEN, BLUE],
      fallback: [GRAY],
      named: [RED, BLUE],
      grid: [GREEN, WHITE, GREEN],
      picture: [RED, BLUE, BLUE, BLUE],
      wrap: [RED, BLUE, RED, RED, BLUE],
      dom: [WHITE, RED, BLUE],
      sizes: ["2 1 0", "40 20 0"],
    });

  // The smallest mipmap level: the picture's own where it has none, every
  // pixel of it at once where it has them.
  const [none, mipmapped] = await pixels(page, [
    [250, 140],
    [260, 200],
  ]);
  expect(none).toBe(RED);
  const [r, g, b] = mipmapped.split(" ").map(Number);
  expect({ r: r > 80, g: g < 40, b: b > 80 }, mipmapped).toEqual({ r: true, g: true, b: true });

  // A Capture that is not live keeps what it took until it is asked again.
  await page.evaluate(() => window.scene.recolor());
  await expect.poll(() => pixels(page, [[190, 250]])).toEqual([GREEN]);
  expect(await pixels(page, [[240, 260]])).toEqual([RED]);
  await page.evaluate(() => window.scene.retake());
  await expect.poll(() => pixels(page, [[240, 260]])).toEqual([GREEN]);

  // A hidden item is shown again when the Capture no longer hides it.
  await page.evaluate(() => window.scene.hideNot());
  await expect.poll(() => pixels(page, [[10, 260]])).toEqual([RED]);
}

