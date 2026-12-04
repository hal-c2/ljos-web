// TreeView and TreeViewDelegate. What is expected is what Qt answers for the
// same scenes (`qml6`, with a TreeModel of the same rows in place of the
// `Tables.Tree` stand-in) after the same calls, keys and clicks a QtQuick
// `TestCase` makes; where it is ljos-ui's answer instead, the test says so.
import { expect, open, test } from "./open.js";

// Runs `fn` on the page with the scene's root, then lets what it changed
// settle, as the 50 ms a QtTest `wait(50)` gives Qt.
const call = (page, fn, arg) =>
  page.evaluate(
    ([source, arg]) => {
      const answer = new Function("s", "arg", `return (${source})(s, arg)`)(window.scene, arg);
      window.flush();
      return answer;
    },
    [fn.toString(), arg],
  );
const settle = (page) => page.evaluate(() => window.flush());

test.describe("a TreeView of a tree model", () => {
  test("shows the rows at the top, a delegate in every cell", async ({ page }) => {
    await open(page, "treeview");
    expect(await call(page, (s) => [s.tv.cells(), s.tv.rows, s.tv.columns, s.tv.nodes()])).toEqual(["docs0> bin0", 2, 2, "true false 2 2"]);
  });

  test("expanding a row shows the rows under it, once", async ({ page }) => {
    await open(page, "treeview");
    expect(await call(page, (s) => (s.tv.expand(0), s.tv.heard))).toBe("e0:1 ");
    expect(await call(page, (s) => [s.tv.cells(), s.tv.rows])).toEqual(["docs0+> a1 sub1> bin0", 4]);
    // An expanded row expanded again is not heard of again.
    expect(await call(page, (s) => (s.tv.expand(0), s.tv.heard))).toBe("e0:1 ");
  });

  test("collapsing a row hides the rows under it", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expand(0));
    await call(page, (s) => s.tv.collapse(0));
    expect(await call(page, (s) => [s.tv.cells(), s.tv.heard])).toEqual(["docs0> bin0", "e0:1 c0:false "]);
  });

  test("toggleExpanded expands a collapsed row and collapses an expanded one", async ({ page }) => {
    await open(page, "treeview");
    // Qt counts the rows at the next polish, and says 2 until then; the
    // web's TableView counts them as a method returns, for every model.
    await call(page, (s) => s.tv.toggleExpanded(0));
    expect(await call(page, (s) => s.tv.rows)).toBe(4);
    await call(page, (s) => s.tv.toggleExpanded(0));
    expect(await call(page, (s) => s.tv.rows)).toBe(2);
  });

  test("expandRecursively and collapseRecursively reach every row", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expandRecursively());
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> a1 sub1+> deep2 bin0");
    await call(page, (s) => s.tv.collapseRecursively());
    expect(await call(page, (s) => [s.tv.rows, s.tv.heard])).toEqual([2, "e-1:-1 c-1:true "]);
  });

  test("expandRecursively of a row goes as deep as it is told", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expandRecursively(0, 1));
    expect(await call(page, (s) => [s.tv.cells(), s.tv.heard])).toEqual(["docs0+> a1 sub1> bin0", "e0:1 "]);
  });

  test("expandToIndex expands the rows above an index", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.reach());
    expect(await call(page, (s) => [s.tv.cells(), s.tv.heard])).toEqual(["docs0+> a1 sub1+> deep2 bin0", "e0:2 "]);
  });

  test("a row without rows under it is expanded, and no rows come", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expand(1));
    expect(await call(page, (s) => [s.tv.cells(), s.tv.heard])).toEqual(["docs0> bin0+", "e1:1 "]);
  });

  test("a row of the view and an index of the model name each other", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expand(0));
    // [i.row, i.parent.row, data, rowAtIndex, cellAtIndex.y, depth(2),
    // isExpanded(0), isExpanded(1), data of modelIndex(1, 2)] for the
    // index of row 2.
    expect(await call(page, (s) => s.tv.indexes())).toBe("1 0 sub 2 2 1 true false 1");
  });

  test("a column picked under a row is that column of the rows beside it", async ({ page }) => {
    await open(page, "treeview");
    expect(await call(page, (s) => s.pickColumn([0, 1], 0))).toBe("a@0/0 sub@1/0");
    expect(await call(page, (s) => s.pickColumn([0, 1, 0], 1))).toBe("0@0/1");
    expect(await call(page, (s) => s.pickColumn([1], 0))).toBe("docs@0/-1 bin@1/-1");
  });

  test("a row added under an expanded row is shown", async ({ page }) => {
    await open(page, "treeview");
    await call(page, (s) => s.tv.expand(0));
    await call(page, (s) => s.tv.grow());
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> a1 sub1> z1 bin0");
  });

  test("the root it starts with is no change; another root shows its rows", async ({ page }) => {
    await open(page, "treeview");
    expect(await call(page, (s) => s.tv.report())).toBe("0 false 2");
    await call(page, (s) => s.tv.root());
    expect(await call(page, (s) => [s.tv.report(), s.tv.cells()])).toEqual(["1 true 2", "a0 sub0>"]);
  });

  test("a delegate that requires nothing sees its cell, and the view's defaults", async ({ page }) => {
    await open(page, "treeview");
    // [row, column, display, model.display, modelData, typeof hasChildren,
    // typeof isTreeNode, typeof model.depth] of row 1; then editTriggers,
    // selectionBehavior, selectionMode, keyNavigationEnabled,
    // pointerNavigationEnabled, reuseItems, alternatingRows, currentRow.
    expect(await call(page, (s) => [s.plain.out, s.plain.nav])).toEqual([
      "1 0 bin bin bin undefined undefined undefined",
      "8 2 2 true true true true -1",
    ]);
  });

  test("only the columns in sight have delegates", async ({ page }) => {
    await open(page, "treeview");
    const seen = [await call(page, (s) => s.wide.go())];
    await call(page, (s) => (s.wide.contentX = 200));
    seen.push(await call(page, (s) => s.wide.go()));
    await call(page, (s) => (s.wide.contentX = 0));
    seen.push(await call(page, (s) => s.wide.go()));
    await call(page, (s) => (s.wide.width = 400));
    seen.push(await call(page, (s) => s.wide.go()));
    await call(page, (s) => {
      s.wide.width = 100;
      s.wide.columnWidthProvider = (c) => (c === 0 ? 0 : 50);
      s.wide.forceLayout();
    });
    seen.push(await call(page, (s) => s.wide.go()));
    expect(seen).toEqual(["1100 0-1 w320", "0011 2-3 w320", "1100 0-1 w320", "1111 0-3 w320", "0110 1-2 w150"]);
  });

  test("a delegate's TableView.view is the tree, and it is pooled and reused", async ({ page }) => {
    await open(page, "treeview");
    expect(await call(page, (s) => s.pooled.seen)).toBe("true null");
    await call(page, (s) => ((s.pooled.pools = 0), (s.pooled.reuses = 0), (s.pooled.contentY = 300)));
    expect(await call(page, (s) => s.pooled.shown("cell n15"))).toBe(true);
    await call(page, (s) => (s.pooled.contentY = 0));
    expect(await call(page, (s) => s.pooled.go())).toBe("true null true true");
    // Without reuseItems nothing is pooled.
    await call(page, (s) => ((s.unpooled.pools = 0), (s.unpooled.contentY = 300)));
    await call(page, (s) => (s.unpooled.contentY = 0));
    expect(await call(page, (s) => s.unpooled.go())).toBe("false false");
  });
});

