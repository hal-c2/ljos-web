// `Ljos/route.js` on its own, as ljos-ui's `ljos_route` tests its patterns
// and `ljos_quick`'s router its `resolve`: no page, only what they return.
import { expect, test } from "@playwright/test";
import { Pattern, resolve } from "../Ljos/route.js";

test("a star is refused where splat is already a parameter", () => {
  expect(() => Pattern.parse("/groups/:splat/*")).toThrow('"/groups/:splat/*": the parameter splat is named twice');
  const team = Pattern.parse("/teams/:splat");
  expect(() => team.join("*")).toThrow('"*": the parameter splat is named twice');
  // Another name, or a `:splat` with no `*`, names it once.
  expect(Pattern.parse("/teams/:team/*").params()).toEqual(["team", "splat"]);
  expect(team.join(":id").params()).toEqual(["splat", "id"]);
});

test("a literal colon or star reads back as a literal", () => {
  const colon = Pattern.parse("/docs/%3Aid");
  expect(colon.segments[1]).toEqual({ kind: "literal", text: ":id" });
  expect(String(colon)).toBe("/docs/%3Aid");
  expect(String(Pattern.parse("/docs/%2A"))).toBe("/docs/%2A");
  // What reads as a literal already is told as it is.
  for (const path of ["/docs/%3Aid", "/docs/%2A", "/a/b:c", "/x/*y", "/users/:id/*"]) {
    const pattern = Pattern.parse(path);
    expect(Pattern.parse(String(pattern)).segments, path).toEqual(pattern.segments);
  }
  expect(String(Pattern.parse("/a/b:c"))).toBe("/a/b:c");
});

test("a search given as an object takes the place of every pair of a name it gives", () => {
  expect(resolve("/list?page=1&tag=a&page=3&tag=b", { search: { page: 2 } })).toBe("/list?page=2&tag=a&tag=b");
  // A name given null takes every pair of it away; one not there is added.
  expect(resolve("/list?page=1&tag=a&page=3", { search: { page: null, sort: "date" } })).toBe("/list?tag=a&sort=date");
});
