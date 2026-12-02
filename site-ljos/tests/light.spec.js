// The light page (features/light.feature): Ljós apps for 64-bit Arm,
// each with its program's size, its download's size and its memory as
// measured in a Debian guest (unkernel) that the reader can boot in the
// page; the guest fetched only when asked; the settings the measuring run
// gave; the guest's licence and kernel source. Both schemes' contrast is
// a11y.spec.js's, which has the route.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}light/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const data = JSON.parse(readFileSync(join(here, "bundle/Light/light.json"), "utf8"));
// As the page writes them (LightPage.qml's megabytes() and memory()).
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const memory = (kilobytes) => `${((kilobytes * 1024) / 1e6).toFixed(1)} MB`;
// The guest's files: its page under guest.address and what that page loads.
const guestPath = `${base}${data.guest.address.replace(/^\//, "")}`;
const guestUrl = (url) => new URL(url).pathname.startsWith(guestPath);

async function open(page) {
  await page.goto(route);
  await page.locator(hydrated).waitFor({ timeout: 60_000 });
}

test("each app is listed with its size and its memory", async ({ page }) => {
  await open(page);
  expect(data.apps.length, "light.json lists apps").toBeGreaterThan(0);
  for (const app of data.apps) {
    const card = page.getByRole("region", { name: app.name, exact: true });
    await expect(card, `${app.name}'s card`).toBeVisible();
    for (const text of [megabytes(app.bytes), megabytes(app.download), memory(app.pssKb), memory(app.peakKb)]) {
      await expect(card.getByText(text, { exact: true }).first(), `${app.name} says ${text}`).toBeVisible();
    }
  }
  const line = page.getByText(data.measured.line, { exact: true });
  await expect(line).toBeVisible();
  expect(data.measured.line).toContain(data.measured.commit);
  expect(data.measured.line).toContain(data.measured.date);
});

test("the guest is fetched only when the reader asks", async ({ page }) => {
  const fetched = [];
  page.on("request", (request) => {
    if (guestUrl(request.url())) fetched.push(request.url());
  });
  // The guest itself is not this test's: what matters is that the press
  // asks for it, into the stage.
  await page.route(`**${data.guest.address}**`, (r) => r.fulfill({ body: "<!doctype html><title>guest</title>", contentType: "text/html" }));
  await open(page);
  await expect(page.getByRole("img", { name: data.poster.alt, exact: true })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(fetched, "no file of the guest before the press").toEqual([]);
  await page.getByRole("button", { name: "Boot the guest", exact: true }).click();
  const frame = page.locator('[data-object-name="light-guest"] iframe');
  await expect(frame).toHaveAttribute("src", new URL(guestPath, page.url()).href);
  await expect.poll(() => fetched.length, { message: "the guest's page is fetched" }).toBeGreaterThan(0);
});

test("the page promises no launch until the programs are published", async ({ page }) => {
  test.skip(data.guest.programsHosted, "light.json says the programs are published");
  await open(page);
  await expect(page.getByText(/run them yourself|pick a Ljós app/)).toHaveCount(0);
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute("content", /run them/);
  await expect(page.getByText(/their programs are not published yet/)).toBeVisible();
});

test("once the programs are published, the page asks the reader to run them", async ({ page }) => {
  test.skip(!data.guest.programsHosted, "light.json says the programs are not published");
  await open(page);
  await expect(page.getByText(/run them yourself/)).toBeVisible();
  await expect(page.getByText(/pick a Ljós app/)).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /run them/);
  await expect(page.getByText(/not published yet/)).toHaveCount(0);
});

test("a setting the measurement needed is said beside the numbers", async ({ page }) => {
  await open(page);
  expect(data.settings.length, "light.json says the run's settings").toBeGreaterThan(0);
  for (const setting of data.settings) {
    await expect(page.getByText(`${setting.name}: ${setting.why}`, { exact: true })).toBeVisible();
  }
});

