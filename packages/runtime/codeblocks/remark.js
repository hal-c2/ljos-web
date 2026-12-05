// The Markdown step: a remark plugin that turns every runnable fence
// of a document into the static half of a live code block, and holds
// the fences that claim to run to compiling. It works on the mdast a
// host hands it (Astro/Starlight, or any unified pipeline) and needs
// nothing of the host but the tree. A fence that stays code (exempt, a
// legacy snippet, the rest of a spread group) is left exactly as it is,
// for the host's own highlighting, unless the host asks for the build's
// (`highlight`).
//
// One example becomes one figure, wherever its fences sit, and a page
// shows each listing once (`placeExamples` in place.js). The figure
// stands at the example's entry file, with every file in its editor,
// and replaces the run of neighbouring fences around it. Docs introduce
// a multi-file example's files one by one in prose: a fence that prose
// stands apart from goes too, and in its place a line says the file is
// a tab of the example above or below. A page that would still show the
// same code twice fails the build.
//
// `<LiveCodeBlock>`-style components and a later Ljós-page prerender
// use the same pieces without remark: `assemble` and `renderStatic`
// from build.js, `hydrateLiveCodeBlocks` from `ljos-web/codeblock`.
//
// Options:
// - `harnesses`: `{ [name]: text }` (see `loadHarnesses` in build.js).
// - `qmlc`: the compiler to check with; without it nothing is checked.
// - `strict`: every non-exempt fence must compile and no tag may be
//   unknown, or the build fails. Without it, only fences that claim to
//   run (`harness=`/`file=`/`group=`/`before`) are held to it, and an
//   untagged block that does not compile yet — a snippet a docs tree
//   has not given a harness — stays plain code and is counted
//   (`onLegacy(count, file)`), never silently promised as live.
// - `prerenders`: what `loadPrerenders` read back — an example's
//   prerendered HTML by its content hash. An entry marked failed (it
//   compiled for `qmlc` but did not run) keeps its block plain, by the
//   same rule as a compile failure.
// - `examples(examples, { file, blocks })`: told of a page's examples
//   as they are assembled, before anything is checked or made, for a
//   host to give one the files it reads and its page does not show
//   (`given`, see `exampleFiles` in parse.js).
// - `highlight`: `true` highlights every fence that stays code whose
//   language the grammar reads (QML, .lts, TS, JS) at build time, with
//   the `tok-*` classes a live block's code has. A host that asks loads
//   `ljos-web/codeblock.css` on every page, not only where a live block
//   is, or those fences stand uncoloured. Off by default: a host's own
//   highlighting (Expressive Code, say) keeps the fences it had.
import { langOf } from "lezer-ljos";
import { checkExamples, hashExample, renderCode, renderStatic } from "./build.js";
import { assemble, parseMeta, tagged } from "./parse.js";
import { listedTwice, placeExamples, pointerRest, shownListings } from "./place.js";

// Where a fence of a file an example holds stood apart from it: the
// file's name and where its tab is, so the prose that introduced the
// file still points at something.
const pointer = ({ name, above }, node) => ({
  type: "paragraph",
  data: { hProperties: { className: ["ljos-codeblock-pointer"] } },
  children: [
    { type: "inlineCode", value: name },
    { type: "text", value: pointerRest({ above }) },
  ],
  position: node.position,
});

// Every fence left as code whose language the grammar reads, as its
// highlighted HTML, in place.
function highlightFences(node) {
  if (!Array.isArray(node.children)) return;
  node.children.forEach((child, i) => {
    if (child.type !== "code") return highlightFences(child);
    const { lang } = parseMeta(child.lang, child.meta);
    if (langOf(lang)) node.children[i] = { type: "html", value: renderCode(child.value, lang), position: child.position };
  });
}