test.describe("a tree model that reads its rows when asked", () => {
  // ljos-ui's scenario (features/views/tree-view-lazy.feature): Qt's
  // TreeModel has every row from the start. The model reads a folder's
  // rows 100 ms after a view asks for them.
  const lazy = async (page) => {
    await open(page, "treeviewlazy");
    await page.evaluate(() => window.clock.stop());
  };
  const advance = (page, ms) => page.evaluate((ms) => (window.clock.advance(ms), window.flush()), ms);

  test("a folder not read yet shows its arrow, and fills in once read", async ({ page }) => {
    await lazy(page);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0> bin0");
    await call(page, (s) => s.tv.expand(0));
    await advance(page, 50);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> bin0");
    await advance(page, 100);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> a.txt1 b.txt1 bin0");
  });

  test("a folder is read once", async ({ page }) => {
    await lazy(page);
    await call(page, (s) => s.tv.expand(0));
    await advance(page, 150);
    await call(page, (s) => (s.tv.collapse(0), s.tv.expand(0)));
    await advance(page, 50);
    expect(await call(page, (s) => [s.tv.rows, s.files.d.reads])).toEqual([4, 1]);
  });

  test("expanding every row asks for the rows of each folder not read", async ({ page }) => {
    await lazy(page);
    await call(page, (s) => s.tv.expandRecursively());
    await advance(page, 50);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> bin0");
    await advance(page, 100);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> a.txt1 b.txt1 bin0");
  });

  test("expanding a row and the rows under it asks for its rows", async ({ page }) => {
    await lazy(page);
    await call(page, (s) => s.tv.expandRecursively(0, 1));
    await advance(page, 150);
    expect(await call(page, (s) => s.tv.cells())).toBe("docs0+> a.txt1 b.txt1 bin0");
  });
});

