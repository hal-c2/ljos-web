// The deploy's gate: what must hold for the site to go out at all.
// Every page the build wrote loads in light and in dark, runs, asks for
// nothing it doesn't get and says no error. What a page does once it
// runs is the full suite's, which runs nightly; this asks only that
// nothing on the site is broken.
import { readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";
import { expect, test } from "@playwright/test";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));

// The routes are what the build wrote, so a page added to the site is
// in the gate without anyone listing it.
function routes(dir = DIST) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...routes(path));
    else if (name === "index.html") found.push(relative(DIST, dir).split(sep).filter(Boolean).map((part) => `${part}/`).join(""));
  }
  return found.sort();
}

test.describe.configure({ mode: "parallel" });

for (const route of routes()) {
  for (const colorScheme of ["light", "dark"]) {
    test(`/${route} in ${colorScheme} loads, runs and says no error`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const said = [];
      page.on("pageerror", (error) => said.push(`pageerror: ${error.message}`));
      page.on("console", (message) => message.type() === "error" && said.push(`console: ${message.text()}`));
      page.on("requestfailed", (request) => said.push(`failed: ${request.url()}: ${request.failure()?.errorText}`));
      page.on("response", (response) => response.status() >= 400 && said.push(`${response.status()}: ${response.url()}`));
      try {
        const response = await page.goto(`/${route}`);
        expect(response?.status(), `/${route} is served`).toBe(200);
        if (await page.locator("#app").count())
          await expect(page.locator("#app"), `/${route} in ${colorScheme} hydrates`).toHaveAttribute("data-ljos-hydrated", "true", { timeout: 30_000 });
        // What the page fetches once it runs: a demo's wasm, a picture.
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        expect(said, `/${route} in ${colorScheme}`).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}
