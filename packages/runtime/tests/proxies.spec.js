import { expect, open, test } from "./open.js";

// Every line a test expects is what Qt 6.11.2 says for the same scene, its
// steps taken one after another by a Timer.
const said = async (page, scene) => {
  await open(page, scene);
  while (await page.evaluate(() => window.scene.next()));
  return page.evaluate(() => [...window.scene.said]);
};

test("the proxy declared last has the item, and the one that has it keeps it until it lets go", async ({ page }) => {
  expect(await said(page, "proxyholds")).toEqual([
    "1 made: p1 b1, q1 null; in p1, 0,0 40x40",
    "1 moved: p1 b1, q1 null; in root, 7,0 5x40",
    "1 q shown: p1 b1, q1 null; in root, 7,0 5x40",
    "1 p hidden: p1 null, q1 b1; in q1, 0,0 50x40",
    "1 moved, p shown: p1 null, q1 b1; in root, 0,0 50x40",
    "1 both hidden: p1 null, q1 null; in root, hidden, 0,0 50x40",
    "2 made: p2 null, q2 b2; in q2, 0,0 50x40",
    "2 q cleared: p2 b2, q2 null; in p2, 0,0 40x40",
    "2 p hidden: p2 null, q2 null; in null, hidden, 0,0 40x40",
    "2 p shown, q back: p2 b2, q2 null; in p2, 0,0 40x40",
    "2 p cleared: p2 null, q2 b2; in q2, 0,0 50x40",
    "2 both cleared: p2 null, q2 null; in q2, 0,0 50x40",
    "2 q hidden: p2 null, q2 null; in q2, hidden, 0,0 50x40",
    "2 p back: p2 b2, q2 null; in p2, 0,0 40x40",
    "3 p given another: p3 o3, q3 null; in p3, 0,0 40x40",
    "3 q given the first: p3 o3, q3 b3; in q3, 0,0 50x40",
    "3 p given it again: p3 null, q3 b3; in q3, 0,0 50x40",
    "3 q hidden: p3 b3, q3 null; in p3, 0,0 40x40",
    "3 p given another, hidden: p3 null, q3 null; in p3, hidden, 0,0 40x40",
    "3 the other: p3 null, q3 null; in null, hidden, 0,0 40x40",
    "3 p shown: p3 o3, q3 null; in p3, 0,0 40x40",
    "3 the other: p3 o3, q3 null; in p3, 0,0 40x40",
    "n made: n1 null, n2 nested, n3 null; in n2, 0,0 50x40",
    "n2 hidden: n1 nested, n2 null, n3 null; in n1, 0,0 40x40",
    "n1 hidden, the others shown: n1 null, n2 null, n3 nested; in n3, 0,0 60x40",
    "4 made: q4 null, made b4; in made, 0,0 40x40",
    "4 destroyed: q4 null; in null, hidden, 0,0 40x40",
    "4 q shown: q4 b4; in q4, 0,0 50x40",
    "4 made, q shown: q4 b4, made null; in q4, 0,0 50x40",
    "4 q cleared: q4 null, made b4; in made, 0,0 40x40",
    "5 moved: made b5; in root, 9,0 40x40",
    "5 destroyed: ; in null, hidden, 9,0 40x40",
    "6 made: q6 b6; in q6, 0,0 50x40",
    "7 made: q7 b7; in q7, 0,0 50x40",
    "6 q hidden: q6 null, p6 b6; in p6, 0,0 40x40",
    "7 q hidden: q7 null, p7 b7; in p7, 0,0 40x40",
    "6 unloaded: q6 b6; in q6, 0,0 50x40",
    "7 unloaded: q7 b7; in q7, 0,0 50x40",
  ]);
});

test("an item with a proxy is where whoever spoke last says: a program, a binding of its own or the proxy", async ({ page }) => {
  expect(await said(page, "proxyplaces")).toEqual([
    "made: in p, 0,0 40x40",
    "written: in p, 3,0 5x40",
    "p moved: in p, 0,0 40x40",
    "p 41 wide: in p, 0,0 41x40",
    "written again: in p, 3,0 41x40",
    "p implicitly 77: in p, 3,0 41x40",
    "p back: in p, 0,0 41x40",
    "hidden: in p, hidden, 0,0 41x40",
    "hidden, p 42 wide: in p, hidden, 0,0 42x40",
    "shown: in p, 0,0 42x40",
    "p given another: in p, 0,0 42x40",
    "the other: in p, 0,0 42x40",
    "p cleared: in p, 0,0 42x40",
    "far made: in g, 0,0 40x40",
    "far at root: in root, 1,2 40x40",
    "g 41 wide: in root, 110,54 41x40",
    "group moved: in root, 110,54 41x40",
    "g moved: in root, 121,54 41x40",
    "far in group, g 42 wide: in group, 11,4 42x40",
    "far in scaled, g 44 wide: in scaled, 50.5,22 44x40",
    "far in g, g 45 wide: in g, 0,0 45x40",
    "bound made: in root, hidden, 5,0 5x20",
    "b shown: in b, 0,0 40x40",
    "bound to 6: in b, 6,0 6x40",
    "b 41 wide: in b, 0,0 41x40",
    "bound to 7, and on: in b, 7,0 7x40",
    "bound off: in b, hidden, 7,0 7x40",
    "b hidden and shown: in b, 0,0 41x40",
    "bound on and off: in b, hidden, 0,0 41x40",
    "row made: in r, 0,0 30x20",
    "written in the row: in r, 3,0 5x20",
    "row wider: in r, 3,0 5x20",
    "row margin: in r, 0,0 30x20",
    "implicitly 33: in r, 0,0 33x20",
  ]);
});

