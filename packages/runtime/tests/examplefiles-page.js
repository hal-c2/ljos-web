// The reader's page of examplefiles.spec.js: each example of
// examplefiles-fixtures.js as a live code block, mounted when a test
// names it, in a page whose address is not the examples'.
import "../codeblocks/codeblock.css";
import "../style.css";
import { mountLiveCodeBlock } from "../codeblocks/live.js";
import { EXAMPLES } from "./examplefiles-fixtures.js";

// The blocks mounted, by example, for a test to dispose.
const blocks = {};
// The projects the page has enclosed, by root, and the addresses the files
// of each one's versions are loaded from: those of the file `named`, or all.
window.enclosed = (named) => {
  const addresses = (project) =>
    project ? [...[...project.files].filter(([name, { url }]) => url && (named ?? name) === name).map(([, { url }]) => url), ...addresses(project.before)] : [];
  const projects = [...(globalThis[Symbol.for("ljos-web/enclosed")]?.values() ?? [])];
  return Object.fromEntries(projects.map((project) => [project.root, [...new Set(addresses(project))]]));
};

// The text files of examples the page was given to read, by address.
window.provided = () => [...(globalThis[Symbol.for("ljos-web/files")]?.given.keys() ?? [])].filter((url) => url.startsWith("ljos-example:"));

// The page's own compiler, loaded with the first compile as a block does it,
// and how many of its compiles are on their way: those a later edit overtook
// too, which a block's `idle()` does not wait for.
window.compiling = 0;
async function compile(request) {
  window.compiling++;
  try {
    return await (await import("../compiler/index.js")).compile(request);
  } finally {
    window.compiling--;
  }
}

// `waits` false: mounted and not waited for, its first compile still on
// its way.
window.mountExample = async (name, waits = true) => {
  const figure = document.createElement("figure");
  figure.className = "ljos-codeblock";
  figure.dataset.ljosCodeblock = "";
  figure.dataset.example = name;
  document.body.append(figure);
  const block = await mountLiveCodeBlock(figure, EXAMPLES[name], { delay: 0, compile });
  blocks[name] = block;
  if (waits) await block.idle();
};

window.disposeExample = async (name) => {
  const block = blocks[name];
  block.dispose();
  await block.idle();
};
// Disposed now, its compile let alone; `idleExample` waits for it.
window.disposeNow = (name) => blocks[name].dispose();
window.idleExample = (name) => blocks[name].idle();
// Disposed twice, with what `idle()` answered between the two disposes
// watched; `settledFirst` says whether that one settled.
window.disposeTwice = (name) => {
  const block = blocks[name];
  block.dispose();
  window.firstSettled = false;
  block.idle().then(() => (window.firstSettled = true));
  block.dispose();
};
window.settledFirst = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  return window.firstSettled;
};
window.ready = true;
