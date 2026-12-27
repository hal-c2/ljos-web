// The style rules a prerendered page is written with: those that may be for
// something on it, by the classes its elements have.
import { needed } from "../server/rules.js";
import { expect, test } from "./served.js";

const html = '<div class="qq qq-text"><p>The class is called qq-markup.</p></div>';
const kept = (selector) => needed(`${selector} { color: red; }`, html) !== "";

test("a rule for what is on the page is written, and one for what is not is left out", () => {
  expect([".qq", "p", ".qq-text", ".qq-text p", ".qq-texts", ".qq-markup", ".qq-text .qq-gone", ".qq-gone p"].filter(kept)).toEqual([".qq", "p", ".qq-text", ".qq-text p"]);
});

test("a rule is written where any one of its selectors may be for something on the page", () => {
  expect([".qq-gone, p", ".qq-gone, .qq-text", ".qq-gone, .qq-markup"].filter(kept)).toEqual([".qq-gone, p", ".qq-gone, .qq-text"]);
});

test("a rule is written where a class that is not on the page is one it does not ask for", () => {
  const selectors = [".qq-text:not(.qq-gone)", ".qq-text :not(:is(.qq-gone, b), .qq-gone)", ":is(.qq-gone, .qq-text) p", 'p:not([title=".qq-gone"])', 'p[title=".qq-gone"]'];
  expect(selectors.filter(kept)).toEqual(selectors);
});

test("the rules in a block are chosen as any other, and what is written about them is not", () => {
  const css = "/* A field, or what is in it. */\n.qq-gone { color: red; }\n@media print { .qq-text { color: black; } .qq-gone { color: red; } }";
  expect(needed(css, html).replace(/\s+/g, " ").trim()).toBe("@media print { .qq-text { color: black; } }");
});
