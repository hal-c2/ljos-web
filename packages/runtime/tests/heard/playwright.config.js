import { defineConfig } from "@playwright/test";

// Pages that say things, for heard.spec.js to read the report of whether
// open.js let them pass. They write their own page and need nothing built
// or served.
export default defineConfig({
  testDir: ".",
  testMatch: "said.js",
  timeout: 10_000,
  workers: 1,
});
