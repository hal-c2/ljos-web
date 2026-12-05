// The scripts a reader's edit of a shell is compiled with (bundle/
// sources.js `made` gives the compiler these and the edited file alone),
// by their file in the bundle: every one in Shells/logic, which an edit
// may import though the shell as shipped does not, and every script a
// shipped shell imports wherever it stands (a shell's `import "../x.ts"`),
// with what those import in turn. A file a shell imports that is not
// here fails the edit's compile as "not among the files given".
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

const SCRIPT = /\.(ts|js)$/;
// A .ljos or .qml file's `import "<file>.ts" as X`, and a module's `import … from
// "<file>"` or `import "<file>"`: only relative ones are files.
const QML_IMPORT = /^\s*import\s+"([^"]+\.(?:ts|js))"/gm;
const MODULE_IMPORT = /^\s*(?:import|export)\b[^"'`]*?(?:\bfrom\s+)?["']([^"']+)["']/gm;

const importsOf = (file, text) =>
  [...text.matchAll(/\.(qml|ljos)$/.test(file) ? QML_IMPORT : MODULE_IMPORT)]
    .map(([, path]) => path)
    .filter((path) => path.startsWith("./") || path.startsWith("../") || /\.(qml|ljos)$/.test(file))
    .map((path) => posix.normalize(posix.join(posix.dirname(file), path)));

export function shellScripts(bundle, shells) {
  const scripts = {};
  const take = (file) => {
    if (scripts[file] !== undefined || !SCRIPT.test(file)) return;
    const path = join(bundle, ...file.split("/"));
    if (!existsSync(path)) throw new Error(`a shell imports ${file}, which is not in the bundle`);
    scripts[file] = readFileSync(path, "utf8");
    for (const next of importsOf(file, scripts[file])) take(next);
  };
  for (const name of readdirSync(join(bundle, "Shells/logic")).sort()) if (SCRIPT.test(name)) take(`Shells/logic/${name}`);
  for (const shell of shells) {
    const file = `Shells/${shell}.ljos`;
    for (const next of importsOf(file, readFileSync(join(bundle, file), "utf8"))) take(next);
  }
  return scripts;
}
