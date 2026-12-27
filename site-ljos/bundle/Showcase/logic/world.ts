// What the showcase drives of a ljos-play world it runs (SnailPostDemo.ljos)
// from outside: the world is the app's root, known to the file that loads
// it only as an unknown value, and its clock is ljos-play's own.

interface Clock {
  readonly walking: boolean
  checkClock(): void
  tick(dt: number): void
}

function isClock(value: unknown): value is Clock {
  return (
    typeof value === "object" &&
    value !== null &&
    "tick" in value &&
    typeof value.tick === "function" &&
    "checkClock" in value &&
    typeof value.checkClock === "function"
  )
}

// The world's own beat: a step every 40 ms while something walks, every
// 200 ms while all stand (ljos-play's World).
export function beat(world: unknown): number {
  return isClock(world) && world.walking ? 40 : 200
}

// How often a world slowed to `pace` of its time steps: less often than
// its own beat. Each step is still one of its own (`step`), because a
// walker moves at least a pixel a step however short the step: a slow
// snail goes no slower for shorter steps, only for fewer.
export function slowBeat(world: unknown, pace: number): number {
  return beat(world) / pace
}

// One step of the world's clock, as its own timer takes it.
export function step(world: unknown): void {
  if (!isClock(world)) return
  world.checkClock()
  world.tick(beat(world))
}

// Whether the frame's example is up: made, and, where it says so, done
// with what it imports after it is made (SnailPostDemo's `ready`).
export function readyOf(item: unknown): boolean {
  return typeof item === "object" && item !== null && (!("ready" in item) || item.ready !== false)
}

// The world as what its frame binds on it, by name.
export function isBindable(item: unknown): item is Record<string, unknown> {
  return typeof item === "object" && item !== null
}

// What the Observer is on for a frame that holds the example: the world
// it names as its own (`observed`), else the frame.
export function observedOf(item: unknown): unknown {
  return typeof item === "object" && item !== null && "observed" in item ? item.observed : item
}

// The world as an edit compiled it (example-live.js), until it is said
// whether it runs.
interface Trial {
  module: unknown
  settle(taken: boolean): void
}

function isTrial(value: unknown): value is Trial {
  return typeof value === "object" && value !== null && "settle" in value && typeof value.settle === "function"
}

// What a ModuleLoader makes the world of: the edit's, else `built`, the
// one the page was built with.
export function moduleOf(live: unknown, built: unknown): unknown {
  return isTrial(live) ? live.module : built
}

// Says whether what an edit made runs, so that its files are the example's
// or those of the one before are again. The first word stands. The world
// the page was built with is no edit's: nothing is said of it.
export function settle(live: unknown, taken: boolean): void {
  if (isTrial(live)) live.settle(taken)
}

// The same world, with `told` given the first word on whether it runs, before
// the example's files go by it. Any other value is as it was.
export function hearing(live: unknown, told: (taken: boolean) => void): unknown {
  if (!isTrial(live)) return live
  const trial: Trial = live
  let open = true
  return {
    module: trial.module,
    settle(taken: boolean): void {
      if (open) told(taken)
      open = false
      trial.settle(taken)
    },
  }
}

// A file of the example's project (<name>-project.json, written by the
// build): its path, its text and its text as coloured code.
interface File {
  readonly path: string
  readonly code: string
  readonly rich: string
}

function isFile(value: unknown): value is File {
  return typeof value === "object" && value !== null && "path" in value && "code" in value && typeof value.code === "string"
}

export function fileIn(project: unknown, path: string): unknown {
  const none: unknown[] = []
  const files = typeof project === "object" && project !== null && "files" in project && Array.isArray(project.files) ? project.files : none
  return files.find((file: unknown) => isFile(file) && file.path === path)
}

export function codeOf(file: unknown): string {
  return isFile(file) ? file.code : ""
}

export function richOf(file: unknown): string {
  return isFile(file) && typeof file.rich === "string" ? file.rich : ""
}

// The reader's edit, as example-live.js takes edits: by the file's path.
export function edits(path: string, text: string): Record<string, string> {
  const made: Record<string, string> = {}
  made[path] = text
  return made
}

export function messageOf(error: unknown): string {
  if (typeof error === "string") return error
  return typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : ""
}
