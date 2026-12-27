// A drawing in SVG as Qt makes a picture of it: of the size QtSvg makes of
// the file (`measured`), its `viewBox` stretched over that, each way on its
// own. A browser has a size of its own for one: 300 by 150, or as much of
// that as has the drawing's shape, where the file says no more than a
// `viewBox`, and an inch is 96 to it. Whoever cuts frames out of a drawing,
// or reads its pixels, is given the file with Qt's size written in it.
//
// Not here: a file that says neither a size nor a `viewBox`, which Qt gives
// the bounds of what it draws.
import { guardedFetch, own, sourced } from "../guard.js";
import { measured, SCALABLE } from "./Image.js";

const NONE = Object.freeze({ width: 0, height: 0, url: "" });

function sized(root) {
  const size = measured(root);
  if (!size) return null;
  const { width, height, view } = size;
  root.setAttribute("width", width);
  root.setAttribute("height", height);
  root.setAttribute("viewBox", (view ?? [0, 0, width, height]).join(" "));
  root.setAttribute("preserveAspectRatio", "none");
  return { width, height };
}

// `.svgz` is the same, compressed: opened here where what served it did not.
async function read(response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

// The drawing at `url`: its size, and where the browser finds the file made
// of it, which is whoever asked's to let go of.
export async function drawing(url) {
  let response;
  try {
    response = await guardedFetch(url);
  } catch {
    response = null;
  }
  if (!response?.ok) throw new Error(`Cannot open file '${url}', because: No such file or directory`);
  const parsed = new DOMParser().parseFromString(await read(response), "image/svg+xml");
  const wrong = parsed.querySelector("parsererror");
  const root = parsed.documentElement;
  if (wrong || root.localName !== "svg") throw new Error(`Cannot read file '${url}', because: ${wrong?.textContent ?? ""}`);
  const size = sized(root);
  if (!size) return NONE;
  const file = new Blob([new XMLSerializer().serializeToString(parsed)], { type: "image/svg+xml" });
  return { ...size, url: URL.createObjectURL(file) };
}

// One file for everything that asks for the same address, for as long as the
// page lasts.
const kept = new Map();

// `sourced`, for what goes by a picture's size or its pixels. A drawing that
// cannot be read is left to the browser, as it is: one on a server that lets
// no page read it, and one that is none.
export function pictured(element, url) {
  const address = String(url);
  if (!SCALABLE.test(address)) return sourced(element, url);
  // A live example may be given another file in this one's place, and an
  // address that is the file itself may be one of any number.
  const passing = address.startsWith("data:") || own(address);
  let made = kept.get(address);
  if (!made) {
    made = drawing(address);
    if (!passing) kept.set(address, made);
  }
  made.then(
    (file) => {
      if (!file.url) return sourced(element, url);
      if (passing) for (const over of ["load", "error"]) element.addEventListener(over, () => URL.revokeObjectURL(file.url), { once: true });
      // The part of it the address names, too.
      sourced(element, file.url + (/#.*/s.exec(address)?.[0] ?? ""));
    },
    () => {
      // The next to ask tries again.
      kept.delete(address);
      sourced(element, url);
    },
  );
}
