// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
// The shell kept: "elegant", "cyberpunk", "workbench", "desktop", or "".
export declare function picked(): string;
export declare function keep(name: string): void;
// The shell the page is made in: the kept one on a page made afresh, else "elegant".
export declare function startsIn(): string;
export declare function madeFresh(): void;
// `then(ms)`: the time since the page was asked for.
export declare function whenHydrated(then: (ms: number) => void): void;
export declare function alive(root: unknown): number;
// `change()` answers false when it changed nothing; `arrived(go)` calls `go` once the new shell is in.
export declare function swap(change: () => unknown, kind: string, arrived: (go: () => void) => void): boolean;
export declare function shown(): void;
export declare function whenDrawn(then: () => void): void;
export declare function late(): boolean;
export declare function whenLate(then: () => void): void;
export declare function back(): void;
export declare function forward(): void;
export declare function showing(name: string): void;
export declare function whenDressed(then: () => void): void;
export declare function reload(): void;
