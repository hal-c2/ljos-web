// ljos-ui's features/navigation/router-patterns.feature on the web: a `*`
// gives the rest of the path as the parameter `splat`, so a route whose
// path, or one above it, has a `:splat` names it twice and is refused, as
// any path naming a parameter twice is. A literal `:` or `*`, written
// escaped, is told back escaped in the router's `pattern`.
import { expect, open, test } from "./open.js";

// A refused route is said each time the router reads its routes.
test.use({ told: [/^Route: .*the parameter splat is named twice$/] });

const hasRouter = (page) => page.evaluate(() => window.scene.children.some((child) => child.objectName === "router"));
const go = (page, to) => page.evaluate((to) => window.scene.children.find((child) => child.objectName === "router").navigate(to), to);
const shown = (page) =>
  page.evaluate(() => {
    const names = [];
    const walk = (object) => {
      if (!object || object.$destroyed) return;
      if (object.objectName) names.push(object.objectName);
      for (const child of object.children ?? []) walk(child);
    };
    walk(window.scene);
    return names;
  });
const pattern = (page) => page.evaluate(() => window.scene.children.find((child) => child.objectName === "router").pattern);

test.beforeEach(async ({ page }) => {
  page.warnings = [];
  page.on("console", (message) => message.type() === "warning" && page.warnings.push(message.text()));
  await open(page, "routerpatterns");
  expect(await hasRouter(page)).toBe(true);
});

test("a star is refused in a path with a parameter named splat", async ({ page }) => {
  await go(page, "/groups/team/a/b");
  const names = await shown(page);
  expect(names).toContain("notFound");
  expect(names).not.toContain("group");
  expect(page.warnings).toContain('Route: "/groups/:splat/*": the parameter splat is named twice');
});

test("a star is refused below a route with a parameter named splat", async ({ page }) => {
  await go(page, "/teams/blue/a/b");
  const names = await shown(page);
  expect(names).toContain("notFound");
  expect(names).not.toContain("member");
  expect(page.warnings).toContain('Route: "*": the parameter splat is named twice');
});

test("a literal colon is told back escaped", async ({ page }) => {
  await go(page, "/docs/%3Aid");
  expect(await shown(page)).toContain("colon");
  expect(await pattern(page)).toBe("/docs/%3Aid");
});

test("a literal star is told back escaped", async ({ page }) => {
  await go(page, "/docs/%2A");
  expect(await shown(page)).toContain("star");
  expect(await pattern(page)).toBe("/docs/%2A");
});
