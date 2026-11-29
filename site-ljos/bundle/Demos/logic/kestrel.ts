// What the Kestrel demo (WatchDemo.qml) reads of the watch it frames
// (Demos/Watch/Watch.qml, the state its Pages hold), what its 3D screen's
// canvas draws with, and where its row of keys stands.

// The watch's state and the hardware it answers to, as far as the frame
// reads and drives it.
export interface Watch {
    readonly ambient: boolean
    alwaysOn: boolean
    readonly bloom: boolean
    readonly hours: number
    readonly minutes: number
    readonly seconds: number
    pressSide(): void
    touch(): void
    nextFace(): void
    sleep(): void
    turnCrown(steps: number): void
}
// No watch until the app has loaded.
export type MaybeWatch = Watch | undefined

function isWatch(value: unknown): value is Watch {
    return typeof value === "object" && value !== null && "ambient" in value && "alwaysOn" in value && "turnCrown" in value
}

// The watch the app's Pages hold, or nothing.
export function watchOf(pages: unknown): MaybeWatch {
    if (typeof pages !== "object" || pages === null || !("watch" in pages)) return undefined
    const watch = pages.watch
    return isWatch(watch) ? watch : undefined
}

// Tells the app (the watch's Main) whether anyone sees it. An app made
// from an edit that has no `shown` is left as it is.
export function show(display: unknown, shown: boolean): void {
    if (typeof display === "object" && display !== null && "shown" in display) display.shown = shown
}

// The canvas's 2D context, as far as the 3D screen's picture draws with it.
export interface Pen {
    fillStyle: string
    strokeStyle: string
    lineWidth: number
    lineCap: string
    fillRect(x: number, y: number, w: number, h: number): void
    beginPath(): void
    moveTo(x: number, y: number): void
    lineTo(x: number, y: number): void
    arc(x: number, y: number, r: number, from: number, to: number): void
    stroke(): void
    fill(): void
}

export function isPen(value: unknown): value is Pen {
    return typeof value === "object" && value !== null && "beginPath" in value && "stroke" in value
}

// Where a key stands, from the left and top of the row of keys.
export interface Spot {
    readonly x: number
    readonly y: number
}
export const origin: Spot = { x: 0, y: 0 }

// Where each key stands, by its place, and how tall the lines are.
export interface Spots {
    readonly at: readonly Spot[]
    readonly height: number
}
export const noSpots: Spots = { at: [], height: 0 }

// The keys of these widths in lines as wide as `room` allows, `gap` apart,
// each line centred; a line is 36 tall.
export function spots(sizes: readonly number[], gap: number, room: number): Spots {
    const none: readonly number[] = []
    const lines: number[][] = [[]]
    let used = -gap
    for (let i = 0; i < sizes.length; i++) {
        const size = sizes[i] ?? 0
        const last = lines[lines.length - 1] ?? none
        if (last.length > 0 && used + gap + size > room) {
            lines.push([])
            used = -gap
        }
        lines[lines.length - 1]?.push(i)
        used += gap + size
    }
    const at: Spot[] = []
    for (let row = 0; row < lines.length; row++) {
        const line = lines[row] ?? none
        let x = (room - line.reduce((sum: number, i: number) => sum + (sizes[i] ?? 0) + gap, -gap)) / 2
        for (const i of line) {
            at[i] = { x: Math.round(x), y: row * (36 + gap) }
            x += (sizes[i] ?? 0) + gap
        }
    }
    return { at: at, height: lines.length * (36 + gap) - gap }
}

// Whether a value is had: an object property of a QML file that was given
// nothing reads as null at run time, though its type says undefined, so
// both are missing here.
export function given<T extends object>(value: T | undefined): value is T {
    return typeof value === "object" && value !== null
}

// The turntable: where it has turned to, how fast it turns now (degrees a
// second), and the way it is settling to a stop, if it is.
export interface Turntable {
    readonly spin: number
    readonly rate: number
    readonly settle: Settle | null
}
// A stop at `to`, from `from` at `v0` degrees a second, `T` seconds long,
// `t` of them gone.
export interface Settle {
    readonly from: number
    readonly to: number
    readonly v0: number
    readonly t: number
    readonly T: number
}
export const still: Turntable = { spin: 0, rate: 0, settle: null }

// Turns (`spin`) at which the watch shows its face at its best: three
// quarters on, from the left and from the right (the scene's yaw is
// -24 + spin).
const pleasing: readonly number[] = [0, 48]

// The stop from `spin`, going at `rate`: to the pleasing angle nearest
// where it would coast to, so it settles there with no jump in speed,
// turning back if that is the shorter way; slower for a reader who asks
// for less motion.
export function settleFrom(spin: number, rate: number, calm: boolean): Settle {
    const coast = spin + rate * 0.5
    const turns = Math.floor(coast / 360)
    let to = spin
    let best = Infinity
    for (let k = turns - 1; k <= turns + 1; k++)
        for (const angle of pleasing) {
            const at = k * 360 + angle
            if (Math.abs(at - coast) < best) {
                best = Math.abs(at - coast)
                to = at
            }
        }
    const d = Math.abs(to - spin)
    const T = Math.min(6, Math.max(1.5, 1.5 + d / 40)) * (calm ? 1.5 : 1)
    return { from: spin, to: to, v0: rate, t: 0, T: T }
}

