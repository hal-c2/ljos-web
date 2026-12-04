// Ljós's router (`import Ljos`): ljos-ui's features/navigation/router*.feature,
// on the web. A router on a page that is none of a site's keeps its
// history to itself: the scene's address never changes.
import { expect, open, test } from "./open.js";

// The scene's objects by objectName, each `{ ...props }` of those asked.
const read = (page, name, ...props) =>
  page.evaluate(
    ([name, props]) => {
      const seen = new Set();
      const find = (object) => {
        if (!object || seen.has(object)) return null;
        seen.add(object);
        if (object.objectName === name && !object.$destroyed) return object;
        for (const child of [...(object.children ?? []), ...(object.$static ?? [])]) {
          const found = find(child);
          if (found) return found;
        }
        return null;
      };
      const object = find(window.scene);
      if (!object) return null;
      return Object.fromEntries(props.map((p) => [p, JSON.parse(JSON.stringify(object[p] ?? null))]));
    },
    [name, props],
  );
const exists = async (page, name) => (await read(page, name)) !== null;
const router = (page, ...props) => read(page, "router", ...props);
const go = (page, to, options) => page.evaluate(([to, options]) => window.routerOf(window.scene).navigate(to, options), [to, options]);

// What the router says when it refuses a location, as ljos-ui's does.
test.use({ told: [/^Router: /] });

test.beforeEach(async ({ page }) => {
  await open(page, "router");
  await page.evaluate(() => {
    window.routerOf = (scene) => scene.children.find((child) => child.objectName === "router");
  });
});

test("the router starts at its initial location", async ({ page }) => {
  expect(await router(page, "location", "path", "pattern", "canGoBack", "arrived")).toEqual({ location: "/", path: "/", pattern: "/", canGoBack: false, arrived: 1 });
  expect(await exists(page, "home")).toBe(true);
});

test("a location shows the route it matches, inside its layout", async ({ page }) => {
  await go(page, "/users/42");
  expect(await router(page, "location", "pattern")).toEqual({ location: "/users/42", pattern: "/users/:id" });
  expect(await exists(page, "home")).toBe(false);
  expect(await read(page, "user", "shown", "within")).toEqual({ shown: "42", within: "usersOutlet" });
  expect(await exists(page, "userList")).toBe(false);
  await go(page, "/users");
  expect(await exists(page, "userList")).toBe(true);
  expect(await exists(page, "user")).toBe(false);
});

test("going between two children of a layout keeps the layout", async ({ page }) => {
  await go(page, "/users/1");
  await page.evaluate(() => {
    const users = window.routerOf(window.scene).children.find((c) => c.objectName === "users");
    users.objectName = "keptUsers";
  });
  await go(page, "/users/2");
  expect(await exists(page, "keptUsers")).toBe(true);
  expect(await read(page, "user", "shown")).toEqual({ shown: "2" });
});

test("a star takes the rest, an escape is decoded, and the catch-all takes the rest", async ({ page }) => {
  await go(page, "/files/a/b.txt");
  expect(await read(page, "file", "splat")).toEqual({ splat: "a/b.txt" });
  await go(page, "/users/ada%20lovelace");
  expect(await read(page, "user", "shown")).toEqual({ shown: "ada lovelace" });
  await go(page, "/nowhere");
  expect(await exists(page, "notFound")).toBe(true);
  expect(await router(page, "location")).toEqual({ location: "/nowhere" });
});

test("the search is given to the page", async ({ page }) => {
  await go(page, "/users/7?tab=posts");
  expect(await router(page, "path", "pattern", "search")).toEqual({ path: "/users/7", pattern: "/users/:id", search: { tab: "posts" } });
  expect(await read(page, "user", "tab")).toEqual({ tab: "posts" });
  await go(page, "/users/7?tab=likes");
  expect(await read(page, "user", "tab")).toEqual({ tab: "likes" });
});

test("a search given as an object takes the place of every pair of a name it gives", async ({ page }) => {
  await go(page, "/users/7?tab=likes&x=1&tab=posts&x=2", { search: { tab: "media" } });
  expect(await router(page, "location", "search")).toEqual({ location: "/users/7?tab=media&x=1&x=2", search: { tab: "media", x: "2" } });
  expect(await read(page, "user", "tab")).toEqual({ tab: "media" });
});

test("a route with nothing to show refuses the location", async ({ page }) => {
  const warnings = [];
  page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
  await go(page, "/users/1");
  await go(page, "/broken");
  expect(await router(page, "location", "error", "arrived")).toEqual({ location: "/users/1", error: "the route /broken has no component", arrived: 2 });
  expect(await read(page, "user", "shown")).toEqual({ shown: "1" });
  expect(warnings).toEqual(["Router: the route /broken has no component"]);
});

test("back goes where the router was", async ({ page }) => {
  await go(page, "/users/1");
  await go(page, "/users/2");
  expect(await router(page, "canGoBack")).toEqual({ canGoBack: true });
  expect(await page.evaluate(() => window.routerOf(window.scene).back())).toBe(true);
  expect(await router(page, "location")).toEqual({ location: "/users/1" });
  await page.evaluate(() => window.routerOf(window.scene).back());
  expect(await router(page, "location", "canGoBack")).toEqual({ location: "/", canGoBack: false });
  expect(await page.evaluate(() => window.routerOf(window.scene).back())).toBe(false);
  // Replacing takes the place of where it is.
  await go(page, "/users/3", { replace: true });
  expect(await router(page, "canGoBack")).toEqual({ canGoBack: false });
});

