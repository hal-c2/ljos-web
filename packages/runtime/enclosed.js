// Gives the projects that have no files but those they were given (`own` in
// guard.js reads them) the files they have, version by version: a live code
// block's example, compiled anew with each edit. Only what compiles in the
// page loads this.
//
// A version is a trial until whoever asked for it settles it. The one before
// it, which still runs, keeps its files and the addresses they were given at
// until the new one is taken; an edit that is refused, wherever it failed,
// gives the project back to it. A file the two have alike is one file to
// both, with one address, so an edit of a script loads no picture again.
//
// DECISION: both versions are at the one root, since an example may keep an
// absolute address of its own across a reload. So what the running example
// asks for while a new version's scripts run and it is mounted is answered of
// the new one; those that watch a file (`ljos-web/files`) read it again when
// that version is refused.
import { changed, trial, watched } from "./files.js";
import { own, says } from "./guard.js";

const ENCLOSED = Symbol.for("ljos-web/enclosed");
const projects = (globalThis[ENCLOSED] ??= new Map());
// What a compile reads itself, and nothing reads at run time.
const CODE = /(?:\.(?:qml|ljos|js|mjs|ts|lts)|(?:^|\/)qmldir)$/;

// Gives the page the files of the version a compile (`request`) makes of the
// project at `root`, and answers what settles it: true where it is the one
// that runs, false where it was refused and the project's files are to be
// what they were. `compile` makes another request as this one is made.
export function giveFiles(request, root, compile) {
  const given = [...(request.files instanceof Map ? request.files : Object.entries(request.files ?? {}))];
  // A project that is only what it was given (`closed`) has nothing else
  // where it is: what it names and does not have is not there.
  if (request.closed) {
    return enclose(
      root.href,
      given.filter(([, text]) => typeof text === "string" || text instanceof Uint8Array),
      {
        missing: request.missing,
        enclosed: request.enclosed,
        // One of its files made by address is made as these were, of these.
        compile: (entry) => compile({ ...request, entry, inspect: true, closed: false, trial: false, part: true }),
      },
    );
  }
  // A part of such a project, whose files it has, or had: one still being
  // made as the project goes gives the page none of them.
  if (request.part || own(root)) return () => {};
  // What else the project has (the JSON a model reads) is read as it was
  // given, where the project's files are, and not fetched: a compile given
  // another text of it says it changed to whatever reads it.
  const settles = given
    .filter(([file, text]) => typeof text === "string" && !CODE.test(file))
    .map(([file, text]) => trial(new URL(file, root).href, text));
  return (taken) => {
    for (const settle of settles.splice(0)) settle(taken);
  };
}

// `project` and those it stands on, the newest first.
function* versions(project) {
  for (; project; project = project.before) yield project;
}

const alike = (one, other) =>
  one === other ||
  (typeof one !== "string" && typeof other !== "string" && one.length === other.length && one.every((byte, index) => byte === other[index]));

function fileOf(before, name, text) {
  for (const { files } of versions(before)) {
    const file = files.get(name);
    if (file && alike(file.text, text)) return file;
  }
  // `since`: when the project was given it, as a file on disk was last changed.
  // `ends`: what of the page's goes with it (`whileThere`).
  return { text, since: Date.now(), ends: new Set() };
}

// `files` (a Map or entries of name to text or bytes) are all the project at
// `root` has, from now on. `missing(name, url)` is told, once each, of a file
// it does not have that something asks for; `compile(entry)` makes a component
// of one of its files as the project's own were made, for what loads one by
// address (a ShellLoader's `source`). `enclosed()` is told when this version
// is the one asked, now and when a refused one gives the project back to it:
// what was said of the other goes, and `missing` is told again of its own.
//
// Answers what settles it: called with true once it runs, and with false when
// it was refused.
export function enclose(root, files, { missing, compile, enclosed } = {}) {
  const at = new URL(".", root).href;
  const last = projects.get(at);
  // A first version that was refused stays until there is another, and is
  // none to give the project back to.
  const before = last?.refused ? undefined : last;
  const project = { root: at, files: new Map(), missing, compile, enclosed, told: new Map(), before };
  for (const [name, text] of files) project.files.set(name, fileOf(last, name, text));
  projects.set(at, project);
  if (last && !before) letGo(at, [last]);
  says(enclosed);
  // With none running that keeps its files, these are the project's already:
  // who watches one, and read a refused one's there or what was there before
  // the project came, reads it now.
  if (!before) tell(project, last && [last]);
  let settled = false;
  return (taken) => {
    if (settled) return;
    settled = true;
    if (taken) take(project);
    else refuse(project);
  };
}

function take(project) {
  if (![...versions(projects.get(project.root))].includes(project)) return;
  const gone = [...versions(project.before)];
  project.before = undefined;
  letGo(project.root, gone);
  tell(project, gone);
}

function refuse(project) {
  const { root, before } = project;
  const now = projects.get(root);
  // Which version has the files that this one's watchers read instead.
  let stays = before;
  if (now === project) {
    // The first has none to give the project back to: nothing runs, and what
    // it was told is what there is to say.
    if (!before) return void (project.refused = true);
    projects.set(root, before);
    says(before.enclosed);
    for (const [name, url] of before.told) says(before.missing, name, url);
  } else {
    const after = [...versions(now)].find((version) => version.before === project);
    if (!after) return;
    after.before = before;
    // The one tried after a first that was refused is the first.
    stays ??= after;
  }
  letGo(root, [project]);
  tell(stays, [project]);
}

// The addresses the files of `gone` were given at, and what the page has of a
// file for as long as it is there (`whileThere`: a font's face), but for
// those a version that stays has too.
function letGo(root, gone) {
  const kept = new Set([...versions(projects.get(root))].flatMap(({ files }) => [...files.values()]));
  for (const { files } of gone) {
    for (const file of files.values()) {
      if (kept.has(file)) continue;
      if (file.url) URL.revokeObjectURL(file.url);
      for (const end of file.ends) says(end);
      file.ends.clear();
    }
  }
}

// The addresses somebody watches that are in the project at `root`, each with
// the name it asks for there: a file is asked for by any address of it, with
// a query or escaped in its own way, and one that is not there is watched too.
const watchedIn = (root) =>
  watched().flatMap((at) => {
    const found = own(at);
    return found?.project.root === root ? [[at, found.name]] : [];
  });

// Whoever watches what `project` has otherwise than one of `others` reads it
// again, and with no others whoever watches anything there.
function tell(project, others) {
  for (const [at, name] of watchedIn(project.root)) {
    if (!others || others.some(({ files }) => files.get(name) !== project.files.get(name))) changed(at);
  }
}

// The project at `root` goes, every version of it, with the addresses its
// files were given at, when it is still the one whose `missing` that is: a
// block disposed does not take a project another block has since been given
// there. Who still watches one of them looks for it where it is, as for any
// file.
export function release(root, missing) {
  const at = new URL(".", root).href;
  const project = projects.get(at);
  if (!project || project.missing !== missing) return;
  const left = watchedIn(at);
  projects.delete(at);
  letGo(at, [...versions(project)]);
  for (const [address] of left) changed(address);
}