test("a binding of an item's own that only follows its proxy's size says nothing over it, but whether it is shown", async ({ page }) => {
  expect(await said(page, "proxyfollows")).toEqual([
    "60 wide: 0,0 60x40 | 0,0 60x40 | 0,0 60x40 | 0,0 50x40 | 0,0 50x40",
    "later: 0,0 60x40 | 0,0 60x40 | 0,0 60x40 | 0,0 50x40 | 0,0 50x40",
    "30 high: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | 0,0 50x40 | 0,0 50x40",
    "moved: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | 0,0 50x40 | 0,0 50x40",
    "40 wide: 0,0 60x30 | 0,0 60x30 | hidden 0,0 40x30 | 0,0 50x40 | 0,0 50x40",
    "60 wide again: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | 0,0 50x40 | 0,0 50x40",
    "off: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | hidden 0,0 45x40 | hidden 0,0 45x40",
    "later: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | hidden 0,0 45x40 | hidden 0,0 45x40",
    "on: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | 0,0 50x40 | 0,0 50x40",
    "off, the proxies hidden: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | hidden 0,0 50x40 | hidden 0,0 50x40",
    "on, the proxies hidden: 0,0 60x30 | 0,0 60x30 | 0,0 60x30 | hidden 0,0 50x40 | hidden 0,0 50x40",
  ]);
});

test("a binding of an item's own `visible` that follows its size has the last word when another proxy has it", async ({ page }) => {
  expect(await said(page, "proxyhanded")).toEqual([
    "made: 60 wide in p",
    "p hidden: hidden 40 wide in q",
    "later: hidden 40 wide in q",
    "p shown, q hidden: 60 wide in p",
    "q shown, 70 wide: 60 wide in p",
    "p hidden: 70 wide in q",
    "q 41 wide: hidden 41 wide in q",
    "p shown: hidden 41 wide in q",
    "q hidden: 60 wide in p",
  ]);
});

// The two that are bound, one of them given the item later; one with a
// number; and one that says nothing until a script does.
test("a proxy is implicitly as big as it or its target said last, given the target late or early", async ({ page }) => {
  expect(await said(page, "proxyimplicit")).toEqual([
    "made: 30x20 7x0 7x0 30x20",
    "given it later: 30x20 30x20 30x20 30x20",
    "given 9: 9x20 30x20 9x20 30x20",
    "box 31 wide: 31x20 31x20 31x20 31x20",
    "given 11: 11x20 31x20 11x20 31x20",
    "box 21 high: 11x21 31x21 11x21 31x21",
    "plain 99x98: 11x21 31x21 11x21 99x98",
    "box 22 high: 11x22 31x22 11x22 99x22",
    "box 32 wide: 32x22 32x22 32x22 32x22",
    "plain 97 wide, given another: 32x22 32x22 32x22 60x50",
    "plain given nothing: 32x22 32x22 32x22 60x50",
    "plain 95 wide: 32x22 32x22 32x22 95x50",
  ]);
});

test("an item taken out of the tree is not visible, nor what is in it, and a proxy there lets go", async ({ page }) => {
  expect(await said(page, "itemout")).toEqual([
    "made: box true, inner true, hidden false, bound true; told ",
    "box out: box false, inner false, hidden false, bound true; told inner false, box false",
    "box out, not visible: box false, inner false, hidden false, bound true; told ",
    "box out, visible: box false, inner false, hidden false, bound true; told ",
    "box back: box true, inner true, hidden false, bound true; told inner true, box true",
    "hidden out: box true, inner true, hidden false, bound true; told ",
    "hidden out, visible: box true, inner true, hidden false, bound true; told ",
    "hidden back: box true, inner true, hidden true, bound true; told hidden true",
    "bound out: box true, inner true, hidden true, bound false; told bound false",
    "bound back: box true, inner true, hidden true, bound true; told bound true",
    "made in nothing: true",
    "put in the root: true",
    "taken out: false",
    "proxy: proxy true, has it; item true in proxy",
    "proxy out: proxy false, has nothing; item false in null",
    "proxy back: proxy true, has it; item true in proxy",
    "around out: proxy false, has nothing; item false in null",
    "around back: proxy true, has it; item true in within",
  ]);
});
