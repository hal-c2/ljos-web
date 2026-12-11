// `Application.arguments` as a page has them: brought by a program that
// reads them and by no other (ljos-web#406). The Vite plugin imports this
// for a compiled document or script that reads `.arguments`, the compiler
// in the page for what it compiles; a program of the runtime's JavaScript
// imports `ljos-web/started` itself. Kept apart so that a page whose
// program never reads its arguments, as most do not, loads none of it.
import { startedAt } from "../object.ts";
import { Application } from "./application.ts";

// A part of a query as it was meant; one that is no proper escape, as written.
function word(text: string): string {
  const spaced = text.replaceAll("+", " ");
  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced;
  }
}

// What a page is started with: its address first, as a program is named
// first, then each parameter of its query as an option, `?doc=a&draft` as
// `--doc=a` and `--draft`. A program reads `--doc=a` the same from the page
// as from `ljos run app.ljos -- --doc=a`, and the page's host from the
// address. A page prerendered on a server has the prerender's address
// (server/dom.js) and no query; only where there is no location at all
// are there no arguments. The address is the one the page started at
// (`startedAt`), not where it has moved since; where the object model
// loaded before the page had a location, it is the one it has now.
function started(): string[] {
  const address = startedAt ?? (globalThis as { location?: { href?: string } }).location?.href;
  if (!address) return [];
  const query = new URL(address).search.slice(1);
  const options = query
    .split("&")
    .filter(Boolean)
    .map((part) => {
      const at = part.indexOf("=");
      return at < 0 ? `--${word(part)}` : `--${word(part.slice(0, at))}=${word(part.slice(at + 1))}`;
    });
  return [address, ...options];
}

// Given as the page starts, as a program is given its own: the runtime's
// Application knows nothing of a page's address, so that a page that never
// reads it carries no line of this (a binding to `[]` there until now).
Application.arguments = started();
