// The site in a shell the reader picks (features/shells.feature): the
// site's state and pages stay, the shell that frames them is swapped
// live, kept for the next visit and put in without a jump, and a reader
// with no script gets the one every page is written in.
// Which shell frames the page is on its root, `data-ljos-shell-showing`
// (bundle/shells.js `showing`).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { axe } from "./axe.js";
import { replaceEditor } from "./code-editor.js";
import { leaves, took } from "./keys.js";
import { expect, test } from "@playwright/test";

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const at = (route) => `${base}${route.replace(/^\//, "")}`;
const HYDRATED = '#app[data-ljos-hydrated="true"]';
const KEY = "ljos.dev:shell";
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LABEL = { elegant: "Elegant", cyberpunk: "Cyberpunk", workbench: "Workbench", desktop: "Desktop" };
const SHELLS = Object.keys(LABEL);
// What each kind of page's main landmark is named (Site/PageView.ljos).
const PAGES = [
  { route: "/", region: "Home" },
  { route: "/demos/", region: "Live demos" },
  { route: "/demos/cockpit/", region: "Svala GT cockpit" },
  { route: "/start/first-app/", region: "Your First App" },
  { route: "/review/", region: "Framework review" },
  { route: "/components/", region: "Components" },
  { route: "/charts/", region: "Charts" },
  { route: "/light/", region: "How light" },
];

// bundle/tokens.js, read as the build reads it: each shell's look.
const { looks } = (() => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../bundle/tokens.js"), "utf8").replace(/^\.pragma library$/m, "");
  return new Function(`${source}\nreturn { looks };`)();
})();

const showing = (page) => page.evaluate(() => document.documentElement.dataset.ljosShellShowing ?? "");

// A context as a reader's: full motion unless asked, and the shell they
// kept, if any, there before the page is.
async function reader(browser, { viewport = DESKTOP, kept = "", reducedMotion = "no-preference", javaScriptEnabled = true } = {}) {
  const origin = "http://127.0.0.1:4471";
  return browser.newContext({
    viewport,
    reducedMotion,
    javaScriptEnabled,
    storageState: kept ? { cookies: [], origins: [{ origin, localStorage: [{ name: KEY, value: kept }] }] } : undefined,
  });
}

// Every error the page says, to be none.
function listen(page) {
  const said = [];
  page.on("pageerror", (error) => said.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" || /ShellLoader/.test(message.text())) said.push(`${message.type()}: ${message.text()}`);
  });
  return said;
}

// Opened, taken over, and its kept shell in (shells.js `shown`).
//
// A kept shell is put in only if it is in before the head's watchdog
// shows the page; after that the page stays as the reader sees it
// (Main.ljos `late`). On a busy machine the page itself can be taken
// over after the watchdog, and then no kept shell can come, however
// fast it loads. So a test about what a shell is, not about how a kept
// one arrives, takes the page as it was shown: the shell stayed
// Elegant, which is what being late must do, and the test then picks
// the kept shell as a reader would. The report says so.
//
// A test about the arrival itself (`arrival`) fails instead, saying
// which stage of the arrival the watchdog came in (`arrival`), and is
// not waited on until it times out. Such a test holds the watchdog
// (`watchdog`) unless the watchdog's own deadline is what it tests:
// how long a page takes to be taken over is the machine's, and a CI
// runner sharing two cores with another browser has taken the front
// page over only at 3.8 s (#258).
async function open(page, route, { arrival = false } = {}) {
  const stages = await arrivalOf(page);
  await page.goto(at(route));
  await page.waitForSelector(HYDRATED, { timeout: 40_000 });
  await page.waitForFunction(() => {
    const said = document.documentElement.dataset;
    return "ljosShellLate" in said || ("ljosShellShown" in said && said.ljosShellShowing);
  });
  const late = await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset);
  const why = late ? `${route}: ${await stages()}` : "";
  if (late && !arrival) {
    const kept = await page.evaluate((key) => localStorage.getItem(key), KEY);
    await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
    expect(await showing(page), `${why}, and the page stays in the shell it was shown in`).toBe("elegant");
    test.info().annotations.push({ type: "late", description: `${why}; ${kept} was then picked` });
    await pick(page, kept);
    return;
  }
  expect(late, why).toBe(false);
  // A kept shell moves into place as a swap does, and a document in a
  // view transition takes no presses: the test presses once it is in.
  await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
}

// The stages of a kept shell's arrival on `page` from its next load on,
// each in the page's own ms: when it was taken over, when the kept
// shell's module was asked for and came, when the shell was shown, and
// when the head's watchdog said the page was late. Returns what says
// them, so a late page's failure names the stage the watchdog came in.
async function arrivalOf(page) {
  await page.addInitScript(() => {
    const at = (window.__arrival = {});
    // On the document, which is there before its root is.
    new MutationObserver(() => {
      const now = Math.round(performance.now());
      const said = document.documentElement?.dataset ?? {};
      if ("ljosShellLate" in said) at.late ??= now;
      if ("ljosShellShown" in said) at.shown ??= now;
      if (document.getElementById("app")?.getAttribute("data-ljos-hydrated") === "true") at.hydrated ??= now;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-ljos-shell-late", "data-ljos-shell-shown", "data-ljos-hydrated"] });
  });
  // A module on its way is in no performance entry yet, and its
  // request's timing is filled in only once it has come: when it was
  // asked for is taken as it is, on the wall clock the page's own
  // timeOrigin is on.
  const asked = [];
  page.on("request", (request) => {
    if (/\/assets\/(Cyberpunk|Workbench|Desktop)-[^/]*\.js$/.test(request.url())) asked.push({ request, at: Date.now() });
  });
  return async () => {
    const { at, origin, kept, showing, swap } = await page.evaluate(() => {
      const said = document.documentElement.dataset;
      return { at: window.__arrival ?? {}, origin: performance.timeOrigin, kept: said.ljosShell ?? "", showing: said.ljosShellShowing ?? "", swap: said.ljosSwap ?? "" };
    });
    const ms = (value) => (value === undefined ? "never" : `at ${value} ms`);
    const name = kept ? kept[0].toUpperCase() + kept.slice(1) : "";
    // This load's: an earlier one on the same page asked before it began.
    const module = asked.filter(({ request, at }) => request.url().includes(`/${name}-`) && at >= origin).at(-1);
    let coming = `the ${name} module was not asked for`;
    if (module) {
      const start = Math.round(module.at - origin);
      const { startTime, responseEnd } = module.request.timing();
      coming = responseEnd < 0 ? `the ${name} module was asked for at ${start} ms and had not come` : `the ${name} module was asked for at ${start} ms and came at ${Math.round(startTime + responseEnd - origin)} ms`;
    }
    return [
      `the head's watchdog (2500 ms) said the page was late ${ms(at.late)}`,
      `the page was taken over ${ms(at.hydrated)}`,
      coming,
      `the ${name} shell was shown ${ms(at.shown)}`,
      `the shell framing the page was ${showing || "none"}${swap ? `, in a ${swap} swap` : ""}`,
    ].join("; ");
  };
}

// A press where a finger lands: an item's own press area lies over it.
async function press(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box, "the control is laid out").toBeTruthy();
  await locator.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// Named "Current shell: <the one shown>" where its words show, "Switch shell" as an icon.
const SWITCHER = /^(Switch shell|Current shell: \w+)$/;
// The shells whose wide bars hold the switcher as an icon only.
const ICON_SWITCHER = new Set(["workbench", "desktop"]);
const switcher = (page) => page.getByRole("button", { name: SWITCHER }).filter({ visible: true }).first();

// Picks `name` in the shell switcher and waits until it frames the page
// and the swap's transition is over.
async function pick(page, name) {
  // On a phone, Elegant keeps the switcher in its menu.
  const menu = page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true });
  const opened = (await switcher(page).count()) === 0 && (await menu.count()) > 0;
  if (opened) await press(menu.first());
  await press(switcher(page));
  await press(page.getByRole("radio", { name: LABEL[name], exact: true }));
  // Cyberpunk, Workbench and Desktop come the first time one is picked
  // (Shells/later.js): the wait is the fetch's, not a fixed few seconds.
  await expect.poll(() => showing(page), { message: `the ${name} shell frames the page`, timeout: 30_000, intervals: [50] }).toBe(name);
  await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
  // The menu stays open in the shell picked, as the reader left it; a
  // reader done with it closes it, and so does the pick here, so a test
  // after a late page (`open`) starts from the page, not from the menu.
  if (opened) {
    const close = page.getByRole("button", { name: "Close menu", exact: true }).filter({ visible: true });
    if ((await close.count()) > 0) await press(close.first());
    await expect(close).toHaveCount(0);
  }
}

const region = (page, name) => page.getByRole("region", { name, exact: true }).filter({ visible: true });
// The page shown: its content is the main landmark, named for the page.
const shownPage = (page, name) => page.getByRole("main", { name, exact: true }).filter({ visible: true });

// Every swap from one shell to another, in an order where each starts
// in the shell the one before left (an Euler circuit of the twelve:
// every shell is left three times and come to three times), so the
// twelve run on one page per route, each one pick, as a reader goes
// from shell to shell. A swap is about what it does to the page in
// front of it, not about a first visit: a page that has been through
// the swaps before is the harder case. A test that finds no page, or
// one in another shell (a failed test restarts the worker), opens its
// own and picks the shell it starts from.
const CIRCUIT = [
  ["elegant", "cyberpunk"],
  ["cyberpunk", "workbench"],
  ["workbench", "desktop"],
  ["desktop", "elegant"],
  ["elegant", "workbench"],
  ["workbench", "cyberpunk"],
  ["cyberpunk", "desktop"],
  ["desktop", "workbench"],
  ["workbench", "elegant"],
  ["elegant", "desktop"],
  ["desktop", "cyberpunk"],
  ["cyberpunk", "elegant"],
];
const swapping = new Map();
test.afterAll(async () => {
  for (const { context } of swapping.values()) await context.close();
  swapping.clear();
});
for (const route of ["/", "/start/first-app/"]) {
  const { region: named } = PAGES.find((one) => one.route === route);
  for (const [from, to] of CIRCUIT) {
    test(`on ${route}, ${from} swaps to ${to} and the page stays`, async ({ browser }) => {
      let stage = swapping.get(route);
      if (!stage || (await showing(stage.page)) !== from) {
        if (stage) await stage.context.close();
        const context = await reader(browser);
        const page = await context.newPage();
        stage = { context, page, said: listen(page), seen: 0 };
        swapping.set(route, stage);
        await open(page, route);
        if (from !== "elegant") await pick(page, from);
      }
      const { page, said } = stage;
      await expect(shownPage(page, named)).toBeVisible();
      await pick(page, to);
      await expect(shownPage(page, named), "the page is still shown").toBeVisible();
      // Workbench and Desktop keep the switcher as an icon, named for what it does.
      await expect(switcher(page)).toHaveAccessibleName(ICON_SWITCHER.has(to) ? "Switch shell" : `Current shell: ${LABEL[to]}`);
      // What the page said since the test before looked, so a late error
      // of that swap is not lost.
      const since = said.slice(stage.seen);
      stage.seen = said.length;
      expect(since, "what the page said").toEqual([]);
    });
  }
}

for (const shell of SHELLS) {
  test(`every kind of page stands in the ${shell} shell`, async ({ browser }) => {
    const context = await reader(browser, { kept: shell });
    try {
      const page = await context.newPage();
      const said = listen(page);
      for (const { route, region: named } of PAGES) {
        await open(page, route);
        expect(await showing(page), `${route} is framed by ${shell}`).toBe(shell);
        await expect(shownPage(page, named), `${route} shows its page`).toBeVisible();
      }
      expect(said, "what the pages said").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// What the page's words stand on is the site's own ground, drawn where a
// contrast checker can read it. A child of negative z moves a
// Rectangle's fill into a layer of its own (the runtime's qq-under), and
// axe then says of every word over it only that it cannot tell
// (`pseudoContent`): the AA checks would pass because nothing was read.
for (const shell of SHELLS) {
  test(`in the ${shell} shell, axe can read what the page's words stand on`, async ({ browser }) => {
    const context = await reader(browser, { kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      expect(await showing(page), "the shell read is the one asked for").toBe(shell);
      await expect(shownPage(page, "Your First App")).toBeVisible();
      const { incomplete } = await axe(page, { include: "#app", rules: ["color-contrast"], read: ["incomplete"] });
      const unread = incomplete.flatMap(({ nodes }) => nodes.filter((node) => node.any.some(({ data }) => data?.messageKey === "pseudoContent")).map((node) => node.target.join(" ")));
      expect(unread, "words whose ground axe cannot read").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test("a running example keeps its count across every swap", { tag: "@gate" }, async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const picture = page.locator('img[alt="What this example draws"]').first();
    await press(picture);
    await expect(picture, "the example runs in its picture's place").toBeHidden({ timeout: 30_000 });
    const increment = page.getByRole("button", { name: "Increment", exact: true }).filter({ visible: true }).first();
    await press(increment);
    await press(increment);
    const count = page.getByText("Count: 2", { exact: true }).filter({ visible: true });
    await expect(count).toBeVisible();
    for (const shell of ["cyberpunk", "workbench", "desktop", "elegant"]) {
      await pick(page, shell);
      await expect(count, `the count in ${shell}`).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test("the reader's place on a docs page is kept across a swap", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const heading = page.getByRole("heading", { name: /^Edit live with/ }).filter({ visible: true }).first();
    await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await expect(heading).toBeInViewport();
    for (const shell of ["cyberpunk", "workbench", "desktop", "elegant"]) {
      await pick(page, shell);
      await expect(heading, `the heading is still in view in ${shell}`).toBeInViewport();
    }
  } finally {
    await context.close();
  }
});

// A swap inside the quarter second the page waits before it keeps where
// the reader stopped (PageView `keeping`). They stopped near the top
// first, so the place it has kept by then is not the one they scrolled
// to. The pick is made in the page, two frames after the scroll: a
// round trip for each press would as often as not outlast the wait.
test("the reader's place is kept when they swap just after scrolling", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const heading = page.getByRole("heading", { name: /^Edit live with/ }).filter({ visible: true }).first();
    await heading.evaluate((element) => {
      let scroller = element.parentElement;
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
      scroller.scrollTop = 120;
    });
    await expect.poll(() => page.evaluate(() => history.state?.offset), { message: "the page keeps where they first stopped" }).toBe(120);
    await press(switcher(page));
    const box = await page.getByRole("radio", { name: LABEL.workbench, exact: true }).boundingBox();
    await heading.evaluate(async (element, [clientX, clientY]) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      element.scrollIntoView({ block: "start" });
      await frame();
      await frame();
      // A press as the runtime's inspector makes one (inspect.js `press`).
      const pointer = { bubbles: true, cancelable: true, composed: true, clientX, clientY, pointerId: 1, pointerType: "mouse", isPrimary: true, detail: 1 };
      const under = () => document.elementFromPoint(clientX, clientY);
      under().dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      under().dispatchEvent(new PointerEvent("pointerup", { ...pointer, buttons: 0 }));
    }, [box.x + box.width / 2, box.y + box.height / 2]);
    await expect.poll(() => showing(page), { message: "Workbench frames the page", timeout: 30_000 }).toBe("workbench");
    await page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);
    await expect(heading, "the heading they scrolled to is still in view").toBeInViewport();
  } finally {
    await context.close();
  }
});

// The page reflows as the window narrows (the shell's page is as wide
// as it may grow, so its blocks and what is in them grow shorter): the
// reader stays at the block they were reading, not at the same distance
// from the top, which is somewhere else by then.
test("the reader's place on the page is kept when the window narrows", async ({ browser }) => {
  const context = await reader(browser, { viewport: { width: 1280, height: 800 } });
  try {
    const page = await context.newPage();
    await open(page, "/demos/");
    const heading = page.getByRole("heading", { name: "Springs you drag", exact: true }).filter({ visible: true }).first();
    await heading.evaluate((element) => element.scrollIntoView({ block: "center" }));
    await expect(heading).toBeInViewport();
    // Where the reader is is kept once they are still (PageView's
    // `keeping`), a quarter second after the page stops moving.
    const kept = () =>
      heading.evaluate((node) => {
        let scroller = null;
        for (let up = node.parentElement; up && !scroller; up = up.parentElement) {
          const overflow = getComputedStyle(up).overflowY;
          if ((overflow === "auto" || overflow === "scroll") && up.scrollHeight > up.clientHeight) scroller = up;
        }
        return scroller !== null && scroller.scrollTop > 0 && Math.abs((history.state?.offset ?? 0) - scroller.scrollTop) < 1;
      });
    await expect.poll(kept, { message: "the page keeps where the reader stopped" }).toBe(true);
    const before = await heading.boundingBox();
    await page.setViewportSize({ width: 1040, height: 800 });
    await expect(heading, `the heading is still in view (it was at ${Math.round(before.y)})`).toBeInViewport();
  } finally {
    await context.close();
  }
});

// From the first paint on, each frame: which shell framed the page and
// how much of the page could be seen (sampled as painted, not as
// attributes change: a shell can come between two changes).
const frames = () => {
  const seen = (window.__seen = []);
  const look = () => {
    const app = document.getElementById("app");
    return app ? getComputedStyle(app).opacity : "";
  };
  document.addEventListener("DOMContentLoaded", () => (window.__atFirst = look()));
  const each = () => {
    const opacity = look();
    if (opacity !== "") seen.push({ shell: document.documentElement.dataset.ljosShellShowing ?? "", opacity, t: performance.now() });
    requestAnimationFrame(each);
  };
  requestAnimationFrame(each);
};

// The head's watchdog (assets/head.html: 2500 ms waiting, then a 160 ms
// fade) held where it stands as the page loads, to be set going when a
// test says (`__fade(at, run)`, at in the watchdog's own ms), so a test
// can have it show the page at one moment of the kept shell's coming
// and not another.
//
// The head also says the page is late on its own timer
// (`setTimeout(l, %SHELL_WAIT%)`), which would come before any fade a
// test sets going: that timer is held back here, so only the fade
// starting can say so.
const watchdog = () => {
  const wait = window.setTimeout;
  window.setTimeout = function (run, ms, ...rest) {
    if (document.readyState === "loading" && ms === 2500 && !window.__heldTimer) {
      window.__heldTimer = run;
      return 0;
    }
    return wait.call(this, run, ms, ...rest);
  };
  const find = () => document.getAnimations().find((animation) => animation.animationName === "ljos-shell-late");
  addEventListener("animationstart", (event) => {
    if (event.animationName === "ljos-shell-late") window.__fadeAt = performance.now();
  });
  window.__fade = (at, run) => {
    const animation = find();
    animation.currentTime = at;
    if (run) animation.play();
    else animation.pause();
    return performance.now();
  };
  // Paused as soon as the page's root item is parsed: DOMContentLoaded
  // waits for every module script, and a slow runner has it come after
  // the fade's own 2500 ms delay, when the fade has started already.
  const held = new MutationObserver(() => {
    const app = document.getElementById("app");
    if (!app) return;
    held.disconnect();
    app.getAnimations().find((animation) => animation.animationName === "ljos-shell-late")?.pause();
  });
  held.observe(document, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => find()?.pause());
};

// When the head's script runs (as near as a page's own script can be,
// before it), when a view transition starts, and when the browser
// shows the page again after its update: until then it holds the last
// picture, whatever the page's styles say (the frames above read the
// styles).
const transitions = () => {
  window.__headAt = performance.now();
  const start = Document.prototype.startViewTransition;
  if (!start) return;
  Document.prototype.startViewTransition = function (...args) {
    window.__swapAt ??= performance.now();
    const transition = start.apply(this, args);
    const letGo = () => (window.__letGoAt ??= performance.now());
    transition.updateCallbackDone.then(letGo, letGo);
    return transition;
  };
};

// A late shell's module as the page's loader has it: its request done,
// the module run (an import of the same address settles only once the
// one the loader waits on has run), and the frames its turn would be
// shown in.
async function settled(page, response) {
  await response.finished();
  await page.evaluate((url) => import(url).then(() => {}, () => {}), response.url());
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

// The frames in which a shell other than `kept` could be seen.
const seenOtherThan = (page, kept) => page.evaluate((kept) => window.__seen.filter(({ shell, opacity }) => shell !== kept && opacity !== "0"), kept);

test("the pick is kept, and a reload puts it in before the page is seen", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await pick(page, "desktop");
    await page.addInitScript(frames);
    const stages = await arrivalOf(page);
    await page.reload();
    await page.waitForSelector(HYDRATED);
    // The head's watchdog runs on the wall clock here: a shell that comes
    // after it has shown the page is never said to be shown, so the wait
    // ends on either and says which, and at which stage it came in.
    const outcome = await page
      .waitForFunction(() => {
        const set = document.documentElement.dataset;
        return "ljosShellShown" in set ? "shown" : "ljosShellLate" in set ? "late" : false;
      })
      .then((handle) => handle.jsonValue());
    expect(outcome, `the kept shell came before the head's watchdog (2500 ms) showed the page without it: ${outcome === "shown" ? "" : await stages()}`).toBe("shown");
    expect(await showing(page)).toBe("desktop");
    expect(await page.evaluate(() => window.__atFirst), "the page as written is held back").toBe("0");
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    expect(await seenOtherThan(page, "desktop"), "frames in which another shell was seen").toEqual([]);
  } finally {
    await context.close();
  }
});

// The kept shell's module, and the modules only it imports, are asked
// for by the head as the page starts (assets/head.html, from the list
// the build writes beside the page), not by Shells/later.js once the
// page is taken over: on a slow connection, or a machine slow to take
// the page over, a module asked for only then is time the head's
// watchdog counts (#259).
//
// So the page is held before it is taken over: the module its starter
// asks for after the first paint (`data-ljos-start`), which everything
// Shells/later.js does waits on, is answered only once every named
// module has been asked for. A time read after `data-ljos-hydrated`
// cannot tell the two apart: later.js asks around hydration, before the
// test can look.
test("a kept shell's module is asked for as the page starts, not once it is taken over", async ({ browser }) => {
  // What the built page names: the module it is taken over from, and the
  // kept shell's modules.
  const written = async (page) => {
    const response = await page.request.get(at("/"));
    const html = await response.text();
    const url = (href) => new URL(href, response.url()).href;
    const start = html.match(/data-ljos-start="([^"]+)"/)?.[1];
    // The lists are beside the page (`<page>.modules.json`), named in its head.
    const lists = html.match(/<meta name="ljos-modules" content="([^"]+)"/)?.[1];
    const named = lists ? ((await (await page.request.get(url(lists))).json()).workbench ?? []) : [];
    return { start: start && url(start), named: new Set(named.map(url)) };
  };
  // Each named module's requests, in order, and whether the page was
  // still held when it was made.
  const requests = (page, named, held) => {
    const asked = [];
    page.on("request", (request) => {
      if (named.has(request.url())) asked.push({ file: request.url().split("/").pop(), held: held() });
    });
    return asked;
  };
  const kept = await reader(browser, { kept: "workbench" });
  try {
    const page = await kept.newPage();
    const { start, named } = await written(page);
    expect(start, "the built page names the module it is taken over from").toEqual(expect.any(String));
    expect(named.size, "the build names the Workbench shell's module and those only it imports").toBeGreaterThan(0);
    expect([...named].some((href) => /\/Workbench-[^/]+\.js$/.test(href)), "the Workbench shell's own module is one of them").toBe(true);
    let holding = true;
    let release;
    const held = new Promise((done) => (release = done));
    let started = false;
    await page.route(
      (href) => href.href === start,
      async (route) => {
        started = true;
        await held;
        await route.continue();
      },
    );
    const asked = requests(page, named, () => holding);
    await page.addInitScript(watchdog);
    await page.goto(at("/"), { waitUntil: "commit" });
    await expect.poll(() => started, { message: "the starter asks for the module the page is taken over from" }).toBe(true);
    await expect
      .poll(() => asked.filter((request) => request.held).length, {
        message: "every named module is asked for while the page is held before it is taken over",
        timeout: 10_000,
      })
      .toBe(named.size);
    holding = false;
    release();
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    const files = asked.map(({ file }) => file).sort();
    expect(files, "each named module is asked for once").toEqual([...new Set(files)]);
    expect(files, "and none again once the page is taken over").toHaveLength(named.size);
  } finally {
    await kept.close();
  }
  const none = await reader(browser);
  try {
    const page = await none.newPage();
    const { named } = await written(page);
    const asked = requests(page, named, () => false);
    await page.goto(at("/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(asked, "a reader who kept no shell asks for none of them").toEqual([]);
  } finally {
    await none.close();
  }
});

// A page held for its kept shell asks for its modules from the head's
// script, and a script in the head waits for every stylesheet above it:
// one round trip for the page's stylesheet, then one for the list, then
// the modules. Before the stylesheet it asks at once. The page as written
// is never seen while it is held, so it is not laid out or drawn then
// either: on a phone four times slower than a desktop that is most of a
// second of the main thread, and the list's answer, which only the main
// thread can act on, waited behind it (#264).
test("a kept shell's page asks for its modules before its stylesheet comes, and is not drawn as written while it is held", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const html = await (await page.request.get(at("/"))).text();
    const start = new URL(html.match(/data-ljos-start="([^"]+)"/)[1], new URL(at("/"), "http://127.0.0.1:4471")).href;
    // Which of the two the browser asks for first is its own business:
    // what matters is that the list does not wait for the stylesheet.
    let listed = false;
    let styled = false;
    let listedUnstyled = false;
    page.on("request", (request) => {
      if (/\/index\.modules\.json$/.test(request.url())) {
        listed = true;
        listedUnstyled ||= !styled;
      }
    });
    // The page's stylesheet comes once the list has been asked for, or
    // after a while: a head that waits for it asks for the list only then.
    await page.route(/\/assets\/site-[^/]+\.css$/, async (route) => {
      const until = Date.now() + 3000;
      while (!listed && Date.now() < until) await new Promise((done) => setTimeout(done, 25));
      styled = true;
      await route.continue();
    });
    // The page's entry waits, so the page stays held, as written.
    let release;
    const held = new Promise((done) => (release = done));
    await page.route(
      (href) => href.href === start,
      async (route) => {
        await held;
        await route.continue();
      },
    );
    await page.addInitScript(watchdog);
    await page.goto(at("/"), { waitUntil: "domcontentloaded" });
    expect(listedUnstyled, "the list of modules is asked for before the page's stylesheet has come").toBe(true);
    // What the page says as written, not the runtime's own.
    const drawn = () =>
      page.evaluate(() => {
        const words = [...document.querySelectorAll("#app *")].filter((node) => !node.closest("[inert]") && node.children.length === 0 && node.textContent.trim());
        return { words: words.length, drawn: words.filter((node) => node.checkVisibility()).length };
      });
    const whileHeld = await drawn();
    expect(whileHeld.words, "the page is written").toBeGreaterThan(0);
    expect(whileHeld.drawn, "none of the page as written is drawn while it is held for its shell").toBe(0);
    release();
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await page.waitForFunction(() => "ljosShellShown" in document.documentElement.dataset, null, { timeout: 40_000 });
    const shown = await drawn();
    expect(shown.drawn, "the page is drawn once its shell is shown").toBeGreaterThan(0);
    expect(await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset), "the watchdog is held").toBe(false);
  } finally {
    await context.close();
  }
});

// Each copy of the page as written put over the page (site.js \`cover\`),
// with whether the page was held unseen then (\`data-ljos-fresh="held"\`).
const covers = () => {
  window.__coversPut = [];
  new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes)
        if (node.nodeType === 1 && node.inert && node.getAttribute("aria-hidden") === "true") window.__coversPut.push(document.documentElement.dataset.ljosFresh ?? null);
  }).observe(document, { childList: true, subtree: true });
};

