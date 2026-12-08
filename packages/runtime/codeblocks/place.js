// Where a page's examples stand, so it shows each listing once. The
// build decides it (remark.js, site-ljos's scripts/build.mjs) and writes
// the page so: nothing here runs in a reader's browser. parse.js is what
// the page imports whole to rerun an edit, so placing lives apart from
// it and loads with no live example.

import { SOURCES, ended, exampleFiles, mainOf, spelled } from "./parse.js";

// A page shows each listing once. An example with a tab for each of its
// files is where a reader reads, edits and runs them, so the page shows
// none of those files again on its own:
//
// - the example stands at its entry's fence (its first, where it has no
//   entry) and takes the place of the run of neighbouring fences around
//   it that are its own, or listings of files it holds;
// - one of those that prose stands apart from goes too, and where it
//   stood the page says the file is a tab of the example above or below
//   (`pointerWords`), so the prose that introduced it points at
//   something;
// - a listing of a file the example holds is a fence of the same name
//   (`file=`, or `Main.ljos` or `Main.qml` for an `ljos` or `qml` fence
//   that names none) and the
//   same code, whitespace aside. Where only the name is the same, the
//   two are different files: both stay, and `warnings` says so where
//   the listing wrote its name.
//
// `figures` are the examples a host makes figures of (those that
// compiled and ran), `fences` every fence of the page in order (what
// `assemble` was given), and `slot(fence)` where the host holds it,
// `{ parent, index }`, which tells neighbours from fences prose stands
// between. Answers `{ placed, dropped, warnings }`: `placed` is
// `[{ example, at, replaces, points }]` in page order, each point
// `{ fence, name, above }`; `dropped` the figures of one file that
// stand nowhere, as each would repeat a file a tabbed example holds and
// runs with the same files around it.
export function placeExamples(figures, fences, slot) {
  const order = new Map(fences.map((fence, i) => [fence, i]));
  const tabbed = figures.filter((example) => example.display.length > 1);
  const holder = new Map();
  for (const example of tabbed) for (const fence of example.blocks) holder.set(fence, example);
  const warnings = [];
  for (const fence of fences) {
    if (holder.has(fence)) continue;
    const name = listedName(fence);
    if (name == null) continue;
    const code = squeezed(fence.code);
    const same = tabbed.find((example) => example.display.some((file) => file.name === name && squeezed(file.code) === code));
    if (same) {
      holder.set(fence, same);
      continue;
    }
    if (fence.file == null) continue;
    for (const example of tabbed)
      if (example.display.some((file) => file.name === name))
        warnings.push(`line ${fence.line} lists ${name}, and the example at line ${entryFence(example).line} holds a different ${name}: both are shown`);
  }
  // A figure of one file goes only where the tab's run is its run too:
  // the files it reads beside the one it shows (`files=`, a harness
  // around it) are the same in the example that holds it. Where they
  // differ it is another run of the same listing: it stays, the page
  // shows that code twice, and the build says why before it stops.
  const dropped = figures.filter((example) => {
    if (example.display.length !== 1) return false;
    const fence = example.blocks.find((block) => holder.has(block));
    if (!fence) return false;
    const held = holder.get(fence);
    if (runsWithin(example, held, listedName(fence))) return true;
    holder.delete(fence);
    warnings.push(
      `line ${fence.line} runs ${listedName(fence)} with other files than the example at line ${entryFence(held).line}, which shows the same ${listedName(fence)}: both are shown`,
    );
    return false;
  });
  const placed = [];
  for (const example of figures) {
    if (dropped.includes(example)) continue;
    const at = entryFence(example);
    const taken = [...holder].filter(([, held]) => held === example).map(([fence]) => fence);
    const here = slot(at);
    const beside = (index) => taken.find((fence) => fence !== at && slot(fence).parent === here.parent && slot(fence).index === index);
    const replaces = [at];
    for (let index = here.index - 1, fence; (fence = beside(index)); index--) replaces.unshift(fence);
    for (let index = here.index + 1, fence; (fence = beside(index)); index++) replaces.push(fence);
    const points = taken
      .filter((fence) => !replaces.includes(fence))
      .sort((a, b) => order.get(a) - order.get(b))
      .map((fence) => ({ fence, name: listedName(fence), above: order.get(at) < order.get(fence) }));
    placed.push({ example, at, replaces, points });
  }
  placed.sort((a, b) => order.get(a.at) - order.get(b.at));
  return { placed, dropped, warnings };
}

// What the page says where a file an example holds in a tab was listed:
// the file's name, then where its tab is. `pointerWords` is the whole
// line as inline Markdown; `pointerRest` the words after the name.
export const pointerRest = ({ above }) => ` is a tab of the example ${above ? "above" : "below"}.`;
export const pointerWords = ({ name, above }) => `\`${name}\`${pointerRest({ above })}`;

// The listings of a page that show the same code, whitespace aside:
// `listings` is `[{ code, … }]`, every code a reader is shown, on its
// own or in a tab. Answers `[[first, again]]`, each repeat with the
// listing it repeats.
export function listedTwice(listings) {
  const seen = new Map();
  const twice = [];
  for (const listing of listings) {
    const key = squeezed(listing.code);
    if (key === "") continue;
    if (seen.has(key)) twice.push([seen.get(key), listing]);
    else seen.set(key, listing);
  }
  return twice;
}

// What a page shows of its fences once its examples are placed: each
// placed example's files, at the lines their fences were, and every
// fence none of them took, as `[{ code, name, line }]`.
export function shownListings(placed, fences) {
  const gone = new Set(placed.flatMap(({ replaces, points }) => [...replaces, ...points.map(({ fence }) => fence)]));
  return [
    ...placed.flatMap(({ example }) =>
      example.display.map((file, i) => ({ code: file.code, name: file.name, line: example.blocks[i]?.line ?? 0 })),
    ),
    ...fences.filter((fence) => !gone.has(fence)).map((fence) => ({ code: fence.code, name: listedName(fence) ?? fence.lang ?? "code", line: fence.line })),
  ];
}

const squeezed = (code) => String(code).replace(/\s+/g, " ").trim();

// Whether every file `one` reads, with its harness spliced in, is the
// same file in what `holder` runs: then running `holder` runs `one`'s
// listing as `one` would, and `one` adds nothing a reader could miss.
// `listed` is the file the page matched, whitespace aside, as a reader
// reads a listing; every other file is what the run reads, and a space
// inside a string there is another run, so it is compared as written.
function runsWithin(one, holder, listed) {
  const theirs = exampleFiles(holder).files;
  return Object.entries(exampleFiles(one).files).every(
    ([name, content]) => Object.hasOwn(theirs, name) && sameContent(content, theirs[name], name === listed),
  );
}

const sameContent = (a, b, loosely) =>
  typeof a === "string" || typeof b === "string"
    ? typeof a === typeof b && (loosely ? squeezed(a) === squeezed(b) : ended(a) === ended(b))
    : a.length === b.length && a.every((byte, i) => byte === b[i]);

// The file a fence lists: the name it writes, or an `ljos` or `qml`
// fence's `Main.ljos` or `Main.qml`; a fence of any other language that
// names none lists no file.
const listedName = (fence) =>
  fence.file != null ? spelled(fence.file) : SOURCES.has(fence.lang) ? mainOf(fence.lang) : null;

// The fence an example's figure stands at: its entry's, else its first.
const entryFence = (example) => example.blocks.find((fence) => listedName(fence) === example.entry) ?? example.blocks[0];