test.describe("moving through a TreeView", () => {
  // The scene with its TreeView focused, set as `set` says first.
  const keyed = async (page, set) => {
    await open(page, "treeviewkeys");
    await page.evaluate((source) => {
      if (source) new Function("s", `(${source})(s)`)(window.scene);
      window.scene.tv.forceActiveFocus();
      window.flush();
    }, set?.toString() ?? null);
  };
  const press = async (page, ...keys) => {
    for (const key of keys) {
      if (key === "wait") await settle(page);
      else await page.keyboard.press(key);
    }
    return call(page, (s) => s.tv.go());
  };

  // currentRow currentColumn [the rows of the selected indexes] e<the
  // expanded rows>, after each list of keys.
  const KEYS = [
    ["Down with nothing current makes the first row current", ["ArrowDown"], "0 0 [] e"],
    ["Up and Down stop at the ends", ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"], "1 0 [] e"],
    ["Right expands the current row and Left collapses it", ["ArrowDown", "ArrowRight", "wait", "ArrowRight", "wait", "ArrowLeft"], "0 0 [] e"],
    ["Right on a row without rows under it does nothing", ["ArrowDown", "ArrowDown", "ArrowRight"], "1 0 [] e"],
    ["Left on a row under another does not go up to it", ["ArrowDown", "ArrowRight", "wait", "ArrowDown", "ArrowLeft"], "1 0 [] e0"],
    ["the arrows go through the rows of expanded rows", ["ArrowDown", "ArrowRight", "wait", "ArrowDown", "ArrowDown", "ArrowRight", "wait", "ArrowDown"], "3 0 [] e0,2"],
    ["Left or Right with nothing current does nothing", ["ArrowRight", "ArrowLeft"], "-1 -1 [] e"],
    ["Shift with the arrows selects the rows from where it began", ["ArrowDown", "Shift+ArrowDown", "Shift+ArrowDown", "Shift+ArrowUp"], "1 0 [0,1] e"],
    ["an arrow without Shift takes the selection away", ["ArrowDown", "Shift+ArrowDown", "ArrowDown"], "2 0 [] e"],
  ];
  for (const [title, keys, expected] of KEYS) {
    test(title, async ({ page }) => {
      await keyed(page);
      expect(await press(page, ...keys)).toBe(expected);
    });
  }

  test("with SingleSelection Shift selects only the row it began on", async ({ page }) => {
    await keyed(page, (s) => (s.tv.selectionMode = 0));
    expect(await press(page, "ArrowDown", "Shift+ArrowDown", "Shift+ArrowDown")).toBe("2 0 [0] e");
  });

  test("with selection disabled Shift only moves", async ({ page }) => {
    await keyed(page, (s) => (s.tv.selectionBehavior = 0));
    expect(await press(page, "ArrowDown", "Shift+ArrowDown")).toBe("1 0 [] e");
  });

  test("without keyNavigationEnabled the keys do nothing", async ({ page }) => {
    await keyed(page, (s) => (s.tv.keyNavigationEnabled = false));
    expect(await press(page, "ArrowDown", "ArrowDown")).toBe("-1 -1 [] e");
  });

  test("Page Down and Page Up go by the rows in sight", async ({ page }) => {
    await keyed(page, (s) => ((s.tv.height = 100), s.tv.thirteen()));
    const seen = [];
    for (const key of ["ArrowDown", "PageDown", "PageDown", "PageUp", "PageUp"]) seen.push(await press(page, key));
    expect(seen).toEqual(["0 0 [] e", "4 0 [] e", "8 0 [] e", "4 0 [] e", "0 0 [] e"]);
  });

  test("a tap makes its row current and takes the selection away", async ({ page }) => {
    await keyed(page);
    await press(page, "ArrowDown", "Shift+ArrowDown");
    await page.mouse.click(30, 50);
    expect(await call(page, (s) => s.tv.go())).toBe("2 0 [] e");
  });

  test("without pointerNavigationEnabled a tap makes nothing current", async ({ page }) => {
    await keyed(page, (s) => (s.tv.pointerNavigationEnabled = false));
    await page.mouse.click(30, 30);
    expect(await call(page, (s) => s.tv.go())).toBe("-1 -1 [] e");
  });

  // ljos-ui's answer (features/views/tree-view-navigation.feature, Qt
  // 6.11.2): a QtTest double click reaches Qt's handlers as two taps, so
  // `qml6` under TestCase cannot be asked.
  test("a double tap expands a row and makes it current", async ({ page }) => {
    await keyed(page);
    await page.mouse.dblclick(30, 10);
    expect(await call(page, (s) => s.tv.go())).toBe("0 0 [] e0");
  });

  test("a tap on a TreeViewDelegate makes its row current", async ({ page }) => {
    await keyed(page, (s) => (s.styled = true));
    await page.mouse.click(40, 30);
    expect(await call(page, (s) => s.tv.go())).toBe("1 0 [] e");
  });

  test("the keys move through the rows of TreeViewDelegates", async ({ page }) => {
    await keyed(page, (s) => (s.styled = true));
    expect(await press(page, "ArrowDown", "ArrowRight", "wait", "ArrowDown")).toBe("1 0 [] e0");
  });

  // ljos-ui's answer, as above.
  test("a double tap on a TreeViewDelegate expands its row", async ({ page }) => {
    await keyed(page, (s) => (s.styled = true));
    await page.mouse.dblclick(40, 10);
    expect(await call(page, (s) => s.tv.go())).toBe("0 0 [] e0");
  });
});

test.describe("TreeViewDelegate", () => {
  // The style an application is given: ljos-ui's Basic, which has the
  // numbers of Qt's Fusion, the style `qml6` gives here.
  test("shows the row's text after room for the indicator", async ({ page }) => {
    await open(page, "treeviewdelegate");
    // indentation leftMargin rightMargin implicitHeight (text === "")
    // contentItem.text leftPadding; the rows' marks; the rows' shades.
    expect(await call(page, (s) => [s.tv.metrics(), s.tv.marks(), s.tv.shades()])).toEqual([
      "20 5 5 24 true docs 30",
      "docs> bin false",
      "#ffffff #f7f7f7",
    ]);
  });

  test("each level of depth moves a row right by the indentation", async ({ page }) => {
    await open(page, "treeviewdelegate");
    await call(page, (s) => s.tv.expandRecursively());
    expect(await call(page, (s) => s.tv.pads())).toBe("30 50 70 45");
  });

  test("a tap on a row makes it current without selecting it", async ({ page }) => {
    await open(page, "treeviewdelegate");
    await page.mouse.click(40, 36);
    expect(await call(page, (s) => s.tv.marks())).toBe("docs> bin* false");
  });

  test("a tap on the indicator expands the row", async ({ page }) => {
    await open(page, "treeviewdelegate");
    await page.mouse.click(15, 12);
    expect(await call(page, (s) => s.tv.marks())).toBe("docs+> sub> bin false");
  });

  test("Right expands the current row", async ({ page }) => {
    await open(page, "treeviewdelegate");
    await page.evaluate(() => (window.scene.tv.forceActiveFocus(), window.flush()));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    expect(await call(page, (s) => s.tv.marks())).toBe("docs+*> sub> bin false");
  });

  // Each style's numbers with every row expanded: [indentation, leftMargin,
  // rightMargin, spacing]; leftPadding at depth 0, 1, 2; the indicator's
  // x and width, and its x at depth 1 and 2; which rows show it; where the
  // rows are. Then the rest of the padding: [rightPadding, topPadding,
  // bottomPadding] and the indicator's y and height.
  const STYLES = {
    basic: { props: [20, 4, 4, 4], pads: [28, 48, 68, 0, 18, 0], indicator: [4, 5, 20, 40, 24, 44], shown: [true, true, false, false], rowsAt: [0, 50, 100, 150] },
    fusion: { props: [20, 5, 5, 5], pads: [30, 50, 70, 0, 5, 0], indicator: [5, 0, 20, 24, 25, 45], shown: [true, true, false, false], rowsAt: [0, 24, 48, 72] },
    material: { props: [20, 16, 16, 14], pads: [50, 70, 90, 0, 13, 0], indicator: [16, 0, 20, 40, 36, 56], shown: [true, true, false, false], rowsAt: [0, 40, 80, 120] },
    universal: { props: [20, 4, 4, 4], pads: [28, 48, 68, 0, 18, 0], indicator: [4, 5, 20, 40, 24, 44], shown: [true, true, false, false], rowsAt: [0, 50, 100, 150] },
  };
  const indent = ({ props, pads, indicator, shown, rowsAt }) => ({
    props,
    leftPadding: pads.slice(0, 3),
    indicator: [indicator[0], indicator[2], indicator[4], indicator[5]],
    shown,
    rowsAt,
  });
  const rest = ({ pads, indicator }) => ({ padding: pads.slice(3), indicator: [indicator[1], indicator[3]] });
  const styled = async (page, name) => {
    await open(page, "treeviewdelegate");
    await call(page, (s) => s.expandStyles());
    return call(page, (s, name) => s.style(name), name);
  };

  // ljos-ui has a TreeViewDelegate in its Basic style only, which has the
  // numbers of Qt's Fusion; Material and Universal take it as their own,
  // as a style takes Basic's for what it lacks. Until ljos-ui has the
  // others, their numbers are not Qt's: those tests are expected to fail.
  for (const name of Object.keys(STYLES)) {
    test(`${name}: the indent and the indicator are Qt's`, async ({ page }) => {
      test.fail(name !== "fusion", `ljos-ui has no ${name} TreeViewDelegate of its own yet`);
      expect(indent(await styled(page, name))).toEqual(indent(STYLES[name]));
    });
    test(`${name}: the rest of the padding is Qt's`, async ({ page }) => {
      test.fail(true, `ljos-ui's Basic TreeViewDelegate pads as Fusion's does across, not down: rightPadding 5, topPadding 0`);
      expect(rest(await styled(page, name))).toEqual(rest(STYLES[name]));
    });
  }
});

test.describe("what a TreeView requires of a TreeViewDelegate", () => {
  test.use({ told: [/Required property treeView was not initialized/] });

  // ljos-ui's scenario (features/controls/tree-view-delegate-required.feature).
  test("one made without a view is not made", async ({ page }) => {
    test.fail(true, "ljos-web makes an object whose required properties were not given, as it makes any other");
    await open(page, "treeviewrequired");
    expect(await call(page, (s) => s.bare())).toBe("null");
  });

  test("the template given what it requires is made", async ({ page }) => {
    await open(page, "treeviewrequired");
    expect(await call(page, (s) => s.given())).toBe("2 true true");
  });
});

test.describe("a folder tree as an application writes one", () => {
  // Each row: [name, y, height, depth, expanded, hasChildren, indicator
  // shown, icon colour, background colour].
  const row = (name, y, depth, expanded, children, icon, back = "#00000000") => [name, y, 38, depth, expanded, children, children, icon, back];
  const folder = (name, y, depth, expanded = false, back) => row(name, y, depth, expanded, true, expanded ? "#ffaa00" : "#aa7700", back);
  const file = (name, y, depth, back) => row(name, y, depth, false, false, "#888888", back);
  const nothing = { selectedPath: "", menuAt: "", currentPath: "", current: -1 };
  const read = (page) => call(page, (s) => s.read());

  test("its rows are its own height, content and background", async ({ page }) => {
    await open(page, "treeviewfolders");
    expect(await read(page)).toEqual({ rows: [folder("src", 0, 0), file("README", 38, 0)], ...nothing });
  });

  test("a click on the indicator expands a folder", async ({ page }) => {
    await open(page, "treeviewfolders");
    await page.mouse.click(14, 19);
    // Qt's test clicked without moving the pointer there, so no row was
    // hovered; here the pointer goes there to click, and leaves.
    await page.mouse.move(150, 290);
    expect(await read(page)).toEqual({
      rows: [folder("src", 0, 0, true), file("main.rs", 38, 1), folder("ui", 76, 1), file("README", 114, 0)],
      ...nothing,
    });
  });

  test("a click picks a row and makes it current", async ({ page }) => {
    await open(page, "treeviewfolders");
    await page.mouse.click(150, 57);
    expect(await read(page)).toEqual({
      rows: [folder("src", 0, 0), file("README", 38, 0, "#25314d")],
      selectedPath: "/README",
      menuAt: "",
      currentPath: "/README",
      current: 1,
    });
  });

  test("a right click is the delegate's own TapHandler's", async ({ page }) => {
    await open(page, "treeviewfolders");
    await page.mouse.click(150, 57, { button: "right" });
    expect(await read(page)).toEqual({
      rows: [folder("src", 0, 0), file("README", 38, 0, "#25314d")],
      selectedPath: "/README",
      menuAt: "/README 38",
      currentPath: "",
      current: -1,
    });
  });

  test("a click on a row deep down picks it", async ({ page }) => {
    await open(page, "treeviewfolders");
    await call(page, (s) => s.tree.expandRecursively());
    await page.mouse.click(150, 95);
    expect(await read(page)).toEqual({
      rows: [folder("src", 0, 0, true), file("main.rs", 38, 1), folder("ui", 76, 1, true, "#25314d"), file("tree.rs", 114, 2), file("README", 152, 0)],
      selectedPath: "/src/ui",
      menuAt: "",
      currentPath: "/src/ui",
      current: 2,
    });
  });
});