// Where a stop is, and how fast it goes, `t` seconds in: a cubic that
// starts at the speed it was going and ends still.
export function settled(s: Settle, t: number): { readonly spin: number, readonly rate: number } {
    const u = Math.min(1, Math.max(0, t / s.T))
    const m0 = s.v0 * s.T
    const spin = (2 * u * u * u - 3 * u * u + 1) * s.from + (u * u * u - 2 * u * u + u) * m0 + (-2 * u * u * u + 3 * u * u) * s.to
    const rate = ((6 * u * u - 6 * u) * s.from + (3 * u * u - 4 * u + 1) * m0 + (-6 * u * u + 6 * u) * s.to) / s.T
    return { spin: spin, rate: rate }
}

// The turntable `dt` seconds on: turning, it eases up to (or down to)
// `cruise` degrees a second; held, it settles to a pleasing angle and
// stays. Either way its speed never jumps.
export function turned(table: Turntable, dt: number, turning: boolean, cruise: number, calm: boolean): Turntable {
    if (turning) {
        const from = table.settle === null ? table.rate : settled(table.settle, table.settle.t).rate
        const rate = from + (cruise - from) * (1 - Math.exp(-dt / 0.7))
        return { spin: table.spin + rate * dt, rate: rate, settle: null }
    }
    if (table.settle === null && table.rate === 0)
        return table
    const settle = table.settle ?? settleFrom(table.spin, table.rate, calm)
    const t = settle.t + dt
    if (t >= settle.T)
        return { spin: settle.to, rate: 0, settle: null }
    const at = settled(settle, t)
    return { spin: at.spin, rate: at.rate, settle: { from: settle.from, to: settle.to, v0: settle.v0, t: t, T: settle.T } }
}

// Whether the turntable still moves: turning, or settling.
export function moving(table: Turntable, turning: boolean): boolean {
    return turning || table.settle !== null || table.rate !== 0
}

// The reader's choice for the turntable this visit: "turn", "hold", or
// "" for none yet (which turns, unless they ask for less motion). Kept in
// the page's session storage where there is one, so a reload keeps it; a
// page that may not store, or no page, keeps nothing.
interface Store {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
}
function isStore(value: unknown): value is Store {
    return typeof value === "object" && value !== null && "getItem" in value && "setItem" in value
}
const turnKey = "ljos.kestrel.turn"
function session(): Store | undefined {
    try {
        const store: unknown = Reflect.get(globalThis, "sessionStorage")
        return isStore(store) ? store : undefined
    } catch {
        return undefined
    }
}
export function keptTurn(): string {
    try {
        const kept = session()?.getItem(turnKey) ?? ""
        return kept === "turn" || kept === "hold" ? kept : ""
    } catch {
        return ""
    }
}
export function keepTurn(choice: string): void {
    try {
        session()?.setItem(turnKey, choice)
    } catch {
        // Storage a page may not use keeps nothing; the choice holds until
        // the page goes.
    }
}

// Whether this browser lets a page read back a picture of its own
// elements, which is what the 3D screen's texture is: a page here draws
// one to a canvas and reads a pixel; a native run has no page and always
// can. Safari, for one, will not.
export function picturable(): Promise<boolean> {
    const page: unknown = Reflect.get(globalThis, "document")
    if (typeof page !== "object" || page === null)
        return Promise.resolve(true)
    return new Promise((done: (can: boolean) => void) => {
        try {
            const make: unknown = Reflect.get(globalThis, "Image")
            if (typeof make !== "function") {
                done(false)
                return
            }
            const image = Reflect.construct(make, [])
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><foreignObject width="2" height="2"><div xmlns="http://www.w3.org/1999/xhtml" style="width:2px;height:2px;background:#fff"></div></foreignObject></svg>'
            Reflect.set(image, "onload", () => {
                try {
                    const canvas = Reflect.apply(Reflect.get(page, "createElement"), page, ["canvas"])
                    Reflect.set(canvas, "width", 2)
                    Reflect.set(canvas, "height", 2)
                    const pen = Reflect.apply(Reflect.get(canvas, "getContext"), canvas, ["2d"])
                    Reflect.apply(Reflect.get(pen, "drawImage"), pen, [image, 0, 0])
                    Reflect.apply(Reflect.get(pen, "getImageData"), pen, [0, 0, 1, 1])
                    done(true)
                } catch {
                    done(false)
                }
            })
            Reflect.set(image, "onerror", () => done(false))
            Reflect.set(image, "src", "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg))
        } catch {
            done(false)
        }
    })
}
