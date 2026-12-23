// Ljós's own QML, for pages built where no Qt is installed: its styles of
// Qt Quick Controls (ljos-ui's `crates/ljos_controls/qml/QtQuick`), its
// own controls (`Ljos.Controls`, `Ljos.Controls.Basic`, beside them in
// `crates/ljos_controls/qml/Ljos`), and the design they are drawn with
// (`Ljos.Design`, ljos-ui's `crates/ljos_design_qml/qml`), and the window
// `ljos observe` opens (`Ljos.Observer`'s `Observer`, ljos-ui's
// `crates/ljos_cli/src/observe/Observer.qml`), which a page opens on its
// own objects (`Ljos/Observer/index.ts` answers its tools), and Ljós's
// own looks of its API (`Ljos.Controls.Material`, `.Fluent`, `.macOS`,
// `.iOS`, `.Windows`, and the `Ljos.Controls.LiquidGlass` the Apple ones
// draw, ljos-ui's `crates/ljos_styles/qml/Ljos`) with the parts of Qt's
// styles' `impl` modules they import (`QtQuick.Controls.Material.impl`).
// Written for Ljós from Qt's documentation and from what a running Qt
// shows (ljos-ui's CLEAN_ROOM.md), with Ljós's metrics. They are copied into
// `controls/`, and the looks into `looks/` beside it, at one commit of
// ljos-ui, which the `LJOS_UI.json` of each names with a hash of every
// file.
//
// The looks are a root of their own because `qmlc` reads every file of the
// root a file of it is compiled in (`--root`): in `controls/` they made
// each of Qt's controls a page compiles take twice as long, though none of
// those imports a look (#434's CI ran out of time). A module is in one root
// or the other, never both: `QtQuick.Controls.Material.impl`, which the
// looks give QML, is in `looks/`.
//
// `controls/` is laid out as a directory of QML modules is
// (`QtQuick/Controls/Basic/Button.qml`, `Ljos/Controls/Button.qml`), so the
// Vite plugin and the compiler take it as one: it is looked in for a module
// before an installed Qt, or alone, and is where `Ljos.*`'s QML is always
// found. The `qmldir`s are written here, from which files there are, so
// each module is what Ljós's engine makes of them (ljos-ui's
// `ljos_controls::style`, `ljos_controls::ljos`, `ljos_controls::ljos_style`):
// `check` holds both to the commit.
//
// `node controls.js write DIR REV [DESIGN [OBSERVE [STYLES]]]` copies them
// from DIR, ljos-ui's `crates/ljos_controls/qml` at REV (`mise run
// controls`), Ljos.Design from DESIGN, its `crates/ljos_design_qml/qml` at
// REV, the Observer from OBSERVE, its `crates/ljos_cli/src/observe` at REV,
// and the looks from STYLES, its `crates/ljos_styles/qml` at REV. Without
// DESIGN, OBSERVE or STYLES, that directory is read at REV out of the
// ljos-ui checkout `mise run controls` was given (LJOS_UI, else
// `../ljos-ui`), which has it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";

