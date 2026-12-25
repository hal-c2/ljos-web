// ljos.dev as prerendered Ljós pages: the docs of the pinned ljos-ui
// revision (the same `site/ljos-ui.sha` the Astro site builds from),
// read as a Markdown content source, written into the bundle beside
// the hand-written shell, and built once — every route its own
// prerendered page. The Astro `site/` is untouched and keeps
// deploying; this writes `site-ljos/dist/` and nothing else serves
// or ships it yet.
//
// DECISION: the docs come from the checkout `LJOS_DOCS_DIR` names, as
// the Astro build's sync-docs has it (scripts/docs-dir.mjs). The tasks
// and CI fetch ljos-ui at the pin and say where they put it.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { docsDir } from "../../scripts/docs-dir.mjs";
import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
import { highlight, inline, readMarkdownSite } from "ljos-web/markdown";
import { askedJobs, buildSite, importsOf as importsOfBundle, pooled, readsImports } from "ljos-web/site";
import { measureIn } from "ljos-web/measure";
import { checkExamplesAll, hashExample, loadHarnesses, loadPrerenders, pruneCache, renderPrerenders, siteFiles } from "ljos-web/codeblocks";
import { assemble, packGiven, qtQml, tagged } from "ljos-web/codeblocks/parse";
import { listedTwice, placeExamples, pointerWords, shownListings } from "ljos-web/codeblocks/place";
import { kernelNamed } from "ljos-web/vite";
import { packRich } from "ljos-web/codeblock/rich";
import * as Pro from "./pro.mjs";
import * as Play from "./play.mjs";
import { writeCharts } from "./charts.mjs";
import { shellScripts } from "./shell-scripts.mjs";
import { giveFiles, readGiven } from "../../site/scripts/codeblock-files.mjs";
import { keysByHash, listedEverywhere, liveOutcome, madeNews, pageOfRoute, pageRecords, readLedger, saysEverywhere } from "../../site/scripts/codeblocks-ledger.mjs";
import { drawPictures, shipsDark, stagesOf, verdictKey } from "./pictures.mjs";
import { componentsDir, pinned } from "./components-dir.mjs";
import { ljosUiDir, ljosUiRev } from "./ljos-ui-dir.mjs";
import { exampleLink, ljosPlayDir, ljosPlayRev } from "./ljos-play-dir.mjs";
import { moduleFiles, readCatalogue, writeComponents } from "./components.mjs";
import { earlyFace, faces } from "./faces.mjs";
import * as Cards from "../bundle/Site/logic/components.ts";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Where the site stands below its address's root: `/` at a domain of
// its own, `/ljos-web/` as a project's github.io pages. Every asset a
// page asks for is relative already; what the base decides is where a
// route the site names from its root goes: the shell's `Content` says
// it, so every link a page prerenders already has its address
// (`nav.js`), and each page's head says it too.
const base = process.env.LJOS_SITE_BASE ?? "/";
if (!/^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(base)) {
  console.error(`site-ljos: LJOS_SITE_BASE is ${JSON.stringify(base)}; it is a path that starts and ends with "/" (such as "/" or "/ljos-web/")`);
  process.exit(1);
}
// DECISION (site3 deploy): ljos.dev is the site's canonical home, so
// every build names each page's address there, the github.io preview
// at its project path too: origin + route, never origin + base +
// route. One constant, so a page's canonical link, its og:url, the
// sitemap and robots.txt cannot disagree.
const origin = process.env.LJOS_SITE_ORIGIN ?? "https://ljos.dev";
if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(origin)) {
  console.error(`site-ljos: LJOS_SITE_ORIGIN is ${JSON.stringify(origin)}; it is a scheme and host with no path or trailing "/" (such as "https://ljos.dev")`);
  process.exit(1);
}
const repo = resolve(here, "..");
const bundle = join(here, "bundle");
const out = join(here, "dist");

const docs = docsDir("site-ljos");
// The package the /components/ page shows (scripts/components-dir.mjs):
// a checkout LJOS_COMPONENTS_DIR names, else the pinned commit, fetched.
const components = componentsDir("site-ljos");
const catalogue = readCatalogue(components);
// The commit the page says it shows: the checkout's own, else the pin.
let componentsRev = pinned();
if (process.env.LJOS_COMPONENTS_DIR) {
  try {
    componentsRev = execSync("git rev-parse HEAD", { cwd: components, encoding: "utf8" }).trim();
  } catch { /* not a git checkout: the pin it stands for */ }
}
// The apps the pro demos run (bundle/Demos/pro.json): ljos-ui's own
// examples, from the checkout LJOS_UI_DIR names, else the commit
// site-ljos/ljos-ui.sha pins, fetched (scripts/ljos-ui-dir.mjs), and
// placed into bundle/Demos/<dir> before anything reads them. Nothing of
// them is kept in this repository.
const ljosUi = ljosUiDir("site-ljos");
const ljosUiCommit = ljosUiRev(ljosUi);
Pro.placeDemos(ljosUi);
// What the showcase's Snail Post runs on: ljos-play's module and example,
// from the checkout LJOS_PLAY_DIR names, else the commit
// site-ljos/ljos-play.sha pins, fetched (scripts/ljos-play-dir.mjs), and
// placed into bundle/LjosPlay/ and bundle/Showcase/play/ before anything
// reads them (scripts/play.mjs). Nothing of them is kept here either.
const ljosPlay = ljosPlayDir("site-ljos");
const ljosPlayCommit = ljosPlayRev(ljosPlay);
Play.placePlay(ljosPlay);
// Each card's live block (Site/ComponentCard.ljos), by component: its
// code as first shown, checked and run here as a docs example is.
const componentsLive = {};

// The sections and their sidebar words are the Astro site's, so the
// two sites name the same map.
const SECTIONS = [
  { id: "start", label: "Start" },
  { id: "ui", label: "User interface" },
  { id: "controls", label: "Controls" },
  { id: "data", label: "Data and input" },
  { id: "language", label: "Language" },
  { id: "quality", label: "Quality" },
  { id: "rust", label: "Rust" },
];
const site = readMarkdownSite({ dir: docs, sections: SECTIONS });
const qmlc = process.env.QMLC ?? join(repo, "target/debug/qmlc");

// Live code blocks (docs/LJOS_WEB.md A27), without remark, as that
// section has a Ljós-page site use them: assemble each page's fences
// into examples, hold every one that claims to run to compiling and
// running at build time, and give the ones that do to the shell as
// live blocks — code beside its running result, the result
// prerendered to a picture for the page as first written and for a
// reader with no script, then mounted live in the page. An example
// that does not compile or run and never claimed to stays plain
// code and is counted; the site never shows a block as live that
// is not.
const harnesses = loadHarnesses(join(docs, "harness"));
const siteHeld = siteFiles(join(docs, "files"));
const liveAt = new Map(); // a page's code block -> its live payload
// A page's code block an example took out of the flow: null where the
// figure beside it stands for it, a line naming its tab where prose
// stood between them (`placeExamples` in ljos-web/codeblocks/place).
const unlisted = new Map();
// A page's fenced blocks as the fence contract reads them, each with
// the page's block it was read from.
const fencesOf = (page) =>
  page.blocks
    .filter((block) => block.kind === "code")
    .map((block) => ({
      lang: block.lang,
      code: block.code,
      line: block.line ?? 0,
      ...(block.harness ? { harness: block.harness } : {}),
      ...(block.file ? { file: block.file } : {}),
      ...(block.group ? { group: block.group } : {}),
      ...(block.files ? { files: block.files } : {}),
      ...(block.before ? { before: true } : {}),
      of: block,
    }));
// Each page's fences and examples, assembled once: the Qt marks below
// read them in either build, and the web build's prerenders after.
const assembled = new Map();
for (const page of site.pages) {
  const said = fencesOf(page);
  if (said.length) assembled.set(page, { said, examples: assemble(said, { harnesses, files: siteHeld }).examples });
}
// The code blocks that are Qt's QML (`qtQml`), whose cards say so:
// live or plain, and on the desktop's build too, where nothing runs.
const qtAt = new Set();
for (const { examples } of assembled.values())
  for (const example of examples) if (qtQml(example)) for (const fence of example.blocks) qtAt.add(fence.of);
