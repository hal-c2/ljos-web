// What the browser skips drawing: a part of the page under
// `content-visibility: auto` while it is off the screen. An animation that
// writes only to items inside such a part changes nothing anyone sees, so
// the clock gives it no frame until it does something that can be told
// apart (it ends, a script in its group is reached: jobs.js, `idle`). Its
// time goes on meanwhile, and once the part is shown the clock is woken and
// steps it to where that time says.
//
// The browser says when a part starts or stops being skipped
// (`contentvisibilityautostatechange`, which does not bubble, so it is
// caught on its way down); nothing is asked of layout to find out.
import { clock } from "./clock.js";

const skipped = new Set();
// Moves on whenever what is skipped changes: a job keeps what it found
// until then.
let generation = 0;

if (typeof document !== "undefined") {
  document.addEventListener(
    "contentvisibilityautostatechange",
    (event) => {
      if (event.skipped) skipped.add(event.target);
      else skipped.delete(event.target);
      // A part taken off the page is not told of again.
      for (const part of skipped) if (!part.isConnected) skipped.delete(part);
      generation++;
      clock.wake();
    },
    { capture: true },
  );
}

// An item given another parent may have left a skipped part, or gone into
// one, which the browser tells nobody: what jobs found is found again, and
// the clock woken to act on it.
export function moved() {
  if (!skipped.size) return;
  generation++;
  clock.wake();
}

// Whether a part the browser skips holds the node: the part's own box is
// drawn, what is inside it is not.
function inside(node) {
  if (!node?.isConnected) return false;
  for (let at = node.parentElement; at; at = at.parentElement) if (skipped.has(at)) return true;
  return false;
}

// Whether every item a job's `actions` write to is where nobody sees it.
export function unseen(job) {
  if (!skipped.size) return false;
  if (job.seenAt !== generation) {
    job.seenAt = generation;
    job.hidden = job.actions.length > 0 && job.actions.every(({ property }) => inside(property.object?.$node));
  }
  return job.hidden;
}
