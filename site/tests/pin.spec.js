// The pages the ljos-ui pin brings (site/ljos-ui.sha at 477d68b4)
// stand in the sidebar and answer a search, as every page does. The
// readers walk the docs' sections, so a new page is found without
// being named; this holds that it is, page by page.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const PINNED_PAGES = [
  "/start/your-own-shell/",
  "/start/editors/",
  "/data/fetching/",
  "/data/tasks/",
  "/language/values-and-the-app/",
  "/language/controllers/",
  "/language/match/",
  "/language/pipe/",
];

// The title as the synced copy of the page says it, so a reworded
// title upstream is not a failure here.
function titleOf(route) {
  const text = readFileSync(`src/content/docs${route.slice(0, -1)}.md`, "utf8");
  return /^title:\s*(.+)$/m.exec(text)[1].trim();
}

for (const route of PINNED_PAGES) {
  test(`${route} is in the sidebar and answers a search for its title`, async ({ page }) => {
    await page.goto("/start/");
    await expect(page.locator(`nav[aria-label="Main"] a[href="${route}"]`)).toHaveCount(1);
    await page.getByRole("button", { name: "Search" }).first().click();
    await page.getByRole("dialog", { name: "Search" }).getByRole("textbox", { name: "Search" }).fill(titleOf(route));
    await expect(page.locator(`.pagefind-ui__result-link[href="${route}"]`).first()).toBeVisible({ timeout: 15_000 });
  });
}

// The docs both sites show (site/ljos-ui.sha, which CI's check job also
// builds its ljos from), the commit site-ljos is built against
// (site-ljos/ljos-ui.sha) and the ljos-ui the crates compile with are
// one commit: an older docs pin is an older `ljos check`, which read no
// `.ljos` file (#369), and docs ahead of the compiler show examples the
// page's compiler cannot run.
test("the docs pin is the compiler's pin", () => {
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").trim();
  const docs = read("site/ljos-ui.sha");
  expect(docs).toMatch(/^[0-9a-f]{40}$/);
  expect(read("site-ljos/ljos-ui.sha"), "site-ljos/ljos-ui.sha").toBe(docs);
  const revs = new Set();
  for (const crate of readdirSync(new URL("../../crates/", import.meta.url))) {
    const manifest = new URL(`../../crates/${crate}/Cargo.toml`, import.meta.url);
    if (!existsSync(manifest)) continue;
    for (const [, rev] of readFileSync(manifest, "utf8").matchAll(/hal-c2\/ljos-ui\.git", rev = "([0-9a-f]{40})"/g)) revs.add(rev);
  }
  expect([...revs], "the crates' ljos-ui rev").toEqual([docs]);
});
