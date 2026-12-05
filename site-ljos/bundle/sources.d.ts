// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
// The shells' sources as shell-sources.json holds them, for a decoder to narrow.
export declare function sources(base: string): Promise<unknown>;
// The files the page at a route is made of, as sources/<route>index.json holds them.
export declare function pageSources(base: string, route: string): Promise<unknown>;
export declare function editorHeld(name: string): void;
// What a compile of the reader's edit answers, for a decoder to narrow.
export declare function checked(file: string, text: string): Promise<unknown>;
// A shell the reader wrote, as a loader's module, compiled when it loads.
export declare function compiled(file: string, text: string): unknown;
