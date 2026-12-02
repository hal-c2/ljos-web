// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
// Reloads the page when it is behind the server, of itself once for each
// build, or whenever `asked` (a press of Try again); true when it does.
export declare function reloadIfStale(asked?: boolean): Promise<boolean>;