export const CONTROLS = join(import.meta.dirname, "controls");
// Ljós's looks of its API, from ljos-ui's `ljos_styles`: the root beside
// `controls/`, as `looksOf` names it for any root.
export const LOOKS = join(import.meta.dirname, "looks");
const looksOf = (root) => join(dirname(root), basename(LOOKS));
const SOURCE = "LJOS_UI.json";
const STYLES = "QtQuick/Controls";
const BASIC = `${STYLES}/Basic`;
// Where in ljos-ui each part of `controls/` is copied from, by the
// directory it is copied to.
const FROM = "crates/ljos_controls/qml";
const DESIGN_FROM = "crates/ljos_design_qml/qml";
const DESIGN = "Ljos/Design";
const OWN = "Ljos/Controls";
// Ljós's looks of its own API, and what of Qt's styles they draw with
// (ljos-ui's `ljos_styles`): each under its own directory, beside the rest.
const STYLES_FROM = "crates/ljos_styles/qml";
// The Observer's window is a file of the `ljos` program, not of a QML
// module: it is copied to the module the web gives it.
const OBSERVE_FROM = "crates/ljos_cli/src/observe";
const OBSERVER = "Ljos/Observer";
// Observer.qml and the two types of its own it draws its lines with.
const OBSERVED = ["Elided.qml", "Marked.qml", "Observer.qml"];
// The types of a module of Ljós's that the web has as QML of its own, kept
// beside the runtime's code of the module (`Ljos/Observer/`) and named in
// the qmldir from there: natively `InspectorClient` is Rust of the `ljos`
// program, and `Inspector` is no type at all but the application's own
// inspector, which a page has none of.
//
// `Ljos.Mcp` is only the web's own: ljos-ui has its types in Rust and in
// its type table, which the pinned table may not have yet, and a module
// qmlc does not find in its table it takes from its `qmldir`.
const MCP = "Ljos/Mcp";
const WEB_OWN = { [OBSERVER]: ["Inspector.qml", "InspectorClient.qml"], [MCP]: ["McpResource.qml", "McpTool.qml"] };
// The controls of Ljós's own API that have a look of their own drawn as
// Basic would, which stand in for Basic's of the same name in
// `Ljos.Controls.Basic` (its TabButton has `iconName`).
const OWN_BASIC = `${OWN}/Basic`;
// What `import QtQuick.Controls` is when nothing says otherwise, as in Qt.
const DEFAULT = "Basic";
// Modules the runtime has in JavaScript alone, which get a `qmldir` of
// their own all the same: one found here is the one used, so the QML an
// installed Qt has of them never comes into a page of Ljós's style.
const NATIVE = ["QtQuick/Controls/impl", "QtQuick/Controls/Material/impl", "QtQuick/Controls/Universal/impl"];
// The controls Ljós's API has that the Basic style draws (ljos-ui's
// `ljos_controls::ljos::DRAWN`): `Ljos.Controls.Basic` is these of Basic's,
// and `Ljos.Controls` has each that it has no file of its own for. What
// they have besides (ButtonGroup, FileDialog, FolderDialog) draws nothing,
// and is the runtime's (`Ljos/Controls/index.js`). An AbstractButton and a
// Container draw nothing either, but are as large as the parts they are
// given, which is Basic's file to say.
export const DRAWN = [
  "AbstractButton",
  "ApplicationWindow",
  "BusyIndicator",
  "Button",
  "CheckBox",
  "CheckDelegate",
  "ComboBox",
  "Container",
  "Control",
  "DayOfWeekRow",
  "DelayButton",
  "Dial",
  "Dialog",
  "DialogButtonBox",
  "DoubleSpinBox",
  "Drawer",
  "Frame",
  "GroupBox",
  "HorizontalHeaderView",
  "HorizontalHeaderViewDelegate",
  "ItemDelegate",
  "Label",
  "Menu",
  "MenuBar",
  "MenuBarItem",
  "MenuItem",
  "MenuSeparator",
  "MonthGrid",
  "Page",
  "PageIndicator",
  "Pane",
  "Popup",
  "ProgressBar",
  "RadioButton",
  "RadioDelegate",
  "RangeSlider",
  "RoundButton",
  "ScrollBar",
  "ScrollIndicator",
  "ScrollView",
  "SearchField",
  "SelectionRectangle",
  "Slider",
  "SpinBox",
  "SplitView",
  "StackView",
  "SwipeDelegate",
  "SwipeView",
  "Switch",
  "SwitchDelegate",
  "TabBar",
  "TabButton",
  "TableViewDelegate",
  "TextArea",
  "TextField",
  "ToolBar",
  "ToolButton",
  "ToolSeparator",
  "ToolTip",
  "TreeViewDelegate",
  "Tumbler",
  "VerticalHeaderView",
  "VerticalHeaderViewDelegate",
  "WeekNumberColumn",
];

// Qt's styles that are looks of Ljós's API as well (ljos-ui's
// `ljos_controls::looks`): `Ljos.Controls.Universal` has every name
// Ljos.Controls has, each the look's own file where Ljós gives it one, else
// the style's, else Ljós's Basic look's, else Basic's, else Ljos.Controls'
// own (`Icon`, `Theme`). What draws nothing is the runtime's
// (`Ljos/Controls/Universal/index.js`), and so is `Universal`.
const QT_LOOKS = ["Fusion", "Universal"];

