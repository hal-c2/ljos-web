// The one clock everything timed runs on: animations, timers, frame
// callbacks. It asks the browser for frames only while something moves, and
// sleeps until the next deadline when all that is left is waiting.
//
// What runs on it is a job: `advance(delta)` moves it on by that many
// milliseconds, `idle()` says how long it only has to wait (0: it needs
// every frame). What a frame wrote is settled once, when all have run.
import { flush, heard } from "../../object.ts";

const jobs = new Set();
// When the jobs were last advanced, and what is pending to do it again.
let last = 0;
let frame = 0;
let timeout = 0;
// The time being handed out while the jobs are advanced: a job started by
// another is not given it again.
let stepping = -1;
// Time stands still and a test moves it: `clock.stop()`, `clock.advance(ms)`.
let manual = false;

// A frame in a test is as long as one of Qt's.
const FRAME = 16;

// How many frames the clock has run, how much time it has handed out and how
// many jobs it has, for a host that follows the page (a test, the Observer):
// whether the scene's time moved, or has nothing left to move, is read from
// here, not from the host's own clock, which a loaded machine slows. On
// `globalThis`, so that the copy of this module a page's compiled examples
// load counts in the same place.
const counted = (globalThis[Symbol.for("ljos-web/clock")] ??= { frames: 0, time: 0, jobs: 0 });

// What a binding decides (`running: held`, a state's `when`) is found out by
// an effect, inside Solid's flush: nothing can be settled there, and a handler
// that assigned to a property could not either. So it is done after the
// flush: before time moves on, and before the browser gets a turn.
const pending = [];
let draining = false;
let queued = false;

export function later(work) {
  pending.push(work);
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    drain();
  });
}

// Does what was put off, in the order it was. What is told to happen now
// (`start()`, `state = "open"`) calls this first, to keep that order. What
// fails is told of, and holds up nothing after it.
export function drain() {
  if (draining) return;
  draining = true;
  try {
    for (let index = 0; index < pending.length; index++) heard(pending[index]);
  } finally {
    pending.length = 0;
    draining = false;
  }
}

function step(delta) {
  counted.frames++;
  counted.time += delta;
  stepping = delta;
  try {
    for (const job of jobs) {
      const due = delta - job.skew;
      job.skew = 0;
      if (due <= 0) continue;
      // A frame another job asked for is none of a silent one's: it keeps
      // its time, writing nothing nobody would see, until it ends or is
      // shown (unseen.js).
      const owed = (job.owed ?? 0) + due;
      if (job.silent?.() && due < job.left()) {
        job.owed = owed;
        continue;
      }
      job.owed = 0;
      try {
        job.advance(owed);
      } catch (error) {
        // It would fail at every frame: it ends, and the others go on.
        reportError(error);
        clock.remove(job);
        heard(() => job.fail?.());
      }
    }
  } finally {
    stepping = -1;
  }
  flush();
  drain();
}

function elapsed() {
  const now = performance.now();
  const delta = Math.max(0, now - last);
  last = now;
  return delta;
}

function onFrame() {
  frame = 0;
  step(elapsed());
  schedule();
}

function onTimeout() {
  timeout = 0;
  step(elapsed());
  schedule();
}

// How long every job can be left alone: 0 when one needs the next frame.
function rest() {
  let wait = Infinity;
  for (const job of jobs) {
    const idle = job.idle();
    if (idle < wait) wait = idle;
    if (wait <= 0) return 0;
  }
  return wait;
}

// The longest a browser's timeout waits: past it, it fires at once.
const LONGEST = 2 ** 31 - 1;

function schedule() {
  if (manual || !jobs.size) return;
  const wait = rest();
  if (wait <= 0) {
    if (!frame) frame = requestAnimationFrame(onFrame);
    return;
  }
  // A frame asked for before is no longer needed: what needed it now only
  // waits (it went where nobody sees it, unseen.js).
  if (frame) cancelAnimationFrame(frame);
  if (timeout) clearTimeout(timeout);
  frame = timeout = 0;
  // Waiting for ever is waiting for a job to be added, or woken.
  if (wait === Infinity) return;
  timeout = setTimeout(onTimeout, Math.min(LONGEST, Math.max(0, wait - (performance.now() - last))));
}

function cancel() {
  if (frame) cancelAnimationFrame(frame);
  if (timeout) clearTimeout(timeout);
  frame = timeout = 0;
}

export const clock = {
  add(job) {
    if (jobs.has(job)) return;
    if (!jobs.size && !manual) last = performance.now();
    // A job starts now, not when the others were last advanced.
    job.skew = stepping >= 0 ? stepping : manual ? 0 : Math.max(0, performance.now() - last);
    job.owed = 0;
    jobs.add(job);
    counted.jobs++;
    schedule();
  },

  remove(job) {
    if (!jobs.delete(job)) return;
    counted.jobs--;
    if (!jobs.size) cancel();
  },

  // What a job that was only waiting does when it has something to do.
  wake() {
    schedule();
  },

  // How long it has been since the clock last stepped a silent job it
  // sleeps on: time that job has had, though nobody handed it over. None
  // while time is being handed out, or where a test moves it.
  unstepped(job) {
    if (manual || stepping >= 0 || !jobs.has(job) || !job.silent?.()) return 0;
    return Math.max(0, performance.now() - last - job.skew);
  },

  get running() {
    return jobs.size > 0;
  },

  // What every clock on the page has run and has: `{ frames, time, jobs }`,
  // the time in ms.
  get counted() {
    return { frames: counted.frames, time: counted.time, jobs: counted.jobs };
  },

  // For tests: time passes only when `advance` says so.
  stop() {
    manual = true;
    cancel();
  },

  resume() {
    manual = false;
    last = performance.now();
    schedule();
  },

  // Lets `ms` pass, a frame at a time, stopping at each deadline on the way
  // so that a timer fires when it is due and not at the frame after.
  advance(ms) {
    drain();
    let left = ms;
    while (left > 0) {
      if (!jobs.size) return;
      const wait = rest();
      const delta = Math.min(left, wait > 0 ? wait : FRAME);
      step(delta);
      left -= delta;
    }
  },
};
