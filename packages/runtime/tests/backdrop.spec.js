// Ljós's BackdropEffect and BackdropGroup on the web (QtQuick/Effects/
// BackdropEffect.js), from `import Ljos.Ui`. The colours are those of
// ljos-ui's `features/items/backdrop-effect.feature`, worked from the
// native material's formulas.
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const colours = async (page, points) => (await pixels(page, points)).map((colour) => colour.split(" ").map(Number));

function near(read, wanted, slack = 2) {
  expect(read.length).toBe(wanted.length);
  read.forEach((colour, index) => {
    const off = Math.max(...colour.map((channel, each) => Math.abs(channel - wanted[index][each])));
    expect(off, `colour ${index}: ${colour} for ${wanted[index]}`).toBeLessThanOrEqual(slack);
  });
}

// What native says of an effect nothing was set on.
const DEFAULTS = {
  radius: 0,
  topLeftRadius: -1,
  bottomRightRadius: -1,
  blur: 0,
  blurTail: 0,
  blurTailScale: 2.5,
  saturation: 1,
  brightness: 0,
  lensing: 0,
  edge: 0,
  lensFalloff: 2,
  dispersion: 0,
  rim: 0,
  rimWidth: 1,
  lightAngle: -45,
  rimOpposite: 0.35,
  toneKnee: 1,
  toneSlope: 1,
  spill: 0,
  spillWidth: 0,
  toneWidth: 0.2,
  toneChroma: 1,
  clarity: 0,
  rimSpike: 0,
  rimSpikeWidth: 0.64,
  highlight: 0,
  noise: 0,
  borderWidth: 0,
  shadowBlur: 0,
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  shadowSides: 1,
  quality: 0,
  contentLuminance: 1,
  contentIsDark: false,
};

test("BackdropEffect has native's defaults, and Quality's names", async ({ page }) => {
  await open(page, "backdrop");
  const read = await page.evaluate((names) => {
    const { plain } = window.objects;
    const colour = (c) => [c.r, c.g, c.b, c.a].map((v) => Math.round(v * 255));
    return {
      ...Object.fromEntries(names.map((name) => [name, plain[name]])),
      fill: colour(plain.fill),
      tint: colour(plain.tint),
      fallbackColor: colour(plain.fallbackColor),
      lists: [plain.saturationLuma.length, plain.lensProfile.length],
      highlightAt: [plain.highlightAt.x, plain.highlightAt.y],
      qualities: Array.from(window.objects.qualities),
      spacing: window.objects.grouped.spacing,
    };
  }, Object.keys(DEFAULTS));
  expect(read).toMatchObject({
    ...DEFAULTS,
    fill: [0, 0, 0, 0],
    tint: [0, 0, 0, 0],
    fallbackColor: [242, 242, 242, 255],
    lists: [0, 0],
    highlightAt: [0, 0],
    spacing: 12,
    qualities: [0, 1, 2, 3],
  });
});

test("BackdropEffect draws what lies beneath as its material, under its children", async ({ page }) => {
  await open(page, "backdrop");
  near(
    await colours(page, [
      // Nothing set.
      [50, 50],
      // Rounded: outside the corner, red; along the top, grey.
      [2, 102],
      [50, 102],
      // Opaque.
      [150, 150],
      // Children on its white fill.
      [215, 215],
      [250, 250],
    ]),
    [
      [51, 102, 204],
      [255, 0, 0],
      [76, 76, 76],
      [32, 32, 32],
      [0, 255, 0],
      [255, 255, 255],
    ],
  );
  // Saturation 0 about Rec. 601's luma (CSS's saturate() makes 54 of it),
  // half white over black, and brightness added (CSS's brightness() makes
  // 102 of it).
  near(await colours(page, [[250, 50], [350, 50], [350, 250]]), [[76, 76, 76], [128, 128, 128], [77, 77, 77]]);
  // Stripes, black and white, blurred to their mean.
  near(await colours(page, [[150, 50], [151, 50]]), [[128, 128, 128], [128, 128, 128]], 12);
  // A tint's hue at the grey's own luma: native shifts #3366cc by the
  // difference of the lumas.
  near(await colours(page, [[350, 150]]), [[81, 132, 234]], 3);
  // A shadow 7.5 past the outline cast 6 down, of blur 16 and alpha 0.6:
  // 27 levels off white.
  near(await colours(page, [[100, 283]]), [[228, 228, 228]], 3);
});

// The border is drawn inside the outline, as natively, in its own colour
// over the fill. The effect spans 320–380 by 20–80 on the 400 by 300 page,
// so its border holds 320–324 and 376–380 each way: the middle of each side
// (322 and 378) is green, the fill's half white shows inside it (326) and
// black outside (317).
test("BackdropEffect draws its border inside its outline, in its colour", async ({ page }) => {
  await open(page, "backdrop");
  near(
    await colours(page, [[322, 50], [378, 50], [350, 22], [350, 78], [326, 50], [350, 74], [317, 50], [350, 83]]),
    [[0, 255, 0], [0, 255, 0], [0, 255, 0], [0, 255, 0], [128, 128, 128], [128, 128, 128], [0, 0, 0], [0, 0, 0]],
  );
});

test("BackdropEffect on Auto turns opaque while the reader asks for less transparency", async ({ page }) => {
  await open(page, "backdrop");
  near(await colours(page, [[250, 150]]), [[255, 0, 0]]);
  const device = await page.context().newCDPSession(page);
  await device.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  near(await colours(page, [[250, 150], [150, 150]]), [[32, 32, 32], [32, 32, 32]]);
  // A chosen quality is kept over the setting.
  await page.evaluate(() => {
    window.objects.auto.quality = 1;
    window.flush();
  });
  near(await colours(page, [[250, 150]]), [[255, 0, 0]]);
});

// Native's BlurOnly is Full without the lens, dispersion, rim and glow: the
// blur, the colours, the tint and the fill stay. The web draws none of
// those four on Full either, so the two draw alike.
test("BackdropEffect on BlurOnly blurs, turns and tints what lies beneath as on Full", async ({ page }) => {
  await open(page, "backdrop");
  await page.evaluate(() => {
    for (const name of ["striped", "grey", "tinted"]) window.objects[name].quality = 2;
    window.flush();
  });
  near(await colours(page, [[150, 50], [151, 50]]), [[128, 128, 128], [128, 128, 128]], 12);
  near(await colours(page, [[250, 50]]), [[76, 76, 76]]);
  near(await colours(page, [[350, 150]]), [[81, 132, 234]], 3);
});
