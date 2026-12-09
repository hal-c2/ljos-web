// The pro demos: whole apps on pages of their own (/demos/<name>/),
// each one entry of bundle/Demos/pro.json. Its title, its page, its
// card on /demos/, its files for the editor and to download, and the
// imports its page loads it by are all made from that entry here, so a
// second demo is an entry, its files and its app's frame (`app`), with
// no change to the build, the shell or the demos page.
//
// An entry: `name` (its route's last part), `dir` (where the build
// places its app under bundle/Demos, from ljos-ui at the commit
// site-ljos/ljos-ui.sha pins), `app` (the file under bundle/Demos that
// runs it in the page's frame), `entry` (the app's root file),
// `upstream` (the app's path in ljos-ui, and what there is `leave`n
// out),
// the words of its page and card, `needs` (what DemoFrame needs),
// `width` and `height` (its shape), and `picture` (its pictures' name:
// `<picture>.webp` light, `<picture>-dark.webp` dark). Optional: `use`
// (a paragraph under the app on how to work it), `compact` (`width` and
// `height` of its shape on a narrow page, for an app that lays itself
// out again when it is taller than wide, with pictures of that shape:
// `<picture>-compact.webp` and `<picture>-compact-dark.webp`) and
// `scheme` (dark or light, for an app with one look; without it the
// pictures follow the site).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { readFiles } from "./read-files.mjs";

const bundle = resolve(dirname(fileURLToPath(import.meta.url)), "../bundle");
export const demos = JSON.parse(readFileSync(join(bundle, "Demos/pro.json"), "utf8"));
export const route = (demo) => `/demos/${demo.name}/`;
export const titles = (all, after) => Object.fromEntries(all.map((demo) => [route(demo), `${demo.title}${after}`]));
export const pages = (all, after) => all.map((demo) => ({ route: route(demo), title: `${demo.title}${after}`, description: demo.description, props: { route: route(demo) } }));
// Where the built site serves a demo's files as they are: its editor
// compiles an edit against them, and a reader downloads them there.
export const sourceAt = (demo) => `demos/${demo.name}/source`;
export const targetOf = (demo) => join(bundle, "Demos", demo.dir);
// The pictures a demo's frame shows until it runs, by file name: each
// in the shape it is drawn in.
export const picturesOf = (demo) =>
  [["", demo], ...(demo.compact ? [["-compact", demo.compact]] : [])].flatMap(([shape, { width, height }]) =>
    ["", "-dark"].map((scheme) => ({ file: `${demo.picture}${shape}${scheme}.webp`, width, height })),
  );
// What an app runs on: its QML (`.qml` and `.ljos`), its TypeScript and
// its assets. What made them (a build script, the source of a model) is
// left upstream, and so is anything outside those, such as a native
// crate's files.
export const shippedBy = (demo) => (path) => !demo.upstream.leave.includes(path) && (/\.(qml|ljos|ts)$/.test(path) || path.startsWith("assets/"));
// The files under `root`, by their paths in it ("/" between parts), in
// code-unit order: the order the editor lists them in.
export const filesOf = (root, directory = root) =>
  readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? filesOf(root, join(directory, entry.name)) : [relative(root, join(directory, entry.name)).split(sep).join("/")]))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

// Places each demo's app from ljos-ui's checkout at `ljosUi`
// (scripts/ljos-ui-dir.mjs) into bundle/Demos/<dir> (`into`), fresh: what
// it ships of its `upstream.path` (shippedBy) and nothing else. The
// directories are git-ignored; the app is ljos-ui's alone, and no copy
// of it is kept here to fall behind.
export function placeDemos(ljosUi, all = demos, into = targetOf) {
  for (const demo of all) {
    const from = join(ljosUi, demo.upstream.path);
    const to = into(demo);
    rmSync(to, { recursive: true, force: true });
    for (const path of filesOf(from).filter(shippedBy(demo))) {
      mkdirSync(dirname(join(to, path)), { recursive: true });
      copyFileSync(join(from, path), join(to, path));
    }
    if (!existsSync(join(to, demo.entry))) throw new Error(`${from} has no ${demo.entry}, the root of ${route(demo)}`);
  }
}

// The paths of the files the editor holds, in its order: the page lists
// them as it is made, so the list it was written with is the list it
// hydrates, and their code comes after.
export const pathsOf = (root) => readFiles(filesOf(root).filter((path) => /\.(qml|ljos|ts)$/.test(path)));
// A demo's source, as data for its editor: each QML and TypeScript file
// of its app as placed (placeDemos), with its highlighting (`colour(code,
// lang)`), and the ljos-ui commit they are (`commit`).
export function projectOf(root, colour, commit) {
  return {
    commit,
    files: pathsOf(root).map((path) => {
      const code = readFileSync(join(root, path), "utf8");
      const lang = path.endsWith(".ts") ? "ts" : path.endsWith(".ljos") ? "ljos" : "qml";
      return { path, lang, code, rich: colour(code, lang) };
    }),
  };
}
// bundle/Demos/pro-later.js: each demo's app and project, imported only
// when its page asks. A module the compiler can follow names each file
// it imports outright, so the table is written out as code.
export function loaders(all) {
  const cases = (file) => all.map((demo) => `        case ${JSON.stringify(demo.name)}: return import(${JSON.stringify(`./${file(demo)}`)});`).join("\n");
  return `.pragma library
// Generated by site-ljos/scripts/build.mjs from Demos/pro.json (see
// scripts/pro.mjs); do not edit by hand. Each pro demo's app and its
// files for the editor, imported when its page asks, so no other page
// loads them.

function app(name) {
    switch (name) {
${cases((demo) => demo.app)}
    }
    throw new Error("no pro demo " + name);
}

function project(name) {
    switch (name) {
${cases((demo) => `${demo.name}-project.json`)}
    }
    throw new Error("no pro demo " + name);
}
`;
}

// Demos/pro-later.native.js: the same table as the desktop runs it
// (`mise run site:native`, bundle/host.js says how it stands in the
// place of pro-later.js). Ljós on the desktop has no import() of a QML
// or JSON file yet, so the app is its file's address, which a Loader
// makes all the same, and the project is read as a file.
export function nativeLoaders(all) {
  const cases = (made) => all.map((demo) => `        case ${JSON.stringify(demo.name)}: return ${made(demo)};`).join("\n");
  return `.pragma library
.import "../host.js" as Host
// Generated by site-ljos/scripts/build.mjs from Demos/pro.json (see
// scripts/pro.mjs); do not edit by hand. pro-later.js as the desktop
// runs it.

function app(name) {
    switch (name) {
${cases((demo) => `Qt.resolvedUrl(${JSON.stringify(demo.app)})`)}
    }
    throw new Error("no pro demo " + name);
}

// As import() gives a JSON file: { default: value }.
function project(name) {
    switch (name) {
${cases((demo) => `read(${JSON.stringify(`${demo.name}-project.json`)})`)}
    }
    throw new Error("no pro demo " + name);
}

function read(file) {
    return Host.desktop.read(Qt.resolvedUrl(file)).then(function (value) {
        return { "default": value };
    });
}
`;
}
