// What the files in Ljós's API read of the script beside it (docs/DIALECT.md §5.1, ts-boundary).
export declare function at(base: string, href: string): string;
export declare function linked(base: string, html: string): string;
export declare function go(address: string): void;
// `colour`, when given, is the link's colour in its style (nav.js says why).
export declare function anchor(address: string, label: string, underline: boolean, colour?: unknown): string;
export declare function escape(text: string): string;
export declare function fromPage(route: string, href: string): string;
// Whether the site runs on the desktop (`mise run site:native`).
export declare function onDesktop(): boolean;
export declare function inBrowser(): boolean;
export declare function pickIn(): string;
export declare function pickTo(search: string): void;
// The page on `route` that keeps its state in the query, told the query
// when its route is gone to with another; `pickDone` with the token
// returned when the page goes.
export declare function pickWith(route: string, read: (search: string) => void): number;
export declare function pickDone(token: number): void;
// A capture as rich text: `href` from the site's root, without its extension.
export declare function capture(route: string, href: string, width: number, height: number, alt: string): string;