test("the guest's licence and source are named", async ({ page }) => {
  await open(page);
  expect(data.licence).toContain("GPL-2.0");
  await expect(page.getByText(data.licence, { exact: true })).toBeVisible();
  const link = page.getByRole("link", { name: "The guest kernel's source (GPL-2.0)" });
  await expect(link).toHaveAttribute("href", data.guest.kernelSource);
});

// The light page from every shell (features/light.feature): "How light"
// stands where the shell lists the site's pages, out of the page itself.
const SHELLS = ["elegant", "cyberpunk", "workbench", "desktop"];
for (const shell of SHELLS) {
  test(`the light page is linked in the ${shell} shell`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      storageState: { cookies: [], origins: [{ origin: "http://127.0.0.1:4471", localStorage: [{ name: "ljos.dev:shell", value: shell }] }] },
    });
    try {
      const page = await context.newPage();
      await page.goto(base);
      await page.locator(hydrated).waitFor({ timeout: 60_000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ljosShellShowing ?? ""), { timeout: 30_000 }).toBe(shell);
      await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
      const link = page.locator(`a[href="${route}"]:not([role="main"] a):not([role="contentinfo"] a)`).filter({ visible: true }).first();
      await expect(link, `${shell} lists the light page`).toBeVisible();
      // A workbench lists the site's pages as the files they are.
      await expect(link).toContainText(shell === "workbench" ? "LightPage.qml" : "How light");
      const box = await link.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect.poll(() => new URL(page.url()).pathname).toBe(route);
      await expect(page.getByRole("main", { name: "How light" }).filter({ visible: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

// Where the guest stands, and the page area it may fill: what the page
// scrolls in, the main landmark's box.
const guestStage = (page) => page.locator('[data-object-name="light-guest"]');
const fillButton = (page) => page.getByRole("button", { name: "Fill the page with the guest", exact: true });
// Wider than the page's column, which a 1440 window nearly fills.
const WIDE = { width: 1920, height: 1080 };
async function boxes(page) {
  const stage = await guestStage(page).boundingBox();
  const area = await page.getByRole("main", { name: "How light" }).filter({ visible: true }).boundingBox();
  const sideways = await page.evaluate(() => document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth);
  // The page as far as it is in view: the landmark holds all of it.
  const height = page.viewportSize().height;
  const top = Math.max(area.y, 0);
  const view = { y: top, height: Math.min(area.y + area.height, height) - top };
  return { stage, area, view, sideways };
}

test("the guest can fill the page, and Esc gives the page back", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await open(page);
  const button = fillButton(page);
  await expect(button).toHaveAttribute("aria-pressed", "false");
  const before = await boxes(page);
  expect(before.stage.width, "the guest stands in the page's column").toBeLessThan(before.area.width - 200);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Esc gives the page back", { exact: true })).toBeVisible();
  await expect.poll(async () => (await boxes(page)).stage.width, { message: "the guest fills the page area's width" }).toBeGreaterThan(before.area.width - 48);
  const filled = await boxes(page);
  expect(filled.stage.x, "within the page area, on the left").toBeGreaterThanOrEqual(filled.area.x);
  expect(filled.stage.x + filled.stage.width, "within the page area, on the right").toBeLessThanOrEqual(filled.area.x + filled.area.width);
  // The view under the shell's header, less the toolbar: the header
  // stands over the top of what the page scrolls in.
  expect(filled.stage.height, "as tall as the view, but for the header and its toolbar").toBeGreaterThan(filled.view.height - 160);
  expect(filled.stage.y, "the whole guest in view").toBeGreaterThanOrEqual(filled.view.y - 1);
  expect(filled.stage.y + filled.stage.height).toBeLessThanOrEqual(filled.view.y + filled.view.height + 1);
  expect(filled.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await boxes(page)).stage.width, { message: "back in the page's column" }).toBeCloseTo(before.stage.width, 0);
});

test("filling the page works from the keyboard and keeps a booted guest", async ({ page }) => {
  await page.setViewportSize(WIDE);
  let asked = 0;
  await page.route(`**${data.guest.address}**`, (r) => {
    asked += 1;
    return r.fulfill({ body: "<!doctype html><title>guest</title><p>the guest's desktop", contentType: "text/html" });
  });
  await open(page);
  await page.getByRole("button", { name: "Boot the guest", exact: true }).click();
  const frame = page.locator('[data-object-name="light-guest"] iframe');
  await expect(frame).toHaveAttribute("src", new URL(guestPath, page.url()).href);
  await expect.poll(() => asked).toBe(1);
  const booted = await frame.elementHandle();
  const button = fillButton(page);
  const before = await boxes(page);
  // The keyboard, as a reader brings it there: Tab from the page's
  // heading until the button has it.
  await page.getByRole("heading", { level: 1 }).filter({ visible: true }).first().click();
  for (let tab = 0; tab < 60 && !(await button.evaluate((e) => e === document.activeElement || e.contains(document.activeElement))); tab++) await page.keyboard.press("Tab");
  await expect(button, "Tab reaches the button").toBeFocused();
  await page.keyboard.press("Space");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await boxes(page)).stage.width).toBeGreaterThan(before.area.width - 48);
  expect(await booted.evaluate((e) => e.isConnected), "the same guest's frame").toBe(true);
  expect(await frame.evaluate((e, kept) => e === kept, booted), "not another one").toBe(true);
  expect(asked, "the guest is not booted again").toBe(1);
  await expect(button, "the keyboard stays on the button").toBeFocused();
  await page.keyboard.press("Space");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await boxes(page)).stage.width).toBeCloseTo(before.stage.width, 0);
  expect(asked).toBe(1);
});

