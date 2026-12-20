import { test } from "../open.js";

// What view3d-wgpu.spec.js passes where WebGPU does not draw.
const GONE = "A valid external Instance reference no longer exists.";
test.use({ itself: [new RegExp(`^${GONE.replaceAll(".", "\\.")}$`)] });

test("the browser saying it on the console", async ({ page }) => {
  await page.setContent(`<script>console.error(${JSON.stringify(GONE)})</script>`);
});

test("the page throwing it", async ({ page }) => {
  const thrown = page.waitForEvent("pageerror");
  await page.setContent(`<script>throw new Error(${JSON.stringify(GONE)})</script>`);
  await thrown;
});
