// The /components/ page's data, read from the package Ljos.Components
// (scripts/components-dir.mjs says where it is): its catalogue
// (registry.json) with each knob's choices worked out, and what the
// build writes from it.
//
// Nothing here knows a component by name. A component with an `example`
// gets a live card; its knobs say which controls the card has. A
// component the registry adds shows up on the next build with no change
// here or on the page.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packGiven } from "ljos-web/codeblocks/parse";
import { readFiles } from "./read-files.mjs";
import { blocksOf, controlled, idIn, ownBlocks, ownName, partOf, setsIn } from "../bundle/Site/logic/components.ts";

// The kinds a card turns into controls (registry.json's docstring in
// tools/adjusting); the rest (font, icon, part, signal) are said in the
// card's list of what else it takes.
export const CONTROLLED = new Set(["color", "choice", "number", "bool", "text"]);

// The roots an example is a whole app in, not a component to place on
// the page: its card has no sample, only its code.
const APP_ROOTS = new Set(["Window", "ApplicationWindow"]);
// A choice's word that names an enum's key, as components.ts reads one.
const ENUM = /^[A-Z]\w*\.[A-Z]\w*$/;

const MODULE = "Ljos/Components";
// A component file: Qt's QML or Ljós's API (`.ljos`).
const COMPONENT = /\.(?:qml|ljos)$/;
// The page's own QML that is drawn with Ljos.Components (site-ljos/components/).
export const OWN = fileURLToPath(new URL("../components/", import.meta.url));
export const DRAWN_WITH_MODULE = ["ComponentsDeck.ljos", "ComponentCard.ljos", "ComponentKnob.ljos", "ComponentTile.ljos", "ComponentOpener.ljos"];

// A type alias of a TypeScript file, `export type X = "a" | "b"`, as its
// values, for each alias the file exports. Only unions of string
// literals: a knob's choices are words.
export function unionTypes(source) {
  const types = {};
  for (const [, name, body] of source.matchAll(/^export type (\w+)\s*=\s*([^;]*?)(?=\n(?:\S|\n)|(?![\s\S]))/gms)) {
    const values = [...body.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, value]) => value);
    const rest = body.replace(/"((?:[^"\\]|\\.)*)"/g, "").replace(/[|\s]/g, "");
    if (values.length && rest === "") types[name] = values;
  }
  return types;
}

