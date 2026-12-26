// The pictures of the site's own demos, which scripts/capture-fallbacks.mjs
// draws from the built site, and the manifest (pictures.json) that says of
// every picture the site ships where it came from. Shared by the script,
// which writes the manifest, and tests/made-pictures.spec.js, which reads
// it beside the files: a picture is stale once a file it was drawn from
// has changed and it has not been drawn again.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { demos, route } from "./pro.mjs";

export const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const manifestPath = join(siteRoot, "pictures.json");

// Where a picture stands decides how it is drawn: in a frame as wide as
// the page's measure at a desktop's width, or on a narrow page whose
// frame is a phone's width. `scale` is the screen's density it is drawn
// at, `width` the file's width.
//   wide: a pro demo's own page, twice the frame for dense screens.
//   compact: a pro demo's page on a phone, three times.
//   page: a frame on /demos/, at the width its pictures have always had
//   there (the frame is 1280 wide; a reader on a dense screen gets the
//   demo itself, not its picture, once it runs).
export const SIZES = {
  wide: { suffix: "", viewport: { width: 1440, height: 900 }, scale: 2, width: 1600 },
  compact: { suffix: "-compact", viewport: { width: 400, height: 900 }, scale: 3, width: 1100 },
  page: { suffix: "", viewport: { width: 1440, height: 900 }, scale: 1, width: 1040 },
};

// What every picture is drawn from beside its demo: the frame that holds
// it, the site's tokens and fonts, the page's own look.
const SHARED = ["bundle/Site/DemoFrame.ljos", "bundle/tokens.js", "bundle/looks.ts", "bundle/assets/fonts"];

// The frames on /demos/ (Site/DemosPage.ljos), each a demo of its own file.
// `framed`: it says it is drawn by the frames its 3D view counts, so the held
// clock moves for them (picture-clock.mjs); for any other demo it stands
// until the demo is drawn.
const PAGE = { route: "/demos/", shape: { width: 720, height: 420 }, inputs: ["bundle/Site/DemosPage.ljos", "bundle/Demos/later.js"] };
const onDemosPage = [
  { name: "lottie", what: "the Lottie demo", picture: "demo-lottie", inputs: ["bundle/Demos/Lottie.ljos", "bundle/Demos/lottie"] },
  { name: "orbit", what: "the 3D demo", picture: "demo-orbit", framed: true, inputs: ["bundle/Demos/Orbit.ljos", "bundle/Demos/logic/orbit.ts"] },
  { name: "shader", what: "the shader demo", picture: "demo-shader", inputs: ["bundle/Demos/Shader.ljos", "bundle/Demos/logic/shader.ts"] },
  { name: "field-guide", what: "the field guide", picture: "demo-app", inputs: ["bundle/Demos/FieldGuide.ljos", "bundle/Demos/logic/fieldGuide.ts"] },
  { name: "motion", what: "the motion demo", picture: "demo-motion", inputs: ["bundle/Demos/Motion.ljos", "bundle/Demos/logic/motion.ts", "bundle/motion.js"] },
].map((demo) => ({ ...demo, route: PAGE.route, sizes: [["page", PAGE.shape]], inputs: [...demo.inputs, ...PAGE.inputs, ...SHARED] }));

// The demos drawn on a GPU rather than in software: what a reader sees
// of them is drawn by their own GPU, and software lights and shades it
// otherwise (the cockpit's car, which wgpu draws on WebGPU where the
// browser has it). They are drawn on the machine's GPU, WebGPU on, and
// compared only on the GPU that drew them (capture-fallbacks.mjs).
const ON_A_GPU = new Set(["cockpit"]);

// The pro demos (Demos/pro.json): their apps come from ljos-ui at the
// commit site-ljos/ljos-ui.sha pins, so the pin is what they are drawn
// from, with the file that runs each in its frame.
const pro = demos.map((demo) => ({
  name: demo.name,
  gpu: ON_A_GPU.has(demo.name),
  what: demo.what,
  picture: demo.picture,
  route: route(demo),
  scheme: demo.scheme,
  sizes: [["wide", { width: demo.width, height: demo.height }], ...(demo.compact ? [["compact", demo.compact]] : [])],
  inputs: ["ljos-ui.sha", "bundle/Demos/pro.json", `bundle/Demos/${demo.app}`, "bundle/Site/ProDemoPage.ljos", ...SHARED],
}));

export const recipes = [...pro, ...onDemosPage];

// Each picture a recipe makes: one per size and scheme.
export const shotsOf = (recipe) =>
  recipe.sizes.flatMap(([size, shape]) =>
    ["light", "dark"].map((scheme) => ({
      recipe,
      size,
      at: SIZES[size],
      shape,
      scheme,
      file: `bundle/assets/${recipe.picture}${SIZES[size].suffix}${scheme === "dark" ? "-dark" : ""}.webp`,
    })),
  );
export const shots = recipes.flatMap(shotsOf);

const filesUnder = (path) =>
  statSync(path).isDirectory()
    ? readdirSync(path)
        .sort()
        .flatMap((name) => filesUnder(join(path, name)))
    : [path];