// For the desktop (`mise run site:native`): LJOS_SITE_NATIVE names a
// directory, and the build writes only what the bundle reads as it runs
// (the generated QML beside the shell) and each docs page's reading
// under it, then stops. Nothing is pictured or prerendered, so it needs
// neither qmlc nor a browser; the docs' examples are shown as code, as
// the desktop has no in-page compiler to make them live yet.
const native = process.env.LJOS_SITE_NATIVE ? resolve(process.env.LJOS_SITE_NATIVE) : null;
if (!native) {
  const gathered = [];
  const onPages = [];
  const given = readGiven();
  for (const [page, { said, examples }] of assembled) {
    giveFiles(pageOfRoute(page.route), said, examples, given);
    onPages.push({ page: pageOfRoute(page.route), held: page, fences: said, examples });
    for (const example of examples) gathered.push({ page, example });
  }
  // One stamp's answers to a directory, and this site is built on
  // either kernel: the default's stand at the top, another's beside
  // them, so neither build drops or makes again what the other made.
  const kernel = kernelNamed();
  const cacheDir = kernel === kernelNamed({}) ? join(here, ".codeblock-prerenders") : join(here, ".codeblock-prerenders", kernel);
  // What the build spends before it makes anything, said beside the
  // count: on a CI runner this was minutes, one compiler and one
  // picture after another.
  const phases = [];
  const timed = async (name, work) => {
    const start = performance.now();
    const result = await work();
    phases.push(`${name} ${Math.round(performance.now() - start)} ms`);
    return result;
  };
  const checked = await timed(`${gathered.length} examples checked`, () => checkExamplesAll(gathered.map(({ example }) => example), { qmlc }));
  // An example is its hash: one on two pages is made once, and what is
  // said of the copy made is said of every place it stands.
  const refused = new Map(checked.map(({ example, diagnostics }) => [hashExample(example), diagnostics]));
  // As in site/scripts/codeblock-prerenders.mjs: an example the ledger
  // lists everywhere it stands is plain by the docs' own word.
  // The fixture's docs are not the ledger's (LJOS_CODEBLOCKS_LEDGER=none).
  const ledger = process.env.LJOS_CODEBLOCKS_LEDGER === "none" ? readLedger("") : readLedger();
  const keysOf = keysByHash(onPages, hashExample);
  const named = (example) => (keysOf.get(hashExample(example)) ?? []).join(", ");
  const mustRun = ({ example }) => example.blocks.some(tagged) && !listedEverywhere(keysOf.get(hashExample(example)) ?? [], ledger);
  const claimed = checked.filter(mustRun);
  if (claimed.length) {
    console.error(`site-ljos: ${claimed.length} example(s) claim to run and do not compile:`);
    for (const { example, diagnostics } of claimed) console.error(`  ${named(example)}:\n    ${diagnostics.join("\n    ")}`);
    process.exit(1);
  }
  const runnable = gathered.filter(({ example }) => !refused.has(hashExample(example)));
  const { manifest, failures } = await timed("examples prerendered", () => renderPrerenders(runnable.map(({ example }) => example), { cacheDir, qmlc, checked: true, dark: true }));
  // As in site/scripts/codeblock-prerenders.mjs: what a live example
  // said as it was made is news unless the ledger says it is the
  // page's point, and the example does not run as far as a reader is
  // concerned. One that claims to run and refused in the dark has not
  // run for a dark reader: that is news too (madeNews).
  for (const { example } of runnable) {
    const hash = hashExample(example);
    const news = madeNews(manifest[hash], { claimed: mustRun({ example }), logs: saysEverywhere(keysOf.get(hash) ?? [], ledger) });
    if (news.length) failures.push({ example, diagnostics: news });
  }
  const unrun = new Map(failures.map(({ example, diagnostics }) => [hashExample(example), diagnostics]));
  const claimedUnrun = failures.filter(mustRun);
  if (claimedUnrun.length) {
    console.error(`site-ljos: ${claimedUnrun.length} example(s) claim to run and did not run:`);
    for (const { example, diagnostics } of claimedUnrun) console.error(`  ${named(example)}:\n    ${diagnostics.join("\n    ")}`);
    process.exit(1);
  }
  const prerendered = loadPrerenders(cacheDir);
  const live = runnable.filter(({ example }) => !unrun.has(hashExample(example)) && prerendered[hashExample(example)]?.html);
  // A picture of each live example's prerendered result, drawn by
  // the browser from the prerender's own HTML, cached by hash: the
  // stage a reader without script (and every reader, before the
  // live mount) is shown.
  const pictures = join(bundle, "Examples");
  rmSync(pictures, { recursive: true, force: true });
  mkdirSync(pictures, { recursive: true });
  // A picture is the prerender's, as this browser draws it, on the
  // window's paper (tokens.js `paper`): one for each scheme, each from
  // the prerender made in it, so a dark page's window holds the app as
  // it runs in the dark, not a light card. The page's two renders still
  // share one tree (site.js's shareSchemes): each picture is its own
  // item, hidden in the other scheme. Kept under names that say how
  // each was made (the prerender's stamp, this browser, the paper
  // around it and the size an unsized root is given), so a cache kept
  // across builds never answers with one an older runtime or browser
  // drew, and a changed recipe draws again. The page names them by
  // their hash.
  const STAGES = stagesOf(tones());
  const UNSIZED = [320, 180];
  const drawnBy = createHash("sha256").update(`${chromium.executablePath()}\n${STAGES.light}\n${STAGES.dark}\n${UNSIZED}`).digest("hex").slice(0, 12);
  const kept = (hash, scheme = "light") =>
    `${hash.slice(0, 16)}${scheme === "dark" ? "-dark" : ""}-${createHash("sha256").update(`${prerendered[hash].stamp ?? ""}\n${drawnBy}`).digest("hex").slice(0, 12)}.png`;
  const SCHEMES = ["light", "dark"];
  // In which schemes an example's picture is empty (pictures.mjs): one whose
  // point is what it logs, or one that waits for the reader before it
  // draws. Its window says so there rather than stand empty. Known as
  // each picture is drawn, and kept beside them, by picture.
  const blankFile = join(cacheDir, "blank.json");
  let blankWas = {};
  try {
    blankWas = JSON.parse(readFileSync(blankFile, "utf8"));
  } catch {
    blankWas = {};
  }
  const blank = {};
  const judged = (verdict) => SCHEMES.every((scheme) => typeof verdict?.[scheme] === "boolean");
  const shots = live.filter(({ example }) => {
    const hash = hashExample(example);
    return SCHEMES.some((scheme) => !existsSync(join(cacheDir, kept(hash, scheme)))) || !judged(blankWas[verdictKey(kept(hash))]);
  });
  for (const { example } of live) {
    const key = verdictKey(kept(hashExample(example)));
    if (judged(blankWas[key])) blank[key] = blankWas[key];
  }
  if (shots.length) {
    // A few pages of one browser, each drawing its share: one page drew
    // every picture in turn, and each waited on the last's layout and
    // capture. Few, not one per core: they share the browser's GPU and
    // compositor processes, which a dozen pages only queue on.
    const pages = Math.max(1, Math.min(shots.length, 4, askedJobs(process.env, "LJOS_SITE_JOBS") ?? 4));
    await timed(`${shots.length} pictures drawn on ${pages} pages`, async () => {
      const browser = await chromium.launch();
      try {
        const free = await Promise.all(Array.from({ length: pages }, () => browser.newPage()));
        await pooled(
          shots.map(({ example }) => async () => {
            const page = free.pop();
            try {
              const hash = hashExample(example);
              // A root that gave itself no size prerenders at none: the
              // stage's own size is the picture's then, as in QML below.
              const width = prerendered[hash].width > 0 ? prerendered[hash].width : UNSIZED[0];
              const height = prerendered[hash].height > 0 ? prerendered[hash].height : UNSIZED[1];
              const { html, htmlDark } = prerendered[hash];
              const to = Object.fromEntries(SCHEMES.map((scheme) => [scheme, join(cacheDir, kept(hash, scheme))]));
              const drawn = await drawPictures(page, { html, htmlDark, width, height, stages: STAGES, to });
              blank[verdictKey(kept(hash))] = drawn.blank;
            } finally {
              free.push(page);
            }
          }),
          pages,
        );
      } finally {
        await browser.close();
      }
    });
  }
  writeFileSync(blankFile, `${JSON.stringify(blank, null, 2)}\n`);
  // Pictures an older runtime or browser drew are never shown again.
  pruneCache(cacheDir, {
    keep: new Set(live.flatMap(({ example }) => SCHEMES.map((scheme) => kept(hashExample(example), scheme)))),
    pattern: /^[0-9a-f]{16}(-dark)?-[0-9a-f]{12}\.png$/,
  });
  const payloads = new Map(); // a pictured example -> its live payload
  for (const { example } of live) {
    const hash = hashExample(example);
    const picture = `${hash.slice(0, 16)}.png`;
    const [keptLight, keptDark] = SCHEMES.map((scheme) => join(cacheDir, kept(hash, scheme)));
    if (!existsSync(keptLight)) continue;
    cpSync(keptLight, join(pictures, picture));
    // A picture that is the same in both schemes is one file.
    const ownDark = existsSync(keptDark) && shipsDark({ light: readFileSync(keptLight), dark: readFileSync(keptDark) });
    const pictureDark = ownDark ? `${hash.slice(0, 16)}-dark.png` : undefined;
    if (pictureDark) cpSync(keptDark, join(pictures, pictureDark));
    const width = prerendered[hash].width > 0 ? prerendered[hash].width : 320;
    const height = prerendered[hash].height > 0 ? prerendered[hash].height : 180;
    // Where it stands is the page's to say, once all its examples
    // are known (below).
    payloads.set(example, {
      hash: hash.slice(0, 16),
      entry: example.entry,
      before: example.before,
      ...(qtQml(example) ? { qt: true } : {}),
      ...(example.harness ? { harness: example.harness, harnessTemplate: example.harnessTemplate, harnessFile: example.harnessFile } : {}),
      // Each file highlighted as its fence is: what the editor shows
      // until the reader is in it.
      display: example.display.map((file) => ({ ...file, rich: packRich(highlight(file.code, file.lang ?? "qml")) })),
      ...(example.given ? { given: packGiven(example.given) } : {}),
      picture,
      ...(pictureDark ? { pictureDark } : {}),
      ...(blank[verdictKey(kept(hash))]?.light ? { blank: true } : {}),
      ...(blank[verdictKey(kept(hash))]?.dark ? { blankDark: true } : {}),
      width,
      height,
      // What it said as it was made: the first lines of its values
      // strip, before a reader runs it.
      ...(prerendered[hash].logged?.length ? { logged: prerendered[hash].logged } : {}),
    });
  }
  // Each page shows each listing once: an example stands at its entry
  // fence in place of the run of its fences beside it, a fence of one
  // of its files that prose stands apart from becomes a line naming the
  // tab that holds it, and a plain listing of a file a tabbed example
  // holds, the same code, goes. The pages where that took a listing
  // out, with what they showed before and after, are in listings.json
  // beside the report.
  const placings = [];
  for (const { held, fences, examples } of onPages) {
    const figures = examples.filter((example) => payloads.has(example));
    if (figures.length === 0) continue;
    const slot = (fence) => ({ parent: held, index: held.blocks.indexOf(fence.of) });
    const { placed, warnings } = placeExamples(figures, fences, slot);
    for (const warning of warnings) console.warn(`site-ljos: ${held.route}: ${warning}`);
    for (const { example, at, replaces, points } of placed) {
      liveAt.set(at.of, payloads.get(example));
      for (const fence of replaces) if (fence !== at) unlisted.set(fence.of, null);
      for (const point of points) unlisted.set(point.fence.of, { kind: "para", rich: inline(pointerWords(point)) });
    }
    // What a reader saw before: every fence as code but each figure's
    // entry, and each figure's every file as a tab.
    const before = fences.length + figures.reduce((sum, example) => sum + example.display.length - 1, 0);
    const after = shownListings(placed, fences).length;
    if (after < before) placings.push({ route: held.route, before, after, pointers: placed.flatMap(({ points }) => points.map(({ name }) => name)) });
  }
  writeFileSync(join(cacheDir, "listings.json"), `${JSON.stringify(placings, null, 2)}\n`);
  const [before, after] = ["before", "after"].map((key) => placings.reduce((sum, page) => sum + page[key], 0));
  console.log(`site-ljos: ${before - after} listings shown twice taken out on ${placings.length} pages (${before} listings there before, ${after} after)`);
  // Every example, page by page, as it stands: what the suite holds
  // to the ledger of plain examples (site/scripts/codeblocks-ledger.mjs).
  const liveSet = new Set(live.map(({ example }) => example));
  const outcome = (example) => {
    const hash = hashExample(example);
    if (refused.has(hash)) return { state: "not compiling", diagnostics: refused.get(hash) };
    if (unrun.has(hash)) return { state: "not running", diagnostics: unrun.get(hash) };
    if (!liveSet.has(example)) return { state: "not running", diagnostics: ["no prerender was made"] };
    // Live, and drawn light in the dark, where only its dark making
    // refused: the record says what the dark said.
    return liveOutcome(prerendered[hash]);
  };
  const report = onPages.flatMap(({ page, fences, examples }) => pageRecords(page, fences, examples, outcome, tagged));
  writeFileSync(join(cacheDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);

  // The components' cards (/components/): each example in the file its
  // card shows and runs (Site/logic/components.ts), given the package
  // as an app is, compiled and run here. One that does not is the
  // package's to fix and stops the build: a card never shows code that
  // does not run. No picture is drawn: the card draws the component
  // itself beside the code. Their own directory, as renderPrerenders
  // keeps there only the examples it is given.
  {
    const given = moduleFiles(components);
    const pageData = { look: catalogue.look, components: catalogue.components.map((one) => ({ ...one, example: one.body })) };
    const singleton = catalogue.look?.singleton ?? "Look";
    const made = Cards.cards(pageData).map((card) => {
      const code = Cards.fileOf(card, [], [], singleton, Cards.WIDTH, Cards.HEIGHT);
      const { examples } = assemble([{ lang: "ljos", code, line: 0, file: "Main.ljos" }]);
      examples[0].given = { ...given };
      return { card, code, example: examples[0] };
    });
    const said = (list) => list.map(({ example, diagnostics }) => `  ${made.find((one) => one.example === example).card.id}:\n    ${diagnostics.join("\n    ")}`).join("\n");
    const refusedCards = await timed(`${made.length} component examples checked`, () => checkExamplesAll(made.map(({ example }) => example), { qmlc }));
    if (refusedCards.length) {
      console.error(`site-ljos: ${refusedCards.length} Ljos.Components example(s) at ${componentsRev} do not compile:\n${said(refusedCards)}`);
      process.exit(1);
    }
    const cardsDir = join(cacheDir, "components");
    const { manifest: cardsMade, failures: cardsFailed } = await timed("component examples run", () => renderPrerenders(made.map(({ example }) => example), { cacheDir: cardsDir, qmlc, checked: true, dark: true }));
    for (const { example } of made) {
      const news = madeNews(cardsMade[hashExample(example)], { claimed: true, logs: false });
      if (news.length) cardsFailed.push({ example, diagnostics: news });
    }
    if (cardsFailed.length) {
      console.error(`site-ljos: ${cardsFailed.length} Ljos.Components example(s) at ${componentsRev} do not run:\n${said(cardsFailed)}`);
      process.exit(1);
    }
    for (const { card, code, example } of made) {
      componentsLive[card.id] = {
        hash: hashExample(example).slice(0, 16),
        entry: example.entry,
        before: false,
        display: [{ name: "Main.ljos", code, lang: "ljos", rich: packRich(highlight(code, "ljos")) }],
        width: Cards.WIDTH,
        height: Cards.HEIGHT,
      };
    }
  }
  console.log(
    `site-ljos: ${live.length} live code blocks ` +
      `(${gathered.length - live.length} left plain: ${checked.length} not compiling, ${failures.length} not running)`,
  );
  console.log(`site-ljos: ${phases.join(", ")}`);
}

// A link the docs name from the site's root goes as far down as the
// base, written into the reading itself: a page's links are right
// before any script runs, and with none.
const rooted = (value) =>
  typeof value === "string"
    ? value.replace(/href="\/(?!\/)/g, `href="${base}`)
    : Array.isArray(value)
      ? value.map(rooted)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, rooted(inner)]))
        : value;

// Every route's title: the page's own, and the one a shell showing
// that route in place gives the tab. The shell is given only the
// titles of the site's own pages and what follows a docs page's, as
// the sidebar already names every docs page (`Nav.titled`): each
// page loads the shell, so a second list of every title would be in
// every page's first load.
const after = " — Ljós";
// The demos page's own name, which search.json lists it by too.
const demosTitle = "Live demos";
// The review's, the same.
const reviewTitle = "Totally biased review of mostly Rust UI frameworks";
// The charts', the same.
const chartsTitle = "Charts";
// The components page's, the same.
const componentsTitle = "Components";
// The light page's, the same.
const lightTitle = "How light a Ljós app is";
const own = {
  "/": "Ljós — software you can reshape while it runs",
  "/demos/": `${demosTitle}${after}`,
  "/showcase/": "Built with Ljós",
  // Every tab says whose site it is, the review's too.
  "/review/": `${reviewTitle}${after}`,
  "/charts/": `${chartsTitle}${after}`,
  "/components/": `${componentsTitle}${after}`,
  "/light/": `${lightTitle}${after}`,
};
// A step is lines cut from a file, so QML's may be an object's members
// with no object around them (a delegate's required properties), which
// the grammar reads as broken and marks with a squiggle. Such a step is
// coloured as the inside of an object, and only its own lines kept,
// where those lines say what it does. Any other step the grammar reads
// as broken (TypeScript cut from the middle of a function) is coloured
// roughly, as a language the grammar does not read is: a squiggle under
// a reader's code says it is wrong, and it is not.
function excerptRich(code, named) {
  // A Ljós file (.ljos) is read by the grammar that reads the dialect,
  // which names it as QML's.
  const lang = named === "ljos" ? "qml" : named;
  const plain = highlight(code, lang);
  if (!plain.includes("tok-invalid")) return plain;
  if (lang !== "qml") return highlight(code, "rough");
  const lines = highlight(`Item {\n${code}\n}`, lang).split("\n");
  const inner = lines.slice(1, -1).join("\n");
  const text = (html) => html.replace(/<[^>]*>/gu, "");
  return inner.includes("tok-invalid") || text(inner) !== text(plain) ? highlight(code, "rough") : inner;
}

// A step's code read back out of its packed colouring, as the page
// reads it (Site/logic/review.ts, codeOf): the marks taken out, then the
// escapes.
function plainOf(rich) {
  const escaped = rich.startsWith("\uE000") ? rich.slice(1).replace(/<[a-z]|>/gu, "") : rich.replace(/<[^>]*>/gu, "");
  // As Site/logic/review.ts's codeOf reads it back: where this misses
  // (an escape it does not undo), the step ships its code.
  return escaped.replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, "&");
}
// The framework review's data (bundle/Review/review.json): each step of
// each entry's path through a feature coloured as a code block's is,
// the same way the page's own code is, and shipped as its colouring
// alone where the code reads back out of it, so the review's module
// carries no step twice.
const review = (() => {
  const data = JSON.parse(readFileSync(join(bundle, "Review/review.json"), "utf8"));
  for (const feature of data.features) {
    for (const steps of Object.values(feature.paths)) {
      for (const step of steps) {
        step.rich = packRich(excerptRich(step.code, step.lang));
        if (plainOf(step.rich) === step.code) delete step.code;
      }
    }
  }
  return data;
})();
// What the review's first load leaves out, fetched once the page has come
// to life (Site/later.js, ReviewRest.ljos): every feature's code, what each
// entry is besides its card (how it is built, its MIME library, how it
// draws HTML, its pictures), and each family's words. The first load
// keeps the entries' cards, the page's copy and default pick, the charts
// and the code measures (tests/payload.spec.js).
const FIRST_LOAD = ["id", "name", "framework", "kind", "dir", "language", "version", "platform", "status", "compile", "compiled", "url", "folder", "run"];
const reviewLater = (() => {
  const later = { features: review.features, frameworks: {}, words: {} };
  delete review.features;
  for (const one of review.frameworks) {
    const rest = {};
    for (const [key, value] of Object.entries(one)) if (!FIRST_LOAD.includes(key)) rest[key] = value;
    later.frameworks[one.id] = rest;
  }
  review.frameworks = review.frameworks.map((one) => Object.fromEntries(FIRST_LOAD.filter((key) => key in one).map((key) => [key, one[key]])));
  // A family's pros, cons and gaps are its words' too (review-data.mjs
  // writes them beside the words), and come with them.
  const LATER_WORDS = ["pros", "cons", "gaps"];
  for (const family of review.families) {
    const words = { ...(family.words ?? {}) };
    for (const key of LATER_WORDS) if (family[key] !== undefined) words[key] = family[key];
    if (Object.keys(words).length > 0) later.words[family.id] = words;
    delete family.words;
    for (const key of LATER_WORDS) delete family[key];
  }
  return later;
})();
// The apps built with Ljós the showcase shows, as data, and the
// recordings and captures of each (bundle/Showcase).
const showcase = JSON.parse(readFileSync(join(bundle, "Showcase/products.json"), "utf8")).map(withEngine);
// The pro demos' pages are the site's own too (scripts/pro.mjs).
Object.assign(own, Pro.titles(Pro.demos, after));
const titles = {
  ...own,
  ...Object.fromEntries(site.pages.map((page) => [page.route, `${page.title}${after}`])),
};

// The reading: each docs page's own, carried in the props its route
// is made with (so its HTML holds its blocks and no other page's),
// with the pages before and after it in the sidebar's order; and
// where the site stands, the site's own titles and the sidebar, which
// the shell's Content type holds. Content.qml is written fresh each
// build and gitignored: the Markdown is its source.
const leading = (page) => (page ? { route: page.route, title: page.title } : null);
const slim = site.pages.map(({ route, title, description, headings, blocks }, i) => ({
  route,
  title,
  description,
  headings,
  previous: leading(site.pages[i - 1]),
  next: leading(site.pages[i + 1]),
  // A picture's address is the page's own: from its route's depth
  // back to the site's root, where the pictures stand.
  // A code block's colouring is packed (`ljos-web/codeblock/rich`).
  blocks: blocks.filter((block) => unlisted.get(block) !== null).map((block) =>
    unlisted.has(block)
      ? unlisted.get(block)
      : liveAt.has(block)
        ? { kind: "live", lang: block.lang, rich: packRich(block.rich), live: pictured(liveAt.get(block), "../".repeat(route.split("/").filter(Boolean).length)) }
        : block.kind === "code"
          ? { ...block, rich: packRich(block.rich), ...(qtAt.has(block) ? { qt: true } : {}) }
          : rooted(block),
  ),
}));
// No page shows the same code twice: a plain block, or a file in a
// live example's tabs (tests/listings.spec.js reads the built pages
// for the same).
const twice = slim.flatMap(({ route, blocks }) =>
  listedTwice(
    blocks.flatMap((block, at) =>
      block.kind === "code"
        ? [{ code: block.code, line: block.line, at, name: block.file ?? block.lang ?? "code" }]
        : block.kind === "live"
          ? block.live.display.map((file) => ({ code: file.code, at, name: `${file.name} (a tab)` }))
          : [],
    ),
  ).map(
    ([first, again]) =>
      `${route}: ${again.name} at block ${again.at} shows the same code as ${first.name} at block ${first.at}${first.line ? ` (line ${first.line} of its Markdown)` : ""}`,
  ),
);
if (twice.length > 0) {
  console.error(`site-ljos: a page shows a listing twice:\n  ${twice.join("\n  ")}`);
  process.exit(1);
}
writeFileSync(
  join(bundle, "Site/Content.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from the pinned docs:
// where the site stands, the site's own titles and the sidebar. Each
// page's own blocks are in its props. Do not edit by hand.
Object {
    readonly property string base: ${JSON.stringify(base)}
    readonly property unknown titles: (${JSON.stringify(own)})
    readonly property string after: ${JSON.stringify(after)}
    // The pro demos (Demos/pro.json), each with its route: the shell
    // finds a route's page here, the demos page a card for each. What
    // only a pro demo's own page says of it is in ProText.
    readonly property unknown pro: (${JSON.stringify(Pro.demos.map(({ description, summary, use, tryThis, shows, ...demo }) => ({ ...demo, route: Pro.route(demo), upstream: undefined })))})
    readonly property unknown sidebar: ${JSON.stringify(site.sidebar)}
}
`,
);
// What a pro demo's own page says of it (Demos/pro.json) and the paths
// of the files it lists, by name: its own singleton, not Content's, so
// only that page's module carries it and no other page's first load does
// (tests/payload.spec.js). Written fresh each build and gitignored, like
// Content.qml.
writeFileSync(
  join(bundle, "Site/ProText.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Demos/pro.json:
// what each pro demo's page says of it, and the paths of its files.
// Do not edit by hand.
Object {
    // Read from one string: a path written as a string of its own that
    // names a QML file next to this one (Theme.ljos) would be compiled to
    // that file's component, and the page wants the path.
    readonly property unknown of: JSON.parse(${JSON.stringify(JSON.stringify(Object.fromEntries(Pro.demos.map((demo) => [demo.name, { summary: demo.summary, use: demo.use, tryThis: demo.tryThis, shows: demo.shows, paths: Pro.pathsOf(Pro.targetOf(demo)) }]))))})
}
`,
);
// The apps built with Ljós (Showcase/products.json), each with its
// recording and captures: the showcase page is made from these. Its own
// singleton, not Content's, so only the showcase's module carries them
// and no other page's first load does (tests/payload.spec.js). Written
// fresh each build and gitignored, like Content.qml.
writeFileSync(
  join(bundle, "Site/ShowcaseApps.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Showcase/products.json:
// the apps the showcase shows. Do not edit by hand.
Object {
    readonly property unknown apps: (${JSON.stringify(showcase)})
}
`,
);
// The framework review's data, its own singleton as the showcase's
// apps are, so only the review's module carries it. Read from one
// string: a string of the data that names a file beside it ("Panel.ljos")
// would be compiled as that file's component, were it written as a
// literal.
writeFileSync(
  join(bundle, "Site/ReviewData.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Review/review.json:
// what the framework review shows. Do not edit by hand.
Object {
    readonly property unknown data: JSON.parse(${JSON.stringify(JSON.stringify(review))})
}
`,
);

// The rest of the review (reviewLater), imported by Site/later.js once
// the page has come to life. Written fresh each build and gitignored,
// like ReviewData.qml.
writeFileSync(join(bundle, "Site/review-later.json"), JSON.stringify(reviewLater));
// The review's numbers over time (scripts/review-history.mjs), fetched
// only once a reader picks the Over time tab (Site/later.js): shipped as
// it is, a page with no history drawing none.
writeFileSync(join(bundle, "Site/review-history.json"), existsSync(join(bundle, "Review/review-history.json")) ? JSON.stringify(JSON.parse(readFileSync(join(bundle, "Review/review-history.json"), "utf8"))) : JSON.stringify({ repo: "", app: "", metrics: [], entries: [], points: [] }));

// The charts page's charts (scripts/charts.mjs): ljos-charts' faces and
// wasm under bundle/Charts, and Site/ChartsData.qml. Written before the
// desktop's build stops, as its page reads the data too.
writeCharts(bundle);
// What the light page says of its guest (bundle/Light/light.json), which
// its page description follows too.
const lightGuest = JSON.parse(readFileSync(join(bundle, "Light/light.json"), "utf8")).guest;
// The light page's numbers (bundle/Light/light.json, written from one
// measuring run in the guest), as Site/LightData.qml, so only the light
// page's module carries them. Written fresh each build and gitignored.
writeFileSync(
  join(bundle, "Site/LightData.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Light/light.json:
// the light page's apps, numbers and how they were measured. Do not edit
// by hand.
Object {
    readonly property unknown data: JSON.parse(${JSON.stringify(JSON.stringify(JSON.parse(readFileSync(join(bundle, "Light/light.json"), "utf8"))))})
}
`,
);
// The components page's: the package itself, shipped as an app ships
// it (bundle/Ljos/Components, the manifest's module Ljos.Components),
// its catalogue and samples, and its files for a card's live block,
// which Site/later.js fetches only once a reader runs one. All
// gitignored, written fresh each build.
writeComponents({ dir: components, bundle, catalogue, pin: componentsRev, live: componentsLive });

// The Pantry flagship's project, as data: the shell the editor
// starts from and the files a visitor's shell compiles against,
// read from the very files the bundle ships (bundle/Demos and
// bundle/Pantry), so the words in the editor are the words that
// run. Generated like Content.qml; do not edit by hand.
{
  const pantryFiles = {};
  for (const name of ["qmldir", "Basket.ljos", "Note.ljos", "StatusSlot.ljos"])
    pantryFiles[`Pantry/${name}`] = readFileSync(join(bundle, "Pantry", name), "utf8");
  writeFileSync(
    join(bundle, "Demos/PantryProject.qml"),
    `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Demos/PantryShell.ljos
// and bundle/Pantry/: what the flagship demo's editor starts from, and the
// files a visitor's shell compiles against. Do not edit by hand.
Object {
    readonly property string shellText: ${JSON.stringify(readFileSync(join(bundle, "Demos/PantryShell.ljos"), "utf8"))}
    readonly property string shellRich: ${JSON.stringify(packRich(highlight(readFileSync(join(bundle, "Demos/PantryShell.ljos"), "utf8"), "qml")))}
    readonly property unknown files: (${JSON.stringify(pantryFiles)})
}
`,
  );
}

// The front page's TypeScript, as it is shown: the part that makes the
// board, cut from each of the two files the dispatch app's modules are
// built from (bundle/Demos/logic/before/board.ts for the list it starts
// as, logic/after/board.ts for the board the replay's edit makes) and
// coloured, with the lines the edit changes, by their place in what is
// shown and as text, and the ones a phone shows of them above the app,
// by their line in the file. Generated like the Pantry's; do not edit by hand.
const boardCut = (version) => {
  const file = readFileSync(join(bundle, `Demos/logic/${version}/board.ts`), "utf8");
  const from = file.indexOf("export function lanes(");
  if (from < 0) throw new Error(`bundle/Demos/logic/${version}/board.ts has no \`export function lanes(\` for the front page to show`);
  return { text: file.slice(from).trimEnd(), first: file.slice(0, from).split("\n").length };
};
const boardCuts = { list: boardCut("before"), board: boardCut("after") };
const boardShown = (layout, other) => {
  const { text, first } = boardCuts[layout];
  const lines = text.split("\n");
  const theirs = new Set(boardCuts[other].text.split("\n"));
  const changed = lines.flatMap((line, at) => (theirs.has(line) ? [] : [at]));
  // A phone has room for two: the lines that name a lane, where there are any.
  const named = changed.filter((at) => /\btitle:/.test(lines[at]));
  const strip = (named.length > 0 ? named : changed).slice(0, 2).map((at) => ({ line: first + at, text: lines[at].trim() }));
  // And the changed lines as text, for the log's record of the edit.
  const said = changed.map((at) => lines[at].trim());
  return { rich: packRich(highlight(text, "ts")), lines: lines.length, changed, strip, said };
};
writeFileSync(
  join(bundle, "Demos/DispatchSource.qml"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from bundle/Demos/logic/before/board.ts
// and logic/after/board.ts: the code the front page shows beside the app
// that runs it, by the layout the module built from it makes. Do not edit
// by hand.
Object {
    readonly property unknown list: (${JSON.stringify(boardShown("list", "board"))})
    readonly property unknown board: (${JSON.stringify(boardShown("board", "list"))})
}
`,
);

// The front page's code blocks that aren't docs, coloured like the
// docs': a block's \`rich\` is always packed highlighted text, never the
// plain code again (which shows it uncoloured). Generated like the
// Pantry's; do not edit by hand.
const ownShellCode = `import Ljos.Blocks

ShellLoader {
    source: "shell.ljos"       // the user's layout
    fallback: "AppShell.ljos"  // used if theirs won't compile
}
`;
writeFileSync(
  join(bundle, "Site/LandingCode.ljos"),
  `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs: the front page's own code
// blocks, as text and coloured, each a string so a typed file reads it as
// one. Do not edit by hand.
Object {
    readonly property string ownShellCode: ${JSON.stringify(ownShellCode)}
    readonly property string ownShellRich: ${JSON.stringify(packRich(highlight(ownShellCode, "qml")))}
}
`,
);

// Each pro demo's source, as data for its editor (scripts/pro.mjs): a
// JSON file its page imports when it is made, so the text is in no
// other page's load; and the imports that load it and its app
// (Demos/pro-later.js and the desktop's pro-later.native.js, committed too, so a checkout not yet built is
// one project for `ljos check`; tests/pro.spec.js keeps it the table's).
// Generated; do not edit by hand.
for (const demo of Pro.demos)
  writeFileSync(join(bundle, `Demos/${demo.name}-project.json`), `${JSON.stringify(Pro.projectOf(Pro.targetOf(demo), (code, lang) => packRich(highlight(code, lang)), ljosUiCommit))}\n`);
writeFileSync(join(bundle, "Demos/pro-later.js"), Pro.loaders(Pro.demos));
writeFileSync(join(bundle, "Demos/pro-later.native.js"), Pro.nativeLoaders(Pro.demos));

// The showcase's ljos-play example as data for its editor (scripts/play.mjs):
// its file and the engine's beside it, as the build placed them, imported
// once the reader opens the editor (Showcase/later.js). Generated; do not
// edit by hand.
writeFileSync(join(bundle, Play.PLAY.project), `${JSON.stringify(Play.projectOf((code, lang) => packRich(highlight(code, lang)), ljosPlayCommit))}\n`);

// What the site's pages name from its root, beside them under `root`:
// the web build's output, or the desktop's directory (LJOS_SITE_NATIVE),
// whose shell reads them from there as a browser fetches them.
function writeShared(root) {
  // The brand files a browser asks for by name: the mark, and the
  // pictures of it made once from it (bundle/assets).
  cpSync(join(bundle, "assets/ljos-mark.svg"), join(root, "favicon.svg"));
  // The logo as the README shows it (the panels and the script word), the
  // header's and the footer's.
  cpSync(join(bundle, "assets/ljos.svg"), join(root, "ljos.svg"));
  // The site's own faces, with their licence (the head's @font-face).
  cpSync(join(bundle, "assets/fonts"), join(root, "fonts"), { recursive: true });
  // ljos-play's licence (MIT), which asks to go with every copy of its
  // files: the showcase's chunks carry its engine and example compiled and
  // as the editor's text, under hashed names, so the notice stands at the
  // path the bundle places it (scripts/play.mjs), beside those chunks.
  mkdirSync(join(root, Play.PLAY.module), { recursive: true });
  cpSync(join(bundle, Play.PLAY.module, "LICENSE"), join(root, Play.PLAY.module, "LICENSE"));
  for (const name of ["apple-touch-icon.png", "og-image.png"]) cpSync(join(bundle, "assets", name), join(root, name));
  // The pictures a demo's frame shows until the demo runs, or instead of
  // it where it cannot: named by the pages as strings, like a live block's.
  // What the search looks through (Site/Search.ljos): every docs page's
  // title and headings, then the demos' pages and the showcase by their
  // titles (the field says it searches docs and demos), fetched as a reader
  // first searches, so no page's first load holds the others' (each page's
  // own reading is in its props).
  writeFileSync(
    join(root, "search.json"),
    JSON.stringify([
      ...site.pages.map(({ route, title, headings }) => ({ route, title, headings: headings.map(({ plain, anchor }) => ({ plain, anchor })) })),
      { route: "/demos/", title: demosTitle, headings: [] },
      { route: "/showcase/", title: own["/showcase/"], headings: [] },
      { route: "/review/", title: reviewTitle, headings: [] },
      { route: "/charts/", title: chartsTitle, headings: [] },
      { route: "/components/", title: componentsTitle, headings: [] },
      { route: "/light/", title: lightTitle, headings: [] },
      ...Pro.demos.map((demo) => ({ route: Pro.route(demo), title: demo.title, headings: [] })),
    ]),
  );
  // The QML of each shell the site ships, as data for "View this shell's
  // source" and a workbench's Source (sources.js fetches it when a reader
  // first asks, so no page's first load holds it): the very files the
  // bundle ships, highlighted as a code block's are.
  {
    const SHIPPED_SHELLS = ["Elegant", "Cyberpunk", "Workbench", "Desktop"];
    const sourceOf = (file) => {
      const text = readFileSync(join(bundle, file), "utf8");
      return { file, text, rich: packRich(highlight(text, "qml")) };
    };
    writeFileSync(
      join(root, "shell-sources.json"),
      `${JSON.stringify({
        shells: Object.fromEntries(SHIPPED_SHELLS.map((name) => [name.toLowerCase(), sourceOf(`Shells/${name}.ljos`)])),
        // The scripts a shell may import, by their file in the bundle: a
        // reader's edit of a shell is compiled with them beside it and
        // nothing else (bundle/sources.js `made`).
        scripts: shellScripts(bundle, SHIPPED_SHELLS),
      })}\n`,
    );
    // The files each page is made of, for a workbench's Source of the page
    // shown (Site/PageSource.ljos): one file per route under `sources/`,
    // fetched when that Source is first shown, so no page's load holds its
    // own source or another's. A page of the site is its QML and the
    // scripts beside it that it imports (logic/*.ts and the like; the
    // site's shared ../ ones are no page's own); a docs page is its
    // Markdown as ljos-ui's docs/site has it, then the QML that shows it;
    // a pro demo is its project's files as its editor has them, the
    // entry first.
    const shipped = (file, text, lang) => ({ file, text, rich: packRich(highlight(text, lang)) });
    const langOf = (file) => (/\.ts$/.test(file) ? "ts" : /\.js$/.test(file) ? "js" : /\.md$/.test(file) ? "text" : "qml");
    const ownFiles = (name) => {
      const file = `Site/${name}.ljos`;
      const text = readFileSync(join(bundle, file), "utf8");
      const scripts = [...text.matchAll(/^import\s+"([^"]+\.(?:ts|js))"\s+as\s+\w+/gm)].map(([, path]) => path).filter((path) => !path.startsWith("../"));
      return [file, ...scripts.map((path) => `Site/${path}`)].map((one) => shipped(one, readFileSync(join(bundle, one), "utf8"), langOf(one)));
    };
    const routes = [
      ...Object.entries({ "/": "Landing", "/demos/": "DemosPage", "/showcase/": "ShowcasePage", "/review/": "ReviewPage", "/components/": "ComponentsPage", "/charts/": "ChartsPage", "/light/": "LightPage" }).map(([route, name]) => [route, ownFiles(name)]),
      ...site.pages.map(({ route, section, slug }) => [route, [shipped(`docs/site/${section}/${slug}.md`, readFileSync(join(docs, section, `${slug}.md`), "utf8"), "text"), ...ownFiles("DocPage")]]),
      ...Pro.demos.map((demo) => {
        const { files } = JSON.parse(readFileSync(join(bundle, `Demos/${demo.name}-project.json`), "utf8"));
        const app = files.filter(({ path }) => path === demo.entry);
        return [Pro.route(demo), [...app, ...files.filter((one) => !app.includes(one))].map(({ path, code, rich }) => ({ file: `Demos/${demo.dir}/${path}`, text: code, rich }))];
      }),
    ];
    for (const [route, files] of routes) {
      const dir = join(root, "sources", route.slice(1));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "index.json"), `${JSON.stringify({ route, files })}\n`);
    }
  }
  mkdirSync(join(root, "pictures"), { recursive: true });
  // The demos' pictures (above), and the captures of what is built with
  // Ljós (Site/BuiltWith.ljos), each as WebP with a PNG beside it.
  for (const name of readdirSync(join(bundle, "assets")).filter((name) => /^(demo|light)-.*\.webp$|^built-.*\.(webp|png)$/.test(name))) cpSync(join(bundle, "assets", name), join(root, "pictures", name));
  // The header's icon, in each look's text colour for each scheme (Site/GitHubMark.ljos).
  const githubMark = readFileSync(join(bundle, "assets/github-mark.svg"), "utf8");
  for (const [look, toned] of Object.entries(tones().looks)) {
    const name = look === "elegant" ? "github-mark" : `github-mark-${look}`;
    writeFileSync(join(root, "pictures", `${name}.svg`), githubMark.replace("%TEXT%", () => toned.light.text));
    writeFileSync(join(root, "pictures", `${name}-dark.svg`), githubMark.replace("%TEXT%", () => toned.dark.text));
  }
  // The showcase's recordings and captures, named by its data.
  cpSync(join(bundle, "Showcase/media"), join(root, "showcase/media"), { recursive: true });
  // A live block's picture is named from its payload, not written in
  // any QML the compiler sees, so no build step carries it: the
  // pictures the bundle was built with stand beside the pages.
  if (existsSync(join(bundle, "Examples"))) cpSync(join(bundle, "Examples"), join(root, "Examples"), { recursive: true });
}

// The desktop's build ends here: each docs page's reading, as the web
// build puts it beside the page's HTML (page.json), and the files the
// pages name from the site's root, under the native directory, for the
// shell to read as it goes (nav.js `desk`).
if (native) {
  site.pages.forEach((page, i) => {
    const dir = join(native, page.route.slice(1));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "page.json"), JSON.stringify(slim[i]));
  });
  writeShared(native);
  console.log(`site-ljos: ${site.pages.length} docs pages read for the desktop into ${native}`);
  // What it wrote into the bundle (Content.qml and the rest above) reads
  // nothing of the examples, and bundle/Examples is the web build's alone
  // (removed and made only when not native), so a web build's live
  // examples are still there afterwards: only page.json says live, and
  // the desktop's are under the native directory.
  process.exit(0);
}

// The bundle's manifest, of the bundle as it stands now.
function files(directory, prefix = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(directory, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  );
}
const paths = files(bundle).filter((path) => path !== "ljos-site.json").sort();
// What it imports of ljos-web is what the preflight holds it to: every QML
// module `qmlc --imports` says a file the bundle lists takes, a script's
// `import("ljos-web/Ljos/Controls/Basic")` too, read by the preflight's own
// reader from the files it reads.
const siteModules = new Set(["Site", "Shells", "Demos", "Pantry", "LjosPlay", "Ljos.Components"]);
const imports = new Set(
  importsOfBundle(bundle, paths.filter(readsImports), qmlc)
    .flatMap(({ modules }) => modules)
    .filter((module) => !siteModules.has(module)),
);
let ljosWeb = "0".repeat(40);
try {
  ljosWeb = execSync("git rev-parse HEAD", { cwd: repo, encoding: "utf8" }).trim();
} catch { /* built from a tarball: no commit to name */ }
writeFileSync(
  join(bundle, "ljos-site.json"),
  `${JSON.stringify(
    {
      format: "ljos-site",
      version: 1,
      target: "web",
      entry: "Main.ljos",
      // The site's state, as blocks a shell places and a reader's own
      // shell is written against (Site/qmldir's `# block` lines).
      blocks: [
        { block: "Site.Router", file: "Site/Router.ljos" },
        { block: "Site.Preferences", file: "Site/Preferences.ljos" },
      ],
      files: paths.map((path) => ({ path, bytes: statSync(join(bundle, path)).size })),
      left_out: [],
      modules: [{ module: "Site", qmldir: "Site/qmldir" }, { module: "Demos", qmldir: "Demos/qmldir" }, { module: "Pantry", qmldir: "Pantry/qmldir" }, { module: "Shells", qmldir: "Shells/qmldir" }, { module: "LjosPlay", qmldir: "LjosPlay/qmldir" }, { module: "Ljos.Components", qmldir: "Ljos/Components/qmldir" }],
      imports: [...imports].sort(),
      ljos_web: ljosWeb,
    },
    null,
    2,
  )}\n`,
);

// A page's description is its front matter's, else the start of its
// first paragraph: every page says what it is to a search result, in
// no more than a search result shows (a front matter's too is cut).
const plain = (rich) => String(rich ?? "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
function describe(page) {
  const first = page.description ? String(page.description).replace(/\s+/g, " ").trim() : plain(page.blocks.find((block) => block.kind === "para")?.rich);
  if (!first) return `${page.title}, in the Ljós docs.`;
  if (first.length <= 160) return first;
  // Cut at the last word that fits, or mid-word where one word is longer.
  const space = first.lastIndexOf(" ", 157);
  return `${first.slice(0, space > 0 ? space : 157)}…`;
}
const pages = [
  {
    route: "/",
    title: titles["/"],
    description: "Ljós is a Rust UI toolkit for apps that people and their agents can change live, with declarative interfaces and typed TypeScript.",
    props: { route: "/" },
  },
  {
    route: "/demos/",
    title: titles["/demos/"],
    description: "Complete Ljós apps running in the page: a shell you rewrite, a 3D scene to orbit, a shader effect, a whole app, and motion.",
    props: { route: "/demos/" },
  },
  {
    route: "/showcase/",
    title: titles["/showcase/"],
    description: "Apps that run on Ljós today, recorded as they run: what each shows about the toolkit, and where its source is.",
    props: { route: "/showcase/" },
  },
  {
    route: "/review/",
    title: titles["/review/"],
    description: "The same team inbox written in fourteen UI frameworks, mostly Rust: each shown by a fan, with its code, its numbers and where it is not as strong.",
    props: { route: "/review/" },
  },
  {
    route: "/charts/",
    title: titles["/charts/"],
    description: "Every chart type of Ljos.Charts, running in the page: change its data, axes and legend, or edit its code and run it.",
    props: { route: "/charts/" },
  },
  {
    route: "/components/",
    title: titles["/components/"],
    description: "Every component of Ljos.Components, live in light and dark: one theme for all, controls for what each one lets you change, and the code that makes it.",
    props: { route: "/components/" },
  },
  {
    route: "/light/",
    title: titles["/light/"],
    // Promises a run only once light.json says the programs the guest's
    // apps fetch are published, as the page itself does.
    description: `Ljós apps built for 64-bit Arm, each one program, with their size and memory measured in a Debian guest that runs in the browser: ${lightGuest.programsHosted ? "boot it and run them" : "boot it to see where they ran"}.`,
    props: { route: "/light/" },
  },
  ...Pro.pages(Pro.demos, after),
  // A docs page fills its window, its sidebar at the window's edge
  // (Shells/Elegant.ljos): its renders are not centred.
  ...site.pages.map((page, i) => ({ route: page.route, title: titles[page.route], description: describe(page), centred: false, props: { route: page.route, page: slim[i] } })),
];
// bundle/tokens.js's two tones and each look's, the table Site/Theme.ljos
// reads, and the face a text that names no family is set in.
function tones() {
  const source = readFileSync(join(bundle, "tokens.js"), "utf8").replace(/^\.pragma library$/m, "");
  return new Function(`${source}\nreturn { light, dark, looks, defaultFamily };`)();
}

// An app's engine as the showcase shows it: each snippet of its
// example cut from the example's file as the build placed it from
// ljos-play (scripts/play.mjs), coloured as code, and linked to those
// lines at the commit placed. A snippet the file does not have stops the
// build, so the page never quotes lines that are not there.
function withEngine(product) {
  if (!product.engine) return product;
  // An engine is shown in its own words or not named at all: an entry
  // that names one without an example would stand as a heading and a
  // link over nothing.
  const example = product.engine.example;
  if (!example) throw new Error(`bundle/Showcase/products.json: ${product.id}'s engine has no example`);
  // The one example the build places is ljos-play's, and it is quoted at
  // the commit placed: the entry names no commit of its own to fall
  // behind the pin.
  if (example.repository !== Play.PLAY.repository || example.path !== Play.PLAY.from.example)
    throw new Error(`bundle/Showcase/products.json: ${product.id}'s engine example is not ${Play.PLAY.repository}'s ${Play.PLAY.from.example}, the one the build places`);
  const commit = ljosPlayCommit;
  const placed = `${Play.PLAY.example}/Main.qml`;
  const source = readFileSync(join(bundle, placed), "utf8");
  const lines = source.split("\n");
  // The whole file is highlighted and its lines cut after: lines cut
  // first would be read as a file of their own, and a property's lines
  // out of their object read as QML that isn't.
  const coloured = highlight(source, "qml").split("\n");
  const where = `bundle/Showcase/products.json: ${product.id}'s engine example`;
  const snippets = example.snippets.map(({ lines: [from, to], says }) => {
    if (!(from >= 1 && to >= from && to <= lines.length)) throw new Error(`${where} has no lines ${from}–${to} in ${placed}`);
    const code = lines.slice(from - 1, to).join("\n");
    const html = coloured.slice(from - 1, to).join("\n");
    // A token over a cut (a comment or a string across lines) would
    // leave its colour open, or close one the cut never opened; such a
    // cut is moved, not mended.
    if (!whole(html) || coloured.length !== lines.length) throw new Error(`${where} cuts a token at lines ${from}–${to} of ${placed}`);
    return {
      says,
      code,
      rich: packRich(html),
      ...exampleLink(commit, example.repository, example.path, from, to),
    };
  });
  return { ...product, engine: { ...product.engine, example: { ...example, commit, snippets } } };
}

// Whether highlighted lines close each span they open, after opening
// it: equal counts alone would pass a cut that starts inside one token
// and ends inside another.
function whole(html) {
  let open = 0;
  for (const [tag] of html.matchAll(/<span\b|<\/span>/g)) {
    open += tag === "</span>" ? -1 : 1;
    if (open < 0) return false;
  }
  return open === 0;
}

// A live block's pictures, addressed from its page: from its route's
// depth back to the site's root, where the pictures stand.
function pictured(live, up) {
  return {
    ...live,
    picture: `${up}Examples/${live.picture}`,
    ...(live.pictureDark ? { pictureDark: `${up}Examples/${live.pictureDark}` } : {}),
  };
}

// The other shells' colours, which siteHead() names and the build
// writes beside the pages.
let looksSheet;

const latin = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
// Their @font-face rules, each face's file at the address `at` gives it.
const faceRules = (at) =>
  faces
    .map((face) => `  @font-face { font-family: "${face.family}"; src: url("${at(face)}") format("woff2"); font-weight: ${face.weight}; font-style: ${face.style}; font-display: swap; unicode-range: ${latin}; }`)
    .join("\n");

// How the page sets rich text's inline code (head.html's `.qq-markup code`
// rule, which these fill), and so how the prerender sets it: one table, so a
// paragraph with code in it breaks its lines in the render where the page
// does, and nothing below it moves as the page goes live. The face is the
// default shell's mono, as the rule's `--ljos-font-mono` is in every render.
const inlineCode = { family: tones().looks.elegant.fonts.mono, scale: 0.875, padding: 0.35 };

// The site's head, with the colours of bundle/tokens.js (the table
// Site/Theme.ljos reads) written in as CSS custom properties: one table,
// so the HTML around the app and the app never disagree.
// Where the app keeps the shell the reader kept, read from the script
// that keeps it (shells.js), so the head's scripts never ask for another.
// Its imports go too: `key` needs none of them.
function keptShellKey() {
  const shells = readFileSync(join(bundle, "shells.js"), "utf8").replace(/^\.(pragma library|import .*)$/gm, "");
  return new Function(`${shells}\nreturn key;`)();
}

function siteHead() {
  const { light, dark, looks } = tones();
  const css = (name) => `--ljos-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  // A colour with alpha is written as QML reads it, #AARRGGBB; CSS
  // reads eight digits as #RRGGBBAA, so it is turned round for the head.
  const color = (value) => (/^#[0-9a-f]{8}$/i.test(value) ? `#${value.slice(3)}${value.slice(1, 3)}` : value);
  const declarations = (tone) =>
    [
      ...Object.entries(tone)
        .filter(([, value]) => typeof value === "string")
        .map(([name, value]) => `${css(name)}: ${color(value)};`),
      `--ljos-codeblock-border: ${tone.divider};`,
      `--ljos-codeblock-focus: ${tone.focus};`,
      ...Object.entries(tone.code).map(([tag, value]) => `--ljos-code-${tag}: ${color(value)};`),
    ].join(" ");
  // A look's type and shape, which do not change with the scheme.
  const shape = (look) =>
    [
      `--ljos-font-display: ${look.fonts.display};`,
      `--ljos-font-sans: ${look.fonts.sans};`,
      `--ljos-font-mono: ${look.fonts.mono};`,
      `--ljos-radius-small: ${look.shape.radiusSmall}px;`,
      `--ljos-radius: ${look.shape.radius}px;`,
      `--ljos-radius-large: ${look.shape.radiusLarge}px;`,
    ].join(" ");
  // Every page is written in the default shell (tokens.js's own light
  // and dark), so its colours alone are in the head and decide the
  // first paint. Each other shell's are under the name of the shell
  // shown (Frames.showing), so a code block or a page's ground changes
  // with a switch and no script of its own; they are a stylesheet of
  // their own (`looks`), which the head names and the page asks for
  // once a reader keeps or shows another shell (shells.js `dress`):
  // every page carrying every look's colours was 1.3 kB of each first
  // load for what most readers never switch to.
  // Until the page says which shell it shows, a kept one's (the head's
  // `data-ljos-shell`) are the colours: the head holds the first frame
  // back for this sheet, and that frame is drawn in them.
  const scoped = (shell, tail = "", scheme = "") =>
    `:root${scheme}[data-ljos-shell="${shell}"]:not([data-ljos-shell-showing])${tail}, :root${scheme}[data-ljos-shell-showing="${shell}"]${tail}`;
  const tokens = [
    `  :root { ${declarations(light)} ${shape(looks.elegant)} }`,
    `  @media (prefers-color-scheme: dark) { :root:not([data-ljos-scheme="light"]) { ${declarations(dark)} } }`,
    `  :root[data-ljos-scheme="dark"] { ${declarations(dark)} }`,
  ].join("\n");
  const others = Object.entries(looks)
    .filter(([shell]) => shell !== "elegant")
    .flatMap(([shell, look]) => [
      `${scoped(shell)} { ${declarations(look.light)} ${shape(look)} }`,
      `@media (prefers-color-scheme: dark) { ${scoped(shell, ':not([data-ljos-scheme="light"])')} { ${declarations(look.dark)} } }`,
      `${scoped(shell, "", '[data-ljos-scheme="dark"]')} { ${declarations(look.dark)} }`,
    ])
    .join("\n");
  // And what a shell does beyond its colours, as Cyberpunk's glitch.
  const ways = readFileSync(join(bundle, "assets/looks.css"), "utf8").replace(/^[ \t]*\/\*[\s\S]*?\*\/\n/gm, "");
  const sheet = `${others}\n${ways}`;
  looksSheet = { name: `looks-${createHash("sha256").update(sheet).digest("hex").slice(0, 10)}.css`, text: sheet };
  const fontFaces = faceRules((face) => `${base}fonts/${face.file}`);
  const preloads = faces
    .filter((face) => face.early)
    .map((face) => `<link rel="preload" href="${base}fonts/${face.file}" as="font" type="font/woff2" crossorigin />`)
    .join("\n");
  // Where the app keeps the reader's scheme, read from the script that
  // keeps it, so the head's script never asks for another.
  const scheme = readFileSync(join(bundle, "scheme.js"), "utf8").replace(/^\.pragma library$/m, "");
  const { key } = new Function(`${scheme}\nreturn { key };`)();
  const shellKey = keptShellKey();
  // How long the head waits for a kept shell before it shows the page
  // anyway: its fade's delay and its script's timer, one number.
  const shellWait = 2500;
  return readFileSync(join(bundle, "assets/head.html"), "utf8")
    // Its comments are whole lines, for whoever edits it: every page
    // would carry them.
    .replace(/^[ \t]*(?:<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/)\n/gm, "")
    .replace("%SCHEME_KEY%", () => JSON.stringify(key))
    .replace("%SHELL_KEY%", () => JSON.stringify(shellKey))
    .replaceAll("%SHELL_WAIT%", () => String(shellWait))
    .replace("%LJOS_TOKENS%", () => tokens)
    .replace("%LOOKS_CSS%", () => `${base}${looksSheet.name}`)
    .replace("%FONT_FACES%", () => fontFaces)
    .replace("%FONT_PRELOADS%", () => preloads)
    .replace("%INLINE_CODE_SIZE%", () => `${inlineCode.scale}em`)
    .replace("%INLINE_CODE_PADDING%", () => `${inlineCode.padding}em`)
    .replaceAll("%LIGHT_CANVAS%", light.canvas)
    .replaceAll("%DARK_CANVAS%", dark.canvas);
}

// Built as a machine with no Qt 6 builds it, which is how CI builds
// it and how the site builder's own controls tests build theirs
// (`withoutQt` in site-tests): the site is a Ljós application whose
// controls are Ljós's own, and a Qt that happens to be installed
// must not decide which QML the in-page compiler's link table
// bundles for modules this site never imports. The scrub is the
// build's alone; the caller's environment is put back.
const saved = { PATH: process.env.PATH, QT_INSTALL_QML: process.env.QT_INSTALL_QML, QML_IMPORT_PATH: process.env.QML_IMPORT_PATH };
const noQt = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-site-no-qt-"));
process.env.PATH = noQt;
delete process.env.QT_INSTALL_QML;
delete process.env.QML_IMPORT_PATH;
let built;
// DECISION (SITE-CLS): the renders' text is measured by the Chromium the
// build draws pictures with, in the site's own faces, so each page's first
// paint breaks its lines where the reader's browser will and nothing moves
// as it hydrates. What it measured is kept beside the examples' answers,
// for the browser and the faces it was measured with, so a build that
// changes no text asks it nothing.
const fontsDir = join(bundle, "assets/fonts");
const measureSource = readFileSync(createRequire(import.meta.url).resolve("ljos-web/measure"), "utf8");
const measuredBy = createHash("sha256")
  .update(`${chromium.executablePath()}\n${faceRules((face) => face.file)}\n${measureSource}`)
  .update(Buffer.concat(faces.map((face) => readFileSync(join(fontsDir, face.file)))))
  .digest("hex")
  .slice(0, 12);
const measuredFile = join(here, ".codeblock-prerenders", `measured-${measuredBy}.json`);
let measured = [];
try {
  measured = JSON.parse(readFileSync(measuredFile, "utf8"));
} catch {
  // None kept for this browser and these faces: every question is asked.
}
let measuring;
const measurePage = async () => {
  measuring ??= (async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const data = (face) => `data:font/woff2;base64,${readFileSync(join(fontsDir, face.file)).toString("base64")}`;
      await page.setContent(`<!doctype html><html><head><style>${faceRules(data)}</style></head><body></body></html>`);
      return { browser, page };
    } catch (error) {
      await browser.close();
      throw error;
    }
  })();
  return (await measuring).page;
};
try {
  // DECISION (site3 design): every page is written for a phone and a
  // desktop, in light and dark, so the first paint is laid out and
  // coloured as the reader's window will have it; the site's head
  // (icons, metadata, the colour tokens, and the script that says the
  // reader's own scheme before the body is read) is the bundle's.
  // code.css: the code's colours (`tok-*`, `--ljos-code-*`) and the
  // editor's look, for the highlighted code the pages show. Not
  // codeblock.css: its frame around a block is drawn here by
  // Site/CodeBlock.ljos, in the shell's look, so its rules would be
  // weight on every page that nothing reads.
  const codeCss = createRequire(import.meta.url).resolve("ljos-web/code.css");
  built = await buildSite({
    dir: bundle,
    out,
    qmlc,
    qt: [],
    css: [codeCss],
    head: siteHead(),
    // What every page says of itself to a search engine and a link's
    // preview: its address at the site's home (canonical, og:url), the
    // sitemap and robots.txt that list them, its Open Graph and Twitter
    // tags, and its JSON-LD. ljos-web writes them (site.js `metadata`),
    // as it does for any site; this build gives what is the site's own.
    metadata: { origin, name: "Ljós", image: "/og-image.png" },
    // DECISION (#452): the site offers a fetched part none of its own
    // modules. Its parts are a visitor's dropped shell and the live code
    // blocks' examples, which need only the runtime's, and the offer costs
    // / ~5 kB gzip of a ceiling it is within a few of.
    offerModules: false,
    // DECISION (SITE-I18N): the site is written in English and read in
    // the languages bundle/i18n has a catalogue for; the reader's pick is
    // kept beside their scheme's (scheme.js).
    languages: { source: "en", key: "ljos.dev:language" },
    // DECISION (#356): a demo's text that names no family (Qt's default
    // font) is set in the default shell's body face (tokens.js
    // `defaultFamily`), which every page fetches early, rather than in
    // the reader's machine's sans-serif: a picture of it is then the same
    // picture on any machine, and the page fetches nothing more. Every
    // picture is drawn from tokens.js, so changing the face makes them
    // all stale (scripts/made-pictures.mjs).
    defaultFamily: earlyFace(tones().defaultFamily),
    // DECISION (SITE-6 PR D): the Pantry is the app a reader opens the
    // Observer on from the landing, so its shell and blocks say where each
    // object is written (the tree names Basket, not the Rectangle it is
    // made of), and the demo that writes `PantryShell {}` says so, so that
    // its root is named as the shell it is; every other file of the site
    // carries none of it.
    // The agent replay's card is what its Observer tab lists, so it and
    // the stage that writes `DispatchCard {}` say so too.
    inspect: (path) =>
      path === "Demos/PantryShell.ljos" ||
      path === "Demos/PantryDemo.ljos" ||
      path.startsWith("Pantry/") ||
      path === "Demos/DispatchCard.ljos" ||
      path === "Demos/AgentView.ljos",
    prerender: {
      sizes: [
        { width: 390, height: 844 },
        { width: 1440, height: 900, from: 1000, centred: 1344 },
      ],
      schemes: ["light", "dark"],
      pages,
      measure: async (keys) => measureIn(await measurePage(), keys),
      measured,
      inlineCode,
    },
  });
} finally {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(noQt, { recursive: true, force: true });
  // One that failed to start has closed its browser and says why itself.
  if (measuring) await measuring.then(({ browser }) => browser.close(), () => {});
}
if (built.measured) {
  mkdirSync(dirname(measuredFile), { recursive: true });
  pruneCache(dirname(measuredFile), { keep: new Set([basename(measuredFile)]), pattern: /^measured-[0-9a-f]{12}\.json$/ });
  writeFileSync(measuredFile, JSON.stringify(built.measured));
}

writeFileSync(join(out, looksSheet.name), looksSheet.text);

// Each page is told the base it stands at, in its head, before
// anything of the page runs.
const htmlUnder = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? htmlUnder(join(directory, entry.name)) : entry.name.endsWith(".html") ? [join(directory, entry.name)] : [],
  );
for (const file of htmlUnder(out)) {
  const html = readFileSync(file, "utf8");
  const at = html.indexOf("<head>");
  if (at < 0) throw new Error(`site-ljos: ${file} has no <head> to name the base in`);
  writeFileSync(file, `${html.slice(0, at + 6)}\n    <meta name="ljos-base" content="${base}">${html.slice(at + 6)}`);
}

// What each shell other than Elegant needs that a page does not load
// already: the shell's module and the modules it alone imports, listed
// beside the page as its own modules are (`<page>.modules.json`, named in
// its head). The head's script asks for the kept shell's as the page
// starts (assets/head.html), so they come while the page is being taken
// over, not after it: Shells/later.js then finds them in. A page read in
// Elegant asks for neither the list nor the modules.
const assetsDir = join(out, "assets");
const chunks = readdirSync(assetsDir).filter((name) => name.endsWith(".js"));
const importsOf = new Map();
const staticImports = (name) => {
  if (!importsOf.has(name)) {
    const text = readFileSync(join(assetsDir, name), "utf8");
    importsOf.set(name, [...text.matchAll(/(?:\bfrom\s*|\bimport\s*)["']\.\/([\w.-]+\.js)["']/g)].map((match) => match[1]));
  }
  return importsOf.get(name);
};
const closureOf = (roots) => {
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name) || !chunks.includes(name)) return;
    seen.add(name);
    for (const next of staticImports(name)) visit(next);
  };
  for (const root of roots) visit(root);
  return seen;
};
const shellChunks = Object.fromEntries(
  ["cyberpunk", "workbench", "desktop"].map((shell) => {
    const file = `${shell[0].toUpperCase()}${shell.slice(1)}`;
    const chunk = chunks.find((name) => new RegExp(`^${file}-[\\w-]+\\.js$`).test(name));
    if (!chunk) throw new Error(`site-ljos: no ${file}-*.js chunk in ${assetsDir} to name for a reader who kept ${shell}`);
    if (shell === "cyberpunk") return [shell, closureOf([chunk])];
    // The two drawn with Ljós's own controls are put in once the look for
    // them is on (bundle/dressed.js), so it is asked for with them.
    const look = chunks.filter((name) => /^ControlsLook-[\w-]+\.js$/.test(name));
    if (look.length === 0) throw new Error(`site-ljos: no ControlsLook-*.js chunk in ${assetsDir} for a reader who kept ${shell}`);
    return [shell, closureOf([chunk, ...look])];
  }),
);
// What asks for a kept shell's modules, and the page's own, as the page
// starts: the list named just above it (`ljos-modules`), then each in it.
// At the top of the head, not with the rest of the kept shell's script
// (assets/head.html): a script waits for every stylesheet above it to
// come, and this one only asks, so it need not, which takes the
// stylesheet's round trip off the way to the page being taken over.
// When the list comes the main thread puts the asks in, so the page
// held unseen for its shell is not laid out meanwhile (head.html).
// Both at low priority, the page's ahead of the shell's: at the default
// one, seventy-odd modules crowd out the HTML, colours and fonts the
// first frame waits for. A reader with no script, or who kept no shell,
// asks for nothing.
const askKept = `<script>try{const k=localStorage.getItem(${JSON.stringify(keptShellKey())});if(${JSON.stringify(Object.keys(shellChunks))}.includes(k)){const m=document.querySelector('meta[name="ljos-modules"]');fetch(m.content).then(o=>o.json()).then(j=>{for(const h of[...j.page,...j[k]]){const p=document.createElement("link");p.rel="modulepreload";p.href=h;p.crossOrigin="";p.fetchPriority="low";document.head.append(p)}}).catch(()=>{})}}catch{}</script>`;

// The module a page waits for before it is written or taken over, chosen
// by its address alone (Site/PageView.ljos's `page`, each an `awaited`
// one of Site/later.js): the entry asks for it only once it runs, after
// the first paint, so a reader who kept a shell would wait for one and
// then the other. Named as the page's own beside the shell's below.
// Read from the two files that choose it, so a page added there is named
// here too: PageView's `page` binding pairs each route with a function of
// later.js, and later.js says which module each imports and which are
// awaited.
const laterText = readFileSync(join(bundle, "Site/later.js"), "utf8");
const pageViewText = readFileSync(join(bundle, "Site/PageView.ljos"), "utf8");
const importedBy = new Map([...laterText.matchAll(/^function (\w+)\(\) \{ return import\("\.\/(\w+)\.(?:ljos|qml)"\); \}$/gm)].map(([, fn, module]) => [fn, module]));
const awaitedFns = new Set([...laterText.matchAll(/^(\w+)\.awaited = true;$/gm)].map(([, fn]) => fn));
const pageBinding = pageViewText.match(/readonly property var page: (.*)$/m)?.[1] ?? "";
const moduleOf = (fn) => {
  if (!awaitedFns.has(fn) || !importedBy.has(fn)) throw new Error(`site-ljos: PageView.ljos's page names Later.${fn}, which Site/later.js does not import as an awaited module`);
  return importedBy.get(fn);
};
const awaitedPages = Object.fromEntries([...pageBinding.matchAll(/route === "([^"]+)" \? Later\.(\w+)/g)].map(([, route, fn]) => [route, moduleOf(fn)]));
const proDemoFn = pageBinding.match(/demo \? Later\.(\w+)/)?.[1];
if (Object.keys(awaitedPages).length === 0 || !proDemoFn) throw new Error("site-ljos: no route's page found in Site/PageView.ljos's `page` binding");
const proDemoPage = moduleOf(proDemoFn);
const awaitedAt = (route) => awaitedPages[route] ?? (Pro.demos.some((demo) => Pro.route(demo) === route) ? proDemoPage : null);
const routeOf = new Map(pages.map(({ route }) => [join(out, route.slice(1), "index.html"), route]));
const awaitedChunks = (route) => {
  const page = route === undefined ? null : awaitedAt(route);
  if (!page) return [];
  // The module later.js imports and the one it only re-exports, by name.
  const found = chunks.filter((name) => new RegExp(`^${page}-[\\w-]+\\.js$`).test(name));
  if (found.length === 0) throw new Error(`site-ljos: no ${page}-*.js chunk in ${assetsDir} for the page at ${route} to wait for`);
  return found;
};
for (const file of htmlUnder(out)) {
  const html = readFileSync(file, "utf8");
  // The page's entry is not a module script once it is prerendered: it is
  // started after the first paint (ljos-web/site `startAfterPaint`), from
  // `data-ljos-start`; the chunks the bundler wrote as module scripts of
  // their own are its imports, and preloads beside it. A page that is not
  // prerendered keeps its module scripts. Either is what the page loads
  // without a shell.
  const scripts = [
    ...html.matchAll(/<script data-ljos-start="([^"]*?)assets\/([\w.-]+\.js)"/g),
    ...html.matchAll(/<script type="module"[^>]*\bsrc="([^"]*?)assets\/([\w.-]+\.js)"/g),
  ];
  // A page with no script of the app's (a redirect) has no shell to keep.
  if (scripts.length === 0) continue;
  const prefix = scripts[0][1];
  // What the page itself is made with: its entry, everything that
  // imports, and the module it waits for. The head asks for these too
  // where a shell is kept, as the page starts, ahead of the shell's: such
  // a page is held unseen until its shell is in, so its first paint
  // gains nothing from the entry coming after it, and the head's
  // watchdog counts every module still on its way.
  const own = closureOf([...scripts.map((match) => match[2]), ...awaitedChunks(routeOf.get(file))]);
  // Written beside the page, not in it: seventy-odd hashed names a shell
  // is a kilobyte and more of every page's first load, gzip or not (a
  // hash does not compress), for the few readers who kept a shell. They
  // ask for this file once, from the head; the rest never do.
  const modules = {
    page: [...own].map((name) => `${prefix}assets/${name}`),
    ...Object.fromEntries(
      Object.entries(shellChunks).map(([shell, closure]) => [
        shell,
        [...closure].filter((name) => !own.has(name)).map((name) => `${prefix}assets/${name}`),
      ]),
    ),
  };
  const sidecar = file.replace(/\.html$/, ".modules.json");
  writeFileSync(sidecar, JSON.stringify(modules));
  const meta = `<meta name="ljos-modules" content="${prefix}${relative(out, sidecar).split(sep).join("/")}">`;
  const at = html.indexOf("<head>");
  writeFileSync(file, `${html.slice(0, at + 6)}\n    ${meta}\n    ${askKept}${html.slice(at + 6)}`);
}

// Each page's icon is named in its head, at the base: a page that names
// none is asked `/favicon.ico` of the address's root, which below a
// project's base is not the site's, and is not there. (Its address, the
// sitemap and robots.txt are ljos-web's, from `metadata` above.)
const icons = `<link rel="icon" href="${base}favicon.svg" type="image/svg+xml">\n    <link rel="apple-touch-icon" href="${base}apple-touch-icon.png">`;
for (const { route } of pages) {
  const file = join(out, route.slice(1), "index.html");
  const html = readFileSync(file, "utf8");
  // At the head's end, after the charset: nothing reads them while
  // the page loads.
  const at = html.indexOf("</head>");
  if (at < 0) throw new Error(`site-ljos: ${file} has no </head> to name its icon in`);
  writeFileSync(file, `${html.slice(0, at)}  ${icons}\n  ${html.slice(at)}`);
}

// The page for an address the site has no page for. Pages serves the
// one `404.html` at the site's root for a missing address at any depth
// below it, so nothing in it is relative: every address in it starts
// at the base this build stands at. It is plain HTML, with no script:
// it says what happened and where to go, in the shell's own colours
// and words, and needs nothing else to.
// DECISION: written by hand here rather than prerendered from the
// shell: a prerendered page asks for its script and styles relative to
// its own depth, which a page served at every depth cannot.
const notFound = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="ljos-base" content="${base}">
    <meta name="robots" content="noindex">
    <meta name="description" content="There is no page at this address on ljos.dev.">
    <title>Page not found — Ljós</title>
    ${icons}
    <style>
      :root { color-scheme: light dark; --bg: #fdfbf6; --panel: #f6f1e6; --ink: #2b251d; --muted: #6b5f4c; --accent: #9a6210; --border: #ddd2bd; --on-accent: #ffffff; }
      @media (prefers-color-scheme: dark) { :root { --bg: #1a1712; --panel: #241f19; --ink: #ece5d8; --muted: #b3a892; --accent: #e0a43c; --border: #453a2d; --on-accent: #1a1712; } }
      html, body { margin: 0; background: var(--bg); color: var(--ink); font-family: system-ui, sans-serif; }
      body { min-height: 100vh; display: flex; flex-direction: column; }
      header { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 22px; padding: 12px 20px; border-bottom: 1px solid var(--border); }
      header .home { display: flex; align-items: center; }
      nav { display: flex; gap: 22px; }
      nav a { color: var(--ink); text-decoration: none; font-size: 14px; }
      a:hover { text-decoration: underline; }
      a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      main { flex: 1; width: min(680px, calc(100% - 32px)); margin: 0 auto; padding: 48px 0; }
      h1 { font: bold 34px Georgia, serif; margin: 0 0 12px; }
      p { font-size: 16px; line-height: 1.5; color: var(--muted); margin: 0 0 24px; }
      main .go { display: inline-block; padding: 10px 14px; background: var(--accent); color: var(--on-accent); font-weight: bold; font-size: 15px; text-decoration: none; }
      main .docs { margin-left: 12px; color: var(--accent); font-size: 15px; }
      footer { padding: 12px 20px; border-top: 1px solid var(--border); background: var(--panel); color: var(--muted); font-size: 12px; text-align: center; }
      footer a { color: var(--ink); text-decoration: underline; text-underline-offset: 2px; }
    </style>
  </head>
  <body>
    <header>
      <a class="home" href="${base}" aria-label="Ljós, home"><img src="${base}ljos.svg" width="90" height="40" alt=""></a>
      <nav aria-label="Site">
        <a href="${base}start/">Docs</a>
        <a href="${base}demos/">Demos</a>
        <a href="${base}showcase/">Showcase</a>
        <a href="https://github.com/hal-c2/ljos-ui">GitHub</a>
      </nav>
    </header>
    <main>
      <h1>Page not found</h1>
      <p>There is no page at this address. It may have moved, or the link that brought you here may be mistyped.</p>
      <a class="go" href="${base}">Go to the front page</a><a class="docs" href="${base}start/">Read the docs</a>
    </main>
    <footer>Malleable software, everywhere · MIT · <a href="https://community-software.org/">Community principles</a></footer>
  </body>
</html>
`;
writeFileSync(join(out, "404.html"), notFound);

// Each docs page's reading, beside its HTML: what a shell already
// running reads to show that page in place (bundle/nav.js), the same
// data the page's own HTML was made with.
site.pages.forEach((page, i) => writeFileSync(join(out, page.route.slice(1), "page.json"), JSON.stringify(slim[i])));

writeShared(out);
// Each pro demo's files as they are, where its page compiles an edit
// against them: what an edit does not change (a model, the other
// files) is read from here, by the address the compiler gives it.
for (const demo of Pro.demos) cpSync(Pro.targetOf(demo), join(out, Pro.sourceAt(demo)), { recursive: true });
console.log(`site-ljos: ${pages.length} pages (${site.pages.length} docs) from ${docs}, standing at ${base}`);
console.log(`site-ljos: ${out} (${built.files.length} files, ${built.bytes} bytes)`);
// Where the build's time went, so a slow one says which part was slow.
const { client, "client again": again, server, prerender, renders, jobs } = built.timings;
console.log(`site-ljos: client ${client} ms${again === undefined ? "" : ` (${again} ms of it built again)`}, server ${server} ms (at once), ${renders} prerenders ${prerender} ms on ${jobs} jobs`);