export function liveCodeBlocks(options = {}) {
  const {
    harnesses = {},
    files,
    qmlc,
    strict = false,
    prerenders = {},
    onLegacy,
    onWarning = (message) => console.warn(message),
    highlight = false,
    examples: given,
  } = options;
  // One compile per distinct example in a build, however many pages
  // repeat it: the answer is the code's, and its hash names it.
  const checked = new Map();
  const check = (example) => {
    const hash = hashExample(example);
    if (!checked.has(hash)) checked.set(hash, checkExamples([example], { qmlc }));
    return checked.get(hash);
  };

  const transform = (tree, file) => {
    const fail = (message) => {
      throw new Error(`${file?.path ?? "a Markdown page"}: ${message}`);
    };
    // Every fence of the document, in order, with where it sits.
    const items = [];
    const collect = (node) => {
      if (!Array.isArray(node.children)) return;
      node.children.forEach((child) => {
        if (child.type === "code")
          items.push({
            parent: node,
            node: child,
            block: { ...parseMeta(child.lang, child.meta), code: child.value, line: child.position?.start?.line ?? 0 },
          });
        else collect(child);
      });
    };
    collect(tree);
    if (items.length === 0) return tree;

    const blocks = items.map((item) => item.block);
    const at = new Map(blocks.map((block, i) => [block, items[i]]));
    let outcome;
    try {
      outcome = assemble(blocks, { harnesses, files });
      given?.(outcome.examples, { file, blocks });
    } catch (error) {
      if (strict || blocks.some(tagged)) fail(error.message);
      onLegacy?.(items.length, file);
      return tree;
    }
    if (outcome.unknown.length > 0 && strict)
      fail(`line ${outcome.unknown[0].line}: a bare or unknown fence ("${outcome.unknown[0].lang}") is not an exempt tag`);

    let legacy = outcome.unknown.length;
    const figures = [];
    for (const example of outcome.examples) {
      const own = example.blocks.map((block) => at.get(block));
      const refuse = (diagnostics) => {
        if (strict || example.blocks.some(tagged)) fail(diagnostics);
        legacy += own.length;
      };
      const had = prerenders[hashExample(example)];
      if (had?.failed) {
        refuse(`a code block does not run:\n${(had.diagnostics ?? []).join("\n")}`);
        continue;
      }
      // A prerender is a compile that ran: that step already held
      // this code to both, and its hash names the code.
      if (qmlc && !had?.html) {
        const failures = check(example);
        if (failures.length > 0) {
          refuse(`a code block does not compile:\n${failures[0].diagnostics.join("\n")}`);
          continue;
        }
      }
      figures.push({ example, had });
    }
    // Where each figure stands, and the listings it takes out of the
    // flow: the page shows each file once (`placeExamples`).
    const slot = (block) => {
      const { parent, node } = at.get(block);
      return { parent, index: parent.children.indexOf(node) };
    };
    const { placed, warnings } = placeExamples(figures.map(({ example }) => example), blocks, slot);
    for (const warning of warnings) onWarning(`${file?.path ?? "a Markdown page"}: ${warning}`);
    const twice = listedTwice(shownListings(placed, blocks));
    if (twice.length > 0)
      fail(twice.map(([first, again]) => `line ${again.line} (${again.name}) shows the same code as line ${first.line} (${first.name})`).join("; "));
    const made = new Map(figures.map(({ example, had }) => [example, had]));
    const actions = [];
    for (const { example, replaces, points } of placed) {
      const html = { type: "html", value: renderStatic(example, { prerender: made.get(example) }) };
      const { parent } = at.get(replaces[0]);
      actions.push({ parent, nodes: replaces.map((block) => at.get(block).node), node: html });
      for (const point of points) {
        const { parent: where, node } = at.get(point.fence);
        actions.push({ parent: where, nodes: [node], node: pointer(point, node) });
      }
    }
    // Last first, so an earlier splice cannot move a later one's place;
    // each place is looked up as it is used, not remembered.
    const written = (action) => items.findIndex((item) => item.node === action.nodes[0]);
    actions.sort((a, b) => written(b) - written(a));
    for (const { parent, nodes, node } of actions) parent.children.splice(parent.children.indexOf(nodes[0]), nodes.length, node);
    if (legacy > 0) onLegacy?.(legacy, file);
    return tree;
  };
  return (tree, file) => {
    const done = transform(tree, file);
    if (highlight) highlightFences(done);
    return done;
  };
}

export default liveCodeBlocks;
