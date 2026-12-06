// The face a site draws Qt's default family in (`defaultFamily`): text that
// names no family is set in it, as the build writes the page and once the
// page is taken over, on either kernel. Without it the default family is
// the browser's sans-serif, the machine's own face, which differs from one
// machine to the next. The face is the site's to ship (its CSS, its head);
// the build only names it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, qmlc } from "./bundle.js";
import { expect, part, serve, test } from "./served.js";

const FACE = "Ljos Site Face";

// The family a text of the page's is set in, as the page computes it.
const familyOf = (page, text) => page.getByText(text, { exact: true }).evaluate((element) => getComputedStyle(element).fontFamily);

for (const kernel of ["solid", "wasm"]) {
  test(`a site that names a face for the default family sets its unnamed text in it, on the ${kernel} kernel`, async ({ page }) => {
    if (kernel === "wasm" && !existsSync(join(import.meta.dirname, "../kernel/ljos_web_kernel.wasm"))) {
      throw new Error("no wasm kernel beside the runtime: build it (`mise run build:kernel`)");
    }
    const made = bundle("prerender");
    let server;
    const was = process.env.LJOS_KERNEL;
    try {
      process.env.LJOS_KERNEL = kernel;
      try {
        await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true, defaultFamily: FACE }));
      } finally {
        if (was === undefined) delete process.env.LJOS_KERNEL;
        else process.env.LJOS_KERNEL = was;
      }
      // As written: the prerender set the text in the face too.
      const html = readFileSync(join(made.out, "index.html"), "utf8");
      expect(html, "the page as written sets its unnamed text in the face").toContain(`&quot;${FACE}&quot;, sans-serif`);
      server = await part("serve it", () => serve(made.out));
      await page.goto(`${server.origin}/`);
      await expect(page.locator("#app[data-ljos-hydrated]")).toHaveCount(1);
      expect(await familyOf(page, "Static text a crawler reads."), "a text that names no family").toBe(`"${FACE}", sans-serif`);
    } finally {
      await part("stop serving it", () => server?.stop());
      made.remove();
    }
  });
}

test("a site that names no face for the default family leaves it the browser's sans-serif", async ({ page }) => {
  const made = bundle("prerender");
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }));
    server = await part("serve it", () => serve(made.out));
    await page.goto(`${server.origin}/`);
    await expect(page.locator("#app[data-ljos-hydrated]")).toHaveCount(1);
    expect(await familyOf(page, "Static text a crawler reads.")).toBe("sans-serif");
  } finally {
    await part("stop serving it", () => server?.stop());
    made.remove();
  }
});

test("defaultFamily is a family's name", async () => {
  const made = bundle("project");
  try {
    for (const given of ["", 12, '"Inter", sans-serif']) {
      await expect(buildSite({ dir: made.dir, out: made.out, qmlc, defaultFamily: given })).rejects.toThrow(/defaultFamily is the name of one family/);
    }
  } finally {
    made.remove();
  }
});
