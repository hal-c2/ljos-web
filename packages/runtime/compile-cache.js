// What `qmlc` answered, kept on disk for the builds that share a directory:
// the workers of one test run, which build the same runtime modules side by
// side, each in a process of its own. A page that imports Ljos.Blocks has
// every module's QML compiled for it, some 240 files, and builds that each
// compile all of them on a loaded machine ran out of time where one build
// would have taken twenty seconds (ljos-web#442).
//
// An answer is kept under a digest of all it was compiled from: the
// compiler's own bytes, what it was run with, and the contents of every
// file in the directories it reads (`trees`), links to directories
// followed, and of each other file it reads (`files`). What the digest does
// not cover is not kept: the caller keeps only compiles whose every input
// it can name. A compile is kept only if what it read reads the same once
// it is done (`unchanged`): one that read a file edited while it ran is
// not kept under the digest of the file as it was before.
//
// Builds run at once: a compile one process is running is waited for by
// the others rather than run again (a lock file beside the answer, naming
// the process, which touches it while it compiles). An answer is written
// whole under another name and then renamed into place, so no reader sees
// half of one. A lock is taken over once its process is gone, or once it
// has gone untouched for a minute: a process number may be another
// process's by then. The lock only saves work: two processes that both
// think they hold it compile the same file twice and write the same answer.
import { createHash, randomUUID } from "node:crypto";
import { accessSync, constants, createReadStream, existsSync, linkSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, watch, writeFileSync } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { delimiter, isAbsolute, join, relative, sep } from "node:path";

// Changes when what is kept changes shape.
const FORMAT = 1;

// Files read at once while a tree is digested: enough to keep the disk busy,
// few enough to stay within the open files a process may have.
const READING_AT_ONCE = 64;

// A file's digest, by what says it changed: read once a process.
const fileDigests = new Map();

async function fileDigest(file, at) {
  const said = `${at.dev}:${at.ino}:${at.size}:${at.mtimeNs}`;
  const known = fileDigests.get(file);
  if (known?.said === said) return known.digest;
  const digest = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  fileDigests.set(file, { said, digest });
  return digest;
}

// The files under `directory`, by the paths they are read through: a link
// to a directory is followed, as the compiler follows it, except back into
// a directory it is already under, which would never end.
async function filesUnder(directory, above = new Set()) {
  const real = await realpath(directory);
  if (above.has(real)) return [];
  const under = new Set(above).add(real);
  const entries = await readdir(directory, { withFileTypes: true });
  const found = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      let isDirectory = entry.isDirectory();
      if (entry.isSymbolicLink()) {
        try {
          isDirectory = (await stat(path)).isDirectory();
        } catch {
          // A link to nothing: said as unreadable, below.
        }
      }
      if (isDirectory) return filesUnder(path, under);
      return entry.isFile() || entry.isSymbolicLink() ? [path] : [];
    }),
  );
  return found.flat();
}

