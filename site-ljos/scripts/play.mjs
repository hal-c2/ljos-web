// ljos-play (hal-c2/ljos-play, MIT), as much of it as the showcase's
// Snail Post runs on: its LjosPlay module, at the bundle's root where an
// `import LjosPlay` finds it, with the licence beside it, and the
// example, beside the showcase's own files. The build places them from
// the commit site-ljos/ljos-play.sha pins (scripts/ljos-play-dir.mjs),
// fresh each build and git-ignored: they are ljos-play's files as that
// commit has them, and no copy of them is kept here to fall behind.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFiles } from "./read-files.mjs";

export const bundle = resolve(dirname(fileURLToPath(import.meta.url)), "../bundle");
export const PLAY = {
  repository: "hal-c2/ljos-play",
  // Where the build places them, in the bundle.
  module: "LjosPlay",
  example: "Showcase/play/snail-post",
  // Where they are in ljos-play.
  from: { module: "qml/LjosPlay", example: "examples/snail-post/Main.qml" },
  // Where the build writes the editor's project, which Showcase/later.js
  // imports once a reader opens the editor.
  project: "Showcase/snail-post-project.json",
};

// The module's files in ljos-play's checkout at `dir`, by name: each
// file straight in its folder. What placePlay copies, and so what
// scripts/ljos-play-dir.mjs holds against the commit.
export const moduleFiles = (dir) =>
  readdirSync(join(dir, PLAY.from.module), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

// Places ljos-play's files from its checkout at `dir` into the bundle
// (`into`), fresh: the module's folder is what ljos-play's has, and
// nothing else, with the licence beside it; the example's folder is the
// example. A file ljos-play no longer has is gone from the bundle.
export function placePlay(dir, into = bundle) {
  const module = join(into, PLAY.module);
  const example = join(into, PLAY.example);
  for (const to of [module, example]) rmSync(to, { recursive: true, force: true });
  mkdirSync(module, { recursive: true });
  for (const name of moduleFiles(dir)) copyFileSync(join(dir, PLAY.from.module, name), join(module, name));
  copyFileSync(join(dir, "LICENSE"), join(module, "LICENSE"));
  mkdirSync(example, { recursive: true });
  copyFileSync(join(dir, PLAY.from.example), join(example, "Main.qml"));
  for (const path of [`${PLAY.module}/qmldir`, `${PLAY.example}/Main.qml`])
    if (!existsSync(join(into, path))) throw new Error(`${dir} has no ${path}, which Snail Post runs`);
}

// The project the editor compiles: the example as `Main.qml`, at its
// root, and the module's files under LjosPlay/ (its qmldir too: it is
// what makes the directory the module the example imports), each with
// its highlighting (`colour(code, lang)`), and the ljos-play commit they
// are (`commit`). Only the example is the reader's to change; the engine
// is compiled beside it as it is.
export function projectOf(colour, commit, into = bundle) {
  const names = readFiles(readdirSync(join(into, PLAY.module)).filter((name) => /\.(?:qml|ljos)$/.test(name) || name === "qmldir").sort());
  const paths = [`${PLAY.example}/Main.qml`, ...names.map((name) => `${PLAY.module}/${name}`)];
  return {
    commit,
    files: paths.map((path, at) => {
      const code = readFileSync(join(into, path), "utf8");
      return { path: at === 0 ? "Main.qml" : path, lang: /\.(?:qml|ljos)$/.test(path) ? "qml" : "text", code, rich: at === 0 ? colour(code, "qml") : "" };
    }),
  };
}
