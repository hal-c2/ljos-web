// The framework review, as a reader picks what to compare
// (features/review.feature, "A reader picks what to compare", "Each
// entry carries its own addresses and its compile mode", each
// framework's card with its words, and the charts drawn by Ljos.Charts). Every part of the page shows the
// picked entries alone; the page's words are COPY-3.json's, carried in
// review.json (review.copy).
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { leaves, took } from "./keys.js";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}review/`;
const hydrated = '#app[data-ljos-hydrated="true"]';
const charted = review.metrics.length > 0;
const copy = review.copy;

const flat = (text) => text.replace(/​/gu, "").replace(/([-/])\n/gu, "$1").replace(/\s+/gu, " ").trim();
const named = (id) => review.frameworks.find((one) => one.id === id).name;
const shownText = (page, selector) => page.locator(selector).evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().width > 0).map((one) => one.textContent));
const DEFAULT = ["ljos", "qtquick", "egui", "slint", "flutter"];
const ALL = review.frameworks.map(({ id }) => id);
// The entries of a pick, in the data's order.
const inOrder = (ids) => ALL.filter((id) => ids.includes(id));
// The families with a picked entry, in the data's order.
const familiesOf = (ids) => review.families.filter((family) => family.entries.some((id) => ids.includes(id)));

async function written(browser, width = 1440, at = route) {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto(at);
  return { context, page };
}
async function live(browser, { at = route, init, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  if (init !== undefined) await page.addInitScript(init);
  await page.route("https://hal-c2.github.io/**", (request) => request.fulfill({ status: 204 }));
  await page.goto(at);
  await page.waitForSelector(hydrated);
  await expect(page.locator('[data-object-name="reviewWaiting"]').filter({ visible: true })).toHaveCount(0, { timeout: 30_000 });
  return { context, page };
}
const picker = (page) => page.getByRole("group", { name: "Frameworks to compare", exact: true });
const checked = (page) => picker(page).getByRole("checkbox", { checked: true }).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
// The entries "The entries" shows, by name, in its cards' order.
const carded = (page) => page.locator('[data-object-name="reviewCardEntry"]').evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().width > 0).map((one) => one.getAttribute("aria-label")));
// The frameworks whose section at the page's foot shows its words, by
// name, in the sections' order.
const worded = (page) =>
  page.locator('[data-object-name="reviewFramework"]').evaluateAll((all) =>
    all
      .filter((card) => card.getBoundingClientRect().width > 0)
      .filter((card) => {
        const prose = card.querySelector('[data-object-name="reviewProse"]')?.getBoundingClientRect();
        return prose !== undefined && prose.width > 0 && prose.height > 0;
      })
      .map((card) => card.getAttribute("aria-label")),
  );

test("the data carries the page's words from the copy file", () => {
  expect(copy, "review.copy").toBeDefined();
  for (const key of ["intro", "picker", "noscript", "compile_footnote", "ljos_load_cause"]) expect(typeof copy[key], key).toBe("string");
  for (const key of ["numbers", "code_measures", "code", "mime", "renderings", "frameworks"]) expect(typeof copy.sections[key], key).toBe("string");
  for (const key of ["at_load", "at_run_time", "ahead_of_time", "build_tool", "in_the_page"]) expect(typeof copy.compile_labels[key], key).toBe("string");
  // Each entry is in one compile group, named by its label's key.
  for (const one of review.frameworks) expect(Object.keys(copy.compile_labels), one.id).toContain(one.compiled);
  expect(review.frameworks.find(({ id }) => id === "qtquick").compiled).toBe("ahead_of_time");
  expect(review.frameworks.find(({ id }) => id === "qtquick-jit").compiled).toBe("at_run_time");
  expect(review.frameworks.find(({ id }) => id === "ljos").compiled).toBe("at_load");
  expect(review.picked).toEqual(DEFAULT);
  // Each family carries its copy's words; the copy keeps the rest.
  expect(copy.families, "the families' words stand on the families").toBeUndefined();
  for (const family of review.families) {
    expect(typeof family.words?.blurb, family.id).toBe("string");
    for (const part of ["does_not_do", "not_rendered"]) expect(Array.isArray(family.words[part]), `${family.id} ${part}`).toBe(true);
  }
});

// Each reason an entry has no number carries the results' code for it,
// and the tag beside it is the copy's words for that code, not a guess
// from the reason's words.
test("an entry with no number is tagged in the copy's words for the results' code", async () => {
  test.skip(!charted, "the review's commit has no results");
  const R = await import("../bundle/Site/logic/review.ts");
  let tagged = 0;
  for (const metric of review.metrics)
    for (const group of metric.groups)
      for (const pass of review.passes) {
        const unrecorded = group.unrecorded?.[pass.id] ?? {};
        const want = review.frameworks.filter(({ id }) => unrecorded[id] !== undefined && group.values[pass.id]?.[id] === undefined).map(({ id }) => {
          expect(Object.keys(copy.not_recorded), `${metric.id} ${pass.id} ${id}: ${unrecorded[id].code}`).toContain(unrecorded[id].code);
          return copy.not_recorded[unrecorded[id].code];
        });
        expect(R.unrecordedTagsIn(review, group, pass.id), `${metric.id} ${group.kind} ${pass.id}`).toEqual(want);
        tagged += want.length;
      }
  expect(tagged).toBeGreaterThan(0);
  const html = review.metrics.find(({ id }) => id === "html").groups.find(({ kind }) => kind === "native");
  expect(R.unrecordedTagsIn(review, html, "sw-default"), "dioxus-native's heavy HTML, never shown changed").toEqual([copy.not_recorded.no_frame]);
});

test.describe("the picker", () => {
  test("five are picked to begin with, Ljós among them, and every part shows those alone", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      expect(new URL(page.url()).search, "the default pick is not written to the address").toBe("");
      expect(await checked(page)).toEqual(inOrder(DEFAULT).map(named));
      await expect.poll(() => carded(page)).toEqual(inOrder(DEFAULT).map(named));
      if (charted) {
        const items = await page.locator('[data-object-name="reviewItem"]').evaluateAll((all) => all.map((one) => one.getAttribute("aria-label").split(": ")[0]));
        expect(items.length).toBeGreaterThan(0);
        for (const name of items) expect(inOrder(DEFAULT).map(named), "a chart's entry").toContain(name);
      }
      const shots = await page.locator('[data-object-name="reviewShotCard"]').evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
      for (const name of shots) expect(inOrder(DEFAULT).map(named)).toContain(name);
      await expect.poll(() => worded(page)).toEqual(familiesOf(DEFAULT).map(({ name }) => name));
      const mime = await page.getByRole("table", { name: "Each entry's MIME handling", exact: true }).locator('[data-object-name="reviewFactsRow"]').evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().width > 0).length);
      expect(mime).toBe(DEFAULT.length);
    } finally {
      await context.close();
    }
  });

  test("checking an entry adds it everywhere, and the address keeps the pick without a step of history each", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      const length = await page.evaluate(() => history.length);
      const iced = picker(page).getByRole("checkbox", { name: "Iced", exact: true });
      await expect(iced).toHaveAttribute("aria-checked", "false");
      await iced.click();
      await expect(iced).toHaveAttribute("aria-checked", "true");
      const picked = inOrder([...DEFAULT, "iced"]);
      await expect.poll(() => carded(page)).toEqual(picked.map(named));
      expect(new URL(page.url()).searchParams.get("compare")).toBe(picked.join(","));
      // Space checks and unchecks the one with the keys: a press gives
      // them to it (the runtime moves no page focus on a press).
      await page.keyboard.press("Space");
      await expect(iced).toHaveAttribute("aria-checked", "false");
      await page.keyboard.press("Space");
      await expect(iced).toHaveAttribute("aria-checked", "true");
      const gpui = picker(page).getByRole("checkbox", { name: "GPUI", exact: true });
      await gpui.click();
      await expect(gpui).toHaveAttribute("aria-checked", "true");
      expect(await page.evaluate(() => history.length), "a pick is no step back").toBe(length);
      // A reload, or a shared link, opens the same pick.
      const shared = page.url();
      await page.reload();
      await page.waitForSelector(hydrated);
      expect(await checked(page)).toEqual(inOrder([...picked, "gpui"]).map(named));
      expect(page.url()).toBe(shared);
      // Back to the default: the address loses its pick.
      for (const id of ["iced", "gpui"]) await picker(page).getByRole("checkbox", { name: named(id), exact: true }).click();
      await expect.poll(() => new URL(page.url()).search).toBe("");
    } finally {
      await context.close();
    }
  });

  test("an escaped comma, as some apps pass a link on, picks what it names", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=ljos%2Cegui%2ciced` });
    try {
      expect(await checked(page)).toEqual(inOrder(["ljos", "egui", "iced"]).map(named));
    } finally {
      await context.close();
    }
  });

  test("a shared link keeps the entries the review has and leaves out one it lacks", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=ljos,gone,egui,iced` });
    try {
      expect(await checked(page)).toEqual(inOrder(["ljos", "egui", "iced"]).map(named));
    } finally {
      await context.close();
    }
  });

  test("a link to the review with another pick shows it, and going back shows the one left", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=ljos,egui` });
    try {
      expect(await checked(page)).toEqual(["ljos", "egui"].map(named));
      // The footer's link to the review names no pick: the same page,
      // gone to in place, so it is not made anew.
      await page.getByRole("contentinfo").getByRole("link", { name: "Framework review", exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === route && url.search === "");
      await expect.poll(() => checked(page)).toEqual(inOrder(DEFAULT).map(named));
      await page.goBack();
      await expect(page).toHaveURL((url) => url.search === "?compare=ljos,egui");
      await expect.poll(() => checked(page)).toEqual(["ljos", "egui"].map(named));
    } finally {
      await context.close();
    }
  });

  test("at least two stay picked, and the picker's line says so", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=ljos,egui` });
    try {
      expect(await checked(page)).toEqual(["ljos", "egui"].map(named));
      const egui = picker(page).getByRole("checkbox", { name: "egui", exact: true });
      await egui.click();
      await expect(egui).toHaveAttribute("aria-checked", "true");
      expect(await checked(page)).toEqual(["ljos", "egui"].map(named));
      const fewest = await shownText(page, '[data-object-name="reviewFewest"]');
      expect(fewest.map(flat)).toEqual(["Compare at least two."]);
    } finally {
      await context.close();
    }
  });

  test("an address that picks fewer than two, or none the review has, opens the default pick", async ({ browser }) => {
    // A hand-typed "%" is no escape at all, and opens the default pick too.
    for (const at of [`${route}?compare=ljos`, `${route}?compare=nothing,else`, `${route}?compare=%`]) {
      const { context, page } = await live(browser, { at });
      try {
        expect(await checked(page), at).toEqual(inOrder(DEFAULT).map(named));
      } finally {
        await context.close();
      }
    }
  });

  test("the picker groups the entries native and web, each a checkbox, in order", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      for (const [kind, label] of [
        ["native", "Native"],
        ["web", "Web"],
      ]) {
        const boxes = await picker(page).getByRole("group", { name: label, exact: true }).getByRole("checkbox").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
        expect(boxes, kind).toEqual(review.frameworks.filter((one) => one.kind === kind).map(({ name }) => name));
      }
      const [line] = await shownText(page, '[data-object-name="reviewPickerLine"]');
      expect(flat(line)).toBe(copy.picker);
      // Tab goes through the checkboxes in order, from the one pressed.
      const boxes = picker(page).getByRole("checkbox");
      await boxes.first().click();
      await page.keyboard.press("Tab");
      await expect(boxes.nth(1)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(boxes.nth(2)).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test("with no script, the default set stands and the picker says picking needs script", async ({ browser }) => {
    const { context, page } = await written(browser);
    try {
      if (charted) {
        // The default pass is the one written: the first with a chart for
        // the default pick, the GPU's where it measured them.
        const R = await import("../bundle/Site/logic/review.ts");
        const first = review.passes.find(({ id }) => id === R.passShownFirst(R.pickedOf(review, DEFAULT)));
        const passes = page.getByRole("group", { name: "Pass", exact: true });
        await expect(passes.getByRole("radio", { checked: true })).toHaveCount(1);
        await expect(passes.getByRole("radio", { name: first.label, exact: true })).toHaveAttribute("aria-checked", "true");
        expect((await shownText(page, '[data-object-name="reviewPassWhat"]')).map(flat)).toEqual([flat(first.what)]);
      }
      expect(await checked(page)).toEqual(inOrder(DEFAULT).map(named));
      expect(await carded(page)).toEqual(inOrder(DEFAULT).map(named));
      const [line] = await shownText(page, '[data-object-name="reviewNoScript"]');
      expect(flat(line)).toBe(copy.noscript);
      if (charted) {
        const items = await page.locator('[data-object-name="reviewItem"]').evaluateAll((all) => all.map((one) => one.getAttribute("aria-label").split(": ")[0]));
        for (const name of items) expect(inOrder(DEFAULT).map(named)).toContain(name);
      }
    } finally {
      await context.close();
    }
  });
});

test.describe("the entries", () => {
  test("each picked framework is a card, its site linked once, each entry its folder and its run", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=${ALL.join(",")}` });
    try {
      await expect(page.getByRole("region", { name: "Where to find each one", exact: true })).toHaveCount(0);
      const cards = await page.locator('[data-object-name="reviewCard"]').evaluateAll((all) =>
        all.map((card) => ({
          name: card.getAttribute("aria-label"),
          links: [...card.querySelectorAll("a")].map((one) => one.getAttribute("href")),
          entries: [...card.querySelectorAll('[data-object-name="reviewCardEntry"]')].map((one) => ({
            name: one.getAttribute("aria-label"),
            shown: [...one.querySelectorAll('[data-object-name="reviewCardEntryName"]')].filter((name) => name.getBoundingClientRect().width > 0).map((name) => name.textContent),
            facts: one.querySelector('[data-object-name="reviewFacts"]')?.textContent ?? "",
            label: one.querySelector('[data-object-name="reviewCompileLabel"]')?.textContent ?? "",
          })),
        })),
      );
      expect(cards.map(({ name }) => name)).toEqual(review.families.map(({ name }) => name));
      for (const card of cards) {
        const family = review.families.find(({ name }) => name === card.name);
        expect(card.links.filter((href, at) => card.links.indexOf(href) !== at), `${card.name}: linked twice`).toEqual([]);
        expect(card.entries.map(({ name }) => name), card.name).toEqual(family.entries.map(named));
        // A card of more than one entry names each; a card of one names it
        // only where its name is not the framework's.
        for (const entry of card.entries) expect(entry.shown.map(flat), entry.name).toEqual(card.entries.length > 1 || entry.name !== card.name ? [entry.name] : []);
        for (const entry of card.entries) {
          const one = review.frameworks.find(({ name }) => name === entry.name);
          for (const fact of [one.language, one.version, one.platform]) expect(flat(entry.facts), one.id).toContain(fact);
          expect(flat(entry.label), one.id).toBe(copy.compile_labels[one.compiled]);
          expect(card.links, one.id).toContain(one.folder);
          if (one.url !== "") expect(card.links, one.id).toContain(one.url);
          if (one.run !== undefined) expect(card.links, one.id).toContain(one.run);
        }
      }
      // A run is linked only where the review's site serves the build, at
      // its own address there. Which web builds it serves is ufr's
      // site/site.json, so no entry is named here as served or not.
      for (const one of review.frameworks.filter(({ run }) => run !== undefined)) expect(one.run, one.id).toBe(`${review.repo.pages}/run/${one.id}/`);
      expect(review.frameworks.find(({ id }) => id === "egui-web").run).toBe(`${review.repo.pages}/run/egui-web/`);
      for (const one of review.frameworks.filter(({ kind }) => kind === "native")) expect(one.run, one.id).toBeUndefined();
    } finally {
      await context.close();
    }
  });

  // A card, a framework's section at the foot, a picture's tile or a tab
  // panel links its own addresses once each, and may link one another
  // links (a framework's site on its card and on its section). Everywhere
  // else in the page's content an address is linked once: the review's
  // repository by "Run it yourself" alone.
  test("outside the cards, sections, tiles and tab panels, the page's content links each address once", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=${ALL.join(",")}` });
    try {
      const { rest, held } = await page.getByRole("main").evaluate((main) => {
        const shown = (one) => one.getBoundingClientRect().width > 0;
        const holders = '[data-object-name="reviewCard"], [data-object-name="reviewFramework"], [data-object-name="reviewShotCard"], [role="tabpanel"]';
        const links = [...main.querySelectorAll("a[href]")].filter(shown);
        return {
          rest: links.filter((one) => one.closest(holders) === null).map((one) => one.getAttribute("href")),
          held: links.filter((one) => one.closest(holders) !== null).map((one) => one.getAttribute("href")),
        };
      });
      expect(rest.filter((href, at) => rest.indexOf(href) !== at), "linked twice").toEqual([]);
      expect(rest.filter((href) => held.includes(href)), "linked again in a card, tile or panel").toEqual([]);
      expect(rest.filter((href) => href === review.repo.href)).toEqual([review.repo.href]);
    } finally {
      await context.close();
    }
  });

  test("a card of one entry named as its framework says the name once", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      const cards = await page.locator('[data-object-name="reviewCard"]').evaluateAll((all) =>
        all.map((card) => ({
          name: card.getAttribute("aria-label"),
          entries: [...card.querySelectorAll('[data-object-name="reviewCardEntry"]')].map((one) => one.getAttribute("aria-label")),
          shown: [...card.querySelectorAll('[data-object-name="reviewCardEntryName"]')].filter((name) => name.getBoundingClientRect().width > 0).length,
        })),
      );
      const ljos = cards.find(({ name }) => name === named("ljos"));
      expect(ljos.entries).toEqual([named("ljos")]);
      expect(ljos.shown, "Ljós is said by the card alone").toBe(0);
      for (const card of cards) if (card.entries.length === 1 && card.entries[0] === card.name) expect(card.shown, card.name).toBe(0);
    } finally {
      await context.close();
    }
  });

  test("each entry says how it is compiled, a footnote at the foot says why, and no paragraph explains it", async ({ browser }) => {
    const { context, page } = await written(browser);
    try {
      await expect(page.locator('[data-object-name="reviewCompile"]')).toHaveCount(0);
      const notes = await shownText(page, '[data-object-name="reviewCompileFootnote"]');
      expect(notes.map(flat)).toEqual([copy.compile_footnote]);
      // At the foot: after every section of the page.
      const last = await page.evaluate(() => {
        const note = [...document.querySelectorAll('[data-object-name="reviewCompileFootnote"]')].find((one) => one.getBoundingClientRect().width > 0);
        const headings = [...document.querySelectorAll('#app h2')].filter((one) => one.getBoundingClientRect().width > 0);
        return headings.every((one) => one.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      expect(last).toBe(true);
    } finally {
      await context.close();
    }
  });
});

test.describe("the charts, drawn by Ljos.Charts", () => {
  test.skip(!charted, "the review's commit has no results");

  test("each group is drawn once the page is up, its list of numbers kept for a screen reader", async ({ browser }) => {
    const R = await import("../bundle/Site/logic/review.ts");
    const { context, page } = await live(browser);
    try {
      // The page opens on the first pass with a chart for the pick.
      const first = review.passes.find(({ id }) => id === R.passShownFirst(R.pickedOf(review, DEFAULT)));
      await expect(page.getByRole("group", { name: "Pass", exact: true }).getByRole("radio", { name: first.label, exact: true })).toHaveAttribute("aria-checked", "true");
      // A group none of the picked entries has a bar in, the web group of
      // an all-native pick say, stands hidden with nothing to draw.
      const lists = page.locator('[data-object-name="reviewChart"] [role="list"]').filter({ visible: true });
      const count = await lists.count();
      expect(count).toBeGreaterThan(0);
      await expect(page.locator('[data-object-name^="reviewDrawn"]')).toHaveCount(count, { timeout: 60_000 });
      // The lists stand in the page's tree, each item an entry and its
      // number, though the chart is what a reader sees.
      for (const list of await lists.all()) {
        await expect(list).toBeAttached();
        const items = await list.getByRole("listitem").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
        expect(items.length).toBeGreaterThan(0);
        for (const item of items) expect(item).toMatch(/^.+: \d/u);
      }
      const tree = await page.locator("#app").ariaSnapshot();
      expect(tree).toContain(`listitem "${(await page.locator('[data-object-name="reviewItem"]').first().getAttribute("aria-label"))}"`);
    } finally {
      await context.close();
    }
  });

  test("an entry a chart could not time stands under it, tagged in the copy's words for its code", async ({ browser }) => {
    // The review's first chart with an entry it could not time that has a
    // bar of the default pick's beside it, and the first such entry
    // outside the pick: picked, it is named under that chart.
    const R = await import("../bundle/Site/logic/review.ts");
    const [{ metric, pass, id, unrecorded }] = review.metrics.flatMap((metric) =>
      metric.groups.flatMap((group) =>
        review.passes.flatMap((pass) =>
          Object.entries(group.unrecorded?.[pass.id] ?? {})
            .filter(([id]) => !DEFAULT.includes(id) && group.values[pass.id]?.[id] === undefined && !Object.keys(group.unrecorded[pass.id]).some((other) => DEFAULT.includes(other) && group.values[pass.id]?.[other] === undefined))
            .filter(() => R.barsIn(R.pickedOf(review, DEFAULT), group, pass.id).length > 0)
            .map(([id, unrecorded]) => ({ metric, pass, id, unrecorded })),
        ),
      ),
    );
    const { context, page } = await live(browser, { at: `${route}?compare=${[...DEFAULT, id].join(",")}` });
    try {
      await page.getByRole("group", { name: "Pass", exact: true }).getByRole("radio", { name: pass.label, exact: true }).click();
      const chart = page.getByRole("region", { name: metric.label, exact: true });
      await expect(chart.locator('[data-object-name="reviewNotRecorded"]').filter({ visible: true })).toHaveText([copy.not_recorded[unrecorded.code]]);
      expect((await shownText(chart, '[data-object-name="reviewUnrecorded"]')).map(flat)).toEqual([`${named(id)}: ${unrecorded.why}`]);
    } finally {
      await context.close();
    }
  });

  test("a bar from fewer than all its runs says how many and why under its number, at every width", async ({ browser }) => {
    const R = await import("../bundle/Site/logic/review.ts");
    // The review's first bar from fewer than all its runs that says why,
    // whatever entry, chart and pass it is in.
    const partial = review.metrics.flatMap((metric) => metric.groups.flatMap((group) => review.passes.flatMap((pass) => R.barsIn(review, group, pass.id).map((bar) => ({ metric, group, pass, bar }))))).filter(({ bar }) => bar.value.runs < bar.value.of && R.runsOf(bar.value).includes(";"));
    // A round whose every bar came from all its runs has none to show; the
    // fixture's (review-mail.spec.js) keep the rule then.
    test.skip(partial.length === 0, "every bar of the shipped round came from all its runs");
    const [{ metric, group, pass, bar }] = partial;
    for (const width of [390, 1440]) {
      const { context, page } = await live(browser, { viewport: { width, height: 900 } });
      try {
        await page.getByRole("group", { name: "Pass", exact: true }).getByRole("radio", { name: pass.label, exact: true }).click();
        const chart = page.getByRole("region", { name: metric.label, exact: true });
        const list = chart.getByRole("list", { name: R.groupName(metric.label, metric.unit, group.kind), exact: true });
        const item = list.getByRole("listitem", { name: R.barName(bar, metric.unit), exact: true });
        await expect(item, `${width}`).toHaveAttribute("aria-label", `${named(bar.id)}: ${R.said(bar.value.median, metric.unit)}, ${bar.value.runs} of ${bar.value.of} runs; ${R.runsOf(bar.value).split("; ")[1]}`);
        await expect(item, `${width}`).toHaveText(R.itemOf(bar, metric.unit));
        await expect(chart.locator('[data-object-name^="reviewDrawn"]'), `${width}`).toHaveCount(1, { timeout: 60_000 });
        // Its row holds the note's row under the bar's: two rows and a gap.
        expect((await item.boundingBox()).height, `${width}`).toBeGreaterThanOrEqual(2 * 24 + 6);
        // Nothing runs past the window's edge.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}`).toBe(true);
      } finally {
        await context.close();
      }
    }
  });

  test("no first load carries Ljos.Charts, and the review paints before any chart is drawn", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      const asked = [];
      page.on("request", (request) => asked.push(request.url()));
      await page.goto(base);
      await page.waitForSelector(hydrated);
      await page.waitForTimeout(1500);
      expect(asked.filter((url) => /charts\.mjs|ljos_charts|Charts\//u.test(url)), "the home page fetched the charts").toEqual([]);
      // The review's lists stand in the page the build wrote, the charts
      // still to come.
      let held = true;
      await page.route(/charts\.mjs|ljos_charts/u, async (request) => {
        while (held) await new Promise((done) => setTimeout(done, 50));
        await request.continue();
      });
      await page.goto(route);
      await page.waitForSelector(hydrated);
      await expect(page.locator('[data-object-name="reviewItem"]').first()).toBeVisible();
      await expect(page.locator('[data-object-name^="reviewDrawn"]')).toHaveCount(0);
      await picker(page).getByRole("checkbox", { name: "Iced", exact: true }).click();
      await expect(picker(page).getByRole("checkbox", { name: "Iced", exact: true })).toHaveAttribute("aria-checked", "true");
      held = false;
      await expect(page.locator('[data-object-name^="reviewDrawn"]').first()).toBeAttached({ timeout: 60_000 });
    } finally {
      await context.close();
    }
  });

  // Ljos.Charts quotes the family it is handed as one name: the page hands
  // it the site's face by itself, and only once the browser has it, so
  // the labels are measured and painted in Inter, never in the serif a
  // family the browser has no face of falls back to.
  test("the charts draw in the site's face, once it has loaded", async ({ browser }) => {
    const { context, page } = await live(browser, {
      init: () => {
        window.__fonts = [];
        const own = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "font");
        Object.defineProperty(CanvasRenderingContext2D.prototype, "font", {
          get() {
            return own.get.call(this);
          },
          set(value) {
            own.set.call(this, value);
            // A chart's own canvas, not the runtime's measuring one.
            const drawn = this.canvas.isConnected && this.canvas.closest('[data-object-name="reviewDrawn"], [data-object-name="reviewMeasureDrawn"]') !== null;
            if (drawn) window.__fonts.push({ value: String(value), loaded: document.fonts.check(String(value), "Ljós 0123") });
          },
        });
      },
    });
    try {
      await expect(page.locator('[data-object-name="reviewDrawn"]').first()).toBeAttached({ timeout: 60_000 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const fonts = await page.evaluate(() => window.__fonts);
      const charts = fonts;
      expect(charts.length, "the charts set their face").toBeGreaterThan(0);
      for (const { value, loaded } of charts) {
        expect(value, "one family, unquoted").toMatch(/ "Inter"$/u);
        expect(loaded, `${value}: Inter had loaded`).toBe(true);
      }
    } finally {
      await context.close();
    }
  });

  test("with less motion each chart is handed it, and without it is not", async ({ browser }) => {
    for (const [reducedMotion, name] of [
      ["reduce", "reviewDrawnCalm"],
      ["no-preference", "reviewDrawn"],
    ]) {
      const { context, page } = await live(browser, { reducedMotion });
      try {
        await expect(page.locator(`[data-object-name="${name}"]`).first(), reducedMotion).toBeAttached({ timeout: 60_000 });
        await expect(page.locator(`[data-object-name="${name === "reviewDrawn" ? "reviewDrawnCalm" : "reviewDrawn"}"]`), reducedMotion).toHaveCount(0);
      } finally {
        await context.close();
      }
    }
  });

  test("under the cold open, in each pass where Ljós's bar is the longest native one, its load is said once, in the load copy's words", async ({ browser }) => {
    const R = await import("../bundle/Site/logic/review.ts");
    const { context, page } = await live(browser);
    try {
      const open = review.metrics.find(({ id }) => id === "open");
      const chart = page.getByRole("region", { name: open.label, exact: true });
      const shown = R.pickedOf(review, DEFAULT);
      const passes = page.getByRole("group", { name: "Pass", exact: true });
      let said = 0;
      for (const pass of review.passes) {
        await passes.getByRole("radio", { name: pass.label, exact: true }).click();
        await expect(passes.getByRole("radio", { name: pass.label, exact: true })).toHaveAttribute("aria-checked", "true");
        const want = R.ljosLoadIn(shown, open, pass.id) ? [flat(copy.ljos_load_cause)] : [];
        if (want.length > 0) said++;
        await expect.poll(async () => (await shownText(chart, '[data-object-name="reviewLjosLoad"]')).map(flat), pass.id).toEqual(want);
        expect((await shownText(page, '[data-object-name="reviewLjosLoad"]')).map(flat), `${pass.id}: once on the page`).toEqual(want);
      }
      // Ljós's list comes last in every pass the review holds.
      expect(said).toBe(review.passes.filter((pass) => R.shownIn(shown, open, pass.id)).length);
      // The notes' cause stands only in "How this pass was measured",
      // which is closed: nothing under the charts quotes it.
      expect(await shownText(page, '[data-object-name="reviewCause"]')).toEqual([]);
      await expect(page.locator('[data-object-name="reviewChart"] [data-object-name="reviewCause"]')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test.describe("the tabs", () => {
  // A tablist's keys: a press chooses a tab and gives it the keys, so the
  // arrows go on from it; the page's focus comes with Tab (the runtime
  // moves it on keys and from inside the app, as the live app's tabs on
  // the home page do). Only the chosen tab is a Tab stop: Tab leaves the
  // list from it and Shift+Tab comes back to it; then the arrows, Home and
  // End choose and focus, round past either end.
  async function keys(page, list) {
    const tabs = list.getByRole("tab");
    const count = await tabs.count();
    expect(count).toBeGreaterThan(1);
    await tabs.first().click();
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Tab");
    const inside = await list.evaluate((node) => node.contains(document.activeElement));
    expect(inside, "one Tab stop: Tab leaves the list").toBe(false);
    await page.keyboard.press("Shift+Tab");
    await expect(tabs.nth(1), "Shift+Tab comes back to the chosen tab").toBeFocused();
    await page.keyboard.press("End");
    await expect(tabs.nth(count - 1)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.nth(count - 1)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.nth(count - 1)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.nth(count - 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(tabs.first()).toBeFocused();
  }

  test("a Feature tablist, then an Entry tablist of the picked entries, one whole path at a time", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      const features = page.getByRole("tablist", { name: "Feature", exact: true });
      const entries = page.getByRole("tablist", { name: "Entry", exact: true });
      for (const feature of review.features) {
        await features.getByRole("tab", { name: feature.label, exact: true }).click();
        // One tab a folder: its first picked entry's, the others of it
        // named under its path.
        const dirOf = (id) => review.frameworks.find((one) => one.id === id).dir;
        const withPath = inOrder(DEFAULT).filter((id, at, all) => all.findIndex((other) => dirOf(other) === dirOf(id)) === at && review.frameworks.some((other) => other.dir === dirOf(id) && feature.paths[other.id] !== undefined));
        const tabs = await entries.getByRole("tab").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label") ?? one.textContent.trim()));
        expect(tabs, feature.id).toEqual(withPath.map(named));
        await expect(page.locator('[data-object-name="reviewPath"]').filter({ visible: true }), feature.id).toHaveCount(withPath.length > 0 ? 1 : 0);
        for (const id of withPath.slice(0, 2)) {
          await entries.getByRole("tab", { name: named(id), exact: true }).click();
          const path = page.locator('[data-object-name="reviewPath"]').filter({ visible: true });
          const dir = review.frameworks.find((one) => one.id === id).dir;
          const steps = feature.paths[id] ?? feature.paths[review.frameworks.find((one) => one.dir === dir && feature.paths[one.id] !== undefined).id];
          const titles = await path.getByRole("heading", { level: 4 }).evaluateAll((all) => all.map((one) => one.textContent));
          expect(titles.map(flat), `${feature.id} ${id}`).toEqual(steps.map((step) => flat(`${step.step} ${step.file}:${step.lines.replace("-", "–")}`)));
          const links = await path.locator('[data-object-name="reviewWhere"] a').evaluateAll((all) => all.map((one) => one.getAttribute("href")));
          expect(links, `${feature.id} ${id}`).toEqual(steps.map(({ href }) => href));
        }
      }
      await keys(page, features);
      await keys(page, entries);
    } finally {
      await context.close();
    }
  });

  // A key held with Alt, Ctrl or Cmd is the browser's, not the tabs':
  // Alt+Right its Forward, Ctrl+PageDown its next tab, Ctrl+Home a page's
  // top (#360). The chosen tab stays; the arrow alone still chooses.
  test("a tablist leaves a key held with Alt, Ctrl or Cmd to the browser", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      const tabs = page.getByRole("tablist", { name: "Feature", exact: true }).getByRole("tab");
      await tabs.first().click();
      await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
      await leaves(page, ["Alt+ArrowRight", "Meta+ArrowRight", "Control+ArrowLeft", "Control+PageDown", "Control+End", "Meta+Home"], "the Feature tabs");
      await expect(tabs.first(), "the first tab stays chosen").toHaveAttribute("aria-selected", "true");
      expect(await took(page, "ArrowRight"), "Right alone is the tabs'").toBe(true);
      await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    } finally {
      await context.close();
    }
  });

});

// Each framework's card holds its picked entries, and its section at
// the page's foot its words, every picked framework's at once, the
// checkboxes deciding which.
test.describe("each framework's card and words", () => {
  test("every picked framework's section at the foot holds its words at once, its heading linking its site", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      // No tabs choose a framework: every picked one's words stand.
      await expect(page.getByRole("tablist", { name: "Framework", exact: true })).toHaveCount(0);
      await expect.poll(() => worded(page)).toEqual(familiesOf(DEFAULT).map(({ name }) => name));
      for (const family of familiesOf(DEFAULT)) {
        const card = page.locator('[data-object-name="reviewFramework"]').filter({ visible: true }).and(page.getByRole("group", { name: family.name, exact: true }));
        await expect(card, family.id).toBeVisible();
        // A family given only pros and cons (from the prose) has no
        // copy words: the page lays them over empty ones, as here.
        const words = { blurb: "", model: "", ecosystem: "", building: "", fits: "", does_not_do: [], ...family.words };
        const text = flat((await card.textContent()) ?? "");
        for (const part of ["blurb", "model", "ecosystem", "building", "fits"]) expect(text, `${family.id} ${part}`).toContain(flat(words[part]));
        // Gaps with their reasons stand in for the old list, which shows
        // only where a family has none.
        if (family.gaps?.length > 0) for (const gap of family.gaps) expect(text, `${family.id} gap`).toContain(flat(gap.text));
        else for (const item of words.does_not_do) expect(text, `${family.id} does not do`).toContain(flat(item));
        const url = review.frameworks.find(({ id }) => id === family.entries[0]).url;
        await expect(card.getByRole("heading", { level: 3 }).getByRole("link"), family.id).toHaveAttribute("href", url);
        expect(text.match(/\d\s*(?:ms|MB|MiB|kB|%)/u), family.id).toBeNull();
        expect(text.match(/qt[- ]compatib/iu), family.id).toBeNull();
      }
      // Ljós's section says how it reads its files, in the review's
      // data's own sentence, whatever that says.
      const files = review.frameworks.find(({ id }) => id === "ljos").summary.split(/(?<=\.)\s+/u).find((sentence) => /\bfiles?\b/u.test(sentence) && !/\d\s*(?:ms|MB|MiB|kB|%)/u.test(sentence));
      expect(files, "the data says how Ljós reads its files").toBeDefined();
      const card = page.locator('[data-object-name="reviewFramework"]').filter({ visible: true }).and(page.getByRole("group", { name: "Ljós", exact: true }));
      expect(flat((await card.textContent()) ?? "")).toContain(flat(files));
    } finally {
      await context.close();
    }
  });

  // A reader checks some and unchecks others: after each, a card with its
  // words for every framework a checked box names, and the cards' entries
  // the checked boxes, no more and no fewer.
  test("checking and unchecking several shows every picked framework's card and words, the counts the checked boxes", async ({ browser }) => {
    const { context, page } = await live(browser);
    try {
      let picked = [...DEFAULT];
      const toggle = async (id) => {
        const box = picker(page).getByRole("checkbox", { name: named(id), exact: true });
        const was = (await box.getAttribute("aria-checked")) === "true";
        await box.click();
        await expect(box, id).toHaveAttribute("aria-checked", was ? "false" : "true");
        picked = was ? picked.filter((one) => one !== id) : [...picked, id];
      };
      const steps = ["iced", "leptos", "slint", "sycamore", "egui", "qtquick"];
      for (const id of steps) {
        await toggle(id);
        const want = inOrder(picked);
        expect(await checked(page), `after ${id}`).toEqual(want.map(named));
        await expect.poll(() => carded(page), `entries after ${id}`).toEqual(want.map(named));
        await expect.poll(() => worded(page), `words after ${id}`).toEqual(familiesOf(want).map(({ name }) => name));
        const cards = await page.locator('[data-object-name="reviewCard"]').filter({ visible: true }).count();
        expect(cards, `cards after ${id}`).toBe(familiesOf(want).length);
      }
      expect(picked.length, "the walk ends with several picked").toBeGreaterThan(DEFAULT.length - 2);
    } finally {
      await context.close();
    }
  });
});

test.describe("the pictures", () => {
  test("each tile lists what its entry could not render, one borrows another's pictures, and one with none is named under the grid", async ({ browser }) => {
    const { context, page } = await live(browser, { at: `${route}?compare=${ALL.join(",")}` });
    try {
      const tiles = await page.locator('[data-object-name="reviewShotCard"]').evaluateAll((all) =>
        all.map((card) => ({
          name: card.getAttribute("aria-label"),
          cannot: [...card.querySelectorAll('[data-object-name="reviewNotRendered"]')].map((one) => one.textContent),
          from: card.querySelector('[data-object-name="reviewShotsFrom"]')?.textContent ?? "",
          src: card.querySelector("img")?.getAttribute("src") ?? "",
        })),
      );
      const pictured = review.frameworks.filter((one) => (one.shots ?? []).length > 0 || one.shotsFrom !== undefined);
      expect(tiles.map(({ name }) => name)).toEqual(pictured.map(({ name }) => name));
      for (const tile of tiles) {
        const one = review.frameworks.find(({ name }) => name === tile.name);
        const family = review.families.find(({ entries }) => entries.includes(one.id));
        const items = family.words?.not_rendered ?? [];
        expect(tile.cannot.map(flat), one.id).toEqual(items.map(flat));
      }
      const jit = tiles.find(({ name }) => name === named("qtquick-jit"));
      expect(jit.src).toContain("/screenshots/qtquick/");
      expect(flat(jit.from)).toContain(review.frameworks.find(({ id }) => id === "qtquick-jit").shotsNote);
      const none = review.frameworks.filter((one) => (one.shots ?? []).length === 0 && one.shotsFrom === undefined);
      expect(none.map(({ id }) => id)).toContain("dioxus-native");
      const lines = await shownText(page, '[data-object-name="reviewNoPictures"]');
      expect(lines.map(flat)).toEqual(none.map((one) => flat(`${one.name}: ${one.noShot}`)));
      expect((await page.locator("#app").textContent()).match(/no picture:/u)).toBeNull();
    } finally {
      await context.close();
    }
  });
});

test.describe("the page's addresses", () => {
  test("a section's heading, opened at its anchor, stands wholly below the header", async ({ browser }) => {
    for (const anchor of ["the-numbers", "the-code"]) {
      const { context, page } = await live(browser, { at: `${route}#${anchor}` });
      try {
        await page.waitForTimeout(800);
        const placed = await page.evaluate((name) => {
          const mark = document.querySelector(`a[name="${name}"]`);
          const heading = mark?.closest('[role="heading"]');
          // The site's header: the region at the window's top, named
          // the site's name.
          const header = [...document.querySelectorAll('[role="region"][aria-label="Ljós"]')].find((one) => Math.abs(one.getBoundingClientRect().top) < 1);
          if (!heading || !header) return null;
          return { top: heading.getBoundingClientRect().top, below: header.getBoundingClientRect().bottom, bottom: heading.getBoundingClientRect().bottom, height: innerHeight };
        }, anchor);
        expect(placed, anchor).not.toBeNull();
        expect(placed.top, `${anchor} under the header`).toBeGreaterThanOrEqual(placed.below);
        expect(placed.bottom, `${anchor} in the window`).toBeLessThanOrEqual(placed.height);
      } finally {
        await context.close();
      }
    }
  });
});
