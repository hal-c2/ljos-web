import { defineConfig } from "@playwright/test";
import config from "./playwright.config.js";

// The deploy's gate (`pnpm gate`): what every pull request and every
// deploy is held to, in a few minutes. The whole suite runs nightly
// (.github/workflows/site.yml's heavy tier); this asks only that the
// site is not broken: every page in light and dark (gate.spec.js), the
// payload ceiling, the check's stand-ins, the made pictures' freshness,
// and the few interactions the site stands on, tagged @gate where the
// suite holds them. None of it is the components page's waiting or a
// software 3D scene, so every worker takes any of it.
export default defineConfig({
  ...config,
  // A minute and a half on four local workers. Past this the gate is
  // stuck, not slow, and the tests still running are named as cut off,
  // well inside the site-ljos job's own timeout-minutes.
  globalTimeout: 15 * 60_000,
  projects: [
    { name: "gate", testMatch: ["**/tests/gate.spec.js", "**/tests/payload.spec.js", "**/tests/check-stand-ins.spec.js", "**/tests/made-pictures.spec.js", "**/tests/picture-clock.spec.js"] },
    { name: "gate-tagged", testMatch: ["**/tests/site-ljos.spec.js", "**/tests/shells.spec.js"], grep: /@gate/ },
  ],
});