// A page held back for its kept shell is never seen as written, so it
// is made once, in that shell (site.js `data-ljos-fresh`, shells.js
// `startsIn`): not taken over in Elegant, laid out there, and laid out
// again in the kept shell, which is the time a slow machine spends past
// the head's watchdog (#264). The swap from Elegant into the kept shell
// a page taken over makes is a view transition, so none is started here;
// and the reader still never sees a frame of another shell.
//
// The watchdog is held (`watchdog`), as for the replay's order below: on
// the wall clock a runner slow enough to make the page only after 2500
// ms has it show the page before any kept shell can come.
test("a kept shell's page is made once, in that shell, not taken over in Elegant and swapped", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    await page.addInitScript(transitions);
    await page.addInitScript(frames);
    await page.addInitScript(covers);
    const said = listen(page);
    await page.goto(at("/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await page.waitForFunction(() => {
      const set = document.documentElement.dataset;
      return "ljosShellShown" in set || "ljosShellLate" in set;
    }, null, { timeout: 30_000 });
    // Made in time, the page as written was never put beside it: laid out
    // there, unseen, it is time the shell is shown late by (#264).
    expect(await page.evaluate(() => window.__coversPut), "the page as written put in the page while it was held").toEqual([]);
    expect(await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset), "nothing said the page is late").toBe(false);
    expect(await showing(page)).toBe("workbench");
    expect(await page.evaluate(() => window.__swapAt ?? null), "no swap from another shell as the page starts").toBe(null);
    expect(await page.evaluate(() => "ljosFresh" in document.documentElement.dataset), "the page says it is made").toBe(false);
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    expect(await seenOtherThan(page, "workbench"), "frames in which another shell was seen").toEqual([]);
    // The page as written stood over it only until then: one page, live.
    expect(await page.locator("#app > [inert][aria-hidden=true]").count(), "the page as written is gone").toBe(0);
    await expect(explorerOf(page), "Workbench's explorer is there to use").toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
  // A reader who kept no shell is taken over as before: the page as
  // written is the one they see.
  const none = await reader(browser);
  try {
    const page = await none.newPage();
    await page.goto(at("/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(await page.evaluate(() => "ljosFresh" in document.documentElement.dataset)).toBe(false);
    expect(await showing(page)).toBe("elegant");
  } finally {
    await none.close();
  }
});

// A docs page made afresh in a kept shell is made once it stands in the
// shell's place for it (PageView `inPlace`: a page host, or no longer
// alone), not first in the window while the shell is still on its way,
// then laid out again in its place (#264). The shell's module is held
// back here, as a slow machine's comes, until well after the page could
// be made: the page is still bound to its live heading (not the page as
// written's, which the parser put in) only once that module is in, and
// the heading is laid out at the one width. The watchdog is held, as
// above.
test("a docs page made in its kept shell is made in its place there, at one width", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    await page.addInitScript(() => {
      window.__heading = null;
      // The widths it is laid out at, once it is.
      const widths = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = Math.round(entry.contentRect.width);
          if (width > 0) window.__heading.widths.push(width);
        }
      });
      new MutationObserver((records, watching) => {
        // The page as written is what the parser puts in; its cover, put
        // in later, is inert.
        if (document.readyState === "loading") return;
        for (const record of records)
          for (const node of record.addedNodes) {
            if (node.nodeType !== 1) continue;
            const h1 = node.matches("#app h1") ? node : node.querySelector?.("h1");
            if (!h1 || !h1.closest("#app") || h1.closest("[inert]")) continue;
            watching.disconnect();
            // The page's skeleton is made at once, its heading empty and
            // undisplayed; it is the page's once the page is bound to it.
            window.__heading = { h1, widths: [], boundAt: h1.textContent ? Date.now() : null };
            new MutationObserver((_, bound) => {
              if (!h1.textContent) return;
              bound.disconnect();
              window.__heading.boundAt ??= Date.now();
            }).observe(h1, { childList: true, characterData: true, subtree: true });
            widths.observe(h1);
            return;
          }
      }).observe(document, { childList: true, subtree: true });
    });
    let shellLet = Infinity;
    await page.route(/\/Workbench-[^/]*\.js$/, async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      shellLet = Math.min(shellLet, Date.now());
      await route.continue();
    });
    const said = listen(page);
    await page.goto(at("/start/first-app/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await page.waitForFunction(() => "ljosShellShown" in document.documentElement.dataset, null, { timeout: 30_000 });
    expect(await showing(page)).toBe("workbench");
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
    // A frame for the observer to say what it saw last.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const heading = await page.evaluate(() => {
      const { h1, boundAt, widths } = window.__heading ?? {};
      const shown = [...document.querySelectorAll("#app h1")].find((one) => !one.closest("[inert]") && one.checkVisibility());
      return { made: !!h1, boundAt, same: !!h1 && h1 === shown, widths };
    });
    expect(heading.made, "the live page's heading is made").toBe(true);
    expect(heading.boundAt - shellLet, "ms after the kept shell's module was let through that the page is bound to its heading").toBeGreaterThan(0);
    expect(heading.same, "the heading shown is the one first made, not one made again").toBe(true);
    expect(new Set(heading.widths).size, `the widths the heading was laid out at: ${heading.widths.join(", ")}`).toBe(1);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// Where a page made afresh in a kept shell opens is kept while the page
// waits for its place there (PageView `inPlace`): the head's script
// shows the route at its fragment, or a page loaded again at the offset
// the reader left it at, before the page is made, and the page, once
// made, opens there. The shell's module is held back, as above.
const heldShell = async (page) => {
  await page.addInitScript(watchdog);
  await page.route(/\/Workbench-[^/]*\.js$/, async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
};
const shownIn = async (page, shell) => {
  await page.waitForSelector(HYDRATED, { timeout: 40_000 });
  await page.waitForFunction(() => "ljosShellShown" in document.documentElement.dataset, null, { timeout: 30_000 });
  expect(await showing(page)).toBe(shell);
};
const downTo = async (locator) => (await locator.boundingBox())?.y ?? Infinity;
// How far from 600 px the page's heading moved up from where it stood at
// the top: where nav.js left the page, as it keeps it in an entry's state.
const LEFT_AT = 600;
const offBy = async (heading, top) => Math.abs(top - (await downTo(heading)) - LEFT_AT);

test("a docs page opened at a fragment in its kept shell is at that heading once made", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await heldShell(page);
    const said = listen(page);
    await page.goto(at("/start/first-app/#render-a-picture-without-a-window"));
    await shownIn(page, "workbench");
    const heading = page.getByText("Render a picture without a window", { exact: true }).filter({ visible: true }).first();
    // In the top third of the window, not above it.
    const { height } = page.viewportSize();
    await expect.poll(async () => { const y = await downTo(heading); return y >= 0 && y < height / 3; }).toBe(true);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

test("a docs page loaded again in its kept shell is where the reader left it once made", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await heldShell(page);
    const said = listen(page);
    await page.goto(at("/start/first-app/"));
    await shownIn(page, "workbench");
    const heading = page.getByRole("heading", { level: 1 }).filter({ visible: true }).first();
    const top = await downTo(heading);
    // Left 600 down the page, as nav.js keeps it in the entry's state.
    await page.evaluate((left) => history.replaceState({ ...history.state, offset: left }, ""), LEFT_AT);
    await page.reload();
    await shownIn(page, "workbench");
    await expect.poll(() => offBy(heading, top)).toBeLessThanOrEqual(24);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// Back to an entry left at an offset, while the page is still held for
// its kept shell after it was opened at a fragment: the offset is where
// it opens, not the fragment, as Router `show` puts an offset first.
test("a docs page held for its kept shell goes back to where it was left, not to the fragment it was opened at", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await heldShell(page);
    const said = listen(page);
    await page.goto(at("/start/first-app/"));
    await shownIn(page, "workbench");
    const heading = page.getByRole("heading", { level: 1 }).filter({ visible: true }).first();
    const top = await downTo(heading);
    // This entry left 600 down the page; the next one is the same page at
    // a heading's fragment, which is loaded again.
    await page.evaluate((left) => {
      history.replaceState({ ...history.state, offset: left }, "");
      history.pushState({ entry: "at-the-fragment", offset: 0 }, "", `${location.pathname}#render-a-picture-without-a-window`);
    }, LEFT_AT);
    await page.reload();
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(await page.evaluate(() => "ljosShellShown" in document.documentElement.dataset), "the page is still held when the reader goes back").toBe(false);
    await page.evaluate(() => new Promise((done) => {
      addEventListener("popstate", () => done(), { once: true });
      history.back();
    }));
    await shownIn(page, "workbench");
    await expect.poll(() => offBy(heading, top)).toBeLessThanOrEqual(24);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// A page made afresh in a kept shell is shown with its page in it, not
// with an empty page the front page's module fills a task later; and its
// first paint waits on the first screen alone: the footer and the
// sections below it (Running.waiting) are made once the shell is drawn
// (#264). The watchdog is held, as above.
test("a kept shell is shown with the front page in it, and what is below the first screen is made once it is drawn", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    await page.addInitScript(() => {
      new MutationObserver((_, watching) => {
        if (!("ljosShellShown" in document.documentElement.dataset)) return;
        watching.disconnect();
        // The live page only: the written page's cover is inert.
        const live = (selector) => [...document.querySelectorAll(`#app ${selector}`)].filter((node) => !node.closest("[inert]"));
        window.__atShown = {
          headline: live("h1").some((node) => node.textContent.includes("Software you can")),
          footer: live("[role=contentinfo], footer").length > 0,
          // Inside Landing's deferred delegate, not the section's title,
          // which is made with the page either way.
          ownExample: live("*").some((node) => node.childElementCount === 0 && node.textContent.includes("Try it on this shop.")),
        };
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-ljos-shell-shown"] });
    });
    const said = listen(page);
    await page.goto(at("/"));
    await page.waitForFunction(() => window.__atShown !== undefined, null, { timeout: 40_000 });
    expect(await page.evaluate(() => window.__atShown), "the page when the shell is shown").toEqual({ headline: true, footer: false, ownExample: false });
    await expect(page.getByRole("contentinfo"), "the footer, once the shell is drawn").toHaveCount(1);
    await expect(page.locator("#app").getByText("Try it on this shop."), "the section's example, once the shell is drawn").not.toHaveCount(0);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// So are the parts of the shell its first frame can do without: the lists
// beside the page, a row for every page of the site, and what a tab, a
// menu or a pointer brings. Made with the shell, they took a slow phone
// or laptop past the head's deadline (#264). The frame and the page are
// there when it is shown.
for (const { kept, aside, row } of [
  { kept: "workbench", aside: "Explorer", row: "Shells/" },
  { kept: "desktop", aside: "Pages", row: "All demos" },
]) {
  test(`the ${kept} shell is shown before its ${aside} side is filled, which is once it is drawn`, async ({ browser }) => {
    const context = await reader(browser, { kept });
    try {
      const page = await context.newPage();
      await page.addInitScript(watchdog);
      await page.addInitScript((row) => {
        new MutationObserver((_, watching) => {
          if (!("ljosShellShown" in document.documentElement.dataset)) return;
          watching.disconnect();
          const live = (selector) => [...document.querySelectorAll(`#app ${selector}`)].filter((node) => !node.closest("[inert]"));
          window.__atShown = {
            headline: live("h1").some((node) => node.textContent.includes("Software you can")),
            beside: live("[role=complementary], aside").length > 0,
            listed: live("*").some((node) => node.childElementCount === 0 && node.textContent === row),
          };
        }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-ljos-shell-shown"] });
      }, row);
      const said = listen(page);
      await page.goto(at("/"));
      await page.waitForFunction(() => window.__atShown !== undefined, null, { timeout: 40_000 });
      expect(await page.evaluate(() => window.__atShown), "the page when the shell is shown").toMatchObject({ headline: true, beside: true, listed: false });
      expect(await showing(page)).toBe(kept);
      const list = page.getByRole("complementary", { name: aside, exact: true }).filter({ visible: true });
      await expect(list.getByText(row, { exact: true }), "the list, once the shell is drawn").toBeVisible();
      expect(said).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// A kept shell's page is held unseen, and is covered only once the
// head's watchdog shows it still being made: the cover is placed by a
// ResizeObserver once the page is laid out to be shown. A reader who
// acts before then takes the cover away: the observer goes with it, not
// left watching a node that is no longer in the page. The shell's module
// is held back, so the watchdog shows the page before it is made.
test("a kept shell's cover taken away before it is placed lets go of its watch", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  let release = () => {};
  try {
    const page = await context.newPage();
    const held = new Promise((done) => (release = done));
    await page.route("**/Desktop-*.js", async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await page.addInitScript(watchdog);
    await page.addInitScript(() => {
      const Own = window.ResizeObserver;
      window.__covers = [];
      window.ResizeObserver = class extends Own {
        observe(target, options) {
          if (target.inert) window.__covers.push({ watch: this, target, let: false });
          return super.observe(target, options);
        }
        disconnect() {
          for (const cover of window.__covers) if (cover.watch === this) cover.let = true;
          return super.disconnect();
        }
      };
      new MutationObserver((_, watching) => {
        if (!window.__covers.length) return;
        watching.disconnect();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
        window.__acted = true;
      }).observe(document, { childList: true, subtree: true });
    });
    const said = listen(page);
    await page.goto(at("/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(await page.evaluate(() => window.__covers.length), "no cover while the page is held").toBe(0);
    await page.evaluate(() => window.__fade(2500, true));
    await page.waitForFunction(() => window.__acted === true, null, { timeout: 40_000 });
    expect(
      await page.evaluate(() => window.__covers.map((cover) => ({ inPage: cover.target.isConnected, let: cover.let }))),
      "the cover's watch, once the reader acted",
    ).toEqual([{ inPage: false, let: true }]);
    await expect(page.getByRole("heading", { name: "Make it your own" })).toHaveCount(1);
    expect(said).toEqual([]);
  } finally {
    release();
    await context.close();
  }
});

// The front page's replay starts itself, and its module is the most the
// page asks for after it is taken over. Asked for while the kept shell is
// still coming, it takes the time the head holds the page back for, and
// on a slow machine the head's watchdog gives up on the shell.
//
// What is held to here is the order, so the head's watchdog is held
// (`watchdog`): on the wall clock, a runner slow enough to take the page
// over only after 2500 ms has the watchdog show it before any kept shell
// can come, whatever the replay does, and the order is then never seen.
// When the watchdog gives up is the tests' about it above and below.
test("the front page's replay is asked for only once the kept shell is in", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    // When the kept shell was said to be in, on the page's own clock.
    await page.addInitScript(() => {
      new MutationObserver((_, watching) => {
        if (!("ljosShellShown" in document.documentElement.dataset)) return;
        window.__shownAt = performance.now();
        watching.disconnect();
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-ljos-shell-shown"] });
    });
    await page.goto(at("/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    const taken = await page.evaluate(() => Math.round(performance.now()));
    // With the watchdog held, only the shell coming ends the wait, unless
    // the page was parsed so late that its fade started before
    // `watchdog` could pause it (on DOMContentLoaded): then the wait ends
    // on that, and the failure says when each came.
    await page.waitForFunction(() => {
      const set = document.documentElement.dataset;
      return "ljosShellShown" in set || "ljosShellLate" in set;
    }, null, { timeout: 30_000 });
    const fadeAt = await page.evaluate(() => (window.__fadeAt === undefined ? "never" : `${Math.round(window.__fadeAt)} ms`));
    const parsedAt = await page.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0]?.domContentLoadedEventStart ?? -1));
    expect(
      await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset),
      `nothing said the page is late: parsed by ${parsedAt} ms, the head's fade started ${fadeAt}, taken over by ${taken} ms`,
    ).toBe(false);
    const shownAt = await page.evaluate(() => Math.round(window.__shownAt));
    expect(await showing(page), `taken over by ${taken} ms, the kept shell in at ${shownAt} ms`).toBe("desktop");
    await expect(page.getByRole("button", { name: "Pause the agent replay" }), "the replay started itself").toBeVisible({ timeout: 30_000 });
    const asked = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => /\/AgentStage-[^/]*\.js$/.test(entry.name))
        .map((entry) => Math.round(entry.startTime)),
    );
    expect(asked, "the replay's module, asked for once").toHaveLength(1);
    expect(asked[0], `asked for at ${asked[0]} ms, the kept shell in at ${shownAt} ms (taken over by ${taken} ms)`).toBeGreaterThanOrEqual(shownAt);
  } finally {
    await context.close();
  }
});

// What is held to here is how the swap is made without view
// transitions, so the head's watchdog is held (`watchdog`), as for the
// replay's order above: on the wall clock, a runner slow enough to take
// the page over only after 2500 ms has the watchdog show it before the
// kept shell can come, however the swap is made.
test("with no view transitions, a reload still puts the kept shell in before the page is seen", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    // A browser without them: the swap is made at once (shells.js `swap`).
    await page.addInitScript(() => delete Document.prototype.startViewTransition);
    await page.addInitScript(frames);
    // The shell's module is slow to come, as on a slow connection: well
    // within the head's watchdog, well after the page has come alive.
    await page.route("**/Desktop-*.js", async (route) => {
      await new Promise((done) => setTimeout(done, 600));
      await route.continue();
    });
    await open(page, "/start/first-app/", { arrival: true });
    expect(await page.evaluate(() => typeof document.startViewTransition)).toBe("undefined");
    expect(await showing(page)).toBe("desktop");
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    expect(await seenOtherThan(page, "desktop"), "frames in which another shell was seen").toEqual([]);
  } finally {
    await context.close();
  }
});

test("a kept shell that comes after the head's watchdog showed the page does not replace it", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await page.addInitScript(frames);
    // Its module comes long after the head stopped waiting for it.
    let asked = false;
    await page.route("**/Desktop-*.js", async (route) => {
      asked = true;
      await new Promise((done) => setTimeout(done, 5_000));
      await route.continue().catch(() => {});
    });
    const came = page.waitForResponse("**/Desktop-*.js", { timeout: 40_000 });
    await page.goto(at("/start/first-app/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    // The watchdog's: the page shows, as written.
    await expect(page.locator("#app")).toHaveCSS("opacity", "1", { timeout: 10_000 });
    const sawFrom = await page.evaluate(() => window.__seen.length);
    // What the module's arrival would set off, given its turn.
    if (asked) await settled(page, await came);
    expect(await showing(page), "the page stays in the shell the reader sees").toBe("elegant");
    const after = await page.evaluate((from) => window.__seen.slice(from).filter(({ shell }) => shell !== "elegant"), sawFrom);
    expect(after, "frames in which another shell came").toEqual([]);
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
  } finally {
    await context.close();
  }
});

// A page made afresh in its kept shell (site.js `data-ljos-fresh`) has
// nothing of its own to show until that shell is in: if the head's
// watchdog shows it before then, what is shown is the page as written,
// which stands over it, and the page is then made in Elegant under it
// and stays there, the kept shell's module coming too late to matter.
test("a page made in its kept shell that the head's watchdog shows first is shown as written, then stays in Elegant", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  let release = () => {};
  try {
    const page = await context.newPage();
    await page.addInitScript(watchdog);
    await page.addInitScript(frames);
    await page.addInitScript(covers);
    const held = new Promise((done) => (release = done));
    let asked = false;
    await page.route("**/Desktop-*.js", async (route) => {
      asked = true;
      await held;
      await route.continue().catch(() => {});
    });
    await page.goto(at("/start/first-app/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(await page.evaluate(() => "ljosFresh" in document.documentElement.dataset), "the page is made afresh, its shell still to come").toBe(true);
    // The watchdog shows the page now, its fade run through.
    await page.evaluate(() => window.__fade(2500, true));
    await page.waitForFunction(() => "ljosShellLate" in document.documentElement.dataset, null, { timeout: 10_000 });
    expect(await page.evaluate(() => window.__coversPut), "the page as written is put over it once it is shown, not while it was held").toEqual([""]);
    expect(
      await page.evaluate(() => document.querySelector("#app > [inert][aria-hidden=true]") !== null || !("ljosFresh" in document.documentElement.dataset)),
      "as it is shown, the page as written stands over the page being made",
    ).toBe(true);
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    // What is seen is the page as written, whole, then Elegant made under it.
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first(), "the page's heading is seen").toBeVisible();
    await expect.poll(() => page.evaluate(() => "ljosFresh" in document.documentElement.dataset), { message: "the page says it is made, in Elegant" }).toBe(false);
    expect(await page.locator("#app > [inert][aria-hidden=true]").count(), "the page as written is gone").toBe(0);
    expect(await showing(page)).toBe("elegant");
    const sawFrom = await page.evaluate(() => window.__seen.length);
    const came = page.waitForResponse("**/Desktop-*.js", { timeout: 40_000 });
    release();
    if (asked) await settled(page, await came);
    expect(await showing(page), "the page stays in the shell the reader sees").toBe("elegant");
    const after = await page.evaluate((from) => window.__seen.slice(from).filter(({ shell }) => shell !== "elegant"), sawFrom);
    expect(after, "frames in which another shell came").toEqual([]);
    // It is the reader's: the kept shell comes when they pick it.
    await pick(page, "desktop");
    expect(await showing(page)).toBe("desktop");
  } finally {
    release();
    await context.close();
  }
});

// A page taken over only after the head's watchdog showed it, as on a
// busy machine: no kept shell can be put in by then, however fast its
// module comes. The page stays in Elegant without a frame of the kept
// shell, and the kept shell is still the reader's to pick.
test("a page taken over after the head's watchdog stays in Elegant, and the kept shell comes when picked", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await page.addInitScript(frames);
    // The page's start (its `data-ljos-start` module) comes late: that
    // holds the take-over, as a busy machine's would be.
    await page.route("**/assets/solid-*.js", async (route) => {
      await new Promise((done) => setTimeout(done, 3_500));
      await route.continue().catch(() => {});
    });
    // Not to its load, which waits on the module held.
    await page.goto(at("/start/first-app/"), { waitUntil: "commit" });
    // The watchdog's: the page shows, as written, before it is taken over.
    await page.waitForFunction(() => "ljosShellLate" in document.documentElement.dataset, null, { polling: 50, timeout: 10_000 });
    expect(await page.locator(HYDRATED).count(), "the page is not taken over yet").toBe(0);
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await page.evaluate(() => new Promise((done) => setTimeout(done, 1_000)));
    expect(await showing(page), "the page stays in the shell the reader sees").toBe("elegant");
    // Before the take-over the page says no shell; after it, Elegant.
    const others = await page.evaluate(() => window.__seen.filter(({ shell }) => shell !== "" && shell !== "elegant"));
    expect(others, "frames in which another shell came").toEqual([]);
    await pick(page, "desktop");
    expect(await showing(page)).toBe("desktop");
  } finally {
    await context.close();
  }
});

test("a kept shell that comes while the head's watchdog fades the page in does not replace it", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await page.addInitScript(frames);
    await page.addInitScript(watchdog);
    let asked;
    const wanted = new Promise((done) => (asked = done));
    let release;
    const released = new Promise((done) => (release = done));
    await page.route("**/Desktop-*.js", async (route) => {
      asked();
      await released;
      await route.continue().catch(() => {});
    });
    const came = page.waitForResponse("**/Desktop-*.js", { timeout: 40_000 });
    await page.goto(at("/start/first-app/"));
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    // The Desktop module is asked for before anything says the page is
    // late (once it is, Main.ljos never asks): whichever comes first.
    const lateFirst = page
      .waitForFunction(() => "ljosShellLate" in document.documentElement.dataset, null, { polling: 50, timeout: 40_000 })
      .then(() => "late");
    expect(await Promise.race([wanted.then(() => "asked"), lateFirst]), "the Desktop module is asked for before the page is said to be late").toBe("asked");
    // The swap to it has stopped waiting (a second, shells.js `swap`):
    // the page is still held back, and the module still on its way.
    await page.waitForFunction(() => !("ljosSwap" in document.documentElement.dataset), null, { polling: 50 });
    expect(await page.evaluate(() => getComputedStyle(document.getElementById("app")).opacity)).toBe("0");
    // Nothing has said the page is late yet: the head's timer is held
    // back, and its fade has not started.
    expect(await page.evaluate(() => typeof window.__heldTimer), "the head's timer is held back").toBe("function");
    expect(await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset)).toBe(false);
    // The watchdog half way through its fade, held there: the reader
    // sees Elegant coming in.
    await page.evaluate(() => window.__fade(2580, false));
    await page.waitForFunction(() => window.__fadeAt !== undefined, null, { polling: 50 });
    const fadeAt = await page.evaluate(() => window.__fadeAt);
    const opacity = Number(await page.evaluate(() => getComputedStyle(document.getElementById("app")).opacity));
    expect(opacity, "the page is half seen").toBeGreaterThan(0);
    expect(opacity, "the page is half seen").toBeLessThan(1);
    // Now the module comes.
    release();
    await settled(page, await came);
    expect(await showing(page), "the page stays in the shell the reader sees").toBe("elegant");
    const after = await page.evaluate((from) => window.__seen.filter(({ t, shell }) => t >= from && shell !== "elegant"), fadeAt);
    expect(after, "frames in which another shell came").toEqual([]);
    await page.evaluate(() => window.__fade(2660, true));
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
  } finally {
    await context.close();
  }
});

test("the Desktop shell keeps every page the reader opened as a tab", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const tabs = page.getByRole("tablist", { name: "Open pages" }).getByRole("tab");
    await expect(tabs).toHaveCount(1);
    await expect(tabs.first()).toHaveAccessibleName(/Your First App/);
    await page.getByRole("link", { name: "Editor Setup", exact: true }).filter({ visible: true }).first().click();
    await page.waitForURL("**/start/editors/");
    await expect(tabs, "the page left is still a tab").toHaveCount(2);
    await expect(tabs.nth(0)).toHaveAccessibleName(/Your First App/);
    await expect(tabs.nth(1)).toHaveAccessibleName(/Editor Setup/);
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    const close = (name) => page.getByRole("button", { name: `Close ${name}`, exact: true }).filter({ visible: true });
    await expect(close("Editor Setup"), "each close names its page").toHaveCount(1);
    await press(close("Your First App"));
    await expect(tabs, "only the page the reader is on").toHaveCount(1);
    await expect(tabs.first()).toHaveAccessibleName(/Editor Setup/);
    expect(new URL(page.url()).pathname).toBe(at("/start/editors/"));
  } finally {
    await context.close();
  }
});

// Closing the page that is shown goes to the one that takes its place
// in the row, the next, or to the one before when it was the last.
for (const kept of ["workbench", "desktop"]) {
  test(`closing the page shown in ${kept === "desktop" ? "Desktop" : "Workbench"} goes to the one beside it`, async ({ browser }) => {
    const context = await reader(browser, { kept });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      const desktop = kept === "desktop";
      // Workbench's explorer names its pages by their files.
      const editors = () => page.getByRole("link", { name: desktop ? "Editor Setup" : "editors.md", exact: true }).filter({ visible: true }).first().click();
      const tabs = page.getByRole("tablist", { name: desktop ? "Open pages" : "Open files" }).getByRole("tab");
      const close = (name) => page.getByRole("button", { name: `Close ${name}`, exact: true }).filter({ visible: true });
      const [first, second] = desktop ? ["Your First App", "Editor Setup"] : ["first-app.md", "editors.md"];

      await editors();
      await page.waitForURL("**/start/editors/");
      await expect(close(first), "each close names its page").toHaveCount(1);
      await press(close(second));
      await page.waitForURL("**/start/first-app/");
      await expect(tabs).toHaveCount(1);
      await expect(close(first), "the last open has no close").toHaveCount(0);

      await editors();
      await page.waitForURL("**/start/editors/");
      await press(tabs.first());
      await page.waitForURL("**/start/first-app/");
      await press(close(first));
      await page.waitForURL("**/start/editors/");
      await expect(tabs).toHaveCount(1);
    } finally {
      await context.close();
    }
  });
}