// What a directory holds, as one digest: each file's path in it and its
// contents. One that is not there is told from an empty one.
export async function treeDigest(directory) {
  let files;
  try {
    files = (await filesUnder(directory)).sort();
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return `absent ${directory}`;
    throw error;
  }
  const lines = new Array(files.length);
  for (let at = 0; at < files.length; at += READING_AT_ONCE) {
    await Promise.all(
      files.slice(at, at + READING_AT_ONCE).map(async (file, index) => {
        const name = relative(directory, file).split(sep).join("/");
        // Unreadable: a link to nothing, or a file gone since the listing.
        lines[at + index] = `${name}\0${await fileState(file)}`;
      }),
    );
  }
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

// What a file reads as now: its digest, or why there is none.
export async function fileState(file) {
  try {
    const found = await stat(file, { bigint: true });
    return found.isFile() ? await fileDigest(file, found) : "not a file";
  } catch (error) {
    return `unreadable ${error.code}`;
  }
}

// A tree's digest as it was read no earlier than `since` (a
// `performance.now()` of this process): walks asked for while one is under
// way share the next one, so compiles that end together read each tree
// once.
const walks = new Map();
export function treeDigestSince(directory, since = -Infinity) {
  const last = walks.get(directory);
  if (last && last.started >= since) return last.digest;
  if (last?.next) return last.next;
  const start = () => {
    const walk = { started: performance.now(), next: null };
    walk.digest = treeDigest(directory);
    const settled = () => {
      walk.settled = true;
    };
    walk.digest.then(settled, settled);
    walks.set(directory, walk);
    return walk.digest;
  };
  if (!last || last.settled) return start();
  // Started after the walk under way ends, so after `since`.
  last.next = last.digest.then(start, start);
  return last.next;
}

// The compiler, by its bytes: another build of it is another compiler,
// wherever it is. A bare name is the one the PATH finds as `spawn` runs it:
// the first that is a file it may run. A PATH that names a directory by a
// relative path (or by nothing, the directory the compiler is run in) is
// not followed: which file that is depends on where it is run, so none is
// named and nothing is kept.
const compilers = new Map();

const runnable = (path) => {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

function compilerFile(qmlc) {
  if (isAbsolute(qmlc)) return qmlc;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) return null;
    const path = join(dir, qmlc);
    if (runnable(path)) return path;
  }
  return null;
}

// The compiler as the file it is now, without reading it: enough to tell
// apart what one process asked of two builds of it, which rebuild it in
// place rather than wait.
export function compilerStamp(qmlc) {
  const file = compilerFile(qmlc);
  if (!file || !existsSync(file)) return `absent ${qmlc}`;
  const at = statSync(file, { bigint: true });
  return `${file}:${at.dev}:${at.ino}:${at.size}:${at.mtimeNs}`;
}

export function compilerDigest(qmlc) {
  const file = compilerFile(qmlc);
  if (!file) return Promise.resolve(null);
  const said = compilerStamp(qmlc);
  if (!compilers.has(said)) {
    compilers.set(
      said,
      new Promise((done, failed) => {
        const hash = createHash("sha256");
        createReadStream(file)
          .on("data", (chunk) => hash.update(chunk))
          .on("end", () => done(hash.digest("hex")))
          .on("error", failed);
      }),
    );
  }
  return compilers.get(said);
}

// Compiles this process is running or waiting for, by answer: two builds in
// one process share them as two processes share the disk.
const running = new Map();

// Waiting for another process's compile: one watch of each directory
// waited in, and once a second a look at each lock, in case its process
// died without taking it away (a killed worker) or a change went unseen.
// Both hold the process open while it waits, as the compile it waits for
// would: a build may have nothing else to keep it running meanwhile.
const waiters = new Map();
const watchers = new Map();
let looking = null;

function stopWatching() {
  for (const [dir, watcher] of watchers) {
    if ([...waiters.values()].some((waiting) => waiting.dir === dir)) continue;
    watcher.close();
    watchers.delete(dir);
  }
  if (waiters.size > 0) return;
  clearInterval(looking);
  looking = null;
}

