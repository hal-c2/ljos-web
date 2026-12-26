// The held clock a demo's picture is drawn on (capture-fallbacks.mjs), and
// what it waits for that runs on the machine's own time: a slow machine
// must not find the demo at another moment than a fast one.
//
// The GPU. A 3D view on WebGL 2 asks for no picture while the GPU has its
// last one, which it reads from a fence every few milliseconds of the page's
// clock (packages/runtime/QtQuick3D/wgpu.js). Drawn in software, a picture
// takes longer than the machine takes to run a 16 ms step of a held clock:
// the view sees it done a step late and draws the next between two frames,
// so a scene that turns owes a picture at every step's end though it draws
// one in each, and which step a picture shows depends on the machine (#527).
// So a view that asks whether its picture is done waits until it is
// (waitForTheGpu).
//
// The demo being made. Its modules are compiled and run after they have been
// fetched, and a step taken meanwhile is one the demo has more or fewer of
// behind it. So the clock stands until the demo is drawn; one that counts as
// drawn only by frames of its own (a recipe's `framed`, made-pictures.mjs)
// is given them from when its 3D view is there (stepsUntilShown).

// In the page, before its own scripts (addInitScript).
export function waitForTheGpu() {
  const gl = WebGL2RenderingContext.prototype;
  const { getSyncParameter } = gl;
  const done = new WeakSet();
  gl.getSyncParameter = function (sync, name) {
    if (name !== gl.SYNC_STATUS || this.isContextLost()) return getSyncParameter.call(this, sync, name);
    if (!done.has(sync)) {
      this.finish();
      done.add(sync);
    }
    // Said here: a browser tells a page of a fence only in a later task.
    return gl.SIGNALED;
  };
}

// What to say of a view that still owes a picture `more` steps on, when it
// had drawn `before` of them and now `drawn`.
export function stillDue(what, more, before, drawn) {
  const meanwhile = drawn - before;
  return (
    `${what}'s 3D view is still due a frame after ${more} more: ` +
    (meanwhile > 0
      ? `it drew ${meanwhile} picture${meanwhile === 1 ? "" : "s"} meanwhile, so something asks for the next as each is drawn`
      : "it drew none meanwhile, so what it owes is never drawn")
  );
}

// Holds the clock until the demo is `shown`, and says how many steps it took.
// A `step` is taken only once what is left to wait for is the demo's own
// frames (`framed`); anything else comes on the machine's time. `looks` is how
// often, with a `rest` between, it is looked for before it is given up.
export async function stepsUntilShown({ what, shown, framed, quiet, step, rest, looks = 1200 }) {
  let steps = 0;
  for (let look = 0; look < looks; look++) {
    await quiet();
    if (await shown()) return steps;
    if (await framed()) {
      if (++steps > 3000) throw new Error(`${what} was not drawn in ${steps} frames`);
      await step();
      look = 0;
    } else await rest();
  }
  throw new Error(`${what} was not drawn on a clock that stands: it failed to load, or it waits for time or frames of its own (then its recipe says "framed")`);
}