test("a route before it loads may send the router elsewhere", async ({ page }) => {
  const warnings = [];
  page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
  await go(page, "/old?who=9");
  expect(await router(page, "location")).toEqual({ location: "/users/9" });
  await go(page, "/loop");
  expect(await router(page, "location", "error")).toEqual({ location: "/users/9", error: "too many redirects from /loop" });
  expect(warnings).toEqual(["Router: too many redirects from /loop"]);
});

test("what a route loads is its page's, once it has come", async ({ page }) => {
  await go(page, "/fast");
  expect(await read(page, "fast", "got")).toEqual({ got: { answer: 42, at: "/fast" } });
  await go(page, "/slow");
  expect(await router(page, "location", "loading")).toEqual({ location: "/fast", loading: true });
  expect(await exists(page, "slow")).toBe(false);
  await page.evaluate(() => window.scene.resolveSlow("here"));
  await expect.poll(() => read(page, "slow", "got")).toEqual({ got: "here" });
  expect(await router(page, "location", "loading")).toEqual({ location: "/slow", loading: false });
});

test("a page that sends the router on as it is made goes there, after where it was going", async ({ page }) => {
  await go(page, "/hop");
  expect(await router(page, "location", "arrived", "canGoBack")).toEqual({ location: "/users/5", arrived: 3, canGoBack: true });
  expect(await read(page, "user", "shown")).toEqual({ shown: "5" });
  expect(await exists(page, "hop")).toBe(false);
});

test("a page that sends the router where no page can be made stays, and only that navigation fails", async ({ page }) => {
  const warnings = [];
  page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
  await go(page, "/hopFail");
  expect(await router(page, "location", "error", "arrived", "canGoBack")).toEqual({ location: "/hopFail", error: "the page of /cannot could not be made: cannot", arrived: 2, canGoBack: true });
  expect(await exists(page, "hopFail")).toBe(true);
  expect(warnings).toEqual(["Router: the page of /cannot could not be made: cannot"]);
  await page.evaluate(() => window.routerOf(window.scene).back());
  expect(await router(page, "location", "canGoBack")).toEqual({ location: "/", canGoBack: false });
});

test("a page that cannot be made below a layout of its own leaves the layout's outlet showing what it showed", async ({ page }) => {
  await go(page, "/users");
  expect(await read(page, "usersOutlet", "implicitHeight")).toEqual({ implicitHeight: 30 });
  await go(page, "/users/broken");
  expect(await router(page, "location", "error")).toEqual({ location: "/users", error: "the page of /users/broken could not be made: broken" });
  expect(await exists(page, "brokenLayout")).toBe(false);
  expect(await exists(page, "userList")).toBe(true);
  expect(await read(page, "usersOutlet", "implicitHeight")).toEqual({ implicitHeight: 30 });
});

test("pages that go on sending the router elsewhere as they are made stop after so many, at the last shown", async ({ page }) => {
  await go(page, "/chain/0");
  expect(await router(page, "location", "error", "arrived")).toEqual({
    location: "/chain/15",
    error: "pages went on to other locations as they were made more than 16 times",
    arrived: 17,
  });
  // The page shown is the last that was made, and the only one.
  expect(await read(page, "chain", "n")).toEqual({ n: "15" });
  expect(await page.evaluate(() => window.routerOf(window.scene).children.filter((child) => child.objectName === "chain" && !child.$destroyed).length)).toBe(1);
});

test("what a refused navigation loaded fails as no error of the page's", async ({ page }) => {
  await go(page, "/twice");
  expect(await router(page, "location", "error")).toEqual({ location: "/", error: "second" });
  // An unhandled rejection would be the page's error (open.js).
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
});

test("a link is an a, goes where it says, and says when it is where the router is", async ({ page }) => {
  const link = page.getByRole("link", { name: "User 42" });
  await expect(link).toHaveCount(1);
  // On a page that is none of a site's there is no address to link to.
  await expect(link).not.toHaveAttribute("href");
  expect(await read(page, "toHome", "active", "cursorShape")).toEqual({ active: true, cursorShape: 13 });
  await link.click();
  expect(await router(page, "location")).toEqual({ location: "/users/42" });
  expect(await read(page, "toUser", "active")).toEqual({ active: true });
  expect(await read(page, "toHome", "active")).toEqual({ active: false });
  await page.getByRole("link", { name: "Posts" }).click();
  expect(await read(page, "user", "shown", "tab")).toEqual({ shown: "7", tab: "posts" });
  expect(await read(page, "toPosts", "active")).toEqual({ active: true });
  expect(page.url()).toMatch(/\?scene=router$/);
});

// ljos-ui refuses a page whose required property the route does not give
// (Qt cannot make it). The web's compiler keeps no word of which
// properties are required, so a page here is made without it: when it
// does, this is how the router is to behave.
test.fixme("a page that cannot be made leaves the router where it was", async ({ page }) => {
  await go(page, "/users/1");
  await go(page, "/failing");
  const after = await router(page, "location", "arrived", "canGoBack", "error");
  expect(after).toMatchObject({ location: "/users/1", arrived: 2, canGoBack: true });
  expect(after.error).toMatch(/^the page of \/failing could not be made: /);
  expect(await exists(page, "user")).toBe(true);
  expect(await exists(page, "failing")).toBe(false);
  await page.evaluate(() => window.routerOf(window.scene).back());
  expect(await router(page, "location")).toEqual({ location: "/" });
});