const hash = (text) => createHash("sha256").update(text).digest("hex");
const posix = (path) => path.split(sep).join("/");
// A file that says `pragma Singleton` is one, as the qmldir must say too.
const SINGLETON = /^\s*pragma\s+Singleton\b/m;

function walk(directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path, found);
    else found.push(path);
  }
  return found;
}

// A component file, Qt's QML or Ljós's API (`.ljos`, ljos-ui's
// docs/DIALECT.md §4.23), and the type it is: its name without the
// extension.
const COMPONENT = /\.(?:qml|ljos)$/;
const isComponent = (file) => COMPONENT.test(file);
const typeOf = (name) => name.replace(COMPONENT, "");

// The files of a directory by the type each is. Of two files of one name
// the `.ljos` one is the type, as `ljos run` reads them.
const byType = (names) => {
  const types = new Map();
  for (const name of names) {
    if (!types.has(typeOf(name)) || name.endsWith(".ljos")) types.set(typeOf(name), name);
  }
  return types;
};

// Whether a file of a checkout is one `controls/` takes.
const taken = (file) => isComponent(file) && (file.startsWith(`${STYLES}/`) || file.startsWith("Ljos/"));

// The modules a component file imports, by their directories.
const imported = (text) => [...text.matchAll(/^\s*import\s+([A-Za-z][\w.]*)/gm)].map(([, uri]) => uri.replaceAll(".", "/"));

// What of ljos-ui's `ljos_styles` `controls/` takes, from its files (`read`
// is a file's text): every module of Ljós's (its looks, `Ljos/Controls/<Look>`,
// and the glass they share), and of Qt's styles only the `impl` modules
// those import, as far as they import more. The rest is Qt's API in Ljós's
// looks (`import QtQuick.Controls.Material`), which the web has of
// `ljos_controls` (`QtQuick/Controls/Material`): the looks of Ljós's API
// draw with none of it.
export function fromStyles(files, read) {
  const modules = new Map();
  for (const file of files.filter(isComponent)) {
    const directory = posix(dirname(file));
    if (!modules.has(directory)) modules.set(directory, []);
    modules.get(directory).push(file);
  }
  const kept = new Set([...modules.keys()].filter((directory) => directory.startsWith("Ljos/")));
  const next = [...kept];
  while (next.length > 0) {
    for (const module of modules.get(next.pop()).flatMap((file) => imported(read(file)))) {
      if (kept.has(module) || !modules.has(module) || !/^QtQuick\/Controls\/\w+\/impl$/.test(module)) continue;
      kept.add(module);
      next.push(module);
    }
  }
  return [...kept].sort().flatMap((directory) => modules.get(directory));
}

// Whether the module in `directory` is a look of Ljós's API
// (`Ljos.Controls.Material`): one beside Ljos.Controls' own parts that
// draws a `Control`, as each look does. Its every other name is
// Ljos.Controls', as ljos-ui's `ljos_styles::register_dialect` has it: a
// file moves from one look to another by its import alone. The glass the
// Apple looks share draws no `Control`, and has only its own.
const isLook = (directory, names) =>
  dirname(directory) === OWN && directory !== OWN_BASIC && directory !== `${OWN}/impl` && names.some((name) => typeOf(name) === "Control");