test("the guest filling the page is kept", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await open(page);
  const before = await boxes(page);
  await fillButton(page).click();
  await expect(fillButton(page)).toHaveAttribute("aria-pressed", "true");
  await open(page);
  await expect(fillButton(page)).toHaveAttribute("aria-pressed", "true");
  expect((await boxes(page)).stage.width).toBeGreaterThan(before.area.width - 48);
});

// The guest itself, as the deploy builds it into the site
// (scripts/unkernel.mjs): the suites' sites carry none, so this runs where
// one was built in, as before a push that changes the guest's patches.
const guestBuilt = existsSync(join(here, "dist", data.guest.address.replace(/^\//, ""), "index.html"));

test("the Ljós apps are icons on the guest's desktop, and stay in its launcher", async ({ page }) => {
  test.skip(!guestBuilt, "the site was built without the guest (scripts/unkernel.mjs)");
  test.setTimeout(240_000);
  await page.setViewportSize(WIDE);
  await open(page);
  await page.getByRole("button", { name: "Boot the guest", exact: true }).click();
  // The whole desktop in view, its Dock too, as a reader has it to use
  // it: the page scrolls in a scroller of its own, which a press inside
  // the guest does not bring along.
  await fillButton(page).click();
  await expect(fillButton(page)).toHaveAttribute("aria-pressed", "true");
  const guest = page.frameLocator('[data-object-name="light-guest"] iframe');
  const desktop = guest.getByRole("navigation", { name: "Desktop", exact: true });
  await expect(desktop, "the guest's desktop has icons").toBeVisible({ timeout: 60_000 });
  const icons = (await desktop.getByRole("button").allInnerTexts()).map((text) => text.trim()).filter(Boolean);
  expect(icons.length, "an icon for each Ljós app").toBeGreaterThan(0);
  // The launcher, once the guest is up: its last folder is Ljós's, and it
  // holds the same apps the desktop shows.
  const apps = guest.locator("#dock-launcher");
  await expect(apps, "the guest is up").toBeEnabled({ timeout: 180_000 });
  await apps.click();
  const folders = guest.locator("#launcher-grid [data-folder]");
  await expect(folders.last()).toHaveAttribute("data-folder", "ljos");
  await folders.last().click();
  const folder = guest.getByRole("listbox", { name: "Ljós", exact: true });
  await expect(folder).toBeVisible();
  const launched = (await folder.getByRole("option").allInnerTexts()).map((text) => text.split("\n")[0].trim());
  expect(launched.sort(), "the launcher still holds each of them").toEqual([...icons].sort());
});
