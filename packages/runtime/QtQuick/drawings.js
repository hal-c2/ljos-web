// A drawing in SVG as Qt makes a picture of it: of the size QtSvg makes of
// the file (`measured`), its `viewBox` stretched over that, each way on its
// own. A browser has a size of its own for one: 300 by 150, or as much of
// that as has the drawing's shape, where the file says no more than a
// `viewBox`, and an inch is 96 to it. Whoever cuts frames out of a drawing,
// or reads its pixels, is given the file with Qt's size written in it.
//
// Not here: a file that says neither a size nor a `viewBox`, which Qt gives
// the bounds of what it draws.
import { guardedFetch, own, shellShown, sourced } from "../guard.js";
import { measured, SCALABLE } from "./Image.js";

export { SCALABLE, shellShown };

const NONE = Object.freeze({ width: 0, height: 0, url: "" });

export function sized(root) {
  const size = measured(root);
  if (!size) return null;
  const { width, height, view } = size;
  root.setAttribute("width", width);
  root.setAttribute("height", height);
  root.setAttribute("viewBox", (view ?? [0, 0, width, height]).join(" "));
  root.setAttribute("preserveAspectRatio", "none");
  return { width, height };
}

// `.svgz` is the same, compressed: opened here where what served it did not. A
// file may unpack to a thousand times its bytes, and may be anybody's, so no
// more is made of one than this many: past what any drawing is.
const MOST = 64 * 2 ** 20;
async function unpacked(file) {
  const bytes = await file.arrayBuffer();
  const [first, second] = new Uint8Array(bytes);
  if (first !== 0x1f || second !== 0x8b) return bytes;
  let size = 0;
  const counted = new TransformStream({
    transform(chunk, controller) {
      size += chunk.length;
      if (size > MOST) throw new Error("Unpacked, it is too large.");
      controller.enqueue(chunk);
    },
  });
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(counted)).arrayBuffer();
}

// XML says itself what it is written in: with the mark it starts with, or in
// its first line, whose letters are the same in all that say it there. One in
// letters nobody knows, or not in those it says, is none.
function written(bytes) {
  const all = new Uint8Array(bytes);
  const [first, second] = all;
  const start = new TextDecoder("latin1").decode(all.subarray(0, all.indexOf(0x3e)));
  const said = first === 0xfe && second === 0xff ? "utf-16be" : first === 0xff && second === 0xfe ? "utf-16le" : /^<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)/.exec(start)?.[1];
  let decoder;
  try {
    decoder = new TextDecoder(said, { fatal: true });
  } catch {
    throw new Error(`Encoding ${said} is unsupported (line 1)`);
  }
  try {
    return decoder.decode(bytes);
  } catch {
    throw new Error("Encountered incorrectly encoded content.");
  }
}

// `file` unpacked and in UTF-8, which is what every browser reads a drawing in
// whatever it says; an empty one where it is in no letters anybody knows.
// A picture of another kind that was packed is none to Qt, either.
export async function plain(file) {
  try {
    return new Blob([written(await unpacked(file)).replace(/^<\?xml[^>]*>/, "")]);
  } catch {
    return new Blob();
  }
}

// The file at `url`, as a document, asked for as `init` says.
export async function opened(url, init) {
  let response;
  try {
    response = await guardedFetch(url, init);
  } catch {
    response = null;
  }
  if (!response?.ok) throw new Error(`Cannot open file '${url}', because: No such file or directory`);
  const unread = (why) => new Error(`Cannot read file '${url}', because: ${why}`);
  const text = await unpacked(response).then(written).catch(({ message }) => Promise.reject(unread(message)));
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
  const wrong = parsed.querySelector("parsererror");
  const root = parsed.documentElement;
  if (wrong || root.localName !== "svg") throw unread(wrong?.textContent ?? "");
  return parsed;
}

export const serialized = (parsed) => new XMLSerializer().serializeToString(parsed);
// The part of a file an address names.
export const part = (address) => /#.*/s.exec(address)?.[0] ?? "";

// The drawing at `url`: its size, and where the browser finds the file made
// of it, which is whoever asked's to let go of.
export async function drawing(url) {
  const parsed = await opened(url);
  const size = sized(parsed.documentElement);
  if (!size) return NONE;
  return { ...size, url: URL.createObjectURL(new Blob([serialized(parsed)], { type: "image/svg+xml" })) };
}

// The files the page has made, by the address each was made from: one for
// everything that asks for the same address while something holds a picture
// of it, and no longer. The browser goes by the same of what it loads itself:
// an address is asked for again once no picture of it is left.
const made = new Map();
const held = new WeakMap();
const gone = new FinalizationRegistry(({ address, file }) => {
  URL.revokeObjectURL(file.url);
  if (made.get(address)?.deref() === undefined) made.delete(address);
});

function fileOf(address) {
  // A project that is given its files may be given another in this one's
  // place, and what the page read from there before is not the project's.
  const passing = own(address);
  const known = passing ? undefined : made.get(address)?.deref();
  if (known) return known;
  const entry = { ready: drawing(address) };
  if (!passing) made.set(address, new WeakRef(entry));
  entry.ready.then(
    (file) => gone.register(entry, { address, file }),
    // The next to ask tries again.
    () => made.get(address)?.deref() === entry && made.delete(address),
  );
  return entry;
}

// `sourced`, for what goes by a picture's size or its pixels. A drawing is
// left to the browser, as it is, where the page cannot read it (one on a
// server that lets no page, and one that is none), and where the browser does
// not take what the page has made: a page's policy may allow the address and
// no `blob:`.
export function pictured(element, url) {
  const address = String(url);
  if (!SCALABLE.test(address)) return sourced(element, url);
  const entry = fileOf(address);
  held.set(element, entry);
  entry.ready.then(
    (file) => {
      if (!file.url) return sourced(element, url);
      // The part of it the address names, too.
      sourced(element, file.url + part(address));
      const { src } = element;
      element.addEventListener(
        "error",
        (event) => {
          if (element.src !== src) return;
          event.stopImmediatePropagation();
          // Not tried with the next.
          URL.revokeObjectURL(file.url);
          file.url = "";
          sourced(element, url);
        },
        { capture: true, once: true },
      );
    },
    () => sourced(element, url),
  );
}
