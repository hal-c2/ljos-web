// Which of a module's or an app's files are read: of two of one name,
// `Badge.ljos` and `Badge.qml`, the `.ljos` one is and the `.qml` one is
// left out, as `ljos run` and the page's compiler read them (ljos-ui's
// docs/DIALECT.md §4.23). What the scripts here read of a list of files,
// or give an editor, is this, so nothing is read of a file the compiler
// leaves out.
export function readFiles(paths) {
  const given = new Set(paths);
  return paths.filter((path) => !(path.endsWith(".qml") && given.has(`${path.slice(0, -".qml".length)}.ljos`)));
}
