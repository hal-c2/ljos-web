import { defineConfig } from "@playwright/test";

// Tests that ask webgpu.js whether WebGPU draws, for webgpu.spec.js to read
// the report of. BASE is where the browser is to ask it from.
export default defineConfig({
  testDir: ".",
  testMatch: "asks.js",
  timeout: 10_000,
  workers: 1,
  reporter: [["json"], ["../skips.js"]],
  use: { baseURL: process.env.BASE },
});
