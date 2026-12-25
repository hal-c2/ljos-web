.pragma library
.import "../dressed.js" as Dress
// What the site shows only once a reader asks for it, each a module of
// its own: they are drawn with Ljós's own controls, which no page's first
// load carries (tests/payload.spec.js). Each is one function, the same
// each time it is asked for, so a loader is not given a new source on
// every read, and what is drawn with those controls comes dressed: with
// the shell's look for them on (dressed.js).
function shellChoices() { return Dress.dressed(import("./ShellChoices.ljos")); }
function languageChoices() { return Dress.dressed(import("./LanguageChoices.ljos")); }
function shellSource() { return Dress.dressed(import("./ShellSource.ljos")); }
// The front page, which no other page's first load carries. It is chosen
// by the address alone, the same in the prerender and the browser, so a
// page made at `/` waits for it before it is written or taken over (a
// Loader's `awaited` source), and the page as written holds it all the same.
function landing() { return import("./Landing.ljos"); }
landing.awaited = true;

// The showcase, which no other page's first load carries, with its apps'
// data (ShowcaseApps). It is chosen by the address alone, the same in the
// prerender and the browser, so a page made at `/showcase/` waits for it
// before it is written or taken over (a Loader's `awaited` source), and
// the page as written holds it all the same.
function showcase() { return import("./ShowcasePage.ljos"); }
showcase.awaited = true;

// The framework review, which no other page's first load carries, with
// its numbers, code and words (ReviewBuilt). Chosen by the address alone,
// as the showcase is, so the page made at `/review/` waits for it.
function review() { return import("./ReviewPage.ljos"); }
review.awaited = true;
// What the review's first load leaves out (scripts/build.mjs): every
// feature's code, each entry's MIME library, pictures and words, and the
// part of the page that shows them, fetched once the page has come to
// life.
function reviewLater() { return import("./review-later.json"); }
function reviewRest() { return import("./ReviewRest.ljos"); }
// A chart of the review drawn by Ljos.Charts (ReviewBars.ljos), with the
// charts' faces and the compiler it is compiled with, fetched once the
// page has come to life: until then each chart stands as its list.
function reviewBars() { return import("./ReviewBars.ljos"); }
// The review's numbers over time (ReviewHistory.ljos), with its charts'
// code and the commits' numbers it draws (review-history.json), fetched
// only once a reader picks the Over time tab.
function reviewHistory() { return import("./ReviewHistory.ljos"); }
function reviewHistoryData() { return import("./review-history.json"); }

// The charts, which no other page's first load carries, with what they
// were measured at (ChartsBuilt). Chosen by the address alone, as the
// review is, so the page made at `/charts/` waits for it. The charts
// themselves, their wasm and the compiler come once the page runs
// (charts-live.js).
function charts() { return import("./ChartsPage.ljos"); }
charts.awaited = true;

// How light a Ljós app is, which no other page's first load carries,
// with its numbers (LightBuilt). Chosen by the address alone, as the
// charts are, so the page made at `/light/` waits for it. The guest it
// boots is fetched only when the reader asks (light.js).
function light() { return import("./LightPage.ljos"); }
light.awaited = true;

// The components page, which no other page's first load carries, with
// the package Ljos.Components it shows (ComponentsData, ComponentSamples).
// Chosen by the address alone, as the review is, so the page made at
// `/components/` waits for it.
function components() { return import("./ComponentsPage.ljos"); }
components.awaited = true;
// What the components page runs: the look's panel and the live cards,
// with Ljos.Components and its catalogue (ComponentsDeck). Not awaited:
// the page is written with each card's heading, and the cards come once
// it runs.
function componentsDeck() { return Dress.dressed(import("./ComponentsDeck.ljos")); }
// The package's files, as a card's live block is given them: fetched
// only once a reader runs or edits one.
function componentFiles() { return import("./components-files.json"); }

// The demos page, which no other page's first load carries: the Pantry
// and the demos it shows are the front page's too, which a docs page has
// no use for. It is chosen by the address alone, so the page made at
// `/demos/` waits for it, as the front page's does.
function demosPage() { return import("./DemosPage.ljos"); }
demosPage.awaited = true;

// A pro demo's page, which no other page's first load carries: it is
// chosen by the address alone, so the page made at a pro demo's route
// waits for it, as the showcase's does. It is one module for every pro
// demo, so the page is kept from one to the next.
function proDemo() { return import("./ProDemoPage.ljos"); }
proDemo.awaited = true;
function liveSource() { return Dress.dressed(import("./LiveSource.ljos")); }
// The Source of the file picked in a workbench (PageSource.ljos): only a
// shell with a place for it shows it.
function pageSource() { return import("./PageSource.ljos"); }
// What the search found: no page is written with a query typed.
function searchResults() { return import("./SearchResults.ljos"); }