// The `qmldir` of each module, by its directory, from the QML files there
// are (`read(file)` is a file's text: whether it is a singleton): a module
// per directory that has some, and what Ljós's engine makes of them. A
// style other than Basic falls back on Basic's controls for those it has
// no file of; `Ljos.Controls` and `Ljos.Controls.Basic` name Basic's files
// where they are Basic's.
export function qmldirs(files, read = () => "") {
  // A module whose types are all the web's own has a `qmldir` all the same.
  const modules = new Map([...NATIVE, ...Object.keys(WEB_OWN)].map((directory) => [directory, []]));
  for (const file of files) {
    if (!isComponent(file)) continue;
    const directory = posix(dirname(file));
    if (!modules.has(directory)) modules.set(directory, []);
    modules.get(directory).push(posix(file).split("/").at(-1));
  }
  for (const [directory, names] of modules) modules.set(directory, [...byType(names).values()]);
  const styles = [...modules.keys()]
    .filter((directory) => dirname(directory) === STYLES)
    .map((directory) => directory.split("/").at(-1))
    .filter((name) => name !== "impl");
  const written = new Map();
  const header = "# Written by ljos-web (packages/runtime/controls.js) for Ljós's own QML: not Qt's.";
  const uri = (directory) => directory.replaceAll("/", ".");
  // A type of the module in `directory`, from the file `at` names (its own,
  // or Basic's), versioned as the module is: Ljós's 1.0, Qt's 6.0.
  const entry = (directory, name, at = name) =>
    `${SINGLETON.test(read(posix(join(directory, at)))) ? "singleton " : ""}${typeOf(name)} ${directory.startsWith("Ljos/") ? "1.0" : "6.0"} ${at}`;
  written.set(STYLES, [
    header,
    `module ${uri(STYLES)}`,
    ...styles.filter((style) => style !== DEFAULT).sort().map((style) => `optional import ${uri(STYLES)}.${style} auto`),
    `default import ${uri(STYLES)}.${DEFAULT}`,
  ]);
  const basic = byType(modules.get(BASIC) ?? []);
  // Basic's file of a control, named from a module of Ljós's.
  const borrowed = (directory, name) => `${relative(directory, BASIC).split(sep).join("/")}/${name}`;
  const looks = new Map(QT_LOOKS.filter((style) => modules.has(`${STYLES}/${style}`)).map((style) => [`${OWN}/${style}`, style]));
  for (const [directory, names] of modules) {
    if (directory === OWN_BASIC || looks.has(directory)) continue;
    const lines = [header, `module ${uri(directory)}`];
    for (const name of names.sort()) lines.push(entry(directory, name));
    if (directory === OWN) {
      const own = new Set(names.map(typeOf));
      for (const type of DRAWN) {
        const name = basic.get(type);
        if (!own.has(type) && name) lines.push(entry(OWN, name, borrowed(OWN, name)));
      }
    }
    // From `controls/<directory>` to the runtime's `<directory>`.
    for (const name of WEB_OWN[directory] ?? []) lines.push(`${typeOf(name)} 1.0 ${"../".repeat(directory.split("/").length + 1)}${directory}/${name}`);
    // What the look has no file of: Ljos.Controls' own, Basic's it draws
    // with, and what draws nothing (`ButtonGroup`), whose files and the
    // runtime's code its module is put together from.
    if (isLook(directory, names)) lines.push(`import ${uri(OWN)} auto`);
    const style = dirname(directory) === STYLES ? directory.split("/").at(-1) : null;
    if (styles.includes(style) && style !== DEFAULT) lines.push(`import ${uri(STYLES)}.${DEFAULT} auto`);
    // What no style draws (`Action`, `ButtonGroup`) is Templates', and is
    // still a name of `QtQuick.Controls`, as Qt documents it.
    if (style === DEFAULT) lines.push("import QtQuick.Templates auto");
    written.set(directory, lines);
  }
  // `Ljos.Controls.Universal` and `.Fusion`: each name of Ljos.Controls,
  // from the first of the directories that has a file of it.
  if (modules.has(OWN)) {
    const every = [...new Set([...DRAWN, ...[OWN, OWN_BASIC].flatMap((at) => [...byType(modules.get(at) ?? []).keys()])])].sort();
    for (const [directory, style] of looks) {
      const lines = [header, `module ${uri(directory)}`];
      const from = [directory, `${STYLES}/${style}`, OWN_BASIC, BASIC, OWN].map((at) => [at, byType(modules.get(at) ?? [])]);
      for (const type of every) {
        const found = from.find(([, types]) => types.has(type));
        if (!found) continue;
        const [at, types] = found;
        const name = types.get(type);
        lines.push(entry(directory, name, at === directory ? name : `${posix(relative(directory, at))}/${name}`));
      }
      written.set(directory, lines);
    }
  }
  // `Ljos.Controls.Basic`: Basic's controls of Ljós's API, each that Ljós's
  // own Basic look has none of under that name.
  if (modules.has(OWN_BASIC) || modules.has(OWN)) {
    const own = byType(modules.get(OWN_BASIC) ?? []);
    const lines = [header, `module ${uri(OWN_BASIC)}`];
    const all = [...DRAWN.filter((type) => basic.has(type) && !own.has(type)), ...own.keys()].sort();
    for (const type of all) {
      const name = own.get(type) ?? basic.get(type);
      lines.push(entry(OWN_BASIC, name, own.has(type) ? name : borrowed(OWN_BASIC, name)));
    }
    written.set(OWN_BASIC, lines);
  }
  return new Map([...written].map(([directory, lines]) => [`${directory}/qmldir`, lines.join("\n") + "\n"]));
}