function settle(answer) {
  const waiting = waiters.get(answer);
  if (!waiting) return;
  waiters.delete(answer);
  for (const go of waiting.go) go();
  stopWatching();
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

// A lock's process touches it this often while it compiles, and a lock
// untouched for STALE is taken over though its process seems to be
// running: the number may be another process's by now, the one that took
// it having died. Far past a heartbeat, so that a loaded machine's late
// timers do not lose a lock that is held; a compile is bounded by its own
// timeout besides (vite.js's COMPILER_TIMEOUT).
const HEARTBEAT = 5_000;
const STALE = 60_000;

// Whether a lock is held: its process running and its heartbeat recent.
function held(lock) {
  let said;
  let at;
  try {
    said = readFileSync(lock, "utf8");
    at = statSync(lock).mtimeMs;
  } catch {
    return false;
  }
  const pid = Number(said.split(" ")[0]);
  return Number.isInteger(pid) && pid > 0 && alive(pid) && Date.now() - at < STALE;
}

function waitFor(dir, name) {
  const answer = join(dir, name);
  return new Promise((go) => {
    if (!waiters.has(answer)) waiters.set(answer, { dir, go: [] });
    waiters.get(answer).go.push(go);
    if (!watchers.has(dir)) {
      watchers.set(
        dir,
        watch(dir, (_, changed) => {
          // A lock taken away or an answer put in place: either way look again.
          if (changed) settle(join(dir, changed.replace(/\.lock$/, "")));
        }),
      );
    }
    looking ??= setInterval(() => {
      for (const waited of [...waiters.keys()]) {
        const lock = `${waited}.lock`;
        if (existsSync(waited) || !held(lock)) settle(waited);
      }
    }, 1000);
    // Settled between the lock refusing us and the watch starting.
    if (existsSync(answer) || !existsSync(`${answer}.lock`)) settle(answer);
  });
}

function readKept(file) {
  try {
    const kept = JSON.parse(readFileSync(file, "utf8"));
    return kept?.format === FORMAT ? kept.result : null;
  } catch {
    return null;
  }
}

// Takes the lock: what it says once it is ours (this process and a word of
// its own, told from any other holding of it), else null. Made whole and
// then linked into place, so a lock is never seen before it says whose.
function lockFor(lock) {
  const made = `${lock}.${process.pid}.tmp`;
  const ours = `${process.pid} ${randomUUID()}`;
  writeFileSync(made, ours);
  try {
    linkSync(made, lock);
    return ours;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally {
    unlinkSync(made);
  }
  if (held(lock)) return null;
  // Its process is gone, or has not touched it in a long while: the lock
  // is taken away, and whoever then makes it first has it.
  try {
    unlinkSync(lock);
  } catch {
    // Another waiter took it away first.
  }
  return lockFor(lock);
}

// Gives the lock back, if it is still ours: one taken over meanwhile is
// the new holder's.
function unlock(lock, ours) {
  try {
    if (readFileSync(lock, "utf8") === ours) unlinkSync(lock);
  } catch {
    // Taken away already.
  }
}

// What `run` answers, a run of `qmlc` with `argv` from what `inputs` says
// (JSON: the directory it runs in, the digests of the trees it reads, …),
// kept in `dir` for every build that shares it. Only an answer of a run that
// succeeded is kept, and only if `unchanged` (when given) says once it ends
// that its inputs read as they did: a failure is run again, and says so
// again.
export async function cachedRun(dir, { qmlc, argv, inputs, unchanged }, run) {
  const compiler = await compilerDigest(qmlc);
  // A compiler that is not on the disk is nothing to key by.
  if (!compiler) return run();
  const key = createHash("sha256").update(JSON.stringify([FORMAT, compiler, argv, inputs])).digest("hex");
  const file = join(dir, key);
  if (!running.has(file)) {
    running.set(
      file,
      (async () => {
        mkdirSync(dir, { recursive: true });
        const lock = `${file}.lock`;
        let ours;
        for (;;) {
          const kept = readKept(file);
          if (kept) return kept;
          ours = lockFor(lock);
          if (ours) break;
          await waitFor(dir, key);
        }
        const beating = setInterval(() => {
          try {
            const now = new Date();
            utimesSync(lock, now, now);
          } catch {
            // Taken over: the compile goes on, and its answer is as good.
          }
        }, HEARTBEAT);
        // The compile holds the process open; the heartbeat need not.
        beating.unref();
        try {
          // Put in place while we took the lock.
          const kept = readKept(file);
          if (kept) return kept;
          const result = await run();
          const succeeded = !result.error && result.status === 0 && !result.signal && typeof result.stdout === "string" && typeof result.stderr === "string";
          if (succeeded && (!unchanged || (await unchanged()))) {
            const written = `${file}.${process.pid}.tmp`;
            writeFileSync(written, JSON.stringify({ format: FORMAT, result: { status: result.status, stdout: result.stdout, stderr: result.stderr } }));
            renameSync(written, file);
          }
          return result;
        } finally {
          clearInterval(beating);
          unlock(lock, ours);
        }
      })().finally(() => running.delete(file)),
    );
  }
  return running.get(file);
}
