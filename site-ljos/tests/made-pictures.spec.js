// Every picture the site ships says where it came from (pictures.json),
// and the ones the site draws of its own demos are what the build they
// ship with draws (features/pictures.feature). A picture whose demo,
// frame or tokens have changed since it was drawn is stale: it shows a
// demo that is no longer there. `mise run site:pictures` draws them
// again; its --check compares the pixels, which this spec, reading only
// files, leaves to it.
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { digestOf, drawnByAnother, inputsOf, readManifest, recipes, shippedPictures, shots, siteRoot } from "../scripts/made-pictures.mjs";

const manifest = readManifest();
const made = manifest.made ?? {};
const external = manifest.external ?? {};
const AGAIN = "draw it again with `mise run site:pictures`, look at it, and commit it with pictures.json";

test("every picture the site ships is in the manifest once, made or external", () => {
  const listed = [...Object.keys(made), ...Object.keys(external)];
  const shipped = shippedPictures();
  expect(
    shipped.filter((file) => !listed.includes(file)),
    "pictures the build copies that pictures.json does not say the source of",
  ).toEqual([]);
  expect(
    listed.filter((file) => !shipped.includes(file)),
    "pictures.json lists pictures the site does not ship",
  ).toEqual([]);
  expect(
    Object.keys(made).filter((file) => file in external),
    "pictures listed both as made and as external",
  ).toEqual([]);
});

// The build copies the showcase's media as a tree (scripts/build.mjs,
// writeShared), so a file in a folder of it ships as one beside it does.
test("the pictures the site ships are every file the build copies, a nested one too", () => {
  const fixture = fileURLToPath(new URL("./fixtures/shipped-pictures", import.meta.url));
  expect(shippedPictures(fixture)).toEqual(["bundle/Showcase/media/clips/nested.webm", "bundle/Showcase/media/top.webp", "bundle/assets/demo-x.webp"]);
});

// --check compares pixels only between pictures one Chromium drew: another
// one's renderer rounds otherwise, so a new Playwright would fail every
// picture as drift without saying why. It says why, once, and still fails.
test("a check in another Chromium than drew the pictures fails once, naming both and the redraw", () => {
  const { chromium, renderer } = Object.values(made)[0].drawn;
  expect(drawnByAnother(made, { chromium, renderer }), "the pictures were all drawn by one Chromium").toBeNull();
  const newer = drawnByAnother(made, { chromium: "999.0.1.2", renderer });
  expect(newer).toContain(`Chromium ${chromium}`);
  expect(newer).toContain("Chromium 999.0.1.2");
  expect(newer).toContain("mise run site:pictures");
  const other = drawnByAnother(made, { chromium, renderer: "a renderer of another machine" });
  expect(other).toContain(renderer);
  expect(other).toContain("a renderer of another machine");
});

test("every picture of the site's own demos is made by the task", () => {
  expect(
    shots.map(({ file }) => file).filter((file) => !(file in made)),
    `demo pictures the task draws that pictures.json has no drawing of: ${AGAIN}`,
  ).toEqual([]);
  expect(
    Object.keys(made).filter((file) => !shots.some((shot) => shot.file === file)),
    "pictures.json lists as made pictures no recipe in scripts/made-pictures.mjs draws",
  ).toEqual([]);
});

test("a made picture names the commit, the ljos-ui pin and the recipe it was drawn from", () => {
  for (const [file, entry] of Object.entries(made)) {
    expect(recipes.map(({ name }) => name), `${file}'s recipe`).toContain(entry.recipe);
    expect(entry.drawn?.commit, `${file} names the commit it was drawn at`).toMatch(/^[0-9a-f]{40}$/);
    expect(entry.drawn?.ljosUi, `${file} names the ljos-ui pin it was drawn at`).toMatch(/^[0-9a-f]{40}$/);
    expect(entry.drawn?.renderer, `${file} names what drew it`).toBeTruthy();
    expect(entry.tolerance, `${file}'s tolerance is a share of its pixels`).toBeGreaterThan(0);
    expect(entry.tolerance).toBeLessThan(0.1);
  }
});

test("a made picture is the file the manifest says it is", () => {
  const changed = Object.entries(made)
    .filter(([file, entry]) => digestOf(join(siteRoot, file)) !== entry.digest)
    .map(([file]) => file);
  expect(changed, `pictures changed since they were drawn (by hand, or by another tool): ${AGAIN}`).toEqual([]);
});

test("no made picture is stale: nothing it was drawn from has changed since", () => {
  const stale = [];
  for (const [file, entry] of Object.entries(made)) {
    const recipe = recipes.find(({ name }) => name === entry.recipe);
    if (!recipe) continue;
    const now = inputsOf(recipe);
    const was = entry.from ?? {};
    const moved = [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((input) => now[input] !== was[input]);
    if (moved.length) stale.push(`${file}: ${moved.join(", ")} changed since it was drawn`);
  }
  expect(stale, `stale pictures; for each, ${AGAIN}`).toEqual([]);
});

test("an external picture names its program's repository, the commit and the date it was captured", () => {
  for (const [file, entry] of Object.entries(external)) {
    expect(entry.program, `${file} names the program it shows`).toBeTruthy();
    expect(entry.repository, `${file} names its program's repository`).toMatch(/^[\w.-]+\/[\w.-]+$/);
    expect(entry.captured, `${file} says when it was captured`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entry.how, `${file} says how it was made`).toBeTruthy();
    // A commit nobody recorded is said to be unknown, never made up.
    if (entry.commit === null) expect(entry.note, `${file} says why its commit is not known`).toBeTruthy();
    else expect(entry.commit, `${file}'s commit`).toMatch(/^[0-9a-f]{7,40}$/);
  }
});
