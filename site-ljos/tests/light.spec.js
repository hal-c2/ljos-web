// The light page (features/light.feature): Ljós apps for 64-bit Arm,
// each with its program's size, its download's size and its memory as
// measured in a Debian guest (unkernel) that the reader can boot in the
// page; where the size goes, step by step, and what is left; the guest
// fetched only when asked; the settings the measuring run gave; the
// guest's licence and kernel source; the links that lead to the page from
// the front page and the review. Both schemes' contrast is a11y.spec.js's,
// which has the route.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}light/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const data = JSON.parse(readFileSync(join(here, "bundle/Light/light.json"), "utf8"));
// As the page writes them (LightPage.ljos's megabytes() and memory()).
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

test("where the size goes, step by step, with what each step left out", async ({ page }) => {
  await open(page);
  expect(data.steps.length, "light.json has steps").toBeGreaterThan(1);
  for (const [index, step] of data.steps.entries()) {
    const row = page.getByText(step.what, { exact: true }).first();
    await expect(row, `the step "${step.what}"`).toBeVisible();
    await expect(page.getByText(megabytes(step.bytes), { exact: true }).first(), `its size, ${megabytes(step.bytes)}`).toBeVisible();
    const before = data.steps[index - 1];
    if (before === undefined) continue;
    const saved = before.bytes - step.bytes;
    const words = saved > 0 ? `${megabytes(saved)} less than the step before` : `${megabytes(-saved)} more than the step before`;
    await expect(page.getByText(words, { exact: true }).first(), `"${step.what}" says ${words}`).toBeVisible();
  }
  // The builds beside the steps say their size and no saving: they are
  // not a step from the one listed before them.
  expect(data.beside.length, "light.json has builds beside the steps").toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Beside them", exact: true })).toBeVisible();
  for (const build of data.beside) {
    await expect(page.getByText(build.what, { exact: true }), `the build "${build.what}"`).toBeVisible();
  }
  await expect(page.getByText(/than the step before/)).toHaveCount(data.steps.length - 1);
  // Every app shaken by type, beside the same app with nothing shaken out.
  expect(data.shaken.length, "light.json shakes every app").toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "Every app, shaken by type", exact: true })).toBeVisible();
  await expect(page.getByText(data.shakenIntro, { exact: true })).toBeVisible();
  for (const app of data.shaken) {
    const percent = ((100 * (app.none - app.types)) / app.none).toFixed(1);
    const words = `${megabytes(app.none)} with nothing shaken out, ${percent} % less`;
    await expect(page.getByText(words, { exact: true }), `${app.name} says ${words}`).toBeVisible();
    await expect(page.getByText(megabytes(app.types), { exact: true }).first(), `${app.name} shaken, ${megabytes(app.types)}`).toBeVisible();
  }
  // What the program shipped still carries, and why.
  expect(data.left.length, "light.json says what is left").toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: "What is left", exact: true })).toBeVisible();
  for (const line of data.left) await expect(page.getByText(line, { exact: true })).toBeVisible();
});

test("the front page and the review lead to the page", async ({ page }) => {
  for (const [from, name] of [
    [base, "See how light a Ljós app is"],
    [`${base}review/`, "How light a Ljós app is"],
  ]) {
    await page.goto(from);
    await page.locator(hydrated).waitFor({ timeout: 60_000 });
    const link = page.getByRole("link", { name, exact: true }).filter({ visible: true }).first();
    await link.scrollIntoViewIfNeeded();
    await expect(link, `${from} links to the page`).toHaveAttribute("href", route);
    await link.click();
    await expect.poll(() => new URL(page.url()).pathname, { message: `${from}'s link leads to the page` }).toBe(route);
    await expect(page.getByText(data.measured.line, { exact: true }), `${from}'s link opens the page`).toBeVisible();
  }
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
