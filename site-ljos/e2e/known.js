// What the SITE-4 audit found broken, with why, for `test.fail`: the
// test runs and must fail. A fixed example makes its test red, so it
// comes out of here in the change that fixes it, and the suite then
// holds it working.

// An example the audit found broken, by page and its place on it (the
// docs are pinned, site/ljos-ui.sha): the reason, as the audit says it.
// None now: the two Controls fields /quality/accessibility/ shows
// take a press since Ljos.Controls reached the web.
const BROKEN = {};

export function brokenExample(route, index) {
  return BROKEN[`${route}#${index}`] ?? null;
}

// A demo that goes on running scrolled out of view, by the control that
// starts it on whichever page shows it, with why: screen.spec.js leaves
// its stopping unchecked and says so in its report. Out of here once it
// stops.
const RUNS_AWAY = {
  // The watch's own software (Demos/Watch/, pinned from ljos-ui's
  // examples/smartwatch) ticks its second hand each second whatever the
  // frame says, until it sleeps untouched after fifteen seconds: its Main
  // takes no word of being shown, and the frame's `active` stops only the
  // turntable (hal-c2/ljos-ui#873).
  "Run the watch": "the smartwatch example's second hand ticks out of view until the watch sleeps: its Main has no input for being shown",
};

export function runsAway(control) {
  return RUNS_AWAY[control] ?? null;
}

export const sourceView = "SOURCE lane: a demo has no 'show source' yet";