// The `qmldir`s of the two trees, by the tree each is written in: one of
// a module with files in `looks` (the files of `looks/`) is there, and every
// other in `controls/`. Made from both trees' files at once, as one
// directory of modules would be.
function placed(files, looks, read) {
  const theirs = new Set(looks.map((file) => posix(dirname(file))));
  const made = qmldirs([...files, ...looks], read);
  const split = { controls: new Map(), looks: new Map() };
  for (const [file, text] of made) split[theirs.has(posix(dirname(file))) ? "looks" : "controls"].set(file, text);
  return split;
}

// What is wrong with `controls/` and `looks/` beside it against what they
// say they were copied from: a file missing, changed or added, a `qmldir`
// not as its files make it, or the two at two commits. A root with no
// `looks/` beside it has no looks.
export function check(root = CONTROLS, looks = looksOf(root)) {
  const problems = [];
  const at = join(root, SOURCE);
  if (!existsSync(at)) return [`${SOURCE} is not there: copy the styles with \`mise run controls\``];
  const read = (tree) => (existsSync(join(tree, SOURCE)) ? JSON.parse(readFileSync(join(tree, SOURCE), "utf8")) : null);
  const trees = { controls: [root, read(root)], looks: [looks, read(looks)] };
  if (!trees.looks[1] && existsSync(looks)) problems.push(`${basename(looks)}/${SOURCE} is not there: copy the looks with \`mise run controls\``);
  if (trees.looks[1] && trees.looks[1].rev !== trees.controls[1].rev) {
    problems.push(`${basename(looks)}/ is ljos-ui's at ${trees.looks[1].rev}, and ${basename(root)}/ at ${trees.controls[1].rev}`);
  }
  const theirs = Object.keys(trees.looks[1]?.files ?? {});
  const text = (file) => {
    const tree = theirs.includes(file) ? looks : root;
    return existsSync(join(tree, file)) ? readFileSync(join(tree, file), "utf8") : "";
  };
  const made = placed(Object.keys(trees.controls[1].files), theirs, text);
  for (const [name, [tree, source]] of Object.entries(trees)) {
    if (!source) continue;
    const named = (file) => (tree === root ? file : `${basename(looks)}/${file}`);
    const present = walk(tree).map((file) => posix(relative(tree, file))).filter((file) => file !== SOURCE);
    for (const [file, sum] of Object.entries(source.files)) {
      const path = join(tree, file);
      if (!existsSync(path)) problems.push(`${named(file)} is missing`);
      else if (hash(readFileSync(path)) !== sum) problems.push(`${named(file)} is not as ljos-ui has it at ${source.rev}`);
    }
    for (const [file, text] of made[name]) {
      const path = join(tree, file);
      if (!existsSync(path)) problems.push(`${named(file)} is missing`);
      else if (readFileSync(path, "utf8") !== text) problems.push(`${named(file)} is not the qmldir its files make`);
    }
    for (const file of present) {
      if (!(file in source.files) && !made[name].has(file)) problems.push(`${named(file)} is not ljos-ui's at ${source.rev}`);
    }
  }
  return problems;
}