test("the shell choices come on a later press when the first could not load them", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let first = true;
    await page.route("**/ShellChoices-*.js", (route) => {
      if (!first) return route.continue();
      first = false;
      return route.abort("connectionreset");
    });
    await open(page, "/");
    const failed = page.waitForEvent("requestfailed", (request) => /ShellChoices-/.test(request.url()));
    await press(switcher(page));
    await failed;
    await expect(page.getByRole("radio", { name: LABEL.desktop, exact: true })).toHaveCount(0);
    await press(switcher(page));
    await expect(page.getByRole("radio", { name: LABEL.desktop, exact: true }), "the choices, asked for again").toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

// The Observer's dock and the search's results are chunks of their own
// (bundle/observing.js, Site/later.js): one that could not be fetched is
// asked for again the next time it is wanted.
test("the Observer's dock comes on a later opening when the first could not load it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/ObserverDock-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    await open(page, "/start/first-app/");
    const picture = page.locator('img[alt="What this example draws"]').first();
    await press(picture);
    await expect(picture).toBeHidden({ timeout: 30_000 });
    const observer = page.getByRole("button", { name: /^Observer for / }).filter({ visible: true }).first();
    const failed = page.waitForEvent("requestfailed", (request) => /ObserverDock-/.test(request.url()));
    await press(observer);
    await failed;
    const docked = page.getByRole("group", { name: "Observer", exact: true });
    await expect(docked).toHaveCount(0);
    down = false;
    // Closed, then opened again, as a reader who saw nothing come would.
    await press(observer);
    await press(observer);
    await expect(docked, "the dock, asked for again").toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("the search's results come with a later query when the first could not load them", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/SearchResults-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    await open(page, "/start/first-app/");
    const field = page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true }).first();
    const failed = page.waitForEvent("requestfailed", (request) => /SearchResults-/.test(request.url()));
    await field.click();
    await page.keyboard.type("mcp");
    await failed;
    const results = page.getByRole("list", { name: "Search results" });
    await expect(results).toHaveCount(0);
    down = false;
    await page.keyboard.type(" servers");
    await expect(results.getByText("MCP Servers for Agents", { exact: true }), "the results, asked for again").toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

// A pro demo's page is one chunk for every pro demo (Site/later.js), so
// going from one pro demo to the next keeps the Loader's source: one that
// could not be fetched is asked for again with the next pro demo.
test("a pro demo's page comes with the next pro demo when the first could not load it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/ProDemoPage-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    await open(page, "/start/first-app/");
    const field = page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true }).first();
    const results = page.getByRole("list", { name: "Search results" });
    const go = async (query, route) => {
      await field.click();
      await page.keyboard.type(query);
      await expect(results.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
      await page.keyboard.press("Enter");
      await page.waitForURL(`**${route}`);
    };
    const failed = page.waitForEvent("requestfailed", (request) => /ProDemoPage-/.test(request.url()));
    await go("Svala", "/demos/cockpit/");
    await failed;
    await expect(page.getByRole("heading", { name: "Svala GT cockpit", exact: true })).toHaveCount(0);
    down = false;
    await go("Kestrel", "/demos/watch/");
    await expect(page.getByRole("heading", { name: "Kestrel, a smartwatch", exact: true }), "the page, asked for again").toBeVisible({ timeout: 30_000 });
    // And the page still follows the route once it was asked for again.
    await go("Built with", "/showcase/");
    await expect(page.getByRole("heading", { name: "Built with Ljós", exact: true }), "the next route's page").toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Kestrel, a smartwatch", exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// A page of its own (Site/later.js) whose chunk could not be fetched
// says so where the page would stand, and Try again asks for it on the
// same route: the reader need not go elsewhere and come back.
test("the demos page comes on Try again when its chunk could not be fetched", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/DemosPage-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    await open(page, "/start/first-app/");
    const failed = page.waitForEvent("requestfailed", (request) => /DemosPage-/.test(request.url()));
    await press(page.getByRole("link", { name: "Demos", exact: true }).filter({ visible: true }).first());
    await page.waitForURL("**/demos/");
    await failed;
    const heading = page.getByText("Lottie animations", { exact: true });
    await expect(page.getByText("This page could not be loaded.", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(heading).toHaveCount(0);
    down = false;
    const again = page.getByRole("button", { name: "Try again", exact: true });
    await press(again);
    await expect(heading, "the page, asked for again on its route").toBeVisible({ timeout: 30_000 });
    await expect(again).toHaveCount(0);
    expect(new URL(page.url()).pathname.endsWith("/demos/"), "still on the demos page").toBe(true);
  } finally {
    await context.close();
  }
});

// Where the elements drawing `ring` are: Try again, inside which page,
// or outside any.
const ringedWith = (page, ring) =>
  page.evaluate(
    (ring) =>
      [...document.querySelectorAll("*")]
        .filter((one) => one.style.boxShadow === ring && one.checkVisibility())
        .map((one) => (one.getAttribute("aria-label") === "Try again" ? "Try again" : (one.closest('[role="main"]')?.getAttribute("aria-label") ?? "outside the page"))),
    ring,
  );

// Try again pressed from the keyboard keeps the keyboard's place: on
// the button again when the page fails once more, on the page when it
// comes. The keyboard's place is read from the ring drawn round the
// button (its border, two pixels wide while it has the focus).
test("Try again from the keyboard keeps the focus on the button, then gives it to the page", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/DemosPage-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    await open(page, "/start/first-app/");
    await press(page.getByRole("link", { name: "Demos", exact: true }).filter({ visible: true }).first());
    await page.waitForURL("**/demos/");
    const again = page.getByRole("button", { name: "Try again", exact: true });
    await expect(again).toBeVisible({ timeout: 30_000 });
    const ringed = () => again.evaluate((button) => /^(?!transparent).* 2px inset/u.test(button.style.boxShadow));
    for (let n = 0; !(await ringed()); n++) {
      expect(n, "Tab comes to Try again").toBeLessThan(80);
      await page.keyboard.press("Tab");
    }
    const failed = page.waitForEvent("requestfailed", (request) => /DemosPage-/.test(request.url()));
    await page.keyboard.press("Enter");
    await failed;
    await expect(again, "the page fails once more").toBeVisible({ timeout: 30_000 });
    await expect.poll(ringed, { message: "and the keyboard is on Try again again" }).toBe(true);

    // The focus ring, and every element that draws it now.
    const ring = await again.evaluate((button) => button.style.boxShadow);
    const before = await ringedWith(page, ring);
    expect(before, "Try again draws the ring").toContain("Try again");

    down = false;
    await page.keyboard.press("Enter");
    await expect(page.getByText("Lottie animations", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(again).toHaveCount(0);
    // The button is gone from sight, but an item keeps the focus it had
    // while hidden: the page that came must have taken it from it.
    await expect
      .poll(() => page.locator('[aria-label="Try again"]').evaluateAll((all) => all.filter((one) => /^(?!transparent).* 2px inset/u.test(one.style.boxShadow)).length), {
        message: "the keyboard is on the page that came, not left on the button gone",
      })
      .toBe(0);
    // Nor on nothing, nor past the page: the ring Try again had is now
    // on a stop inside the demos that came, and wherever else it was
    // drawn before (the skip link) is as it was.
    await expect
      .poll(() => ringedWith(page, ring), { message: "the keyboard is on a stop of the page that came" })
      .toEqual(before.map((where) => (where === "Try again" ? "Live demos" : where)));
  } finally {
    await context.close();
  }
});

test("a reader with no script gets the Elegant shell, whatever is kept", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop", javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(at("/start/first-app/"));
    await expect(page.locator("html")).not.toHaveAttribute("data-ljos-shell");
    await expect(page.locator("#app")).toHaveCSS("opacity", "1");
    await expect(page.getByRole("link", { name: "Docs", exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Open pages" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// Workbench and Desktop on a phone: one pane, a tab bar along the
// bottom to change it, and the one menu control in the header.
for (const [shell, tabs, pane, region_] of [
  ["workbench", ["Explorer", "Preview", "Inspector", "Problems"], "Explorer", "Explorer"],
  ["desktop", ["Page", "Pages", "Open pages"], "Pages", "Pages"],
]) {
  test(`${shell} stands on a phone as one pane with a tab bar along the bottom`, async ({ browser }) => {
    const context = await reader(browser, { viewport: PHONE, kept: shell });
    try {
      const page = await context.newPage();
      const said = listen(page);
      await open(page, "/");
      expect(await showing(page)).toBe(shell);
      const header = region(page, "Ljós");
      const controls = header.getByRole("button").filter({ visible: true });
      await expect(controls).toHaveCount(1);
      await expect(controls.first()).toHaveAccessibleName("Menu");
      const bar = page.getByRole("tablist", { name: "Views", exact: true });
      await expect(bar.getByRole("tab")).toHaveText(tabs);
      const box = await bar.boundingBox();
      expect(box.y + box.height, "the tab bar sits on the bottom edge").toBeGreaterThanOrEqual(PHONE.height - 1);
      await expect(bar.getByRole("tab", { selected: true })).toHaveText(shell === "workbench" ? "Preview" : "Page");
      await expect(shownPage(page, "Home")).toBeVisible();
      await press(bar.getByRole("tab", { name: pane, exact: true }));
      await expect(bar.getByRole("tab", { name: pane, exact: true })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("complementary", { name: region_, exact: true }).filter({ visible: true })).toBeVisible();
      await expect(shownPage(page, "Home"), "the pane is shown in the page's place").toBeHidden();
      // Nothing is wider than the phone.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
      await press(controls.first());
      const menu = region(page, "Menu");
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("textbox", { name: "Search", exact: true })).toBeVisible();
      await expect(menu.getByRole("button", { name: SWITCHER })).toBeVisible();
      await press(menu.getByRole("button", { name: SWITCHER }));
      await expect(page.getByText("Workbench and Desktop need a wider window. This one shows Elegant.", { exact: true })).toHaveCount(0);
      expect(said).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// A phone's menu, made with the kept shell, was a quarter to two fifths
// of what the page made between being taken over and the shell being
// shown, on a desktop where it never shows (#264): it is made when it
// opens.
for (const shell of ["workbench", "desktop", "cyberpunk"]) {
  test(`${shell} makes its phone menu only when the menu opens`, async ({ browser }) => {
    // Hidden, the menu is not in the accessibility tree: it is found as written.
    const menu = (page) => page.locator('[role="region"][aria-label="Menu"]');
    const holds = (page) => menu(page).locator(`${TARGETS}, input`);
    for (const viewport of [DESKTOP, PHONE]) {
      const context = await reader(browser, { viewport, kept: shell });
      try {
        const page = await context.newPage();
        const said = listen(page);
        await open(page, "/");
        expect(await showing(page)).toBe(shell);
        const where = viewport === PHONE ? "on a phone" : "on a desktop";
        await expect(menu(page), `${where}, the menu is there`).toHaveCount(1);
        await expect(holds(page), `${where}, the closed menu holds none of what it lists`).toHaveCount(0);
        if (viewport === PHONE) {
          await press(region(page, "Ljós").getByRole("button", { name: "Menu", exact: true }));
          const open_ = region(page, "Menu");
          await expect(open_).toBeVisible();
          await expect(open_.getByRole("textbox", { name: "Search", exact: true })).toBeVisible();
          await expect(open_.getByRole("button", { name: SWITCHER })).toBeVisible();
          await expect(open_.getByRole("link", { name: "Editor Setup", exact: true })).toHaveCount(1);

          // Closed, it keeps what it holds while it fades out and lets it
          // go once it has faded (its Loader is active while the menu's
          // opacity is above 0). Each frame from before the press until a
          // few after the fade is written down: the menu's opacity as
          // drawn (its own times its ancestors') and how much it holds.
          await page.evaluate(
            ({ targets }) => {
              const el = document.querySelector('[role="region"][aria-label="Menu"]');
              const frames = (window.__menuClose = []);
              let after = 0;
              const step = () => {
                let o = 1;
                for (let n = el; n instanceof Element; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
                frames.push({ o: Math.round(o * 1000) / 1000, holds: el.querySelectorAll(`${targets}, input`).length });
                after = o === 0 ? after + 1 : 0;
                if (after < 5 && frames.length < 2000) requestAnimationFrame(step);
              };
              requestAnimationFrame(step);
            },
            { targets: TARGETS },
          );
          await press(region(page, "Ljós").getByRole("button", { name: "Close menu", exact: true }));
          await page.waitForFunction(() => {
            const frames = window.__menuClose;
            return frames.length >= 5 && frames.slice(-5).every(({ o }) => o === 0);
          });
          const frames = await page.evaluate(() => window.__menuClose);
          const fading = frames.filter(({ o }) => o > 0 && o < 1);
          expect(fading.length, `the close is drawn fading, not cut: ${JSON.stringify(frames)}`).toBeGreaterThan(0);
          expect(
            frames.filter(({ o, holds }) => o > 0 && holds === 0),
            `while it is drawn, fading out too, the menu holds what it lists: ${JSON.stringify(frames)}`,
          ).toEqual([]);
          await expect(holds(page), "faded out, the menu holds none of what it lists").toHaveCount(0);

          // Opened again, it makes what it holds again.
          await press(region(page, "Ljós").getByRole("button", { name: "Menu", exact: true }));
          const again = region(page, "Menu");
          await expect(again).toBeVisible();
          await expect(again.getByRole("textbox", { name: "Search", exact: true }), "opened again, search").toBeVisible();
          await expect(again.getByRole("button", { name: SWITCHER }), "opened again, the switcher").toBeVisible();
          await expect(again.getByRole("link", { name: "Editor Setup", exact: true }), "opened again, the docs").toHaveCount(1);
        }
        expect(said).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

// What a finger presses: the box that takes the press, not the row drawn round it.
// A field's is not its input, which is a line high and takes the presses on
// the item round it (TextInput.js): `missed` presses that instead.
const TARGETS = 'a[href], button, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"]';
const missed = async (fields, least) => {
  const out = [];
  for (const field of await fields.all()) {
    const { x, y, width, height } = await field.boundingBox();
    for (const off of [1 - least / 2, least / 2 - 1]) {
      await field.evaluate((node) => node.blur());
      await field.page().mouse.click(x + width / 2, y + height / 2 + off);
      if (!(await field.evaluate((node) => node === document.activeElement)))
        out.push(`${await field.getAttribute("aria-label")}: no press ${off} from its middle`);
    }
    await field.evaluate((node) => node.blur());
  }
  return out;
};
const short = (nodes, least) =>
  nodes
    .map((node) => ({ name: node.getAttribute("aria-label") || node.textContent.trim() || node.tagName, high: Math.round(node.getBoundingClientRect().height) }))
    .filter(({ high }) => high < least)
    .map(({ name, high }) => `${name}: ${high}`);

for (const shell of ["elegant", "cyberpunk"]) {
  test(`what a finger presses in ${shell}'s phone header and menu is 44 high`, async ({ browser }) => {
    const context = await reader(browser, { viewport: PHONE, kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      const small = async (within) => {
        const targets = within.locator(TARGETS).filter({ visible: true });
        expect(await targets.count(), "there is something to press").toBeGreaterThan(0);
        const fields = within.locator("input, textarea").filter({ visible: true });
        return [...(await targets.evaluateAll(short, 44)), ...(await missed(fields, 44))];
      };
      const header = region(page, "Ljós");
      const found = await small(header);
      await press(header.getByRole("button", { name: "Menu", exact: true }));
      const menu = region(page, "Menu");
      await expect(menu).toBeVisible();
      // It slides in: measured once it stands still.
      await expect(menu).toHaveCSS("opacity", "1");
      found.push(...(await small(menu)));
      await press(menu.getByRole("button", { name: SWITCHER }));
      const choices = page.getByRole("radio").or(page.getByRole("button", { name: "View this shell's source", exact: true })).filter({ visible: true });
      await expect(choices.first()).toBeVisible();
      found.push(...(await choices.evaluateAll(short, 44)));
      expect(found, "under 44 pixels high").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

for (const [shell, pane] of [
  ["workbench", "Explorer"],
  ["workbench", "Inspector"],
  ["workbench", "Problems"],
  ["desktop", "Pages"],
  ["desktop", "Open pages"],
]) {
  test(`what a finger presses in ${shell}'s ${pane} pane on a phone is 44 high`, async ({ browser }) => {
    const context = await reader(browser, { viewport: PHONE, kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      const views = page.getByRole("tablist", { name: "Views", exact: true });
      const to = (name) => press(views.getByRole("tab", { name, exact: true }));
      const aside = (name) => page.getByRole("complementary", { name, exact: true }).filter({ visible: true });
      const found = [];
      const measure = async (targets) => {
        await expect(targets.first(), "there is something to press").toBeVisible({ timeout: 30_000 });
        found.push(...(await targets.evaluateAll(short, 44)));
      };
      if (pane === "Open pages") {
        // A page alone has no close: a second is opened first.
        await to("Pages");
        await press(aside("Pages").getByRole("link", { name: "All demos", exact: true }));
        await expect(shownPage(page, "Live demos")).toBeVisible();
      }
      await to(pane);
      if (pane === "Explorer" || pane === "Pages") {
        await measure(aside(pane).locator(TARGETS).filter({ visible: true }));
      } else if (pane === "Inspector") {
        // Its Source shows the page's files, a tab each: those are what it holds to press.
        await measure(aside(pane).locator(`${TARGETS}, [role="tab"]`).filter({ visible: true }));
      } else if (pane === "Problems") {
        const tabs = page.getByRole("tablist", { name: "Panel", exact: true }).getByRole("tab");
        await measure(tabs);
        await press(tabs.filter({ hasText: "MCP log" }));
        await measure(page.getByRole("button", { name: "Clear log", exact: true }).filter({ visible: true }));
      } else {
        await measure(page.getByRole("tablist", { name: pane, exact: true }).getByRole("tab"));
        const closes = page.getByRole("button", { name: /^Close / }).filter({ visible: true });
        await measure(closes);
        for (const close of await closes.all()) {
          const { width } = await close.boundingBox();
          if (width < 44) found.push(`${await close.getAttribute("aria-label")}: ${Math.round(width)} wide`);
        }
      }
      expect(found, "under 44 pixels").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// Every shell stands on a phone, where Desktop's toolbar has no room.
for (const viewport of [DESKTOP, PHONE]) {
  for (const kept of SHELLS) {
    test(`the header is the Ljós landmark in ${kept}, at ${viewport.width}`, async ({ browser }) => {
      const context = await reader(browser, { kept, viewport });
      try {
        const page = await context.newPage();
        await open(page, "/");
        expect(await showing(page)).toBe(kept);
        const header = region(page, "Ljós");
        await expect(header).toHaveCount(1);
        await expect(header.getByRole("link", { name: "Ljós, home", exact: true }).filter({ visible: true })).toHaveCount(1);
        if (kept === "desktop" && viewport === DESKTOP) await expect(header.getByRole("toolbar", { name: "Toolbar", exact: true })).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }
}

for (const width of [1000, 1100, 1440]) {
  test(`the Desktop shell's buttons are centred in their bars, at ${width}`, async ({ browser }) => {
    const context = await reader(browser, { kept: "desktop", viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await open(page, "/start/cli/");
      expect(await showing(page)).toBe("desktop");
      const header = region(page, "Ljós");
      const top = await header.boundingBox();
      const toolbar = header.getByRole("toolbar", { name: "Toolbar", exact: true });
      const tools = await toolbar.boundingBox();
      const centre = (box) => box.y + box.height / 2;
      const bars = [
        // The menu bar is what the header has above its toolbar.
        // Its menus are a menu bar's items, as a desktop app's are.
        { within: header.getByRole("menubar", { name: "Menu bar", exact: true }), role: "menuitem", names: ["File", "View", "Go", "Help"], middle: (top.y + tools.y) / 2 },
        { within: toolbar, role: "button", names: ["Back", "Forward", "Home"], middle: centre(tools) },
      ];
      for (const { within, role, names, middle } of bars) {
        for (const name of names) {
          const box = await within.getByRole(role, { name, exact: true }).filter({ visible: true }).boundingBox();
          expect(Math.abs(centre(box) - middle), `${name}'s centre from its bar's`).toBeLessThanOrEqual(1);
        }
      }
    } finally {
      await context.close();
    }
  });
}

test("the Workbench offers only what it can show", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    expect(await showing(page)).toBe("workbench");
    const landmark = (name) => page.getByRole("complementary", { name, exact: true }).filter({ visible: true });
    // The site's pages are the Explorer's files, in one landmark, not a second list beside it.
    await expect(landmark("Explorer")).toHaveCount(1);
    await expect(landmark("Pages")).toHaveCount(0);
    await expect(landmark("Inspector").getByRole("region", { name: "Source of docs/site/start/first-app.md", exact: true }), "the Source of the page shown").toBeVisible();
    for (const name of ["Observer", "Agent"]) await expect(page.getByRole("tab", { name, exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// The language is a choice in every shell at a desktop's width, on the
// page as it opens or one press away (Workbench keeps it with the
// appearance settings): not only in a phone's menu.
for (const shell of SHELLS) {
  test(`${LABEL[shell]} offers the language on a desktop`, async ({ browser }) => {
    const context = await reader(browser, { kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/");
      if ((await showing(page)) !== shell) await pick(page, shell);
      if (shell === "workbench") await page.getByRole("button", { name: "Appearance settings" }).filter({ visible: true }).click();
      const button = page.getByRole("button", { name: /Language: English/ }).filter({ visible: true });
      await expect(button).toHaveCount(1);
      await button.click();
      await page.getByRole("radio", { name: "Deutsch", exact: true }).click();
      await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("de");
      await expect(page.getByRole("button", { name: /Sprache: Deutsch/ }).filter({ visible: true })).toHaveCount(1);
    } finally {
      await context.close();
    }
  });
}

// What `data-ljos-swap` was set to, each time (shells.js `swap`).
const swaps = () => {
  const seen = (window.__swaps = []);
  // Before there is a root: the document is watched, the root with it.
  new MutationObserver(() => {
    const kind = document.documentElement.dataset.ljosSwap;
    if (kind) seen.push(kind);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-ljos-swap"] });
};

test("a swap moves the next shell into place", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await page.addInitScript(swaps);
    await open(page, "/");
    await pick(page, "workbench");
    expect(await page.evaluate(() => window.__swaps)).toEqual(["rich"]);
  } finally {
    await context.close();
  }
});

test("with reduced motion a swap is a crossfade, never a cut", async ({ browser }) => {
  const context = await reader(browser, { reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.addInitScript(swaps);
    await open(page, "/");
    await pick(page, "desktop");
    expect(await page.evaluate(() => window.__swaps)).toEqual(["calm"]);
    // The crossfade is the head's: an animation of opacity alone.
    const css = await page.evaluate(() =>
      [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)).filter((text) => text.includes('data-ljos-swap="calm"')),
    );
    expect(css.join("\n")).toMatch(/ljos-fade-(in|out)/);
  } finally {
    await context.close();
  }
});

test("the shell's own source is shown, a broken edit falls back and says why, and Reset mends it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await pick(page, "workbench");
    await press(switcher(page));
    await press(page.getByRole("button", { name: "View this shell's source", exact: true }));
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Source of Shells/Workbench.ljos", { exact: true })).toBeVisible();
    const editor = dialog.getByRole("textbox", { name: "Edit this shell's source" });
    await expect(editor).toContainText("workbenchShell");
    await editor.click();
    // The field becomes an editor once a reader is in it (Site/CodeEditor.ljos).
    await expect(page.locator(`.cm-content[aria-label="Edit this shell's source"]`)).toBeFocused({ timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("\n}}");
    await press(dialog.getByRole("button", { name: "Apply", exact: true }));
    await expect.poll(() => showing(page), { message: "the Elegant shell stands in", timeout: 30_000 }).toBe("elegant");
    await expect(dialog.getByText(/Shells\/Workbench\.ljos:/)).toBeVisible();
    await expect(shownPage(page, "Your First App")).toBeVisible();
    await press(dialog.getByRole("button", { name: "Reset", exact: true }));
    await expect.poll(() => showing(page)).toBe("workbench");
  } finally {
    await context.close();
  }
});

// A reader's edit is compiled in the page with what the build gives
// beside it (shell-sources.json's scripts, bundle/shells.js `made`), so
// each shell as shipped, with a button added, must come up: a file a
// shell imports that is not given beside it fails the edit's compile,
// and the page falls back to Elegant.
for (const shell of SHELLS) {
  test(`a reader's edit of the ${LABEL[shell]} shell comes up, with every file it imports`, async ({ browser }) => {
    const shipped = readFileSync(new URL(`../bundle/Shells/${LABEL[shell]}.ljos`, import.meta.url), "utf8");
    const end = shipped.trimEnd().lastIndexOf("}");
    const added = `    Rectangle {
        width: 40
        height: 40
        Accessible.role: Accessible.Button
        Accessible.name: "Added by the reader"
    }
`;
    const edited = `${shipped.slice(0, end)}${added}${shipped.slice(end)}`;
    const context = await reader(browser, { kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      expect(await showing(page)).toBe(shell);
      await press(switcher(page));
      await press(page.getByRole("button", { name: "View this shell's source", exact: true }));
      const source = page.getByRole("dialog", { name: `Source of Shells/${LABEL[shell]}.ljos` });
      const editor = source.getByRole("textbox", { name: "Edit this shell's source" });
      await expect(editor).toContainText(`${shell}Shell`);
      await editor.click();
      await expect(page.locator(`.cm-content[aria-label="Edit this shell's source"]`)).toBeFocused({ timeout: 30_000 });
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText(edited);
      await press(source.getByRole("button", { name: "Apply", exact: true }));
      const broke = source.getByText(new RegExp(`Shells/${LABEL[shell]}\\.ljos:`));
      const button = page.getByRole("button", { name: "Added by the reader", exact: true });
      await expect(button.or(broke), "the edit comes up, or the source says what broke").toBeVisible({ timeout: 30_000 });
      expect(await broke.allTextContents(), "what broke").toEqual([]);
      await expect(button, "the reader's edit frames the page").toBeVisible();
      expect(await showing(page)).toBe(shell);
      await expect(shownPage(page, "Your First App")).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

// A reader's shell that moves the page's place and never resizes it:
// neither the window, the place's size, the shell nor the dock changes.
const MOVING_SHELL = `import QtQuick
import Ljos.Blocks

Rectangle {
    id: shell
    property var site: null
    property bool moved: false
    width: parent ? parent.width : 1440
    height: parent ? parent.height : 900

    Rectangle {
        x: 200
        width: 120
        height: 40
        Accessible.role: Accessible.Button
        Accessible.name: "Move the page"
        MouseArea {
            anchors.fill: parent
            onClicked: shell.moved = true
        }
    }
    Item {
        x: shell.moved ? 100 : 0
        y: shell.moved ? 160 : 60
        width: shell.width - 100
        height: shell.height - 200
        Slot { name: "site.page" }
    }
}
`;

test("the Observer follows a shell that moves the page without resizing it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    await pick(page, "workbench");
    await press(switcher(page));
    await press(page.getByRole("button", { name: "View this shell's source", exact: true }));
    const source = page.getByRole("dialog", { name: /^Source of Shells\// });
    const editor = source.getByRole("textbox", { name: "Edit this shell's source" });
    await expect(editor).toContainText("workbenchShell");
    await editor.click();
    await expect(page.locator(`.cm-content[aria-label="Edit this shell's source"]`)).toBeFocused({ timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(MOVING_SHELL);
    await press(source.getByRole("button", { name: "Apply", exact: true }));
    const move = page.getByRole("button", { name: "Move the page", exact: true });
    await expect(move, "the reader's shell frames the page").toBeVisible({ timeout: 30_000 });
    await press(source.getByRole("button", { name: "Close shell source", exact: true }));
    await expect(source).toBeHidden();

    const picture = page.locator('img[alt="What this example draws"]').first();
    await press(picture);
    await expect(picture).toBeHidden({ timeout: 30_000 });
    await press(page.getByRole("button", { name: /^Observer for / }).filter({ visible: true }).first());
    const docked = page.getByRole("group", { name: "Observer", exact: true });
    await expect(docked).toBeVisible();
    const placed = async () => {
      const panel = await docked.boundingBox();
      const shown = await shownPage(page, "Your First App").boundingBox();
      return { top: Math.round(panel.y), height: Math.round(panel.height), between: Math.round(panel.x - shown.x - shown.width) };
    };
    const height = DESKTOP.height - 200;
    await expect.poll(placed, { message: "docked beside the page" }).toEqual({ top: 60, height, between: 0 });

    await press(move);
    await expect.poll(placed, { message: "still beside the page where it moved" }).toEqual({ top: 160, height, between: 0 });
    expect(said, "what the page said").toEqual([]);
  } finally {
    await context.close();
  }
});

test("the header names the source with an icon", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/");
    const github = page.getByRole("link", { name: "Ljós on GitHub", exact: true }).filter({ visible: true }).first();
    await expect(github).toHaveAttribute("href", "https://github.com/hal-c2/ljos-ui");
    await expect(github).toHaveText("");
  } finally {
    await context.close();
  }
});

// The icon is a picture in the page as written, one for each scheme, so
// it stands in the header's text colour with no script too.
for (const colorScheme of ["light", "dark"]) {
  for (const javaScriptEnabled of [true, false]) {
    test(`the header's icon is a picture in the ${colorScheme} scheme's text colour, script ${javaScriptEnabled ? "on" : "off"}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: DESKTOP, colorScheme, javaScriptEnabled });
      try {
        const page = await context.newPage();
        await page.goto(at("/start/cli/"));
        if (javaScriptEnabled) await page.waitForSelector(HYDRATED, { timeout: 40_000 });
        const link = page.getByRole("link", { name: "Ljós on GitHub", exact: true }).filter({ visible: true }).first();
        const picture = link.locator("img").filter({ visible: true });
        await expect.poll(() => picture.count(), { message: "one picture is shown as the icon" }).toBe(1);
        await expect.poll(() => picture.evaluate((image) => image.complete && image.naturalWidth > 0), { message: "the picture is loaded" }).toBe(true);
        const { src, text } = await picture.evaluate((image) => ({ src: image.src, text: getComputedStyle(document.documentElement).getPropertyValue("--ljos-text").trim() }));
        expect(await (await page.request.get(src)).text()).toContain(`fill="${text}"`);
        const [box, drawn] = [await link.boundingBox(), await picture.boundingBox()];
        expect(drawn.width, "the icon's size").toBeCloseTo(20, 0);
        expect(drawn.x + drawn.width / 2 - box.x, "centred across its link").toBeCloseTo(box.width / 2, 0);
        expect(drawn.y + drawn.height / 2 - box.y, "centred down its link").toBeCloseTo(box.height / 2, 0);
      } finally {
        await context.close();
      }
    });
  }
}

test("the site's buttons are set in its own type", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    // The face of the node the words are in: a button's own node is named by them.
    const face = (button) =>
      button.evaluate((node) => {
        const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        while (texts.nextNode())
          if (texts.currentNode.textContent.trim()) return getComputedStyle(texts.currentNode.parentElement).fontFamily;
        return "no words";
      });
    await press(switcher(page));
    const view = page.getByRole("button", { name: "View this shell's source", exact: true });
    await expect.poll(() => face(view)).toMatch(/^"?Inter/);
    await press(view);
    const dialog = page.getByRole("dialog", { name: /^Source of Shells\// });
    for (const name of ["Apply", "Reset"])
      await expect.poll(() => face(dialog.getByRole("button", { name, exact: true })), { message: name }).toMatch(/^"?Inter/);
  } finally {
    await context.close();
  }
});

// The other shells' colours are not in the page's head but a stylesheet
// it names (the build's `looks`): a shell picked, or kept, still brings
// its own ground and text to the HTML around the app. The colours are
// tested, not how a kept shell arrives: a page taken over after the
// watchdog stays Elegant, and the kept shell is then picked (`open`).
for (const how of ["picked", "kept"]) {
  test(`a shell ${how} brings its own colours to the HTML around the app`, async ({ browser }) => {
    const context = await reader(browser, { kept: how === "kept" ? "workbench" : "" });
    try {
      const page = await context.newPage();
      const said = listen(page);
      await open(page, "/start/cli/");
      if (how === "picked") await pick(page, "workbench");
      expect(await showing(page)).toBe("workbench");
      const tone = (name) => page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(`--ljos-${name}`).trim().toLowerCase(), name);
      await expect.poll(() => tone("canvas"), { message: "the ground is Workbench's" }).toBe(looks.workbench.light.canvas.toLowerCase());
      expect(await tone("text")).toBe(looks.workbench.light.text.toLowerCase());
      expect(said).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// A kept shell's colours hold the page's first frame back until they
// come (the head asks for them with `blocking="render"`), and are the
// page's from then on, before the page says which shell it shows: no
// frame is drawn in the default shell's ground and then changes under
// the reader. Each frame's ground is read where it is drawn: in a
// requestAnimationFrame, which no render-blocked page runs. The frames
// are those drawn while the shell may still come: until it is shown, or
// until the head's watchdog gives up on it (a page taken over late, on a
// busy machine), when the page is Elegant's and takes Elegant's colours.
test("a kept shell's page is never drawn in Elegant's colours while its own come", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await page.route(/\/looks-[0-9a-f]{10}\.css$/, async (route) => {
      await new Promise((done) => setTimeout(done, 800));
      await route.continue();
    });
    await page.addInitScript(() => {
      window.__grounds = [];
      const look = () => {
        const said = document.documentElement.dataset;
        if ("ljosShellLate" in said) return;
        const ground = getComputedStyle(document.documentElement).getPropertyValue("--ljos-canvas").trim().toLowerCase();
        if (ground) window.__grounds.push(ground);
        if (!("ljosShellShown" in said)) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await open(page, "/start/cli/");
    const grounds = await page.evaluate(() => window.__grounds);
    expect(grounds.length, "frames were drawn").toBeGreaterThan(0);
    expect([...new Set(grounds)], "every frame's ground").toEqual([looks.workbench.light.canvas.toLowerCase()]);
  } finally {
    await context.close();
  }
});

// Colours that never come hold the page back no longer than the head's
// watchdog does (2500 ms): as it shows the page it drops their pending
// request, render block and all, and the page stays in Elegant's own
// colours, which a late sheet would otherwise turn into the kept
// shell's under the reader. A frame is seen by a requestAnimationFrame,
// which no render-blocked page runs.
test("colours that never come hold the page back no longer than the watchdog", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  let release = () => {};
  const held = new Promise((done) => (release = done));
  try {
    const page = await context.newPage();
    await page.route(/\/looks-[0-9a-f]{10}\.css$/, async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await page.addInitScript(() => requestAnimationFrame(() => (window.__drawnAt = performance.now())));
    await page.goto(at("/start/cli/"), { waitUntil: "commit" });
    const drawnAt = await page.waitForFunction(() => window.__drawnAt, null, { polling: 100, timeout: 20_000 }).then((at) => at.jsonValue()).catch(() => null);
    expect(drawnAt, "a frame was drawn while the colours were still on their way").not.toBeNull();
    expect(await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset), "the watchdog showed the page").toBe(true);
    expect(await page.locator("#ljos-looks").count(), "the pending colours are dropped").toBe(0);
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    await expect.poll(() => showing(page), { message: "the page stays in Elegant" }).toBe("elegant");
    release();
    await page.waitForTimeout(300);
    const ground = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ljos-canvas").trim().toLowerCase());
    expect(ground, "in Elegant's ground").toBe(looks.elegant.light.canvas.toLowerCase());
  } finally {
    release();
    await context.close();
  }
});

// A kept shell shown in time while its colours are still on their way:
// at the watchdog's deadline their hold on the page ends all the same,
// and they still come to the shell shown. In Chromium hydration itself
// waits behind the render block, so the page can't show the shell in
// time on its own; the test marks it shown, as a browser that runs the
// page under the block would.
test("colours still on their way once the kept shell is shown hold the page back no longer than the watchdog", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  let release = () => {};
  const held = new Promise((done) => (release = done));
  try {
    const page = await context.newPage();
    let asked = 0;
    await page.route(/\/looks-[0-9a-f]{10}\.css$/, async (route) => {
      asked++;
      await held;
      await route.continue().catch(() => {});
    });
    await page.addInitScript(() => {
      setTimeout(() => (document.documentElement.dataset.ljosShellShown = ""), 1000);
      requestAnimationFrame(() => (window.__drawnAt = performance.now()));
    });
    await page.goto(at("/start/cli/"), { waitUntil: "commit" });
    const drawnAt = await page.waitForFunction(() => window.__drawnAt, null, { polling: 100, timeout: 10_000 }).then((at) => at.jsonValue()).catch(() => null);
    expect(drawnAt, "a frame was drawn while the colours were still held").not.toBeNull();
    expect("ljosShellLate" in (await page.evaluate(() => ({ ...document.documentElement.dataset }))), "a shell shown in time is not late").toBe(false);
    release();
    const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ljos-canvas").trim().toLowerCase());
    await expect.poll(ground, { message: "the shown shell's colours came" }).toBe(looks.workbench.light.canvas.toLowerCase());
    expect(asked, "asked once").toBe(1);
  } finally {
    release();
    await context.close();
  }
});

// A stylesheet of colours that failed to come is not kept: it is asked
// for once more, whether the page (picked) or the head (kept) asked
// first, and the page takes the shell's colours from the second. A page
// taken over late is Elegant's, and the kept shell is picked (`open`):
// the head's failed request is still the one asked again.
for (const how of ["picked", "kept"]) {
  test(`colours that failed to come for a shell ${how} are asked for once more`, async ({ browser }) => {
    const context = await reader(browser, { kept: how === "kept" ? "workbench" : "" });
    try {
      const page = await context.newPage();
      let asked = 0;
      await page.route(/\/looks-[0-9a-f]{10}\.css$/, (route) => (++asked === 1 ? route.abort() : route.continue()));
      await open(page, "/start/cli/");
      if (how === "picked") await pick(page, "workbench");
      expect(await showing(page)).toBe("workbench");
      const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ljos-canvas").trim().toLowerCase());
      await expect.poll(ground, { message: "the ground is Workbench's" }).toBe(looks.workbench.light.canvas.toLowerCase());
      expect(asked, "asked once more").toBe(2);
    } finally {
      await context.close();
    }
  });
}

test("the header's icon takes the text colour of the shell picked", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/cli/");
    await pick(page, "workbench");
    const picture = page.getByRole("link", { name: "Ljós on GitHub", exact: true }).filter({ visible: true }).first().locator("img").filter({ visible: true });
    await expect(picture).toHaveAttribute("src", /github-mark-workbench/);
    const { src, text } = await picture.evaluate((image) => ({ src: image.src, text: getComputedStyle(document.documentElement).getPropertyValue("--ljos-text").trim() }));
    expect(await (await page.request.get(src)).text()).toContain(`fill="${text}"`);
  } finally {
    await context.close();
  }
});

test("each shell's source shows that shell's own source, and keeps the reader's edits to each", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await pick(page, "workbench");
    // Named by the file it shows; the shell choices are a dialog too.
    const dialog = page.getByRole("dialog", { name: /^Source of Shells\// });
    const editor = dialog.getByRole("textbox", { name: "Edit this shell's source" });
    const view = async () => {
      await press(switcher(page));
      await press(page.getByRole("button", { name: "View this shell's source", exact: true }));
      await expect(dialog).toBeVisible();
    };
    await view();
    await expect(editor).toContainText("workbenchShell");
    await editor.click();
    await expect(page.locator(`.cm-content[aria-label="Edit this shell's source"]`)).toBeFocused({ timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.type("// the reader's own\n");
    await expect(editor).toContainText("// the reader's own");
    await press(dialog.getByRole("button", { name: "Close shell source", exact: true }));
    await expect(dialog).toBeHidden();
    await pick(page, "desktop");
    await view();
    await expect(dialog).toHaveAccessibleName("Source of Shells/Desktop.ljos");
    await expect(editor, "the Desktop shell's own source").toContainText("desktopShell");
    await expect(editor).not.toContainText("// the reader's own");
    await press(dialog.getByRole("button", { name: "Close shell source", exact: true }));
    await expect(dialog).toBeHidden();
    await pick(page, "workbench");
    await view();
    await expect(dialog).toHaveAccessibleName("Source of Shells/Workbench.ljos");
    await expect(editor, "the Workbench edit, kept").toContainText("// the reader's own");
    await expect(editor).toContainText("workbenchShell");
  } finally {
    await context.close();
  }
});

// What each shell is, in the one line the switcher gives it.
test("the switcher lists every shell, each with a line that says what it is", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/");
    await press(switcher(page));
    const choices = page.getByRole("radio").filter({ visible: true });
    await expect(choices).toHaveCount(SHELLS.length);
    for (const [at, name] of SHELLS.entries()) {
      await expect(choices.nth(at)).toHaveAccessibleName(LABEL[name]);
      await expect(choices.nth(at), `${name}'s line`).toHaveAccessibleDescription(/^\S.{10,90}\.$/);
    }
  } finally {
    await context.close();
  }
});

test("a pick kept under the shell's old name is read as Elegant", async ({ browser }) => {
  const context = await reader(browser, { kept: "marketing" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/");
    expect(await showing(page)).toBe("elegant");
    await expect(switcher(page)).toHaveAccessibleName("Current shell: Elegant");
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The family the text of `node` is drawn in: that of the element that
// holds its first words.
function familyOf(node) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: (text) => (text.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  const text = walker.nextNode();
  return getComputedStyle(text ? text.parentElement : node).fontFamily;
}
const FACES = { display: "Inter", sans: "Inter", mono: "JetBrains Mono" };

test("Elegant sets its words in the site's own fonts", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    const fonts = [];
    page.on("response", (response) => {
      if (/\.woff2(\?|$)/.test(response.url())) fonts.push(new URL(response.url()).pathname);
    });
    await open(page, "/");
    await page.evaluate(() => document.fonts.ready);
    const main = shownPage(page, "Home");
    expect(await main.getByRole("heading", { level: 1 }).first().evaluate(familyOf)).toContain(FACES.display);
    // The words under the headline are the page's body text.
    const body = await main.evaluate((node) => {
      const heading = node.querySelector('h1');
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let past = false;
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.data.trim()) continue;
        if (heading.contains(text.parentElement)) past = true;
        else if (past) return getComputedStyle(text.parentElement).fontFamily;
      }
      return "";
    });
    expect(body).toContain(FACES.sans);
    const code = page.locator(".qq-markup code, .cm-content").filter({ visible: true }).first();
    expect(await code.evaluate((node) => getComputedStyle(node).fontFamily)).toContain(FACES.mono);
    for (const face of Object.values(FACES)) expect(await page.evaluate((face) => document.fonts.check(`16px "${face}"`), face), `${face} is in`).toBe(true);
    // Served by the site, from its own fonts/.
    expect(fonts.length).toBeGreaterThan(0);
    for (const path of fonts) expect(path.startsWith(`${base}fonts/`), path).toBe(true);
  } finally {
    await context.close();
  }
});

// The site ships the fonts its faces name and no others: a file in
// bundle/assets/fonts that no @font-face names is copied to every
// deploy for nothing, and its README row says it is used.
test("the site ships only the fonts its faces name", async ({ page }) => {
  const folder = join(dirname(fileURLToPath(import.meta.url)), "../bundle/assets/fonts");
  const shipped = readdirSync(folder).filter((file) => file.endsWith(".woff2")).sort();
  // The page's head, and the other shells' stylesheet it names.
  let head = await (await page.request.get(at("/"))).text();
  const sheet = /<meta name="ljos-looks" content="([^"]+)"/.exec(head)?.[1];
  if (sheet) head += await (await page.request.get(sheet)).text();
  const named = [...new Set([...head.matchAll(/@font-face\s*\{[^}]*url\("[^"]*fonts\/([^"]+\.woff2)"\)/g)].map((m) => m[1]))].sort();
  expect(named.length, "the head names faces").toBeGreaterThan(0);
  expect(shipped).toEqual(named);
  const listed = [...new Set([...readFileSync(join(folder, "README.md"), "utf8").matchAll(/`([^`]+\.woff2)`/g)].map((m) => m[1]))].sort();
  expect(listed, "the README lists what ships").toEqual(named);
});

for (const [viewport, least, most] of [
  [DESKTOP, 56, 72],
  [PHONE, 36, 40],
]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`Elegant's front page opens on a headline beside a live app at ${viewport.width} in ${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "no-preference" });
      try {
        const page = await context.newPage();
        const said = listen(page);
        await open(page, "/");
        const heading = shownPage(page, "Home").getByRole("heading", { level: 1 }).first();
        const size = await heading.evaluate((node) => {
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          const text = walker.nextNode();
          return parseFloat(getComputedStyle(text ? text.parentElement : node).fontSize);
        });
        expect(size).toBeGreaterThanOrEqual(least);
        expect(size).toBeLessThanOrEqual(most);
        // The replay beside the headline, or under it on a phone (from
        // which window it stands beside: the boundary test below).
        const [words, replay] = [await heading.boundingBox(), await page.getByText("Replay · no live agent", { exact: true }).filter({ visible: true }).first().boundingBox()];
        if (viewport.width >= 1279) expect(replay.x, "the replay beside the headline").toBeGreaterThanOrEqual(words.x + words.width);
        else expect(replay.y, "the replay under the headline").toBeGreaterThanOrEqual(words.y + words.height);
        const device = page.getByRole("tablist", { name: "Live app" }).filter({ visible: true });
        await expect(device).toBeVisible();
        await expect(device.getByRole("tab")).toHaveText(["Source", "Observer", "Agent"]);
        for (const name of ["Observer", "Agent", "Source"]) {
          const tab = device.getByRole("tab", { name, exact: true });
          await press(tab);
          await expect(tab).toHaveAttribute("aria-selected", "true");
          await expect(page.getByRole("tabpanel", { name, exact: true }).filter({ visible: true })).toBeVisible();
        }
        expect(said).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}

// The replay stands beside the headline only where the room left it
// beside the words is wide enough for its code beside its app; narrower,
// it goes under them, where it has the page's width. The bound is the
// replay's own, not the page's: at 1176 and 1278 the page is wide, but
// beside the words the replay would stack its code under its app, so it
// stands under them. 1279 is the narrowest window that leaves it room.
for (const [width, beside] of [
  [1176, false],
  [1200, false],
  [1278, false],
  [1279, true],
  [1440, true],
]) {
  test(`at ${width}, the front page's replay stands ${beside ? "beside" : "under"} its headline, its code beside its app`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      await open(page, "/");
      const box = async (locator) => {
        const shown = locator.filter({ visible: true }).first();
        await expect(shown).toBeVisible();
        return shown.boundingBox();
      };
      const words = await box(shownPage(page, "Home").getByRole("heading", { level: 1 }));
      const replay = await box(page.getByText("Replay · no live agent", { exact: true }));
      const app = await box(page.getByText("North district dispatch", { exact: true }));
      const views = await box(page.getByRole("tablist", { name: "Replay views" }));
      const where = `the replay's label at ${Math.round(replay.x)},${Math.round(replay.y)}, the headline at ${Math.round(words.x)},${Math.round(words.y)} ${Math.round(words.width)}×${Math.round(words.height)}`;
      if (beside) expect(replay.x, `beside the headline: ${where}`).toBeGreaterThanOrEqual(words.x + words.width);
      else expect(replay.y, `under the headline: ${where}`).toBeGreaterThanOrEqual(words.y + words.height);
      expect(views.x, `the replay's views beside its app, at ${Math.round(views.x)},${Math.round(views.y)}; the app's heading ends at ${Math.round(app.x + app.width)}`).toBeGreaterThanOrEqual(app.x + app.width);
    } finally {
      await context.close();
    }
  });
}

// The live app's tabs are one set: an arrow moves the choice and the
// focus with it, so each press goes one tab further. The keys go to the
// item with QML's focus, not the page's, so a press that went on from
// where the last arrow chose is what shows the focus moved: had it
// stayed on Source, the second ArrowRight would choose Observer again.
test("the arrow keys walk the live app's tabs one after another", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/");
    const device = page.getByRole("tablist", { name: "Live app" }).filter({ visible: true });
    const tab = (name) => device.getByRole("tab", { name, exact: true });
    await press(tab("Source"));
    for (const [key, name] of [["ArrowRight", "Observer"], ["ArrowRight", "Agent"], ["ArrowRight", "Agent"], ["ArrowLeft", "Observer"], ["ArrowLeft", "Source"]]) {
      await page.keyboard.press(key);
      await expect(tab(name), `${key} to ${name}`).toHaveAttribute("aria-selected", "true");
    }
  } finally {
    await context.close();
  }
});

// The live app's tabs leave a key held with Alt, Ctrl or Cmd to the
// browser: Alt+Right is its Forward, Ctrl+PageDown its next tab, and
// Ctrl+End or Cmd+Down a page's end (#360). The chosen tab stays; the
// arrow alone still walks on.
test("the live app's tabs leave a key held with Alt, Ctrl or Cmd to the browser", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/");
    const device = page.getByRole("tablist", { name: "Live app" }).filter({ visible: true });
    const tab = (name) => device.getByRole("tab", { name, exact: true });
    await press(tab("Source"));
    await leaves(page, ["Alt+ArrowRight", "Meta+ArrowRight", "Control+ArrowRight", "Control+PageDown", "Control+End", "Meta+ArrowDown"], "the live app's tabs");
    await expect(tab("Source"), "Source stays chosen").toHaveAttribute("aria-selected", "true");
    expect(await took(page, "ArrowRight"), "Right alone is the tabs'").toBe(true);
    await expect(tab("Observer")).toHaveAttribute("aria-selected", "true");
  } finally {
    await context.close();
  }
});

// Tab goes from the live app's chosen tab into that tab's panel: the
// panels follow the tabs in the order Tab takes. A console has no tabs:
// there Tab goes through the app first, then the regions beside it. The
// keys go to the item with QML's focus, not the page's, so a button shows
// its focus by its ring, and a task by what Space does to it.
test("Tab goes from the live app's chosen tab into its panel, and in a console from the app on to the regions beside it", async ({ browser }) => {
  const ringed = (button) =>
    button.evaluate((node) => {
      const own = node.getBoundingClientRect();
      return [...node.querySelectorAll("*")].some((part) => {
        const box = part.getBoundingClientRect();
        return box.width > own.width + 2 && box.height > own.height + 2 && getComputedStyle(part).visibility !== "hidden";
      });
    });
  for (const kept of ["elegant", "cyberpunk"]) {
    const context = await reader(browser, { kept });
    try {
      const page = await context.newPage();
      await open(page, "/");
      const main = shownPage(page, "Home");
      if (kept === "elegant") {
        const device = main.getByRole("tablist", { name: "Live app" }).filter({ visible: true });
        await press(device.getByRole("tab", { name: "Agent", exact: true }));
        await page.keyboard.press("Tab");
        const panel = main.getByRole("tabpanel", { name: "Agent", exact: true }).filter({ visible: true });
        await expect.poll(async () => (await Promise.all((await panel.getByRole("button").all()).map(ringed))).some(Boolean), "Tab from the chosen tab goes into its panel").toBe(true);
      } else {
        const stage = main.getByRole("region", { name: "Live stage", exact: true });
        const stream = main.getByRole("region", { name: "Agent MCP stream", exact: true });
        // The panels come after the app but stand at its sides: a press
        // on the app is still the app's.
        const first = stage.getByRole("checkbox").first();
        const was = await first.getAttribute("aria-checked");
        await press(first);
        await expect(first, "a press on the app reaches it").not.toHaveAttribute("aria-checked", was);
        // Back from the agent's first control ("Reset demo" is off until a
        // step is taken) is the app's last task. A press does not give a
        // button the focus, so Tab walks to it from where the press left
        // the keys.
        const next = stream.getByRole("button", { name: "Next step", exact: true });
        let steps = 0;
        while (!(await ringed(next))) {
          expect(++steps, "Tab reaches the agent's first control").toBeLessThan(40);
          await page.keyboard.press("Tab");
        }
        const last = stage.getByRole("checkbox").last();
        const before = await last.getAttribute("aria-checked");
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Space");
        await expect(last, "Shift+Tab from the agent's calls goes back into the app").not.toHaveAttribute("aria-checked", before);
      }
    } finally {
      await context.close();
    }
  }
});

// A capability section is a region named for its headline that holds a
// group named "Example": its words are on one side, the example on the
// other, and the sides swap from one section to the next.
const CAPABILITY = (node) => [...node.querySelectorAll('[role="region"]')].filter((section) => section.querySelector(':scope [role="group"][aria-label="Example"]'));
test("Elegant lays a wide page out on a wide grid", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    await open(page, "/");
    const main = shownPage(page, "Home");
    const box = await main.evaluate((node) => {
      const own = [...node.querySelectorAll("*")].map((one) => one.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      const left = Math.min(...own.map((r) => r.left));
      const right = Math.max(...own.map((r) => r.right));
      return { left, right, width: right - left };
    });
    expect(box.width).toBeGreaterThan(1040);
    expect(box.width).toBeLessThanOrEqual(1280);
    expect(Math.abs(box.left - (DESKTOP.width - box.right)), "centred").toBeLessThan(4);
    const sides = await main.evaluate(
      (node, capability) =>
        new Function(`return ${capability}`)()(node).map((section) => {
          const heading = section.querySelector('[role="heading"]').getBoundingClientRect();
          const example = section.querySelector('[role="group"][aria-label="Example"]').getBoundingClientRect();
          return heading.left < example.left ? "words left" : "words right";
        }),
      CAPABILITY.toString(),
    );
    expect(sides.length).toBeGreaterThanOrEqual(2);
    for (let at = 1; at < sides.length; at++) expect(sides[at], `section ${at + 1}`).not.toBe(sides[at - 1]);
  } finally {
    await context.close();
  }
});

// Where a section below the first screen stands and how opaque it is,
// frame by frame, from the moment it is scrolled into view.
async function watchRise(page) {
  const main = shownPage(page, "Home");
  return main.evaluate(async (root, capability) => {
    const node = new Function(`return ${capability}`)()(root).at(-1);
    const opacity = (at) => {
      let value = 1;
      for (let one = at; one; one = one.parentElement) value *= parseFloat(getComputedStyle(one).opacity);
      return value;
    };
    const frames = [];
    node.scrollIntoView({ block: "center" });
    const settle = node.getBoundingClientRect().top;
    const started = performance.now();
    while (performance.now() - started < 900) {
      await new Promise((done) => requestAnimationFrame(done));
      frames.push({ top: node.getBoundingClientRect().top, opacity: opacity(node) });
    }
    return { settle, frames };
  }, CAPABILITY.toString());
}

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`Elegant's sections ${reducedMotion === "reduce" ? "only fade in with reduced motion" : "rise in the first time they are seen"}`, async ({ browser }) => {
    const context = await reader(browser, { reducedMotion });
    try {
      const page = await context.newPage();
      await open(page, "/");
      const { frames } = await watchRise(page);
      const last = frames.at(-1);
      const moved = Math.max(...frames.map((frame) => frame.top - last.top));
      const faded = Math.min(...frames.map((frame) => frame.opacity));
      expect(last.opacity, "it ends opaque").toBeCloseTo(1, 2);
      expect(faded, "it fades in").toBeLessThan(0.9);
      if (reducedMotion === "reduce") expect(moved, "it does not move").toBeLessThan(0.5);
      else expect(moved, "it rises").toBeGreaterThan(3);
      // Seen once: scrolled away and back, it is simply there.
      await page.mouse.wheel(0, -4000);
      const again = await watchRise(page);
      expect(Math.min(...again.frames.map((frame) => frame.opacity)), "the second time").toBeCloseTo(1, 2);
    } finally {
      await context.close();
    }
  });
}

// Cyberpunk's telemetry: each reading is one named group, its label and
// value as one message (Shells/Cyberpunk.ljos `Reading`).
const reading = (page, name) => page.getByRole("group", { name }).filter({ visible: true }).first();
const RENDERERS = /^Renderer (WebGPU|WebGL2|Solid DOM)$/;

test("Cyberpunk's telemetry rail says the route, the time, what is alive, the frame rate and the renderer", async ({ browser }) => {
  const context = await reader(browser, { kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    expect(await showing(page)).toBe("cyberpunk");
    const rail = region(page, "Ljós");
    await expect(rail.getByRole("group", { name: "Route /start/first-app/", exact: true })).toBeVisible();
    await expect(rail.getByRole("group", { name: /^Clock \d\d:\d\d$/ })).toBeVisible();
    await expect(rail.getByRole("group", { name: /^Objects alive \d+$/ })).toBeVisible();
    // Measured while something moves (the shell's entry): a number, never one made up.
    await expect(rail.getByRole("group", { name: /^Frame rate \d+ fps$/ })).toBeVisible({ timeout: 10_000 });
    await expect(rail.getByRole("group", { name: RENDERERS })).toBeVisible();
    // The time the reader's own clock says.
    const clock = await rail.getByRole("group", { name: /^Clock / }).getAttribute("aria-label");
    const now = await page.evaluate(() => {
      const d = new Date();
      const two = (n) => String(n).padStart(2, "0");
      return [`${two(d.getHours())}:${two(d.getMinutes())}`, `${two(new Date(d.getTime() - 60_000).getHours())}:${two(new Date(d.getTime() - 60_000).getMinutes())}`];
    });
    expect(now, "the clock is the reader's own time").toContain(clock.replace("Clock ", ""));
    // Going elsewhere moves the route the rail says.
    await press(page.getByRole("link", { name: "Demos", exact: true }).filter({ visible: true }).first());
    await expect(rail.getByRole("group", { name: "Route /demos/", exact: true })).toBeVisible();
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

test("Cyberpunk's nav rail goes to each part of the site and marks where the reader is", async ({ browser }) => {
  const context = await reader(browser, { kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    await open(page, "/");
    const rail = region(page, "Sections");
    for (const name of ["Console", "Demos", "Showcase", "Docs", "Shells"]) await expect(rail.getByRole("link", { name, exact: true }), name).toBeVisible();
    await expect(rail.getByRole("button", { name: "Source", exact: true })).toBeVisible();
    // Numbered as a console's channels: 01, 02, …
    await expect(rail.getByText("01", { exact: true })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Console", exact: true })).toHaveAttribute("aria-current", "page");
    await press(rail.getByRole("link", { name: "Demos", exact: true }));
    await expect(shownPage(page, "Live demos")).toBeVisible();
    await expect(rail.getByRole("link", { name: "Demos", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("link", { name: "Console", exact: true })).not.toHaveAttribute("aria-current", "page");
    await press(rail.getByRole("link", { name: "Showcase", exact: true }));
    await expect(page.getByRole("heading", { name: "Built with Ljós", exact: true }).filter({ visible: true })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Showcase", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("link", { name: "Docs", exact: true })).not.toHaveAttribute("aria-current", "page");
    await press(rail.getByRole("button", { name: "Source", exact: true }));
    await expect(page.getByRole("dialog", { name: "Source of Shells/Cyberpunk.ljos" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Edit this shell's source" })).toContainText("cyberpunkShell");
  } finally {
    await context.close();
  }
});

test("Cyberpunk's front page is a mission console: the Observer tree, the live app and the agent's calls, all at once", async ({ browser }) => {
  const context = await reader(browser, { kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    await open(page, "/");
    const main = shownPage(page, "Home");
    // The live app is shown under "Built for agents": seen there, all of
    // the console is in view at once.
    const agentic = main.getByRole("region", { name: "Your agent can use the app, too.", exact: true });
    const tree = agentic.getByRole("region", { name: "Observer tree", exact: true });
    const stage = agentic.getByRole("region", { name: "Live stage", exact: true });
    const stream = agentic.getByRole("region", { name: "Agent MCP stream", exact: true });
    await stage.scrollIntoViewIfNeeded();
    for (const part of [tree, stage, stream]) await expect(part).toBeInViewport();
    // Each line of the tree reads as a node and its value, never one
    // run over the other: a long name ends in an ellipsis instead.
    const crossed = await tree.evaluate((region) => {
      const words = [...region.querySelectorAll("*")].filter((node) => node.childElementCount === 0 && node.textContent.trim()).map((node) => ({ text: node.textContent.trim(), box: node.getBoundingClientRect() }));
      const over = [];
      for (const a of words)
        for (const b of words)
          if (a !== b && a.box.left < b.box.left && a.box.right > b.box.left + 0.5 && a.box.top < b.box.bottom - 0.5 && b.box.top < a.box.bottom - 0.5) over.push(`${a.text} runs over ${b.text}`);
      return over;
    });
    expect(crossed, "no words in the tree run over others").toEqual([]);
    const [left, centre, right] = await Promise.all([tree, stage, stream].map((part) => part.boundingBox()));
    expect(left.x + left.width, "the tree is left of the app").toBeLessThanOrEqual(centre.x + 1);
    expect(centre.x + centre.width, "the calls are right of the app").toBeLessThanOrEqual(right.x + 1);
    // The tabs give way to the console: nothing to pick, all is shown.
    await expect(agentic.getByRole("tablist").filter({ visible: true })).toHaveCount(0);
    // Sentence case: the headline is written, and drawn, as it is said.
    const headline = main.getByRole("heading", { level: 1 }).first();
    const drawn = await headline.evaluate((node) => getComputedStyle(node.querySelector("*") ?? node).textTransform);
    expect(drawn).not.toBe("uppercase");
    const words = (await headline.textContent()).trim();
    expect(words).not.toBe(words.toUpperCase());
  } finally {
    await context.close();
  }
});

// "Built for agents" gives up its side-by-side only for a console, and
// the device is a console only where it has the width for one
// (DeviceFrame `consoleLayout`): a window that leaves the section
// narrower than that keeps the words beside the tabbed app; 1260 is
// where the hero's own wash once left its device short of one.
for (const width of [1000, 1100, 1200, 1260, 1440]) {
  test(`Cyberpunk's front page stands the live app beside the words, or as a console, at ${width}`, async ({ browser }) => {
    const context = await reader(browser, { kept: "cyberpunk", viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await open(page, "/");
      const agentic = shownPage(page, "Home").getByRole("region", { name: "Your agent can use the app, too.", exact: true });
      await agentic.scrollIntoViewIfNeeded();
      const headline = await agentic.getByRole("heading").first().boundingBox();
      const tabs = agentic.getByRole("tablist").filter({ visible: true });
      if ((await tabs.count()) === 0) {
        await expect(agentic.getByRole("region", { name: "Observer tree", exact: true }), "no tabs, so the app is a console").toBeVisible();
        return;
      }
      const device = await tabs.first().boundingBox();
      expect(device.x, "the tabbed app stands right of the words, not under them").toBeGreaterThanOrEqual(headline.x + headline.width - 1);
    } finally {
      await context.close();
    }
  });
}

test("Cyberpunk stands on a phone, with one menu control and its telemetry along the bottom", async ({ browser }) => {
  const context = await reader(browser, { viewport: PHONE, kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/");
    expect(await showing(page)).toBe("cyberpunk");
    const header = region(page, "Ljós");
    const controls = header.getByRole("button").filter({ visible: true });
    await expect(controls).toHaveCount(1);
    await expect(controls.first()).toHaveAccessibleName("Menu");
    const bar = region(page, "Telemetry");
    await expect(bar).toBeVisible();
    const box = await bar.boundingBox();
    expect(box.y + box.height, "the bar sits on the bottom edge").toBeGreaterThanOrEqual(PHONE.height - 1);
    await expect(bar.getByRole("group", { name: "Route /", exact: true })).toBeVisible();
    await expect(bar.getByRole("group", { name: /^Objects alive \d+$/ })).toBeVisible();
    await expect(bar.getByRole("group", { name: /^Frame rate \d+ fps$/ })).toBeVisible({ timeout: 10_000 });
    await expect(bar.getByRole("group", { name: /^Clock \d\d:\d\d$/ })).toBeVisible();
    // Nothing is wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
    await press(controls.first());
    await expect(region(page, "Menu")).toBeVisible();
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The glitch's bands jump right, past the page's edge; the page clips
// its width only while they do (assets/looks.css), so a phone never
// scrolls sideways and an overflow after it still shows.
test("a phone never scrolls sideways while Cyberpunk glitches in", async ({ browser }) => {
  const context = await reader(browser, { viewport: PHONE, kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__widest = 0;
      window.__glitched = false;
      const frame = () => {
        window.__widest = Math.max(window.__widest, document.documentElement.scrollWidth);
        const app = document.getElementById("app");
        if (app && app.getAnimations().some((animation) => animation.animationName === "ljos-glitch-in")) window.__glitched = true;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    // The glitch a kept Cyberpunk comes in with is what is tested, not
    // the head's deadline for it: the watchdog is held, so the page is
    // taken over when the machine gets to it (#258), and a page still
    // late fails.
    await page.addInitScript(watchdog);
    await open(page, "/", { arrival: true });
    expect(await page.evaluate(() => window.__glitched), "the page glitched in").toBe(true);
    await expect
      .poll(() => page.evaluate(() => document.getElementById("app").getAnimations().filter((animation) => animation.animationName === "ljos-glitch-in").map((animation) => animation.playState)), { message: "the glitch ends" })
      .toEqual(["finished"]);
    expect(await page.evaluate(() => window.__widest), "no frame of the glitch is wider than the phone").toBeLessThanOrEqual(PHONE.width);
    expect(await page.evaluate(() => [getComputedStyle(document.documentElement).overflowX, getComputedStyle(document.body).overflowX])).toEqual(["visible", "visible"]);
  } finally {
    await context.close();
  }
});

// Cyberpunk's scanlines are one still picture, tiled over the whole
// shell; its glitch is the swap's own transition into it (shells.js
// `swap`, assets/looks.css), so it is over when the swap is.
const scanlines = () =>
  [...document.querySelectorAll(".qq-image")]
    .map((node) => ({ node, style: getComputedStyle(node), box: node.getBoundingClientRect() }))
    .filter(({ style, box }) => style.backgroundRepeat === "repeat" && style.backgroundImage.includes("svg") && box.width >= innerWidth - 1 && box.height >= innerHeight - 1)
    .map(({ style }) => style.animationName);

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`Cyberpunk's scanlines hold still${reducedMotion === "reduce" ? ", and with reduced motion it never glitches" : ", and it glitches as it comes in"}`, async ({ browser }) => {
    const context = await reader(browser, { reducedMotion });
    try {
      const page = await context.newPage();
      await page.addInitScript(swaps);
      await open(page, "/");
      await pick(page, "cyberpunk");
      expect(await page.evaluate(() => window.__swaps)).toEqual([reducedMotion === "reduce" ? "calm" : "glitch"]);
      const glitch = await page.evaluate(() =>
        [...document.styleSheets].flatMap((sheet) =>
          [...sheet.cssRules].filter((rule) => rule.cssText.includes('data-ljos-swap="glitch"')).map((rule) => ({ from: sheet.href ?? "the head", text: rule.cssText })),
        ),
      );
      expect(glitch.map(({ text }) => text).join("\n"), "the glitch is Cyberpunk's own").toMatch(/ljos-glitch/);
      for (const { from } of glitch) expect(from, "it comes with Cyberpunk's colours, not in every page's head").toMatch(/\/looks-[0-9a-f]{10}\.css$/);
      await expect.poll(() => page.evaluate(scanlines), { message: "one still layer of scanlines over the shell" }).toEqual(["none"]);
    } finally {
      await context.close();
    }
  });
}

test("a reader who comes back to Cyberpunk sees it glitch in, unless they asked for reduced motion", async ({ browser }) => {
  const context = await reader(browser, { kept: "cyberpunk" });
  try {
    const page = await context.newPage();
    // How a kept Cyberpunk comes in is what is tested, not the head's
    // deadline for it: the watchdog is held, for the reload too, so the
    // page is taken over when the machine gets to it (#258), and a page
    // still late fails.
    await page.addInitScript(watchdog);
    await open(page, "/", { arrival: true });
    const entry = await page.evaluate(() => getComputedStyle(document.getElementById("app")).animationName);
    expect(entry).toContain("ljos-glitch");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await page.waitForSelector(HYDRATED, { timeout: 40_000 });
    expect(await page.evaluate(() => getComputedStyle(document.getElementById("app")).animationName)).not.toContain("ljos-glitch");
  } finally {
    await context.close();
  }
});

// A control of Workbench's or Desktop's whose tooltip says what it does:
// hovered, the one tooltip shown says `words`.
async function tipOf(page, control, words) {
  await control.hover();
  await expect(page.getByRole("tooltip").filter({ visible: true }), `the tooltip of ${await control.getAttribute("aria-label")}`).toHaveText(words);
}
const statusBar = (page) => page.getByRole("status", { name: "Status bar", exact: true }).filter({ visible: true });
// The running shell's source is the inspector's once Workbench.ljos is picked
// in the explorer; on a phone, that pane is chosen first.
async function editShell(page) {
  const views = page.getByRole("tablist", { name: "Views", exact: true });
  if (await views.isVisible()) await press(views.getByRole("tab", { name: "Explorer", exact: true }));
  await press(explorerOf(page).getByRole("button", { name: "Workbench.ljos", exact: true }));
}
const explorerOf = (page) => page.getByRole("complementary", { name: "Explorer", exact: true }).filter({ visible: true });
const inspectorOf = (page) => page.getByRole("complementary", { name: "Inspector", exact: true });
const fontSizeOf = (locator) => locator.evaluate((node) => getComputedStyle(node).fontSize);

test("Workbench lays the site out as an editor's workspace", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    const activity = page.getByRole("toolbar", { name: "Activity bar", exact: true });
    for (const [name, tip] of [
      ["Explorer", "Explorer"],
      ["Observer", "Observer"],
      ["Switch shell", "Shell switcher"],
      ["Appearance settings", "Appearance settings"],
    ]) {
      const control = activity.getByRole("button", { name, exact: true });
      await expect(control, `${name} is in the activity bar`).toBeVisible();
      await tipOf(page, control, tip);
    }
    const explorer = explorerOf(page);
    await expect(explorer.getByText("Workspace: ljos.dev", { exact: true })).toBeVisible();
    for (const folder of ["Shells/", "Site/", "Demos/", "Start/", "User interface/"])
      await expect(explorer.getByRole("button", { name: folder, exact: true }), `the folder ${folder}`).toBeVisible();
    await expect(explorer.getByRole("link", { name: "first-app.md", exact: true })).toHaveAttribute("aria-current", "page");

    const inspector = inspectorOf(page);
    await expect(inspector.getByRole("heading", { name: "Source", exact: true })).toBeVisible();
    await expect(inspector.getByRole("tab"), "a tab for each file of the page, none to stand empty").toHaveText(["first-app.md", "DocPage.ljos"]);

    const panel = page.getByRole("tablist", { name: "Panel", exact: true });
    await expect(panel.getByRole("tab")).toHaveText(["Problems", "MCP log", "Output"]);
    await expect(page.getByText("No compiler or lint diagnostics in the open file.", { exact: true })).toBeVisible();

    const status = statusBar(page);
    for (const words of ["Shell: Workbench", "Route: /start/first-app/", "Diagnostics: 0"])
      await expect(status.getByText(words, { exact: true })).toBeVisible();
    await expect(status.getByText(/^Objects: \d+$/)).toBeVisible();
    await expect(status.getByText(/^Renderer: (WebGPU|WebGL2|Solid DOM)$/)).toBeVisible();
    expect(await fontSizeOf(status.getByText("Shell: Workbench", { exact: true })), "the status bar's words").toBe("13px");
    expect(await fontSizeOf(page.getByRole("tablist", { name: "Open files" }).getByRole("tab").first().getByText("first-app.md")), "a tab's words").toBe("13px");

    const shown = shownPage(page, "Your First App");
    const before = (await shown.boundingBox()).width;
    await press(page.getByRole("button", { name: "Collapse inspector", exact: true }));
    await expect(inspector, "the inspector is gone").toBeHidden();
    await expect.poll(async () => (await shown.boundingBox()).width, { message: "the page takes its room" }).toBeGreaterThan(before);
    await press(page.getByRole("button", { name: "Expand inspector", exact: true }));
    await expect(inspector, "the inspector is back").toBeVisible();
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

test("editing Workbench's Source tab changes the running page in place", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  expect(shipped).toContain("t`Shell: Workbench`");
  const edited = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const picture = page.locator('img[alt="What this example draws"]').first();
    await press(picture);
    await expect(picture, "the example runs").toBeHidden({ timeout: 30_000 });
    const increment = page.getByRole("button", { name: "Increment", exact: true }).filter({ visible: true }).first();
    await press(increment);
    await press(increment);
    const count = page.getByText("Count: 2", { exact: true }).filter({ visible: true });
    await expect(count).toBeVisible();
    const place = await increment.boundingBox();

    const inspector = inspectorOf(page);
    await editShell(page);
    await inspector.getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const status = statusBar(page);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the edit runs, with no press").toBeVisible({ timeout: 30_000 });
    await expect(count, "the example keeps its state").toBeVisible();
    expect((await increment.boundingBox()).y, "the page is where it was").toBeCloseTo(place.y, 0);
    await expect(source, "the reader is still in the editor").toBeFocused();

    // The editor draws only the lines in sight (CodeMirror), and after
    // the edit the reader is at its end: what it has drawn is the end
    // alone, so filling it again would replace only that end. The braces
    // are typed there, as a reader would.
    const lines = edited.split("\n").length;
    await expect.poll(() => source.evaluate((node) => node.querySelectorAll(".cm-line").length), { message: "only the end is drawn" }).toBeLessThan(lines / 2);
    await source.press("ControlOrMeta+End");
    await page.keyboard.insertText("\n}}");
    const problems = page.getByRole("list", { name: "Problems", exact: true });
    await expect(problems.getByRole("listitem").first(), "what broke, with its line").toHaveText(/Shells\/Workbench\.ljos:\d+:\d+/, { timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 1", { exact: true })).toBeVisible();
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the last shell that compiled").toBeVisible();
    expect(await showing(page)).toBe("workbench");

    await press(inspector.getByRole("button", { name: "Reset", exact: true }));
    await expect(status.getByText("Shell: Workbench", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 0", { exact: true })).toBeVisible();
    await expect(count).toBeVisible();
  } finally {
    await context.close();
  }
});

// An edit can compile and still not come up: what threw while it was
// made is a problem like a compiler's, and the last edit that came up
// stays, not the shell every page falls back to.
test("an edit that compiles but fails as it is made leaves the last that ran", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const completed = "    Component.onCompleted: {\n        if (!L.given(site))\n";
  expect(shipped).toContain(completed);
  const edited = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const failing = edited.replace("t`Shell: Workbench, edited`", "t`Shell: Workbench, failing`").replace(completed, '    Component.onCompleted: {\n        throw new Error("made to fail");\n        if (!L.given(site))\n');
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const inspector = inspectorOf(page);
    await editShell(page);
    await inspector.getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const status = statusBar(page);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the first edit runs").toBeVisible({ timeout: 30_000 });

    // The editor draws only the lines in sight, so the whole of it is
    // chosen and typed over, as a reader would.
    await source.press("ControlOrMeta+a");
    await page.keyboard.insertText(failing);
    const problems = page.getByRole("list", { name: "Problems", exact: true });
    await expect(problems.getByRole("listitem").first(), "what threw").toContainText("made to fail", { timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 1", { exact: true })).toBeVisible();
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the last edit that came up").toBeVisible();
    expect(await showing(page)).toBe("workbench");

    // What failed is not kept as the last that ran: an edit that
    // comes up after it is shown, and Reset gives the shell as shipped.
    await source.press("ControlOrMeta+a");
    await page.keyboard.insertText(edited.replace("t`Shell: Workbench, edited`", "t`Shell: Workbench, mended`"));
    await expect(status.getByText("Shell: Workbench, mended", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 0", { exact: true })).toBeVisible();
    await press(inspector.getByRole("button", { name: "Reset", exact: true }));
    await expect(status.getByText("Shell: Workbench", { exact: true })).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

// A live edit lays the page out again as another shell does, so the
// place is held first (PageView `hold`): here the edit's explorer is
// wider, and Reset gives the page that width back, pressed before
// `keeping` has marked where the reader scrolled to.
test("the reader's place is kept when a live edit is put back", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const width = "width: !shown ? 0 : shell.wide ? 240 : shell.width";
  expect(shipped).toContain(width);
  const edited = shipped.replace(width, width.replace("240", "320")).replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const inspector = inspectorOf(page);
    await editShell(page);
    await inspector.getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const status = statusBar(page);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the edit runs").toBeVisible({ timeout: 30_000 });
    const heading = page.getByRole("heading", { name: /^Edit live with/ }).filter({ visible: true }).first();
    await heading.evaluate((element) => {
      let scroller = element.parentElement;
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
      scroller.scrollTop = 120;
    });
    await expect.poll(() => page.evaluate(() => history.state?.offset), { message: "the page keeps where they first stopped" }).toBe(120);
    const box = await inspector.getByRole("button", { name: "Reset", exact: true }).boundingBox();
    await heading.evaluate(async (element, [clientX, clientY]) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      element.scrollIntoView({ block: "start" });
      await frame();
      await frame();
      const pointer = { bubbles: true, cancelable: true, composed: true, clientX, clientY, pointerId: 1, pointerType: "mouse", isPrimary: true, detail: 1 };
      const under = () => document.elementFromPoint(clientX, clientY);
      under().dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      under().dispatchEvent(new PointerEvent("pointerup", { ...pointer, buttons: 0 }));
    }, [box.x + box.width / 2, box.y + box.height / 2]);
    await expect(status.getByText("Shell: Workbench", { exact: true }), "the shell as shipped").toBeVisible({ timeout: 30_000 });
    // The page is put back after each of its changes of height, until
    // `settling` ends 300 ms after the last.
    await page.waitForTimeout(600);
    await expect(heading, "the heading they scrolled to is still in view").toBeInViewport();
  } finally {
    await context.close();
  }
});

test("an edit still compiling doesn't take over the shell switched to", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const edited = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const context = await reader(browser, { kept: "workbench" });
  // The edit's answer is counted as it is given (bundle/sources.js).
  await context.addInitScript(() => {
    globalThis.__ljosTest = { liveAnswers: 0 };
  });
  let compile;
  let asked;
  const held = new Promise((done) => (compile = done));
  const compiling = new Promise((done) => (asked = done));
  await context.route(/ljos_web_compiler[^/]*\.wasm/, async (route) => {
    asked();
    await held;
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await editShell(page);
    await inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    await compiling;
    await pick(page, "desktop");
    // Every shell shown from here on: the edit's, drawn, says so in its
    // status bar.
    await page.evaluate(() => {
      window.__tookOver = false;
      const look = () => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (walk.currentNode.data === "Shell: Workbench, edited") window.__tookOver = true;
      };
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    compile();
    // The edit is answered, and what its answer sets off has had its
    // frames.
    await expect.poll(() => page.evaluate(() => globalThis.__ljosTest.liveAnswers), { message: "the edit is answered", timeout: 30_000 }).toBe(1);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const ran = page.getByText("Shell: Workbench, edited", { exact: true }).filter({ visible: true });
    expect(await page.evaluate(() => window.__tookOver), "the edit never took Desktop's place").toBe(false);
    expect(await showing(page)).toBe("desktop");
    await expect(ran, "Desktop stays").toHaveCount(0);
    await pick(page, "workbench");
    await expect(ran, "the edit waited").toBeVisible({ timeout: 30_000 });
  } finally {
    compile();
    await context.close();
  }
});

test("the editor holds the shell that asked for it", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  // Which shell's source the editor took is recorded (bundle/sources.js).
  await context.addInitScript(() => {
    globalThis.__ljosTest = {};
  });
  let arrive;
  let asked;
  const held = new Promise((done) => (arrive = done));
  const coming = new Promise((done) => (asked = done));
  await context.route(/\/LiveSource-[^/]+\.js$/, async (route) => {
    asked();
    await held;
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await coming;
    await pick(page, "desktop");
    arrive();
    // The editor has come, and taken its source, while Desktop is shown.
    await expect.poll(() => page.evaluate(() => globalThis.__ljosTest.liveHeld), { message: "the editor came while Desktop was shown, and took Workbench's source", timeout: 30_000 }).toBe("workbench");
    expect(await showing(page)).toBe("desktop");
    await pick(page, "workbench");
    await editShell(page);
    const editor = inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" });
    await expect(editor, "Workbench's source").toContainText("workbenchShell", { timeout: 30_000 });
  } finally {
    arrive();
    await context.close();
  }
});

// An edit that comes up and faults later is not kept as the last that
// ran: the one before it stands, and coming back to Workbench never
// brings back the edit that faulted.
test("an edit that faults after it came up is never the one fallen back to", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const completed = "    Component.onCompleted: {\n        if (!L.given(site))\n";
  expect(shipped).toContain(completed);
  const edited = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const later = '    Timer {\n        interval: 1000\n        running: true\n        onTriggered: {\n            throw new Error("faulted later");\n        }\n    }\n';
  const faulting = edited.replace("t`Shell: Workbench, edited`", "t`Shell: Workbench, faulting`").replace(completed, later + completed);
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await editShell(page);
    await inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const status = statusBar(page);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the first edit runs").toBeVisible({ timeout: 30_000 });
    // Whether the edit that faults ever came up, at any moment from here on.
    await page.evaluate(() => {
      window.__faultingUp = false;
      const look = () => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (walk.currentNode.data === "Shell: Workbench, faulting") window.__faultingUp = true;
      };
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await source.press("ControlOrMeta+a");
    await page.keyboard.insertText(faulting);
    const problems = page.getByRole("list", { name: "Problems", exact: true });
    await expect(problems.getByRole("listitem").first(), "what faulted").toContainText("faulted later", { timeout: 30_000 });
    expect(await page.evaluate(() => window.__faultingUp), "the edit came up before it faulted").toBe(true);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the edit that ran before it stands").toBeVisible({ timeout: 30_000 });

    await pick(page, "desktop");
    await pick(page, "workbench");
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "coming back shows the edit that ran well").toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Shell: Workbench, faulting", { exact: true }), "never the edit that faulted").toHaveCount(0);
  } finally {
    await context.close();
  }
});

// An answer to text the reader has since changed is not shown: here the
// broken text is answered while they are still typing what mends it, so
// what broke never shows, and what they typed runs once they pause.
test("an answer to text since changed is not shown over it", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const broken = `${shipped}\n}}`;
  const mended = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, mended`");
  const context = await reader(browser, { kept: "workbench" });
  // The page's timers are the test's to hold: they run as the wall
  // clock does until the reader types, and then only as the test moves
  // them (below).
  await context.clock.install();
  // What is asked of the compiler, and answered, is counted (bundle/shells.js).
  await context.addInitScript(() => {
    globalThis.__ljosTest = { liveAnswers: 0, liveAsks: 0 };
  });
  let compile;
  let asked;
  const held = new Promise((done) => (compile = done));
  const compiling = new Promise((done) => (asked = done));
  await context.route(/ljos_web_compiler[^/]*\.wasm/, async (route) => {
    asked();
    await held;
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await editShell(page);
    await inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, broken);
    await compiling;
    const asks = () => page.evaluate(() => globalThis.__ljosTest.liveAsks);
    await expect.poll(asks, { message: "the broken text is asked of the compiler", timeout: 30_000 }).toBe(1);
    await source.press("ControlOrMeta+a");
    // Typing on, a space at a time, so the pause that asks for the
    // mended text never comes before the broken text is answered. The
    // pause (450 ms, Site/LiveSource.ljos) is on the animations' clock,
    // which a frame moves on by however long the page was held: on a
    // busy runner a key that took the page long to take in, or a frame
    // drawn before the next key's timer ran, let the pause come between
    // two keys. So the page's time stands still from here, and moves on
    // only a key at a time, 100 ms of it after each key: the pause never
    // falls due, however slow the machine, while the compiler answers in
    // its own time.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    // Whether what broke is ever drawn, at any moment from here on, too.
    await page.evaluate(() => {
      window.__brokeShown = false;
      const look = () => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (walk.currentNode.data === "Diagnostics: 1") window.__brokeShown = true;
      };
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.keyboard.insertText(mended);
    compile();
    const answered = () => page.evaluate(() => globalThis.__ljosTest.liveAnswers);
    let typed = 0;
    await expect
      .poll(
        async () => {
          if ((await answered()) >= 1) return true;
          await page.keyboard.insertText(" ");
          typed++;
          await page.clock.runFor(100);
          return (await answered()) >= 1;
        },
        { message: "the broken text is answered while the reader types", timeout: 30_000 },
      )
      .toBe(true);
    // Had a pause asked for newer text first, that ask alone would set the
    // broken answer aside, and this would not test the typing doing so.
    expect(await asks(), `nothing newer was asked before the broken text was answered, ${typed} keys in`).toBe(1);
    // Time moves on again: two frames for the broken answer to have been
    // drawn had it been, then the pause that runs what they typed.
    await page.clock.resume();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const status = statusBar(page);
    expect(await page.evaluate(() => window.__brokeShown), "what broke in text since changed is never shown").toBe(false);
    await expect(status.getByText("Shell: Workbench, mended", { exact: true }), "what they typed runs").toBeVisible({ timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 0", { exact: true })).toBeVisible();
  } finally {
    compile();
    await context.close();
  }
});

// An edit that takes away the editor's place would leave nothing to
// type in or Reset with: it is a problem, and the last edit that ran
// stays, with its editor.
test("an edit without the editor's place leaves the last that ran", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const place = 'Slot { name: shell.filled ? "site.source.live" : "" }';
  expect(shipped).toContain(place);
  const edited = shipped.replace("t`Shell: Workbench`", "t`Shell: Workbench, edited`");
  const placeless = edited.replace("t`Shell: Workbench, edited`", "t`Shell: Workbench, placeless`").replace(place, "");
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const inspector = inspectorOf(page);
    await editShell(page);
    await inspector.getByRole("textbox", { name: "Edit the running shell's source" }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const status = statusBar(page);
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the first edit runs").toBeVisible({ timeout: 30_000 });

    await source.press("ControlOrMeta+a");
    await page.keyboard.insertText(placeless);
    const problems = page.getByRole("list", { name: "Problems", exact: true });
    await expect(problems.getByRole("listitem").first(), "why it did not stay").toContainText("site.source.live", { timeout: 30_000 });
    await expect(status.getByText("Shell: Workbench, edited", { exact: true }), "the last edit that ran").toBeVisible();
    await expect(source, "the editor, still in its place").toBeVisible();
    await press(inspector.getByRole("button", { name: "Reset", exact: true }));
    await expect(status.getByText("Shell: Workbench", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(status.getByText("Diagnostics: 0", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

// The shells' source comes in its own file: one that did not come says so
// in the editor's place, with a Retry, and Reset waits for it.
test("the editor says when the shell's source did not come, and tries again", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  // Asked as data, each time anew: a module script that failed may be
  // kept as failed by the browser, and a Retry would never come.
  const asked = [];
  await context.route(/\/shell-sources\.json$/, async (route) => {
    asked.push(route.request().resourceType());
    if (asked.length === 1) return route.abort();
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const inspector = inspectorOf(page);
    await editShell(page);
    await expect(inspector.getByRole("alert").filter({ hasText: /^The shell's source could not be loaded/ }), "why there is nothing to edit").toBeVisible({ timeout: 30_000 });
    await expect(inspector.getByRole("button", { name: "Reset", exact: true })).toBeDisabled();
    await press(inspector.getByRole("button", { name: "Retry", exact: true }));
    await expect(inspector.getByRole("textbox", { name: "Edit the running shell's source" })).toContainText("workbenchShell", { timeout: 30_000 });
    await expect(inspector.getByRole("alert")).toHaveCount(0);
    await expect(inspector.getByRole("button", { name: "Reset", exact: true })).toBeEnabled();
    expect(asked, "the sources fetched, once refused and once again").toEqual(["fetch", "fetch"]);
  } finally {
    await context.close();
  }
});

// An answer that came but holds no shells is no catalog: it is not kept,
// and the editor says so with a Retry, as for one that did not come.
test("the editor says when the shells' source came with no shells in it, and tries again", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  let asked = 0;
  await context.route(/\/shell-sources\.json$/, async (route) => {
    asked += 1;
    if (asked === 1) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    await route.continue();
  });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const inspector = inspectorOf(page);
    await editShell(page);
    await expect(inspector.getByRole("alert").filter({ hasText: /^The shell's source could not be loaded/ }), "why there is nothing to edit").toBeVisible({ timeout: 30_000 });
    await expect(inspector.getByRole("button", { name: "Reset", exact: true })).toBeDisabled();
    await press(inspector.getByRole("button", { name: "Retry", exact: true }));
    await expect(inspector.getByRole("textbox", { name: "Edit the running shell's source" })).toContainText("workbenchShell", { timeout: 30_000 });
    await expect(inspector.getByRole("alert")).toHaveCount(0);
    expect(asked, "the answer with no shells was not kept: Retry asked again").toBe(2);
  } finally {
    await context.close();
  }
});

// On a phone one pane is shown: the one the reader chose stays chosen as
// their edit makes the shell again, and an explorer row of the page
// already shown shows it.
test("Workbench on a phone keeps the pane chosen across an edit, and shows the page its row opens", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const tab = "{ label: t`Inspector`, icon: \"code\" }";
  expect(shipped).toContain(tab);
  const edited = shipped.replace(tab, "{ label: t`Inspector, edited`, icon: \"code\" }");
  const context = await reader(browser, { viewport: PHONE, kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const views = page.getByRole("tablist", { name: "Views", exact: true });
    await editShell(page);
    await expect(views.getByRole("tab", { name: "Inspector", exact: true }), "picking the file chose its pane").toHaveAttribute("aria-selected", "true");
    await page.getByRole("textbox", { name: "Edit the running shell's source" }).filter({ visible: true }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, edited);
    const renamed = views.getByRole("tab", { name: "Inspector, edited", exact: true });
    await expect(renamed, "the edit runs").toBeVisible({ timeout: 30_000 });
    await expect(renamed, "its pane is still the one chosen").toHaveAttribute("aria-selected", "true");
    await expect(source, "and the editor is in it").toBeVisible();

    await press(views.getByRole("tab", { name: "Explorer", exact: true }));
    await press(explorerOf(page).getByRole("link", { name: "first-app.md", exact: true }));
    await expect(views.getByRole("tab", { name: "Preview", exact: true }), "the page its row opens").toHaveAttribute("aria-selected", "true");
    await expect(shownPage(page, "Your First App")).toBeVisible();
  } finally {
    await context.close();
  }
});

// On a phone the Problems tab counts them, as the wide panel's tab does,
// and shows them, though the panel was left on another of its tabs.
test("Workbench's Problems tab on a phone says how many there are", async ({ browser }) => {
  const shipped = readFileSync(new URL("../bundle/Shells/Workbench.ljos", import.meta.url), "utf8");
  const context = await reader(browser, { viewport: PHONE, kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const views = page.getByRole("tablist", { name: "Views", exact: true });
    await expect(views.getByRole("tab", { name: "Problems", exact: true }), "none yet").toBeVisible();
    await press(views.getByRole("tab", { name: "Problems", exact: true }));
    await press(page.getByRole("tablist", { name: "Panel", exact: true }).getByRole("tab", { name: "MCP log", exact: true }));
    await editShell(page);
    await expect(views.getByRole("tab", { name: "Inspector", exact: true }), "picking the file chose its pane").toHaveAttribute("aria-selected", "true");
    await page.getByRole("textbox", { name: "Edit the running shell's source" }).filter({ visible: true }).click();
    const source = page.locator(`.cm-content[aria-label="Edit the running shell's source"]`);
    await expect(source).toBeFocused({ timeout: 30_000 });
    await replaceEditor(page, source, `${shipped}\n}}`);
    await expect(views.getByRole("tab", { name: "Problems 1", exact: true }), "the broken edit is counted").toBeVisible({ timeout: 30_000 });
    await press(views.getByRole("tab", { name: "Problems 1", exact: true }));
    await expect(page.getByRole("list", { name: "Problems", exact: true }).getByRole("listitem").filter({ visible: true }), "the problems, not the MCP log the panel was left on").toHaveCount(1);
    await press(views.getByRole("tab", { name: "Inspector", exact: true }));
    await press(inspectorOf(page).getByRole("button", { name: "Reset", exact: true }));
    await expect(views.getByRole("tab", { name: "Problems", exact: true }), "none once it is put back").toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

// On a phone the sidebar is a pane of its own: a row for the page already
// shown shows it, though its route does not change.
test("Desktop on a phone shows the page whose row is pressed, though it is already open", async ({ browser }) => {
  const context = await reader(browser, { viewport: PHONE, kept: "desktop" });
  try {
    const page = await context.newPage();
    await open(page, "/start/");
    const views = page.getByRole("tablist", { name: "Views", exact: true });
    await press(views.getByRole("tab", { name: "Pages", exact: true }));
    const pages = page.getByRole("complementary", { name: "Pages", exact: true }).filter({ visible: true });
    await expect(pages).toBeVisible();
    await press(pages.getByRole("link", { name: "Start in a minute", exact: true }));
    await expect(views.getByRole("tab", { name: "Page", exact: true }), "the page its row opens").toHaveAttribute("aria-selected", "true");
    await expect(pages, "the pane gives way to it").toBeHidden();
    await expect(page.getByRole("main").filter({ visible: true })).toHaveCount(1);
  } finally {
    await context.close();
  }
});

// The MCP log is the front page's recorded agent, as it is stepped: each
// call it sent and what the app answered, until cleared.
test("Workbench's MCP log lists the calls the front page's agent sends", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/");
    const panel = page.getByRole("tablist", { name: "Panel", exact: true });
    await press(panel.getByRole("tab", { name: "MCP log", exact: true }));
    const hint = page.getByText("Recorded MCP calls appear here as you step the agent replay.", { exact: true });
    await expect(hint).toBeVisible();
    const clear = page.getByRole("button", { name: "Clear log", exact: true });
    await expect(clear, "nothing to clear").toBeDisabled();

    const main = shownPage(page, "Home");
    const device = main.getByRole("tablist", { name: "Live app" }).filter({ visible: true });
    await press(device.getByRole("tab", { name: "Agent", exact: true }));
    const next = main.getByRole("button", { name: "Next step", exact: true }).filter({ visible: true });
    await press(next);
    await press(next);
    const log = page.getByRole("list", { name: "MCP log", exact: true });
    await expect(log.getByRole("listitem")).toHaveCount(2);
    await expect(log.getByRole("listitem").nth(0)).toContainText("app_find(");
    await expect(log.getByRole("listitem").nth(0)).toContainText("→ 1 match");
    await expect(log.getByRole("listitem").nth(1)).toContainText("app_click(");
    await expect(hint).toBeHidden();

    await press(clear);
    await expect(log).toHaveCount(0);
    await expect(hint).toBeVisible();
  } finally {
    await context.close();
  }
});

// A string that names a QML file beside the one it is written in is
// that component to the compiler, and imports it: a name meant as words
// was an empty row, and Workbench brought the other shells with it.
test("Workbench names the site's files without fetching them", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const scripts = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
    });
    await open(page, "/start/first-app/");
    const explorer = explorerOf(page);
    for (const name of ["Elegant.ljos", "Cyberpunk.ljos", "Workbench.ljos", "Desktop.ljos"])
      await expect.soft(explorer.getByRole("button", { name, exact: true }), name).toBeVisible();
    for (const name of ["Landing.ljos", "DemosPage.ljos", "ShowcasePage.ljos"])
      await expect.soft(explorer.getByRole("link", { name, exact: true }), name).toBeVisible();
    const code = (shell) => scripts.filter((path) => new RegExp(`/${shell}-[^/]+\\.js$`).test(path));
    expect(code("Workbench"), "Workbench's own code, so the pattern finds a shell's").not.toEqual([]);
    expect.soft(code("Cyberpunk"), "Cyberpunk's code").toEqual([]);
    expect.soft(code("Desktop"), "Desktop's code").toEqual([]);
  } finally {
    await context.close();
  }
});

test("Workbench's explorer opens each kind of file, and the pages opened stay open across a swap", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    const explorer = explorerOf(page);
    await press(explorer.getByRole("link", { name: "Landing.ljos", exact: true }));
    await expect(shownPage(page, "Home"), "the front page").toBeVisible();
    const files = page.getByRole("tablist", { name: "Open files", exact: true }).getByRole("tab");
    await expect(files).toHaveText(["first-app.md", "Landing.ljos"]);
    await expect(files.nth(1)).toHaveAttribute("aria-selected", "true");

    await press(explorer.getByRole("button", { name: "Desktop.ljos", exact: true }));
    await expect(inspectorOf(page).getByRole("region", { name: "Source of Shells/Desktop.ljos", exact: true }), "Desktop's source, in the inspector").toBeVisible();
    await expect(page.getByRole("dialog"), "no dialog over the page").toHaveCount(0);

    await press(page.getByRole("button", { name: "Collapse inspector", exact: true }));
    await expect(inspectorOf(page)).toBeHidden();
    await press(explorer.getByRole("button", { name: "Workbench.ljos", exact: true }));
    await expect(inspectorOf(page), "the inspector, opened on its Source").toBeVisible();
    await expect(inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" })).toContainText("workbenchShell");

    const demos = explorer.getByRole("button", { name: "Demos/", exact: true });
    await expect(demos).toHaveAttribute("aria-pressed", "true");
    await expect(explorer.getByRole("link", { name: "CockpitDemo.ljos", exact: true })).toBeVisible();
    await press(demos);
    await expect(demos, "the folder says it is shut").toHaveAttribute("aria-pressed", "false");
    await expect(explorer.getByRole("link", { name: "CockpitDemo.ljos", exact: true })).toBeHidden();

    await pick(page, "desktop");
    const documents = page.getByRole("tablist", { name: "Open pages", exact: true }).getByRole("tab");
    await expect(documents).toHaveCount(2);
    await expect(documents.nth(0)).toHaveAccessibleName(/Your First App/);
    await expect(documents.nth(1)).toHaveAccessibleName(/Home/);
    await expect(documents.nth(1)).toHaveAttribute("aria-selected", "true");
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The inspector's Source is of the file picked in the explorer: the page
// shown until another is picked, as its files are in the bundle (and a
// docs page's Markdown as ljos-ui's docs/site has it), each its own tab;
// the running shell's source, to edit, only once Workbench.ljos is picked.
const BUNDLE = join(dirname(fileURLToPath(import.meta.url)), "../bundle");
const sourcePane = (page, file) => inspectorOf(page).getByRole("region", { name: `Source of ${file}`, exact: true });
const codeOf = (page, file) => sourcePane(page, file).getByRole("group", { name: `Code of ${file}`, exact: true });
const liveEditor = (page) => inspectorOf(page).getByRole("textbox", { name: "Edit the running shell's source" });
// Its first lines, as the code's text has them: a line ends in a break,
// which is no character of the text.
const firstLines = (file, count) => readFileSync(join(BUNDLE, file), "utf8").split("\n").slice(0, count).join("");

test("Workbench's Source shows the file picked in its explorer, and the switcher the shell's own", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    const explorer = explorerOf(page);

    const doc = "docs/site/start/first-app.md";
    await expect(codeOf(page, doc), "the docs page's own Markdown").toContainText("title: Your First App");
    await expect(codeOf(page, doc)).toContainText("# Your First App");
    await expect(liveEditor(page), "not the shell's source").toBeHidden();

    await press(explorer.getByRole("link", { name: "ChartsPage.ljos", exact: true }));
    const files = inspectorOf(page).getByRole("tablist", { name: "Files of this page", exact: true }).getByRole("tab");
    await expect(files).toHaveText(["ChartsPage.ljos", "place.ts", "charts.ts", "charts-live.js"]);
    await expect(files.nth(0)).toHaveAttribute("aria-selected", "true");
    const charts = codeOf(page, "Site/ChartsPage.ljos");
    await expect(charts, "the page's source as the bundle has it").toContainText(firstLines("Site/ChartsPage.ljos", 9));
    await expect(charts.locator("[class*=tok-]").first(), "highlighted").toBeVisible();
    await press(files.nth(2));
    await expect(files.nth(2)).toHaveAttribute("aria-selected", "true");
    await expect(codeOf(page, "Site/logic/charts.ts")).toContainText(firstLines("Site/logic/charts.ts", 3));

    // A page reached another way than the explorer is the one shown.
    await page.evaluate(() => document.querySelector('a[href$="/demos/"]')?.click());
    await expect(shownPage(page, "Live demos")).toBeVisible();
    await expect(codeOf(page, "Site/DemosPage.ljos")).toContainText(firstLines("Site/DemosPage.ljos", 3));

    await press(explorer.getByRole("button", { name: "Desktop.ljos", exact: true }));
    await expect(codeOf(page, "Shells/Desktop.ljos")).toContainText('objectName: "desktopShell"');
    await expect(page.getByRole("dialog"), "shown in the Source, not a dialog").toHaveCount(0);

    await press(explorer.getByRole("button", { name: "Workbench.ljos", exact: true }));
    await expect(liveEditor(page), "the running shell's source, to edit").toContainText("workbenchShell");
    await press(explorer.getByRole("link", { name: "Landing.ljos", exact: true }));
    await expect(codeOf(page, "Site/Landing.ljos")).toContainText(firstLines("Site/Landing.ljos", 3));
    await expect(liveEditor(page)).toBeHidden();

    await press(switcher(page));
    await press(page.getByRole("button", { name: "View this shell's source", exact: true }));
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Source of Shells/Workbench.ljos", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Edit this shell's source" })).toContainText("workbenchShell");
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

test("Workbench's Source follows the keyboard, and has its own pane on a phone", async ({ browser }) => {
  const wide = await reader(browser, { kept: "workbench" });
  try {
    const page = await wide.newPage();
    await open(page, "/start/first-app/");
    // A page of more than one file, so the Source has a tab for each.
    const row = explorerOf(page).getByRole("link", { name: "ChartsPage.ljos", exact: true });
    await row.focus();
    await page.keyboard.press("Enter");
    const code = codeOf(page, "Site/ChartsPage.ljos");
    await expect(code).toContainText(firstLines("Site/ChartsPage.ljos", 3));
    const tabs = inspectorOf(page).getByRole("tablist", { name: "Files of this page", exact: true }).getByRole("tab");
    await press(tabs.first());
    await expect(tabs.first(), "a tab pressed has the keys").toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1), "the arrows go along the tabs").toBeFocused();
    await page.keyboard.press("ArrowLeft");
    // One stop on Tab: from any tab, Tab goes on to the code.
    await page.keyboard.press("Tab");
    // Named as a reader's screen reader would say it, so a miss says where the keys went.
    const focused = () => page.evaluate(() => [document.activeElement?.getAttribute("role"), document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent.slice(0, 60)].join(" "));
    await expect.poll(focused, { message: "Tab goes on from the file tabs to the code" }).toBe("group Code of Site/ChartsPage.ljos");
    // How far up the code's first word has gone.
    const scrolled = async () => -(await code.locator("[class*=tok-]").first().boundingBox()).y;
    const before = await scrolled();
    await page.keyboard.press("PageDown");
    await expect.poll(scrolled, { message: "the keys scroll the code" }).toBeGreaterThan(before);
  } finally {
    await wide.close();
  }

  const phone = await reader(browser, { kept: "workbench", viewport: PHONE });
  try {
    const page = await phone.newPage();
    await open(page, "/start/first-app/");
    const views = page.getByRole("tablist", { name: "Views", exact: true });
    await press(views.getByRole("tab", { name: "Inspector", exact: true }));
    const pane = sourcePane(page, "docs/site/start/first-app.md");
    await expect(pane).toBeVisible();
    const box = await pane.boundingBox();
    expect(box.width, "the Source takes the phone's width").toBeGreaterThan(PHONE.width - 40);
    await press(views.getByRole("tab", { name: "Explorer", exact: true }));
    await press(explorerOf(page).getByRole("button", { name: "Elegant.ljos", exact: true }));
    await expect(views.getByRole("tab", { name: "Inspector", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(codeOf(page, "Shells/Elegant.ljos")).toContainText('objectName: "elegantShell"');
  } finally {
    await phone.close();
  }
});

// Alt+Left and Alt+Right are Back and Forward (Cmd on a Mac): a
// browser's, and on the desktop the site's own (Native.ljos); Ctrl+PageDown
// and Ctrl+PageUp go between a browser's tabs. The Source's file tabs and
// code take a key only with none of Alt, Ctrl or Cmd held. Right is
// pressed, not Left, so a browser that does go forward has nowhere to go.
test("Workbench's Source leaves the browser's shortcuts to it", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    // A page of more than one file, so the Source has a tab for each.
    const row = explorerOf(page).getByRole("link", { name: "ChartsPage.ljos", exact: true });
    await row.focus();
    await page.keyboard.press("Enter");
    const code = codeOf(page, "Site/ChartsPage.ljos");
    await expect(code).toContainText(firstLines("Site/ChartsPage.ljos", 3), { timeout: 30_000 });
    // Whether the page took the key from the browser, read once it is through.
    await page.evaluate(() => window.addEventListener("keydown", (key) => setTimeout(() => { window.tookKey = key.defaultPrevented; })));
    const took = async (keys) => {
      await page.evaluate(() => { window.tookKey = undefined; });
      await page.keyboard.press(keys);
      await page.waitForFunction(() => window.tookKey !== undefined);
      return page.evaluate(() => window.tookKey);
    };
    const tabs = inspectorOf(page).getByRole("tablist", { name: "Files of this page", exact: true }).getByRole("tab");
    await press(tabs.first());
    await expect(tabs.first()).toBeFocused();
    expect(await took("Alt+ArrowRight"), "Alt+Right on a file tab is the browser's").toBe(false);
    await expect(tabs.first(), "and the keys stay on that tab").toBeFocused();
    expect(await took("ArrowRight"), "Right alone goes along the tabs").toBe(true);
    await expect(tabs.nth(1)).toBeFocused();
    // The arrows bring the keys to a tab without choosing it.
    await expect(tabs.nth(1)).not.toHaveAttribute("aria-selected", "true");
    expect(await took("Control+Enter"), "Ctrl+Enter on a file tab is the browser's").toBe(false);
    await expect(tabs.nth(1), "and does not choose it").not.toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Tab");
    await expect(code).toBeFocused();
    // How far left the code's first word has gone.
    const across = async () => -(await code.locator("[class*=tok-]").first().boundingBox()).x;
    const before = await across();
    expect(await took("Alt+ArrowRight"), "Alt+Right on the code is the browser's").toBe(false);
    expect(await took("Meta+ArrowRight"), "and so is Cmd+Right").toBe(false);
    expect(await across(), "the code is not scrolled by them").toBe(before);
    // How far down the code's first word has gone.
    const down = async () => -(await code.locator("[class*=tok-]").first().boundingBox()).y;
    const above = await down();
    expect(await took("Control+PageDown"), "Ctrl+PageDown on the code is the browser's").toBe(false);
    expect(await down(), "the code is not scrolled by it").toBe(above);
    await expect(code).toBeFocused();
    expect(await took("ArrowRight"), "Right alone scrolls the code").toBe(true);
    await expect.poll(across, { message: "across" }).toBeGreaterThan(before);
    expect(await took("PageDown"), "Page Down alone scrolls the code").toBe(true);
    await expect.poll(down, { message: "down" }).toBeGreaterThan(above);
  } finally {
    await context.close();
  }
});

// A file is shown from its top. A view keeps where it was scrolled to past
// the end of what it holds (Flickable, as Qt's), so a shorter file chosen
// after a longer one was scrolled down would stand past its own end, the
// pane empty.
test("Workbench's Source shows each file from its top", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    await press(explorerOf(page).getByRole("link", { name: "ChartsPage.ljos", exact: true }));
    const tabs = inspectorOf(page).getByRole("tablist", { name: "Files of this page", exact: true }).getByRole("tab");
    await expect(tabs).toHaveText(["ChartsPage.ljos", "place.ts", "charts.ts", "charts-live.js"], { timeout: 30_000 });
    await press(tabs.nth(2));
    const charts = codeOf(page, "Site/logic/charts.ts");
    await expect(charts).toContainText(firstLines("Site/logic/charts.ts", 3));
    // Where a code's first word stands in its pane: inside it, or how far out.
    const firstWord = async (code) => {
      const pane = await code.boundingBox();
      const word = await code.locator("[class*=tok-]").first().boundingBox();
      return word.y >= pane.y && word.y + word.height <= pane.y + pane.height ? "in the pane" : `${Math.round(pane.y - word.y)}px above the pane`;
    };
    await page.keyboard.press("Tab");
    await expect(charts).toBeFocused();
    await page.keyboard.press("End");
    await expect.poll(() => firstWord(charts), { message: "charts.ts scrolled to its end" }).not.toBe("in the pane");

    await press(tabs.nth(1));
    const place = codeOf(page, "Site/logic/place.ts");
    await expect(place).toContainText(firstLines("Site/logic/place.ts", 3));
    await expect.poll(() => firstWord(place), { message: "place.ts, 22 lines, from its first line" }).toBe("in the pane");
  } finally {
    await context.close();
  }
});

// What was picked is kept by Main, not by a Source, so it outlasts a swap
// of shells: it gives way to the page the reader goes to however they go
// there, in a shell with no Source (Elegant) too.
test("a file picked in Workbench gives way to the page gone to, in any shell", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    const desktop = () => explorerOf(page).getByRole("button", { name: "Desktop.ljos", exact: true });
    // Every step stays in the one document: a page loaded anew would
    // forget what was picked whoever cleared it.
    await page.evaluate(() => { window.stayed = true; });
    const stayed = () => page.evaluate(() => window.stayed === true);

    await press(desktop());
    await expect(codeOf(page, "Shells/Desktop.ljos")).toContainText('objectName: "desktopShell"');
    await press(shownPage(page, "Your First App").getByRole("link", { name: "Hot reload", exact: true }));
    await expect(page).toHaveURL(/\/start\/hot-reload\/$/);
    await expect(codeOf(page, "docs/site/start/hot-reload.md"), "the page gone to by a link in it, not the shell picked before").toContainText("title: Hot Reload", { timeout: 30_000 });
    expect(await stayed(), "followed in the same document").toBe(true);

    await press(desktop());
    await expect(codeOf(page, "Shells/Desktop.ljos")).toContainText('objectName: "desktopShell"');
    await pick(page, "elegant");
    await pick(page, "workbench");
    await expect(codeOf(page, "Shells/Desktop.ljos"), "a swap alone keeps what was picked").toContainText('objectName: "desktopShell"');

    await pick(page, "elegant");
    await press(page.getByRole("link", { name: "Showcase", exact: true }).filter({ visible: true }).first());
    await expect(page).toHaveURL(/\/showcase\/$/);
    await pick(page, "workbench");
    await expect(codeOf(page, "Site/ShowcasePage.ljos"), "the page gone to in a shell with no Source").toContainText(firstLines("Site/ShowcasePage.ljos", 3), { timeout: 30_000 });
    await expect(codeOf(page, "Shells/Desktop.ljos")).toHaveCount(0);
    expect(await stayed(), "one document throughout").toBe(true);
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The Source is a module of its own (Site/later.js): one that did not
// come says so where the Source would stand, with a Retry that asks for
// it again, and the rest of the workbench goes on.
test("Workbench's Source says when it could not be fetched, and fetches it again", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/PageSource-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    const failed = page.waitForEvent("requestfailed", (request) => /PageSource-/.test(request.url()));
    await open(page, "/start/first-app/");
    await failed;
    const inspector = inspectorOf(page);
    await expect(inspector.getByRole("alert").filter({ hasText: /^The Source could not be loaded\./ }), "why the Source is not there").toBeVisible({ timeout: 30_000 });
    const retry = inspector.getByRole("button", { name: "Retry loading the Source", exact: true });
    await expect(retry).toHaveText("Retry");
    down = false;
    await press(retry);
    await expect(codeOf(page, "docs/site/start/first-app.md"), "the Source, asked for again").toContainText("title: Your First App", { timeout: 30_000 });
    await expect(inspector.getByRole("alert")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// Retry pressed with the keyboard: the Source module is in before the
// page's files are, and until they come it has no stop of its own. The
// keys stay on it (not on whatever follows it in the window) and go on
// to its first stop once its files are in.
test("Retry pressed from the keyboard keeps the keys in the Source while its files come", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    let down = true;
    await page.route("**/PageSource-*.js", (route) => (down ? route.abort("connectionreset") : route.continue()));
    // The page's files, held until the keys have been seen where they are.
    let come;
    const held = new Promise((resolve) => { come = resolve; });
    await page.route("**/sources/start/first-app/index.json", async (route) => { await held; await route.continue(); });
    const failed = page.waitForEvent("requestfailed", (request) => /PageSource-/.test(request.url()));
    await open(page, "/start/first-app/");
    await failed;
    const inspector = inspectorOf(page);
    const retry = inspector.getByRole("button", { name: "Retry loading the Source", exact: true });
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await retry.focus();
    down = false;
    const asked = page.waitForRequest((request) => /\/sources\/start\/first-app\/index\.json$/.test(request.url()));
    await page.keyboard.press("Enter");
    await asked;
    const pending = inspector.getByRole("region", { name: "Source", exact: true });
    await expect(pending).toContainText("Loading the source…");
    // Named as a screen reader says it, so a miss says where the keys went.
    const focused = () => page.evaluate(() => [document.activeElement?.getAttribute("role"), document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent.slice(0, 60)].join(" "));
    const inSource = () => pending.evaluate((region) => region.contains(document.activeElement));
    await expect.poll(async () => ((await inSource()) ? "in the Source" : await focused()), { message: "the keys stay on the Source while its files are on their way" }).toBe("in the Source");
    // Long enough for a later turn to have moved them, had it.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await inSource(), `still in the Source, not on ${await focused()}`).toBe(true);
    come();
    await expect(codeOf(page, "docs/site/start/first-app.md")).toContainText("title: Your First App", { timeout: 30_000 });
    await expect.poll(focused, { message: "the keys go on to the Source's first stop, the chosen file's tab" }).toBe("tab first-app.md");
  } finally {
    await context.close();
  }
});

// A Retry pressed from the keyboard hands the keys on once the Source
// module has come, or to Retry again if it has not: only while the reader
// has left them there. A reader who has moved on meanwhile keeps them where
// they took them.
test("Retry pressed from the keyboard leaves the keys where the reader takes them", async ({ browser }) => {
  const context = await reader(browser, { kept: "workbench" });
  try {
    const page = await context.newPage();
    // Each ask for the Source module: dropped, or held and then answered.
    let answer = (route) => route.abort("connectionreset");
    await page.route("**/PageSource-*.js", (route) => answer(route));
    const failed = page.waitForEvent("requestfailed", (request) => /PageSource-/.test(request.url()));
    await open(page, "/start/first-app/");
    await failed;
    const inspector = inspectorOf(page);
    const retry = inspector.getByRole("button", { name: "Retry loading the Source", exact: true });
    await expect(retry).toBeVisible({ timeout: 30_000 });
    const row = explorerOf(page).getByRole("link", { name: "ChartsPage.ljos", exact: true });
    // Named as a screen reader says it, so a miss says where the keys went.
    const focused = () => page.evaluate(() => [document.activeElement?.getAttribute("role"), document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent.slice(0, 60)].join(" "));
    const onRow = () => row.evaluate((element) => element === document.activeElement);
    // Retry from the keyboard, then the keys taken to the explorer while
    // the module is on its way, and the module answered as `then` says.
    const retried = async (then) => {
      let come;
      const held = new Promise((resolve) => { come = resolve; });
      answer = async (route) => { await held; await then(route); };
      const asked = page.waitForRequest((request) => /PageSource-/.test(request.url()));
      await retry.focus();
      await page.keyboard.press("Enter");
      await asked;
      await row.focus();
      await expect(row).toBeFocused();
      come();
    };
    // Long enough for a later turn to have moved the keys, had it.
    const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    await retried((route) => route.abort("connectionreset"));
    await expect(retry, "the module did not come again").toBeVisible({ timeout: 30_000 });
    await frames();
    expect(await onRow(), `the keys stay on the explorer's page, not on ${await focused()}`).toBe(true);

    await retried((route) => route.continue());
    await expect(codeOf(page, "docs/site/start/first-app.md")).toContainText("title: Your First App", { timeout: 30_000 });
    await frames();
    expect(await onRow(), `the keys stay on the explorer's page, not on ${await focused()}`).toBe(true);
  } finally {
    await context.close();
  }
});

test("a page's own source comes only when a Source shows it", async ({ browser }) => {
  const context = await reader(browser);
  try {
    const page = await context.newPage();
    const asked = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/sources\//.test(path)) asked.push(path.slice(base.length - 1));
    });
    await open(page, "/charts/");
    expect(await showing(page)).toBe("elegant");
    expect(asked, "no page's source on a first load").toEqual([]);
    await pick(page, "workbench");
    await expect(codeOf(page, "Site/ChartsPage.ljos")).toBeVisible();
    expect(asked, "that page's source, and no other's").toEqual(["/sources/charts/index.json"]);
  } finally {
    await context.close();
  }
});

// A menu of Desktop's menu bar, and an item in it: one that checks is a
// menu item of its own role.
async function menu(page, title, item) {
  await press(page.getByRole("menubar", { name: "Menu bar", exact: true }).getByRole("menuitem", { name: title, exact: true }));
  const choice = page
    .getByRole("menuitem", { name: item, exact: true })
    .or(page.getByRole("menuitemcheckbox", { name: item, exact: true }))
    .filter({ visible: true });
  await press(choice);
}

test("Desktop's menus do what they say", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    await expect(page.getByText("Ljós — Your First App", { exact: true }), "the window's title").toBeVisible();

    await menu(page, "File", "Open demos");
    await expect(shownPage(page, "Live demos")).toBeVisible();
    await expect(page.getByText("Ljós — Demos", { exact: true })).toBeVisible();

    await menu(page, "File", "Open showcase");
    await expect(page.getByRole("heading", { name: "Built with Ljós", exact: true }).filter({ visible: true }), "the showcase").toBeVisible();
    await expect(page.getByText("Ljós — Showcase", { exact: true })).toBeVisible();

    await menu(page, "View", "Dark colour scheme");
    await expect.poll(() => page.evaluate(() => document.documentElement.style.colorScheme), { message: "the site is dark" }).toBe("dark");

    const sidebar = page.getByRole("complementary", { name: "Pages", exact: true });
    await expect(sidebar).toBeVisible();
    await menu(page, "View", "Toggle sidebar");
    await expect(sidebar, "the sidebar is gone").toBeHidden();
    await menu(page, "View", "Toggle sidebar");
    await expect(sidebar, "and back").toBeVisible();

    await menu(page, "Go", "Capability: malleable");
    await page.waitForURL(`**${at("/start/your-own-shell/")}`);

    await menu(page, "Help", "About ljos.dev");
    const about = page.getByRole("dialog", { name: "About ljos.dev", exact: true });
    await expect(about.getByText(/^This site runs Ljós compiled to Solid DOM with ljos-web/)).toBeVisible();
    await press(about.getByRole("button", { name: "Close", exact: true }));
    await expect(about).toBeHidden();

    await menu(page, "File", "View this shell's source");
    const source = page.getByRole("dialog", { name: "Source of Shells/Desktop.ljos" });
    await expect(source).toBeVisible();
    await press(source.getByRole("button", { name: "Close shell source", exact: true }));

    await menu(page, "View", "Switch to Workbench shell");
    await expect.poll(() => showing(page), { message: "the Workbench shell frames the page", timeout: 30_000 }).toBe("workbench");
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The arrows go along Desktop's menu bar, round from the last title to
// the first. A title shows the focus by its ring (its inset shadow).
test("the arrows go along Desktop's menu bar", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const titles = page.getByRole("menubar", { name: "Menu bar", exact: true }).getByRole("menuitem");
    await expect(titles).toHaveText(["File", "View", "Go", "Help"]);
    const ringed = () => titles.evaluateAll((all) => all.filter((title) => !/^(transparent|rgba\(0, 0, 0, 0\))/.test(title.style.boxShadow)).map((title) => title.getAttribute("aria-label")));
    for (let tabs = 0; (await ringed()).length === 0; tabs++) {
      expect(tabs, "Tab comes to the menu bar").toBeLessThan(40);
      await page.keyboard.press("Tab");
    }
    expect(await ringed()).toEqual(["File"]);
    await page.keyboard.press("ArrowRight");
    await expect.poll(ringed).toEqual(["View"]);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(ringed, { message: "round to the last" }).toEqual(["Help"]);
    await page.keyboard.press("ArrowRight");
    await expect.poll(ringed, { message: "round to the first" }).toEqual(["File"]);
    // Down opens the title's menu, as before.
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "Open demos", exact: true }).filter({ visible: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

// A key held with Alt, Ctrl or Cmd is not a step along Desktop's bar:
// Alt+Right is the browser's Forward, Ctrl+PageDown its next tab (#360).
// The ring stays on its title and no menu opens; the arrow alone still
// moves it. Right, not Left: a browser that did go forward has nowhere
// to go.
test("Desktop's menu bar leaves a key held with Alt, Ctrl or Cmd to the browser", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    await open(page, "/start/first-app/");
    const titles = page.getByRole("menubar", { name: "Menu bar", exact: true }).getByRole("menuitem");
    await expect(titles).toHaveText(["File", "View", "Go", "Help"]);
    const ringed = () => titles.evaluateAll((all) => all.filter((title) => !/^(transparent|rgba\(0, 0, 0, 0\))/.test(title.style.boxShadow)).map((title) => title.getAttribute("aria-label")));
    for (let tabs = 0; (await ringed()).length === 0; tabs++) {
      expect(tabs, "Tab comes to the menu bar").toBeLessThan(40);
      await page.keyboard.press("Tab");
    }
    expect(await ringed()).toEqual(["File"]);
    await leaves(page, ["Alt+ArrowRight", "Meta+ArrowRight", "Control+ArrowLeft", "Control+ArrowDown", "Control+PageDown", "Meta+Enter"], "Desktop's menu bar");
    expect(await ringed(), "the ring stays on File").toEqual(["File"]);
    await expect(page.getByRole("menuitem", { name: "Open demos", exact: true }).filter({ visible: true }), "and File's menu stays shut").toBeHidden();
    expect(await took(page, "ArrowRight"), "Right alone is the bar's").toBe(true);
    await expect.poll(ringed).toEqual(["View"]);
  } finally {
    await context.close();
  }
});

// With a menu of Desktop's bar open, the pointer resting on another
// title opens that one's menu instead, as a desktop's menu bar does, even
// while the first menu is still on its way in. The pointer moves there
// as soon as the menu shows, before its transition is done.
test("an open menu of Desktop's bar follows the pointer to another title", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    const warned = [];
    page.on("console", (message) => /Connections/.test(message.text()) && warned.push(message.text()));
    await open(page, "/start/first-app/");
    const bar = page.getByRole("menubar", { name: "Menu bar", exact: true });
    await press(bar.getByRole("menuitem", { name: "File", exact: true }));
    const openDemos = page.getByRole("menuitem", { name: "Open demos", exact: true }).filter({ visible: true });
    await expect(openDemos).toBeVisible();
    await bar.getByRole("menuitem", { name: "Help", exact: true }).hover();
    await expect(page.getByRole("menuitem", { name: "About ljos.dev", exact: true }).filter({ visible: true }), "Help's menu opens").toBeVisible();
    await expect(openDemos, "and File's shuts").toBeHidden();
    expect(warned, "every Connections of the bar finds its signal").toEqual([]);
  } finally {
    await context.close();
  }
});

test("Desktop's toolbar says what each button does, and its status bar what runs", async ({ browser }) => {
  const context = await reader(browser, { kept: "desktop" });
  try {
    const page = await context.newPage();
    const said = listen(page);
    await open(page, "/start/first-app/");
    const toolbar = page.getByRole("toolbar", { name: "Toolbar", exact: true });
    for (const [name, tip] of [
      ["Back", "Go to previous route"],
      ["Forward", "Go to next route"],
      ["Home", "Open landing page"],
      ["Demos", "Browse all interactive demos"],
      ["Observer", "Toggle live Observer panel"],
      ["Switch shell", "Switch between Elegant, Cyberpunk, Workbench, and Desktop shells"],
      ["Scheme", "Toggle light and dark colour scheme"],
      ["View source", "View this shell's source"],
    ]) {
      const control = toolbar.getByRole("button", { name, exact: true });
      await expect(control, `${name} is in the toolbar`).toBeVisible();
      await tipOf(page, control, tip);
    }
    const status = statusBar(page);
    await expect(status.getByText("Route: /start/first-app/", { exact: true })).toBeVisible();
    await expect(status.getByText(/^Hydrated in \d+ ms$/)).toBeVisible();
    await expect(status.getByText(/^Objects alive: \d+$/)).toBeVisible();
    await expect(status.getByText(/^Renderer: (WebGPU|WebGL2|Solid DOM)$/)).toBeVisible();
    await expect(status.getByText("Shell: Desktop", { exact: true })).toBeVisible();

    await press(toolbar.getByRole("button", { name: "Observer", exact: true }));
    await expect(page.getByRole("group", { name: "Observer", exact: true }).filter({ visible: true }), "the Observer, open on the page").toBeVisible();
    expect(said).toEqual([]);
  } finally {
    await context.close();
  }
});

// The logo is the user's: the README's file, the panels and the script
// word, drawn at its own shape in every shell, whatever that shell's
// type and colours are (Site/Brand.ljos). No word in a shell's type
// stands beside it.
const LOGO_RATIO = 497.88 / 222.4;
for (const kept of SHELLS)
  for (const colorScheme of ["light", "dark"])
    for (const viewport of [DESKTOP, PHONE]) {
      test(`the logo is the user's in ${kept}, ${colorScheme}, at ${viewport.width}`, async ({ browser }) => {
        const context = await reader(browser, { kept, viewport });
        try {
          const page = await context.newPage();
          await page.emulateMedia({ colorScheme });
          await open(page, "/");
          const drawn = (img) =>
            img.evaluate(async (node) => {
              await node.decode();
              const box = node.getBoundingClientRect();
              const style = getComputedStyle(node);
              return { loaded: node.naturalWidth > 0, width: Math.round(box.width), height: Math.round(box.height), filter: style.filter, opacity: style.opacity };
            });
          const home = page.getByRole("link", { name: "Ljós, home", exact: true }).filter({ visible: true }).first();
          expect(await home.innerText(), "the header has no word beside the logo").toBe("");
          const header = await drawn(home.locator('img[src$="ljos.svg"]'));
          // Desktop's menu bar and Workbench's title bar are thin (40 high)
          // when wide: their logo is 28. A phone's header, and the others',
          // have 40.
          const tall = (kept === "desktop" || kept === "workbench") && viewport === DESKTOP ? 28 : 40;
          expect(header, "the header's logo").toEqual({ loaded: true, width: Math.round(tall * LOGO_RATIO), height: tall, filter: "none", opacity: "1" });
          // The link's press box, not only the picture, stays in its bar:
          // a bar made shorter than the box would let it spill.
          const landmark = await region(page, "Ljós").first().boundingBox();
          // Desktop's landmark holds its toolbar too: the bar ends where that starts.
          const under = kept === "desktop" && viewport === DESKTOP ? (await page.getByRole("toolbar", { name: "Toolbar", exact: true }).boundingBox()).y : landmark.y + landmark.height;
          const link = await home.boundingBox();
          expect(link.y + 0.5, "the bar holds it, top").toBeGreaterThanOrEqual(landmark.y);
          expect(link.y + link.height - 0.5, "the bar holds it, bottom").toBeLessThanOrEqual(under);

          const footerLogo = page.getByRole("contentinfo").locator('img[src$="ljos.svg"]').filter({ visible: true }).last();
          await footerLogo.scrollIntoViewIfNeeded();
          expect(await drawn(footerLogo), "the footer's logo").toEqual({ loaded: true, width: Math.round(32 * LOGO_RATIO), height: 32, filter: "none", opacity: "1" });
        } finally {
          await context.close();
        }
      });
    }

// A narrow rail's search field (Cyberpunk's is a third of Elegant's)
// once ran its words under the `/` key and out of the box.
for (const shell of SHELLS) {
  test(`${LABEL[shell]}'s search field keeps its words in its box, clear of the key`, async ({ browser }) => {
    const context = await reader(browser, { kept: shell });
    try {
      const page = await context.newPage();
      await open(page, "/start/first-app/");
      expect(await showing(page)).toBe(shell);
      const boxes = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Search"]')]
        .filter((field) => field.getBoundingClientRect().width > 0)
        .map((field) => {
          const box = field.parentElement.parentElement;
          const edge = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, shown: r.width > 0 && getComputedStyle(node).display !== "none" }; };
          const parts = [...box.children];
          const words = parts.find((node) => node.textContent.startsWith("Search docs"));
          const key = parts.find((node) => node.textContent === "/");
          return { box: edge(box), words: words ? { ...edge(words), text: words.textContent } : null, key: key ? edge(key) : null };
        }));
      expect(boxes.length, "a search field is on the page").toBeGreaterThan(0);
      for (const { box, words, key } of boxes) {
        expect(words, "the field says what it searches").not.toBeNull();
        expect(words.right, `"${words.text}" ends inside the field`).toBeLessThanOrEqual(box.right);
        if (key?.shown) expect(words.right, `"${words.text}" ends before the / key`).toBeLessThanOrEqual(key.left);
      }
    } finally {
      await context.close();
    }
  });
}

// A result's title once ran past the list's right edge (the Rust
// overview's, "How a Rust and Ljós App Fits Together", in Elegant's
// header): a link is rich text, which is never elided. Every result
// stays inside the list, and the list inside the window, at a desktop's
// width and a phone's.
for (const shell of SHELLS)
  for (const viewport of [DESKTOP, PHONE]) {
    test(`${LABEL[shell]}'s search results stay inside their list at ${viewport.width}`, async ({ browser }) => {
      const context = await reader(browser, { kept: shell, viewport });
      try {
        const page = await context.newPage();
        // The front page's menu is short: no docs list stands under the
        // results there, so the menu's own height must reach past them.
        await open(page, "/");
        const field = () => page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true });
        const menu = page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true });
        if ((await field().count()) === 0 && (await menu.count()) > 0) await press(menu.first());
        await field().first().click();
        await page.keyboard.type("h");
        const list = page.getByRole("list", { name: "Search results" }).filter({ visible: true }).first();
        await expect(list.getByRole("link", { name: "How a Rust and Ljós App Fits Together" })).toBeVisible();
        const spilled = await list.evaluate((box, width) => {
          const edge = box.getBoundingClientRect();
          const out = [];
          if (edge.left < 0 || edge.right > width) out.push(`the list, ${edge.left}–${edge.right}, in a window ${width} wide`);
          for (const link of box.querySelectorAll("a"))
            for (const line of link.getClientRects())
              if (line.left < edge.left || line.right > edge.right) out.push(`"${link.textContent}", ${line.left}–${line.right}, in the list's ${edge.left}–${edge.right}`);
          return out;
        }, viewport.width);
        expect(spilled, "what spills").toEqual([]);
        // A phone's menu scrolls, and only as far as its content's height:
        // the list, hung under the field's 44 px place, ends inside it.
        const past = await list.evaluate((box) => {
          const content = box.closest("qq-flick")?.firstElementChild;
          return content ? box.getBoundingClientRect().bottom - content.getBoundingClientRect().bottom : 0;
        });
        expect(past, "how far the list runs past what its menu scrolls to").toBeLessThanOrEqual(0);
        // The last result, wrapped titles above it, is reached and pressed.
        const last = list.getByRole("link").last();
        const to = await last.getAttribute("href");
        await press(last);
        await expect(page, `the last result, ${to}, was pressed`).toHaveURL(new RegExp(`${to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
      } finally {
        await context.close();
      }
    });
  }
