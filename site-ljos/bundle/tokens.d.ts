// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
import type { Look } from "./looks.ts";

// By shell: elegant, cyberpunk, workbench, desktop.
export declare const looks: { readonly elegant: Look; readonly [shell: string]: Look | undefined };
