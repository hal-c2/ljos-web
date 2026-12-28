import { guardedFetch, own, says } from "./guard.js";
// `ljos-web/files`: the files a page reads by address (a JsonListModel's
// `source`), and who is told when one changes. Nothing polls: a file is
// read again only when something says it changed.
//
// - A dev server says so itself: the Vite plugin sends `ljos-web:file` for a
//   saved file no module imports, and this module listens through
//   `import.meta.hot`, which a built site does not have.
// - `ljos-web/compiler` is given a project's files: what is not QML among
//   them is read from here, and a compile given another text of one says it
//   changed.
// - A host that knows of a change some other way says `changed(url)`.
//
// The files are kept on `globalThis`, so that the compiler (loaded only when
// a page compiles) and the modules a page has share them however they were
// loaded.
const KEY = Symbol.for("ljos-web/files");
const files = (globalThis[KEY] ??= { given: new Map(), readers: new Map() });

// An address without what a server is not asked for.
const address = (url) => {
  const parsed = new URL(url, document.baseURI);
  parsed.hash = "";
  return parsed.href;
};

// What the file at `at` was given, `{ text, before }`, or nothing for a file
// that is fetched: told to its readers when it reads otherwise than it did,
// the first time too, since one may have fetched the file or failed to.
function give(at, now) {
  const was = files.given.get(at);
  if (now) files.given.set(at, now);
  else files.given.delete(at);
  if (now?.text !== was?.text) changed(at);
}

// `text` is what the file at `url` reads as from now on.
export function provide(url, text) {
  give(address(url), { text });
}

// The same of a version that is tried and may not be after all: it stands on
// what the file was given before it. Answers what settles it, called with true
// where the version is the one that runs, and with false where it was refused
// and the file is what it would be had this never been given. Versions may be
// settled in any order.
export function trial(url, text) {
  const at = address(url);
  const mine = { text, before: files.given.get(at) };
  give(at, mine);
  return (taken) => {
    if (!taken) {
      if (files.given.get(at) === mine) give(at, mine.before);
      for (let one = files.given.get(at); one; one = one.before) if (one.before === mine) one.before = mine.before;
    }
    mine.before = undefined;
  };
}

// The file at `url` is not given any more: it is fetched again.
export function withdraw(url) {
  give(address(url));
}

// The file at `url` changed: each of its readers reads it again.
export function changed(url) {
  for (const reader of [...(files.readers.get(address(url)) ?? [])]) says(reader);
}

// Each address somebody watches, for who knows of a file and not by which of
// its addresses it is read.
export const watched = () => [...files.readers.keys()];

// `reader` is called each time the file at `url` changes, until the function
// this answers is.
export function watch(url, reader) {
  const at = address(url);
  let readers = files.readers.get(at);
  if (!readers) files.readers.set(at, (readers = new Set()));
  readers.add(reader);
  return () => {
    readers.delete(reader);
    if (!readers.size && files.readers.get(at) === readers) files.readers.delete(at);
  };
}

// The text of the file at `url`: what was given of it, or what the server
// answers. A refusal says the file and why. A project that has none but the
// files it was given (`own`) has its own, whatever was given at its address
// to a page that compiled it as one that has others.
export async function read(url, { signal } = {}) {
  const at = address(url);
  if (files.given.has(at) && !own(at)) return files.given.get(at).text;
  // A save is read as saved, not as a cache kept it.
  const response = await guardedFetch(at, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText || "the server would not give it"}`.trim());
  // A server that serves an app answers an address it has no file for with
  // the app's page: that is the file not being there, not broken JSON.
  if (/^text\/html\b/.test(response.headers.get("content-type") ?? "") && !/\.html?$/.test(new URL(at).pathname)) {
    throw new Error("not there: the server answered with a page");
  }
  return response.text();
}

if (import.meta.hot) {
  // The server answers every address of a file with it, whatever its query,
  // and reads the address as `decodeURI` does: `%2F` is no `/` to it, but
  // three letters of the file's name. One that cannot be read so it has no
  // file for.
  const named = (path) => {
    try {
      return decodeURI(path);
    } catch {
      return path;
    }
  };
  import.meta.hot.on("ljos-web:file", ({ paths }) => {
    for (const at of watched()) {
      const { origin, pathname } = new URL(at);
      if (origin === self.origin && paths.includes(named(pathname))) changed(at);
    }
  });
}