// What a tree's `LJOS_UI.json` says: the commit and where in ljos-ui.
export const source = (root = CONTROLS) => JSON.parse(readFileSync(join(root, SOURCE), "utf8"));

// The modules `looks/` holds of ljos_styles, by directory
// (`Ljos/Controls/Material`, `QtQuick/Controls/Material/impl`): none
// where there is no `looks/`.
export const styled = (root = LOOKS) =>
  existsSync(join(root, SOURCE)) ? (source(root).paths[STYLES_FROM] ?? []).map((directory) => directory.replace(/\/$/, "")) : [];

// Copies the QML of `from` (ljos-ui's `crates/ljos_controls/qml`), of
// `design` (its `crates/ljos_design_qml/qml`), of `observe` (its
// `crates/ljos_cli/src/observe`) and of `styles` (its
// `crates/ljos_styles/qml`, as `fromStyles` takes it), all at `rev`, into
// `root`, and the looks into `looks`: each a whole tree (`tree`).
export function write(from, rev, root = CONTROLS, design, observe, styles, looks = looksOf(root)) {
  const listed = (directory, keep) =>
    walk(directory)
      .map((file) => posix(relative(directory, file)))
      .filter(keep)
      .map((file) => [file, join(directory, file)]);
  const chosen = styles ? fromStyles(walk(styles).map((file) => posix(relative(styles, file))), (file) => readFileSync(join(styles, file), "utf8")) : [];
  const byName = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
  const copied = [
    ...listed(from, (file) => taken(file) && !file.startsWith(`${DESIGN}/`)),
    ...(design ? listed(design, (file) => file.startsWith(`${DESIGN}/`) && isComponent(file)) : []),
    ...(observe ? OBSERVED.map((file) => [`${OBSERVER}/${file}`, join(observe, file)]) : []),
  ].sort(byName);
  const theirs = chosen.map((file) => [file, join(styles, file)]);
  // Two of ljos-ui's crates with a file of one name would have one put
  // over the other, unsaid.
  const all = [...copied, ...theirs].map(([file]) => file);
  const twice = all.filter((file, index) => all.indexOf(file) !== index);
  if (twice.length > 0) throw new Error(`controls: more than one of ljos-ui's directories has ${twice.join(", ")}`);
  const origin = Object.fromEntries([...copied, ...theirs]);
  const made = placed(
    copied.map(([file]) => file),
    chosen,
    (file) => {
      const path = origin[file];
      return path ? readFileSync(path, "utf8") : "";
    },
  );
  const paths = {
    [FROM]: [`${STYLES}/`, `${OWN}/`],
    ...(design ? { [DESIGN_FROM]: [`${DESIGN}/`] } : {}),
    // Its files are put in `Ljos/Observer/`, not under their own path.
    ...(observe ? { [OBSERVE_FROM]: [`${OBSERVER}/`] } : {}),
  };
  // The looks first: a `controls/` that has given up a module to them is
  // never there without them.
  if (styles) {
    // Each module of it that is taken: not all of its directory is.
    tree(looks, theirs, made.looks, rev, { [STYLES_FROM]: tops(chosen.map((file) => `${posix(dirname(file))}/`)) });
  }
  tree(root, copied, made.controls, rev, paths);
  return copied.length + theirs.length;
}

// Writes the tree `root` of `copied` (each file's place in it and where it
// is copied from), `made` (each `qmldir` and its text), and an
// `LJOS_UI.json` that names `rev` and `paths`.
//
// The tree is made in a directory of its own beside `root` and then put
// in `root`'s place, so `root` is only ever a whole tree: two writes at
// once (two `mise run controls` in one checkout) each make their own, and
// the last to finish is the one kept. Wiping `root` and writing into it
// made one write delete the files the other was writing, which failed
// with ENOTEMPTY and left tracked files deleted.
function tree(root, copied, made, rev, paths) {
  mkdirSync(dirname(root), { recursive: true });
  // Beside `root`, so it is on its file system and moves into place whole.
  const fresh = mkdtempSync(join(dirname(root), `.${basename(root)}-`));
  try {
    const sums = {};
    for (const [file, path] of copied) {
      mkdirSync(dirname(join(fresh, file)), { recursive: true });
      cpSync(path, join(fresh, file));
      sums[file] = hash(readFileSync(join(fresh, file)));
    }
    for (const [file, text] of made) {
      mkdirSync(dirname(join(fresh, file)), { recursive: true });
      writeFileSync(join(fresh, file), text);
    }
    const said = { repository: "https://github.com/hal-c2/ljos-ui", paths, rev, files: sums };
    writeFileSync(join(fresh, SOURCE), JSON.stringify(said, null, 2) + "\n");
    publish(fresh, root);
  } finally {
    // Gone once published; what is left of a write that failed.
    rmSync(fresh, { recursive: true, force: true });
  }
}

