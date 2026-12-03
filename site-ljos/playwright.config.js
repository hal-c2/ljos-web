import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

// The built site, served as static files, read as a reader reads it,
// at the base it was built for (`LJOS_SITE_BASE`; the root unset).
const base = process.env.LJOS_SITE_BASE ?? "/";

// The specs that draw a 3D scene in software (SwiftShader, as a machine
// without a GPU draws it) and wait on its frames. Two of them at once on
// a runner's two cores draw a frame every two seconds, and the scenes,
// which step at most a tenth of a second a frame (WatchDemo.qml), crawl:
// on main at cd7a7844 the watch's turntable took minutes to settle
// (#250). So they run one at a time, beside the rest of the suite but
// never beside each other.
//
// They are the files whose browser asks for SwiftShader by name, so a
// new one joins them without a list to keep. A spec that only lets a
// page fall back to software 3D unnamed (design.spec.js's no-WebGPU
// scene, site-ljos.spec.js's watch in its slot) is not found here: it
// checks what stands, not how a scene moves, and stays with the rest.
// A spec that times a scene names the flag.
const tests = fileURLToPath(new URL("./tests/", import.meta.url));
const software3d = readdirSync(tests)
  .filter((name) => name.endsWith(".spec.js"))
  .filter((name) => /swiftshader/u.test(readFileSync(tests + name, "utf8")))
  .map((name) => `**/tests/${name}`);

export default defineConfig({
  testDir: "./tests",
  reporter: "list",
  timeout: 60_000,
  // The whole suite ran in under an hour before the components page's
  // cards each kept repainting the page (components.spec.js, "far down
  // the page"), and then in two: a page that never idles makes every
  // action wait, and nothing failed until the end. Past this the run
  // stops, and the tests still running are named as cut off.
  globalTimeout: 75 * 60_000,
  // A failure keeps its trace, which CI uploads: the actions' times
  // and the page's console are the evidence of what went wrong.
  use: { baseURL: "http://127.0.0.1:4471", trace: "retain-on-failure" },
  projects: [
    { name: "site", testIgnore: software3d },
    { name: "software-3d", testMatch: software3d, workers: 1 },
  ],
  webServer: {
    command: "node scripts/serve.mjs dist 4471",
    url: `http://127.0.0.1:4471${base}`,
    reuseExistingServer: false,
  },
});
