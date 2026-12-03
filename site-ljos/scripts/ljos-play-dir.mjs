// Where ljos-play (hal-c2/ljos-play, MIT) is, for the showcase's Snail
// Post: the checkout LJOS_PLAY_DIR names, or else the commit
// site-ljos/ljos-play.sha pins, fetched once into a cache under the
// target directory, as scripts/ljos-ui-dir.mjs fetches ljos-ui's
// examples. LJOS_PLAY_REMOTE names a mirror to fetch it from instead of
// GitHub (a test fetches from a repository of its own, with no network). The showcase runs ljos-play's own files, never a copy kept
// here: the build places them into bundle/LjosPlay/ and
// bundle/Showcase/play/ (git-ignored, written fresh; scripts/play.mjs),
// so a build run straight from pnpm (as CI runs it) runs the same commit
// a task does.
//
// DECISION: the pin is one file, site-ljos/ljos-play.sha, read here and
// nowhere else; moving the showcase to a newer ljos-play is changing
// that one line. Only what the showcase runs is fetched: the module, the
// example and the licence.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAY } from "./play.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(here, "..");
export const PIN = join(here, "ljos-play.sha");
const URL = `https://github.com/${PLAY.repository}`;
// What makes a directory ljos-play: the module's qmldir and the example.
export const MARKERS = [`${PLAY.from.module}/qmldir`, PLAY.from.example, "LICENSE"];
const whole = (dir) => MARKERS.every((marker) => existsSync(join(dir, marker)));

/** The pinned commit. */
export function pinned() {
  const sha = readFileSync(PIN, "utf8").trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${PIN}: ${JSON.stringify(sha)} is not a commit's full sha`);
  return sha;
}

/**
 * The checkout's directory as `{ dir }`, or `{ problem }` saying why there
 * is none. `commit` is the pin unless a test names another.
 */
export function findLjosPlayDir(env = process.env, commit = undefined) {
  const given = env.LJOS_PLAY_DIR;
  if (given) {
    const dir = resolve(given);
    return whole(dir) ? { dir } : { problem: `LJOS_PLAY_DIR=${given} is not a ljos-play checkout (no ${MARKERS.join(" or ")} in it)` };
  }
  const sha = commit ?? pinned();
  const target = env.CARGO_TARGET_DIR ? (isAbsolute(env.CARGO_TARGET_DIR) ? env.CARGO_TARGET_DIR : join(repo, env.CARGO_TARGET_DIR)) : join(repo, "target");
  const cache = join(target, "ljos-play");
  const dir = join(cache, sha);
  if (whole(dir)) return { dir };
  mkdirSync(cache, { recursive: true });
  // The one commit and only what the showcase runs: no history, and no
  // blob of the other examples or the tests.
  const scratch = mkdtempSync(join(cache, ".fetch."));
  const git = (...args) => execFileSync("git", ["-C", scratch, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  try {
    console.error(`site-ljos: fetching ljos-play at ${sha}`);
    git("init", "-q");
    git("remote", "add", "origin", env.LJOS_PLAY_REMOTE ?? URL);
    git("sparse-checkout", "set", "--no-cone", `/${PLAY.from.module}/`, `/${PLAY.from.example}`, "/LICENSE");
    git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", sha);
    git("-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD");
  } catch {
    rmSync(scratch, { recursive: true, force: true });
    return { problem: `could not fetch ljos-play at ${sha} from ${env.LJOS_PLAY_REMOTE ?? URL}; check the network, or set LJOS_PLAY_DIR to a checkout` };
  }
  // A directory left part-made (a fetch killed while it was moved in, a
  // file deleted by hand) would refuse every later rename, so every later
  // build would fail on it. It is moved aside first, never removed in
  // place: a whole one is never taken from a build reading it, and a
  // rename aside is atomic, so two builds clearing it race harmlessly.
  if (existsSync(dir) && !whole(dir)) {
    const aside = mkdtempSync(join(cache, ".partial."));
    try {
      renameSync(dir, join(aside, sha));
    } catch { /* another build moved it first */ }
    rmSync(aside, { recursive: true, force: true });
  }
  // Two builds sharing a target may both fetch: the second keeps the
  // first's, which may be being read.
  try {
    renameSync(scratch, dir);
  } catch {
    rmSync(scratch, { recursive: true, force: true });
  }
  return whole(dir) ? { dir } : { problem: `${dir} is not a whole checkout of ljos-play (no ${MARKERS.join(" or ")} in it); delete it and build again, or set LJOS_PLAY_DIR to a checkout` };
}

/** The checkout's directory, or exits saying what to set. */
export function ljosPlayDir(who) {
  const { dir, problem } = findLjosPlayDir();
  if (problem) {
    console.error(`${who}: ${problem}`);
    process.exit(1);
  }
  return dir;
}

/**
 * The commit the showcase runs: LJOS_PLAY_DIR's own head, else the pin. A
 * head whose placed files (the module, the example, the licence) have
 * changes not committed, untracked files among them, is that head
 * "-dirty", as `git describe --dirty` says it: the build places the files
 * as they are on disk, which are not the commit.
 */
export function ljosPlayRev(dir, env = process.env) {
  // Its own head, not that of a repository it happens to sit inside.
  if (env.LJOS_PLAY_DIR && existsSync(join(dir, ".git"))) {
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    try {
      const head = git("rev-parse", "HEAD");
      const changed = git("status", "--porcelain", "--untracked-files=all", "--", PLAY.from.module, PLAY.from.example, "LICENSE");
      return changed === "" ? head : `${head}-dirty`;
    } catch { /* not a git checkout: the pin it stands for */ }
  }
  return pinned();
}

/**
 * A snippet's link to its lines at `commit`. A dirty head ("<sha>-dirty")
 * is no ref GitHub has: its label says it is dirty, and it links to the
 * lines at the head the edits were made on, the nearest source there is.
 */
export function exampleLink(commit, repository, path, from, to) {
  const clean = commit.replace(/-dirty$/, "");
  const dirty = clean !== commit ? "-dirty" : "";
  return {
    link: `Lines ${from}–${to} at ${clean.slice(0, 7)}${dirty}`,
    href: `https://github.com/${repository}/blob/${clean}/${path}#L${from}-L${to}`,
  };
}
