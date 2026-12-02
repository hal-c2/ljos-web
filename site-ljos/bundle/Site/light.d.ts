// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
// Puts the guest's page at `address` into the stage named `name`; false
// where it is not shown in the page.
export declare function boot(name: string, address: string, title: string): boolean;
// Whether the reader had the guest fill the page, as kept.
export declare function filled(): boolean;
export declare function keepFilled(on: boolean): void;
