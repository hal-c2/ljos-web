// What `qmlc` answered, kept on disk for the builds that share a directory:
// the workers of one test run, which build the same runtime modules side by
// side, each in a process of its own. A page that imports Ljos.Blocks has
// every module's QML compiled for it, some 240 files, and builds that each
// compile all of them on a loaded machine ran out of time where one build
// would have taken twenty seconds (ljos-web#442).
//
// An answer is kept under a digest of all it was compiled from: the
// compiler's own bytes, what it was run with, and the contents of every
// file in the directories it reads (`trees`). What the digest does not
// cover is not kept: the caller keeps only compiles whose every input is
// in those directories.
//
// Builds run at once: a compile one process is running is waited for by
// the others rather than run again (a lock file beside the answer, naming
// the process). An answer is written whole under another name and then
// renamed into place, so no reader sees half of one; a lock whose process
// is gone is taken over. The lock only saves work: two processes that both
// think they hold it compile the same file twice and write the same answer.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, linkSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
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

// What a directory holds, as one digest: each file's path in it and its
// contents. One that is not there is told from an empty one.
export async function treeDigest(directory) {
  let entries;
  try {
    entries = await readdir(directory, { recursive: true, withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return `absent ${directory}`;
    throw error;
  }
  const files = entries
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  const lines = new Array(files.length);
  for (let at = 0; at < files.length; at += READING_AT_ONCE) {
    await Promise.all(
      files.slice(at, at + READING_AT_ONCE).map(async (file, index) => {
        const name = relative(directory, file).split(sep).join("/");
        let digest;
        try {
          const found = await stat(file, { bigint: true });
          digest = found.isFile() ? await fileDigest(file, found) : "not a file";
        } catch (error) {
          // A link to nothing, or a file gone since the listing.
          digest = `unreadable ${error.code}`;
        }
        lines[at + index] = `${name}\0${digest}`;
      }),
    );
  }
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

// The compiler, by its bytes: another build of it is another compiler,
// wherever it is. A bare name is the one the PATH finds, as it is run.
const compilers = new Map();

const compilerFile = (qmlc) =>
  isAbsolute(qmlc) ? qmlc : (process.env.PATH ?? "").split(delimiter).map((dir) => join(dir, qmlc)).find((path) => existsSync(path));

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

// The process a lock names, or null when it names none that is running.
function holder(lock) {
  let pid;
  try {
    pid = Number(readFileSync(lock, "utf8"));
  } catch {
    return null;
  }
  return Number.isInteger(pid) && pid > 0 && alive(pid) ? pid : null;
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
        if (existsSync(waited) || !existsSync(lock) || holder(lock) === null) settle(waited);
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

// Takes the lock: true once it is ours. Made whole and then linked into
// place, so a lock is never seen before it names its process.
function lockFor(lock) {
  const made = `${lock}.${process.pid}.tmp`;
  writeFileSync(made, String(process.pid));
  try {
    linkSync(made, lock);
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally {
    unlinkSync(made);
  }
  if (holder(lock) !== null) return false;
  // Its process is gone: the lock is taken away, and whoever then makes it
  // first has it.
  try {
    unlinkSync(lock);
  } catch {
    // Another waiter took it away first.
  }
  return lockFor(lock);
}

// What `run` answers, a run of `qmlc` with `argv` from what `inputs` says
// (JSON: the directory it runs in, the digests of the trees it reads, …),
// kept in `dir` for every build that shares it. Only an answer of a run that
// succeeded is kept: a failure is run again, and says so again.
export async function cachedRun(dir, { qmlc, argv, inputs }, run) {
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
        for (;;) {
          const kept = readKept(file);
          if (kept) return kept;
          if (lockFor(lock)) break;
          await waitFor(dir, key);
        }
        try {
          // Put in place while we took the lock.
          const kept = readKept(file);
          if (kept) return kept;
          const result = await run();
          if (!result.error && result.status === 0 && !result.signal && typeof result.stdout === "string" && typeof result.stderr === "string") {
            const written = `${file}.${process.pid}.tmp`;
            writeFileSync(written, JSON.stringify({ format: FORMAT, result: { status: result.status, stdout: result.stdout, stderr: result.stderr } }));
            renameSync(written, file);
          }
          return result;
        } finally {
          try {
            unlinkSync(lock);
          } catch {
            // Taken over by a waiter that thought this process gone.
          }
        }
      })().finally(() => running.delete(file)),
    );
  }
  return running.get(file);
}