// The directories of `all` that are in none of the others.
const tops = (all) => [...new Set(all)].sort().filter((directory, _, every) => !every.some((other) => other !== directory && directory.startsWith(other)));

// Puts the tree `fresh` in `root`'s place. A directory cannot be renamed
// over one that has files, so the old tree is moved aside first; under a
// lock (mkdir is atomic everywhere), so of two writes the second does not
// move the first's tree aside between its two renames.
function publish(fresh, root) {
  const lock = `${root}.lock`;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let waited = 0; ; waited += 100) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (waited >= 300_000) {
        throw new Error(`controls: waited 5 minutes for ${lock}; if no other write is running, remove that directory and try again`);
      }
      // `write` is synchronous, as its callers are: wait without a loop
      // that spins.
      Atomics.wait(pause, 0, 0, 100);
    }
  }
  try {
    const old = `${fresh}.old`;
    if (existsSync(root)) renameSync(root, old);
    try {
      renameSync(fresh, root);
    } catch (error) {
      // The old tree goes back: a failed write leaves the controls as they
      // were, not in a hidden directory beside them.
      if (existsSync(old)) {
        try {
          renameSync(old, root);
        } catch (restoring) {
          throw new Error(`controls: could not put ${fresh} in place (${error.message}), nor the tree it was to replace back; that tree is at ${old}`, { cause: restoring });
        }
      }
      throw error;
    }
    rmSync(old, { recursive: true, force: true });
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

// The directory `path` of ljos-ui at `rev`, out of a checkout of it: the
// directory it was read into, which the caller removes.
function readAt(checkout, rev, path) {
  const into = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-ui-"));
  const remove = () => rmSync(into, { recursive: true, force: true });
  try {
    const archive = execFileSync("git", ["-C", checkout, "archive", rev, path], { maxBuffer: 1 << 28 });
    execFileSync("tar", ["x", "-C", into], { input: archive });
  } catch (error) {
    // A rev without `path` leaves no empty directory behind.
    remove();
    throw error;
  }
  return { dir: join(into, path), remove };
}

if (process.argv[1] === import.meta.filename) {
  const [command, from, rev, design, observe, styles] = process.argv.slice(2);
  if (command === "write" && from && /^[0-9a-f]{40}$/.test(rev ?? "")) {
    const checkout = process.env.usage_ljos_ui ?? process.env.LJOS_UI ?? "../ljos-ui";
    const given = (dir, path) => (dir ? { dir, remove: () => {} } : readAt(checkout, rev, path));
    // Each read is let go of however a later one ends: a rev with Design
    // but no Observer leaves neither behind.
    const read = [];
    try {
      read.push(given(design, DESIGN_FROM));
      read.push(given(observe, OBSERVE_FROM));
      read.push(given(styles, STYLES_FROM));
      console.log(`controls: ${write(from, rev, CONTROLS, read[0].dir, read[1].dir, read[2].dir)} files of ljos-ui ${rev}`);
    } finally {
      for (const each of read) each.remove();
    }
  } else if (command === "check") {
    const problems = check();
    for (const problem of problems) console.error(problem);
    process.exit(problems.length > 0 ? 1 : 0);
  } else {
    console.error("usage: node controls.js write DIR REV [DESIGN [OBSERVE [STYLES]]] | check");
    process.exit(2);
  }
}
