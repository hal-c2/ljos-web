// Prerendering: a component made where there is no browser, written
// out as the HTML a page is served with, for the page to be read
// before (or without) its script and taken over by it when it runs
// (`hydrate`, in `./object.ts`).
//
// The compiled QML is the same on both sides — `qmlc`'s output names
// no DOM, only components over this runtime — so a prerender runs the
// same runtime, over whichever kernel the build chose, in Node over
// the document of `./server/dom.js`. Solid draws and Ljós decides
// there exactly as in the browser; what differs is only the document
// under them, and what it cannot do (paint a canvas, run a GPU, load
// a picture) the page does as it hydrates, over the elements this
// wrote. See docs/LJOS_WEB.md, the prerender section, for the limits.
//
// A render takes the process's globals over, so a build renders in a
// process of its own: `buildSite({ prerender: true })` in `./site.js`
// does so for a whole site. A host of its own calls, in one Node
// process per page:
//
//   installPrerenderGlobals();
//   const { renderToString } = await import("ljos-web/server");
//   const html = await renderToString(Entry);
//
// and puts `html` in the element its page hydrates.
import { createRenderEffect, createRoot, createSignal, flush } from "solid-js";
import { mount, settleMaking } from "./object.ts";
import { prerenderAt } from "./Ljos/address.js";
import { installPrerenderGlobals, renumber, serialize } from "./server/dom.js";

export { installPrerenderGlobals };

// Makes `Component` as a page of `width` by `height` (the size its
// root is told it fills, for what sizes itself by it) and gives the
// HTML of what it made: the elements, their text, their links and
// their styles as the first paint will have them, each made element
// carrying the number `hydrate` knows it by.
//
// What is still on its way when the page settles — a picture loading,
// a model fetching — is in the state it starts in; a page whose words
// come from the network prerenders without them and has them when it
// hydrates, as it would on a first load anywhere.
//
// `route` is the route a site lists the page at (`prerender.pages`): a
// router of Ljós's on it shows that route, as it does in the browser
// at that page's address.
export function renderToString(Component, options) {
  // One page is made at a time: what it loads in its own time is made
  // knowing the route of the page it is for (`prerenderAt`), which is the
  // process's while it is made.
  const made = rendering.then(() => renderOne(Component, options));
  rendering = made.catch(() => {});
  return made;
}
let rendering = Promise.resolve();

async function renderOne(Component, { props = {}, width = 1280, height = 720, route = null } = {}) {
  const document = globalThis.document?.createElement ? globalThis.document : installPrerenderGlobals({ width, height });
  const host = document.createElement("div");
  host._width = width;
  host._height = height;
  document.body.appendChild(host);
  // The host is the page's own element (`#app`), which a browser's
  // parser made: what the component makes is numbered from here, as
  // the client's hydration counts it.
  renumber(document);
  prerenderAt(route);
  let root;
  try {
    root = mount(Component, host, props);
    // What completion set going settles in microtasks: let it, in the
    // rounds `hydrate` takes the page over in. What it makes once what
    // it loads has come is the same page's, at the same route.
    await settleMaking();
  } catch (error) {
    // The render's error is the one to say, whatever taking the page
    // down then throws.
    try {
      takeDown(root, host);
    } catch {}
    throw error;
  } finally {
    prerenderAt(undefined);
  }
  try {
    const mark = (node) => {
      for (const child of node.childNodes ?? []) {
        if (child.nodeType === 1 && child.$hk !== undefined) child.setAttribute("data-hk", child.$kind ? `${child.$hk}:${child.$kind}` : String(child.$hk));
        mark(child);
      }
    };
    mark(host);
    const html = [...host.childNodes].map(serialize).join("");
    // The rules the runtime gives a page by an adopted sheet, which a
    // page with no script run has not been given: written with the
    // page, so that it is laid out as it is written. A rule for classes that
    // nothing on this page has is left to the script, which adopts it for
    // what it makes: this process has those of the pages before, too.
    const rules = (document.adoptedStyleSheets ?? [])
      .map((sheet) => sheet.cssText ?? "")
      .filter(Boolean)
      .join("\n")
      .replace(/([^{}]+)\{[^{}]*\}/g, (rule, selector) => {
        const names = selector.match(/(?<=\.)qq-[\w-]+/g);
        return !names || names.some((name) => html.includes(name)) ? rule : "";
      });
    return (rules ? `<style>${rules.replaceAll("</style", "<\\/style")}</style>` : "") + html;
  } finally {
    takeDown(root, host);
  }
}

// Takes a page down: its host goes, whatever the page's destruction does.
function takeDown(root, host) {
  try {
    root?.dispose?.();
  } finally {
    host.remove();
  }
}

// Whether an uncaught error has halted this process's reactivity. Solid
// then takes no update, of this component or of any made later: what
// renders several in one process goes on in another. Asked by a write
// and whether its effect saw it, as Solid has no public word for it.
export function reactivityHalted() {
  const [value, setValue] = createSignal(0);
  let seen;
  const dispose = createRoot((end) => {
    createRenderEffect(value, (now) => {
      seen = now;
    });
    return end;
  });
  try {
    setValue(1);
    flush();
    return seen !== 1;
  } catch {
    // What was still queued threw out of the flush, which halts it.
    return true;
  } finally {
    dispose();
  }
}