// What a recipe is drawn from, input by input: each file under it by
// path and content (a moved file counts as an edited one does), so a
// stale picture names the input that changed.
export function inputsOf(recipe) {
  return Object.fromEntries(
    recipe.inputs.map((input) => {
      const path = join(siteRoot, input);
      if (!existsSync(path)) throw new Error(`${recipe.name} is drawn from ${input}, which is not there`);
      const hash = createHash("sha256");
      for (const file of filesUnder(path)) {
        hash.update(relative(siteRoot, file).split(sep).join("/"));
        hash.update("\0");
        hash.update(readFileSync(file));
        hash.update("\0");
      }
      return [input, `sha256:${hash.digest("hex")}`];
    }),
  );
}

export const digestOf = (path) => `sha256:${createHash("sha256").update(readFileSync(path)).digest("hex")}`;

// The pictures the build copies into the site (scripts/build.mjs,
// writeShared): the assets' pictures, the brand's rasters and the
// showcase's media. The SVG marks are drawn by hand, as sources.
// The media are copied as a tree, so a file in a folder of them ships
// as one beside them does. `root` is the site's, or a fixture's laid
// out as it is.
export function shippedPictures(root = siteRoot) {
  const assets = readdirSync(join(root, "bundle/assets"))
    .filter((name) => /^(demo|light)-.*\.webp$|^built-.*\.(webp|png)$|^(og-image|apple-touch-icon)\.png$/.test(name))
    .map((name) => `bundle/assets/${name}`);
  const media = filesUnder(join(root, "bundle/Showcase/media")).map((file) => relative(root, file).split(sep).join("/"));
  return [...assets, ...media].sort();
}

const by = ({ chromium, renderer } = {}) => `Chromium ${chromium ?? "(not recorded)"} on ${renderer ?? "(no renderer recorded)"}`;

// Whether the made pictures drawn in software were drawn by another
// browser than `now` ({ chromium, renderer }, the one a check runs in),
// and if so, what to say. Pixels are compared only between drawings of
// one Chromium on one renderer: another rounds and encodes otherwise, and
// a check that went on would fail every picture as drift without naming
// why. Null when every one was drawn by what runs now. The pictures drawn
// on a GPU are another machine's by design, and left to `gpuElsewhere`.
export function drawnByAnother(made, now) {
  const others = Object.values(made)
    .map(({ drawn }) => drawn)
    .filter((drawn) => !drawn?.gpu)
    .filter((drawn) => drawn?.chromium !== now.chromium || drawn?.renderer !== now.renderer);
  if (!others.length) return null;
  return (
    `the committed pictures were drawn by ${[...new Set(others.map(by))].join(" and by ")}, and this check runs ${by(now)}; ` +
    "pictures from another browser are not compared pixel by pixel. " +
    "Draw them again with `mise run site:pictures`, look at them, and commit them with pictures.json."
  );
}

// Why a picture drawn on a GPU (`drawn`, its manifest entry's) cannot be
// compared on `now` ({ chromium, renderer, webgpu }, the GPU browser a
// check runs, or null on a machine with none), or null where it can: its
// pixels are that GPU's, and another rounds, filters and shades them
// otherwise.
export function gpuElsewhere(drawn, now) {
  if (!now) return `it was drawn on ${by(drawn)}, and this machine draws in software only`;
  if (drawn?.chromium !== now.chromium || drawn?.renderer !== now.renderer) return `it was drawn on ${by(drawn)}, and this check runs ${by(now)}`;
  return null;
}

// What a check says of the pictures it compared, given the reasons each
// one drawn on a GPU was left out: its pass line, and on an Actions run a
// notice for each left out and a step summary listing them. A pass that
// compared fewer pictures must not read as one that compared them all.
export function checkReport({ total, leftOut }) {
  const compared = total - leftOut.length;
  const said = compared ? `all ${compared} pictures compared are what the build draws` : "no picture was compared here";
  return {
    pass: `site:pictures --check: ${said}${leftOut.length ? `; ${leftOut.length} drawn on a GPU were not compared` : ""}`,
    notices: leftOut.map((why) => `::notice title=Not compared here::${why}`),
    summary: leftOut.length
      ? `### ${leftOut.length} of ${total} pictures not compared\n\nDrawn on a GPU, so only \`mise run site:pictures --check\` on that GPU compares them:\n\n${leftOut.map((why) => `- ${why}`).join("\n")}\n`
      : "",
  };
}

// Whether a browser's renderers are a GPU's: WebGL 2 not drawn in
// software, and a WebGPU adapter that is not the fallback one. The
// fallback is known by the word renderersOf puts last, not by its name,
// which is whatever the browser's software adapter calls itself.
export const onAGpu = ({ renderer, webgpu }) =>
  Boolean(renderer && webgpu && !/swiftshader|llvmpipe|softpipe|lavapipe/i.test(`${renderer} ${webgpu}`) && !/\bfallback$/.test(webgpu));

// In the page, given a demo's Run: the demo's frame, which is the box
// around Run of the demo's own shape over the toolbar Run is in, scrolled
// to just below the site's bar and wholly in view, as a screenshot's clip
// of the part above the toolbar. The page scrolls in its own Flickable,
// not the window. Shared by the drawing and by the specs that look at
// what a picture holds.
export function frameAround(node, { width, height }) {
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
}

// The manifest, or an empty one before any picture is in it.
export const readManifest = () => (existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { made: {}, external: {} });