// The scripts a QML file imports, by the name it gives each:
// `import "look.ts" as L` is { L: "look.ts" }.
export function scriptAliases(source) {
  return Object.fromEntries([...source.matchAll(/^\s*import\s+"([^"]+\.ts)"\s+as\s+(\w+)/gm)].map(([, file, alias]) => [alias, file]));
}

// An example as it stands in a file of its own: the lines it opens
// with that a page has already (its imports, and the comment saying
// where it goes) taken off, and the type of its root.
export function exampleBody(example) {
  const lines = String(example).replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  let start = 0;
  while (start < lines.length && /^\s*(import\b.*|\/\/.*|)$/.test(lines[start])) start += 1;
  const body = lines.slice(start).join("\n");
  const root = body.match(/^\s*([A-Z][\w.]*)\s*\{/)?.[1] ?? "";
  return { body, root };
}

// A QML id for a registry id: `radio-group` is `radioGroup`.
export function qmlName(id) {
  const words = String(id).split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((word, i) => (i === 0 ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1))).join("");
  return /^[a-z]/.test(name) ? name : `c${name}`;
}

// The properties of the look singleton that the registry's `look`
// knobs name, each with what it is when nothing set it: the right-hand
// side of its declaration with the singleton's own members read
// through it (`named ? picked.primary : Colors.accent` is
// `Look.named ? Look.picked.primary : Colors.accent`), so a page that
// set it can give it back to the theme.
export function lookDefaults(source, singleton, names) {
  const members = new Set([
    ...[...source.matchAll(/^\s*(?:readonly\s+)?property\s+[\w.<>]+\s+(\w+)/gm)].map(([, name]) => name),
    ...[...source.matchAll(/^\s*function\s+(\w+)\s*\(/gm)].map(([, name]) => name),
  ]);
  const own = (expression) => expression.replace(/(^|[^.\w$])([A-Za-z_$][\w$]*)/g, (all, before, word) => (members.has(word) ? `${before}${singleton}.${word}` : all));
  const defaults = {};
  for (const name of names) {
    const found = source.match(new RegExp(`^\\s*property\\s+[\\w.<>]+\\s+${name}\\s*:\\s*(.+?)\\s*$`, "m"));
    if (found) defaults[name] = own(found[1]);
  }
  return defaults;
}

// The seeds the look sets other modules' themes by (`property Binding
// canvasSeed: Binding { … }`), by name.
export function lookSeeds(source) {
  return [...source.matchAll(/^\s*property\s+Binding\s+(\w+)\s*:/gm)].map(([, name]) => name);
}

// The catalogue: every component, in the registry's order, each knob's
// choices worked out from the script type it names, and the look's.
export function readCatalogue(dir) {
  const registry = JSON.parse(readFileSync(join(dir, "registry.json"), "utf8"));
  const moduleDir = join(dir, MODULE);
  const read = (file) => readFileSync(join(moduleDir, file), "utf8");
  // A type's file: `.ljos` (Ljós's API, ljos-ui's docs/DIALECT.md §4.23)
  // where the module has one, as `ljos run` reads it, else `.qml`.
  const fileOf = (type) => (existsSync(join(moduleDir, `${type}.ljos`)) ? `${type}.ljos` : `${type}.qml`);
  const scripts = {};
  const typesOf = (file) => (scripts[file] ??= existsSync(join(moduleDir, file)) ? unionTypes(read(file)) : {});
  const singletons = [...read("qmldir").matchAll(/^singleton\s+(\w+)\s+[\d.]+\s+(\S+\.(?:qml|ljos))$/gm)].map(([, name, file]) => ({ name, file }));
  // A component built on another takes its knobs (ThemeController is a
  // Select), whose types its own files need not import: an alias the
  // module gives one script throughout names that one.
  const moduleAliases = {};
  // Only the files read: a `.qml` file the `.ljos` file of its name is
  // read in place of gives the module none of its aliases.
  for (const file of readFiles(readdirSync(moduleDir).filter((name) => COMPONENT.test(name)))) {
    for (const [alias, script] of Object.entries(scriptAliases(read(file)))) (moduleAliases[alias] ??= new Set()).add(script);
  }
  const shared = Object.fromEntries(Object.entries(moduleAliases).filter(([, scripts]) => scripts.size === 1).map(([alias, scripts]) => [alias, [...scripts][0]]));
  const components = Object.entries(registry.components).map(([id, entry]) => {
    const qml = entry.files.filter((file) => COMPONENT.test(file));
    const types = qml.map((file) => file.replace(COMPONENT, ""));
    const aliases = Object.assign({}, shared, ...qml.map((file) => scriptAliases(read(file))));
    const knobs = (entry.knobs ?? []).map((knob) => {
      if (knob.values || !knob.type) return { ...knob };
      const [alias, type] = knob.type.includes(".") ? knob.type.split(".") : [null, knob.type];
      const values = alias && aliases[alias] ? typesOf(aliases[alias])[type] : undefined;
      if (!values) throw new Error(`registry.json: ${id}'s knob ${knob.name} names ${knob.type}, which no script of ${qml.join(", ")} exports as a union of words`);
      return { ...knob, values };
    });
    const { body, root } = entry.example ? exampleBody(entry.example) : { body: "", root: "" };
    const singleton = singletons.find(({ file }) => qml.includes(file))?.name ?? "";
    // An example that holds the component in another (a Button with its
    // Tooltip, a Column of the typography's kinds): each of the
    // component's own knobs is on the types the registry says (`on`),
    // else on those whose blocks there set it, else on those shown whose
    // file declares it, else on those not shown that declare it (a
    // window's title where the example shows no window: the sample has
    // nothing it changes), else on the first shown. The registry's word
    // is for a property a type has without declaring it (an
    // AvatarGroup's `spacing` is its Row's, an InlineCode's `radius` its
    // Rectangle's), which the first shown would take in its place.
    if (root !== "" && !types.includes(root)) {
      const shown = types.filter((type) => blocksOf(body, type).length > 0);
      const declares = (type, name) => new RegExp(`^\\s*(?:(?:readonly|required|default)\\s+)*property\\s+[\\w.<>]+\\s+${name}\\b`, "m").test(read(fileOf(type)));
      for (const knob of knobs) {
        if (partOf(knob) !== "" || knob.on?.length > 0) continue;
        const setting = shown.filter((type) => blocksOf(body, type).some(([open, close]) => setsIn(body, open, close, knob.name)));
        const declared = shown.filter((type) => declares(type, knob.name));
        const elsewhere = types.filter((type) => !shown.includes(type) && declares(type, knob.name));
        knob.on = setting.length > 0 ? setting : declared.length > 0 ? declared : elsewhere.length > 0 ? elsewhere : shown.slice(0, 1);
      }
    }
    return {
      id,
      key: qmlName(id),
      name: entry.title ?? types[0] ?? id,
      types,
      needs: entry.needs ?? [],
      singleton,
      example: entry.example ?? "",
      body,
      root,
      // Placed on the page as it is: an example of a component, not of
      // a whole app.
      sampled: body !== "" && root !== "" && !APP_ROOTS.has(root) && !knobs.some((knob) => knob.how === "look"),
      knobs,
    };
  });
  const look = components.find((one) => one.knobs.some((knob) => knob.how === "look") && one.singleton);
  const lookSource = look ? read(fileOf(look.singleton)) : "";
  const lookNames = look ? look.knobs.filter((knob) => knob.how === "look" && knob.kind !== "choice").map((knob) => knob.name) : [];
  return {
    about: registry.about ?? "",
    version: registry.version ?? "",
    components,
    look: look
      ? {
          id: look.id,
          singleton: look.singleton,
          defaults: lookDefaults(lookSource, look.singleton, lookNames),
          seeds: lookSeeds(lookSource),
          imports: [...lookSource.matchAll(/^\s*import\s+([A-Z][\w.]*)\s*$/gm)].map(([, uri]) => uri),
        }
      : null,
  };
}

// What a knob takes, as docs/ADJUSTING.md says it (tools/adjusting), kept
// to a table's cell: the empty value (its own, unset) is not one to name,
// and a long list is its count and its first few, as the card's select
// holds them all.
const NAMED = 4;
export function takesOf(knob) {
  const values = (knob.values ?? []).filter((value) => value !== "");
  const quoted = (some) => some.map((value) => `\`${value}\``).join(", ");
  if (knob.values && !knob.type && values.length > NAMED + 2) return `${knob.kind}, one of ${values.length}: ${quoted(values.slice(0, NAMED))}, …`;
  if (knob.values && !knob.type) return `${knob.kind}: ${quoted(values)}`;
  if (knob.type) return `${knob.kind} (\`${knob.type}\`)`;
  return knob.kind;
}

// The module's files, as a reader's example is given them: what makes
// `import Ljos.Components` in a live block find the package.
export function moduleFiles(dir) {
  const given = {};
  const moduleDir = join(dir, MODULE);
  for (const name of readFiles(readdirSync(moduleDir).sort())) {
    if (/\.(qml|ljos|ts|js)$|^qmldir$/.test(name)) given[`${MODULE}/${name}`] = readFileSync(join(moduleDir, name), "utf8");
  }
  return given;
}

const indent = (text, by) =>
  text
    .split("\n")
    .map((line) => (line === "" ? line : by + line))
    .join("\n");

// An example with what the page sets on it, shared by every sample made
// of it (its tile's and its card's): each block a knob is set in given
// an id if it has none, and a Binding of the knob's value while the
// reader has set one. A part's knob (\`Radio.mark\`) is set in the part's
// blocks, the component's own in its blocks (ownBlocks). An example that
// holds the component in another (a Button with its Tooltip) says what
// the component's own knobs are now with its root's \`knobbed(name)\`.
export function withPartBindings(one) {
  const knobs = controlled({ knobs: one.knobs, example: one.body });
  const edits = [];
  const ids = new Map();
  let made = 0;
  const idOf = ([open, close]) => {
    if (!ids.has(open)) {
      let id = idIn(one.body, open, close);
      if (id === "") {
        id = `knobPart${made++}`;
        edits.push([open + 1, `\nid: ${id}\n`]);
      }
      ids.set(open, id);
    }
    return ids.get(open);
  };
  const bind = ([open, close], knob) => {
    const key = JSON.stringify(`${one.id}/${knob.name}`);
    edits.push([close, `\nBinding { target: ${idOf([open, close])}; property: ${JSON.stringify(ownName(knob))}; when: Cards.partIn(samples.parts, ${key}) !== undefined; value: Cards.partIn(samples.parts, ${key}) }\n`]);
  };
  for (const knob of knobs) {
    const part = partOf(knob);
    for (const block of part !== "" ? blocksOf(one.body, part) : ownBlocks(one.body, knob)) bind(block, knob);
  }
  const root = blocksOf(one.body, "")[0];
  const own = knobs.filter((knob) => partOf(knob) === "");
  const held = own.map((knob) => [knob, ownBlocks(one.body, knob)[0]]).filter(([, block]) => block !== undefined);
  // Once one is held in another block (a row's knob in an ItemList of
  // ListRows), `knobbed` answers for every knob, the root's own too: one
  // it had no case for read as nothing, and its control started from
  // that, not from what the root has (bordered off on a bordered list).
  if (held.some(([, block]) => block[0] !== root[0])) {
    const cases = held.map(([knob, block]) => `case ${JSON.stringify(knob.name)}: return ${idOf(block)}.${knob.name}\n`).join("");
    edits.push([root[1], `\nfunction knobbed(name: string): unknown {\nswitch (name) {\n${cases}default: return undefined\n}\n}\n`]);
  }
  let body = one.body;
  for (const [at, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, at) + text + body.slice(at);
  return body;
}

// The page's samples: one Component per sampled example, made by name,
// and what the look's knobs are when nothing set them. Generated QML,
// compiled with the page, so a sample is drawn by the page's own Look:
// the theme the page picks is every sample's.
export function sampleQml(catalogue) {
  const look = catalogue.look;
  const sampled = catalogue.components.filter((one) => one.sampled);
  // Ljos.Components last: a later import wins a name, and its Button is
  // not Ljos.Controls' (which the look imports).
  const imports = [...new Set(["Ljos.Core", "Ljos.Ui", "Ljos.Layout", ...(look?.imports ?? []).filter((uri) => uri !== "Ljos.Components"), "Ljos.Components"])];
  const out = [];
  out.push(`// Generated by site-ljos/scripts/components.mjs from Ljos.Components'
// registry.json: each component's example, as the /components/ page
// shows it, and how the look's knobs go back to the theme. Do not edit
// by hand.
`);
  for (const uri of imports) out.push(`import ${uri}\n`);
  out.push(`import "logic/components.ts" as Cards\n`);
  out.push(`
Object {
    id: samples

    // The example of a component, by its registry id, or undefined.
    function of(id: string): Component | undefined {
        switch (id) {
`);
  for (const one of sampled) out.push(`        case ${JSON.stringify(one.id)}: return ${one.key}Sample\n`);
  out.push(`        default: return undefined
        }
    }
`);
  // A choice that names an enum (\`TextInput.Password\`) is written in
  // code as that word, and set live as what it names: the page itself
  // names no component's types.
  const enums = [...new Set(sampled.flatMap((one) => one.knobs.filter((knob) => knob.kind === "choice").flatMap((knob) => knob.values ?? [])))].filter((word) => ENUM.test(word));
  out.push(`
    // A choice's word as the sample's property holds it.
    function enumOf(word: string): unknown {
        switch (word) {
`);
  for (const word of enums) out.push(`        case ${JSON.stringify(word)}: return ${word}\n`);
  out.push(`        default: return word
        }
    }

    // What a knob holds, as its control says it: a choice's word.
    function wordOf(knob: Cards.Knob, value: unknown): unknown {
        if (knob.kind !== "choice")
            return value;
        const words: list<string> = Cards.valuesOf(knob);
        for (const word of words) {
            if (samples.enumOf(word) === value)
                return word;
        }
        return value;
    }
`);
  if (look) {
    out.push(`
    // A look knob given back to the theme: bound again to what it was
    // declared as.
    function resetLook(name: string): void {
        switch (name) {
`);
    for (const [name, expression] of Object.entries(look.defaults)) out.push(`        case ${JSON.stringify(name)}: ${look.singleton}.${name} = bind(() => ${expression}); break\n`);
    out.push(`        default: break
        }
    }

    // Whether the look also sets the other modules' themes it seeds.
    function seed(on: bool): void {
`);
    for (const seed of look.seeds) out.push(`        ${look.singleton}.${seed}.when = on\n`);
    out.push(`    }
`);
  }
  out.push(`
    // What the reader set on the parts a sample makes (\`Radio.mark\`), by
    // "card/Type.name": each part's Binding gives it while it is here.
    property unknown parts: undefined

    function setPart(key: string, value: unknown): void {
        samples.parts = Cards.withPartSet(samples.parts, key, value);
    }

    // A card's parts back to its example's.
    function resetParts(card: string): void {
        samples.parts = Cards.partsWithout(samples.parts, card);
    }
`);
  for (const one of sampled) {
    out.push(`
    property Component ${one.key}Sample: Component {
${indent(withPartBindings(one), "        ")}
    }
`);
  }
  out.push("}\n");
  return out.join("");
}

// A card's data as the page reads it: no example's own source (the
// samples hold that), and the knob table's rows as the page shows them.
export function pageData(catalogue) {
  return {
    about: catalogue.about,
    version: catalogue.version,
    look: catalogue.look ? { id: catalogue.look.id, singleton: catalogue.look.singleton, names: Object.keys(catalogue.look.defaults) } : undefined,
    components: catalogue.components.map((one) => ({
      id: one.id,
      name: one.name,
      types: one.types,
      needs: one.needs,
      sampled: one.sampled,
      example: one.body,
      root: one.root,
      // What a knob changes is read as words, its code's ticks dropped.
      knobs: one.knobs.map((knob) => ({ ...knob, takes: takesOf(knob), what: (knob.what ?? "").replace(/`/g, "") })),
    })),
  };
}

// Everything the page needs, written into the bundle: the module itself
// (as an app ships it), the page's data and samples, and the module's
// files for the live blocks, fetched only once a reader runs one.
// `live` is each card's live block by component id, where the build ran
// them (none on the desktop, which shows the code alone).
export function writeComponents({ dir, bundle, catalogue = readCatalogue(dir), pin, live = {} }) {
  const shipped = join(bundle, MODULE);
  rmSync(shipped, { recursive: true, force: true });
  mkdirSync(join(bundle, "Ljos"), { recursive: true });
  cpSync(join(dir, MODULE), shipped, { recursive: true });
  const data = { ...pageData(catalogue), pin, live };
  // Read from one string, as ReviewData's is: a string of the data
  // that names a file beside it would be compiled as that file's
  // component, were it written as a literal.
  writeFileSync(
    join(bundle, "Site/ComponentsData.qml"),
    `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from Ljos.Components'
// registry.json: what the /components/ page shows. Do not edit by hand.
Object {
    readonly property unknown data: JSON.parse(${JSON.stringify(JSON.stringify(data))})
}
`,
  );
  // What the page itself is written with, before the cards' module
  // comes: each component's name and types, and which has a card.
  const index = {
    pin,
    components: data.components.map((one) => ({ id: one.id, name: one.name, types: one.types, card: one.example !== "" && one.id !== data.look?.id })),
  };
  writeFileSync(
    join(bundle, "Site/ComponentsIndex.qml"),
    `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/build.mjs from Ljos.Components'
// registry.json: the names the /components/ page is written with,
// before its cards come (ComponentsData has the rest). Do not edit by hand.
Object {
    readonly property unknown data: JSON.parse(${JSON.stringify(JSON.stringify(index))})
}
`,
  );
  writeFileSync(join(bundle, "Site/ComponentSamples.ljos"), sampleQml(catalogue));
  // The page's files that are drawn with the module, put beside it with
  // it: the bundle as committed has no Ljos.Components to check them
  // against.
  for (const file of DRAWN_WITH_MODULE) cpSync(join(OWN, file), join(bundle, "Site", file));
  writeFileSync(join(bundle, "Site/components-files.json"), JSON.stringify(packGiven(moduleFiles(dir))));
  return catalogue;
}
