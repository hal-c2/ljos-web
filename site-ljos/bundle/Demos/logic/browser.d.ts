// What browser.js offers the Kestrel demo.

// The reader's turntable choice kept for this visit: "turn", "hold", or "".
export declare function keptTurn(): string
// Keeps the reader's turntable choice for this visit.
export declare function keepTurn(choice: string): void
// Calls `done` with whether this browser lets a page read back a picture
// of its own elements.
export declare function picturable(done: (can: boolean) => void): void
