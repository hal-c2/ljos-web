// Several live shells on one page over one instance of a block (#533,
// docs/LJOS_WEB.md A9). The instance is one item, so it is in one place: the
// last shell to show it has it, and when that shell lets go of it, it goes
// back to the one before that still shows it. The page is drop.spec.js's.
import { expect, test } from "./open.js";

async function opened(page) {
  await page.goto("/drop.html");
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => {
    const hosts = (window.hosts = {});
    const text = (body) => `import QtQuick\nimport Shop\n\n${body}\n`;
    window.box = (name, style = "") => {
      const element = document.createElement("div");
      element.style.cssText = `width: 400px; height: 200px; ${style}`;
      element.dataset.host = name;
      document.body.append(element);
      return element;
    };
    // A live shell of its own in an element of its own, over the site's
    // shell `Basket { id: basket }`.
    window.host = async (name, body, style) => {
      const element = window.box(name, style);
      const live = window.liveShell(await window.rooted(false), element, { site: name });
      hosts[name] = { element, live };
      await live.idle();
      if (body) await window.show(name, body);
    };
    window.show = async (name, body) => {
      await hosts[name].live.drop(text(body));
      window.flush();
    };
    window.gone = (name) => {
      hosts[name].live.dispose();
      window.flush();
    };
    // What the visitor sees of the shell in each host still there.
    window.seen = () =>
      Object.fromEntries(
        Object.entries(hosts)
          .filter(([, { element }]) => element.querySelector(".ljos-live-host"))
          .map(([name, { element }]) => [name, element.querySelector(".ljos-live-host").textContent]),
      );
    window.objects = () => Object.fromEntries(Object.entries(hosts).map(([name, { live }]) => [name, live.object && live.object.count]));
    // Has the next object of `block`'s type that is put in the page fail, or
    // the next that `method` is asked of.
    window.failing = (block, method = "$mounted") => {
      const { proto } = block.$type;
      const own = Object.getOwnPropertyDescriptor(proto, method);
      Object.defineProperty(proto, method, {
        configurable: true,
        value() {
          if (own) Object.defineProperty(proto, method, own);
          else delete proto[method];
          throw new Error("no room for it");
        },
      });
    };
  });
}

const run = (page, work, given) => page.evaluate(work, given);
const show = (page, name, body) => run(page, ([name, body]) => window.show(name, body), [name, body]);
const host = (page, name, body, style) => run(page, ([name, body, style]) => window.host(name, body, style), [name, body, style]);
const gone = (page, name) => run(page, (name) => window.gone(name), name);
const seen = (page) => run(page, () => window.seen());
const objects = (page) => run(page, () => window.objects());
const status = (page, name) => page.locator(`[data-host="${name}"]`).getByRole("status");
const alert = (page, name) => page.locator(`[data-host="${name}"]`).getByRole("alert");
const WAITS = "Another shell on this page has Basket";

// Buys `times` of the basket `name` shows, which tells it from the others.
const buy = (page, name, times) =>
  run(
    page,
    ([name, times]) => {
      while (times-- > 0) window.hosts[name].live.object.add();
      window.flush();
    },
    [name, times],
  );

test.describe("two hosts", () => {
  // The issue's table: each row is the step after the one before it.
  const ROWS = [
    ["both mount the site's own shell", null, { one: "", two: "Basket 1" }, { one: null, two: 1 }],
    ["two drops another instance", ["two", "other", 2], { one: "Basket 1", two: "Basket 2" }, { one: 1, two: 2 }],
    ["one drops a third", ["one", "third", 3], { one: "Basket 3", two: "Basket 2" }, { one: 3, two: 2 }],
    ["two drops the one that one shows", ["two", "third", 0], { one: "", two: "Basket 3" }, { one: null, two: 3 }],
    ["two drops the other again", ["two", "other", 0], { one: "Basket 3", two: "Basket 2" }, { one: 3, two: 2 }],
  ];
  ROWS.forEach(([what, , shown, held], last) => {
    test(`A block at the root, ${what}`, async ({ page }) => {
      await opened(page);
      await host(page, "one");
      await host(page, "two");
      await buy(page, "two", 1);
      for (const [, step] of ROWS.slice(1, last + 1)) {
        const [name, id, times] = step;
        await show(page, name, `Basket { id: ${id} }`);
        await buy(page, name, times);
      }
      expect(await seen(page)).toEqual(shown);
      expect(await objects(page)).toEqual(held);
      for (const name of ["one", "two"]) {
        await expect(alert(page, name)).toBeHidden();
        if (held[name] === null) await expect(status(page, name)).toContainText(WAITS);
        else await expect(status(page, name)).not.toContainText("Another shell");
      }
    });
  });

  test("A block further in goes to the last shell to show it and back into its place", async ({ page }) => {
    const shell = (id) => `Column { Text { text: "a " } Basket { id: ${id} } Text { text: " z" } }`;
    await opened(page);
    await host(page, "one", shell("deep"));
    await host(page, "two", shell("deep"));
    const told = () => run(page, () => window.hosts.one.live.object.children.length);
    expect(await seen(page)).toEqual({ one: "a  z", two: "a Basket 0 z" });
    expect(await told()).toBe(2);
    await expect(status(page, "one")).toHaveText(`${WAITS}. Your shell is shown`);
    await expect(status(page, "two")).toHaveText("Your shell is shown");
    await show(page, "two", shell("other"));
    expect(await seen(page)).toEqual({ one: "a Basket 0 z", two: "a Basket 0 z" });
    expect(await told()).toBe(3);
    await expect(status(page, "one")).toHaveText("Your shell is shown");
  });

  for (const [what, one, two] of [
    ["at one's root and further in two", "Basket { id: b }", "Column { Basket { id: b } }"],
    ["further in one and at two's root", "Column { Basket { id: b } }", "Basket { id: b }"],
    ["further in each, inside a block that is shared too", "Panel { id: p; Basket { id: b } }", "Panel { id: p; Basket { id: b } }"],
    ["in a column in one and in a row in two", "Column { Basket { id: b } }", "Row { Basket { id: b } }"],
  ]) {
    for (const [how, leave] of [
      ["shows another", (page) => show(page, "two", 'Text { text: "else" }')],
      ["is taken off the page", (page) => gone(page, "two")],
    ]) {
      test(`A block ${what} goes back when two ${how}`, async ({ page }) => {
        await opened(page);
        await host(page, "one", one);
        await host(page, "two", two);
        expect(await seen(page)).toEqual({ one: "", two: "Basket 0" });
        await leave(page);
        expect((await seen(page)).one).toBe("Basket 0");
        await expect(status(page, "one")).toHaveText("Your shell is shown");
      });
    }

    test(`A block ${what} stays with two when one, which waits for it, shows another`, async ({ page }) => {
      await opened(page);
      await host(page, "one", one);
      await host(page, "two", two);
      await show(page, "one", 'Text { text: "else" }');
      expect(await seen(page)).toEqual({ one: "else", two: "Basket 0" });
      await expect(status(page, "one")).toHaveText("Your shell is shown");
      // One no longer shows it: there is no one for it to go back to.
      await show(page, "two", 'Text { text: "more" }');
      expect(await seen(page)).toEqual({ one: "else", two: "more" });
    });
  }

  test("A host that waits for a block and shows it again takes it", async ({ page }) => {
    await opened(page);
    await host(page, "one", "Basket { id: b }");
    await host(page, "two", "Basket { id: b }");
    await show(page, "one", "Basket { id: b }");
    expect(await seen(page)).toEqual({ one: "Basket 0", two: "" });
    expect(await objects(page)).toEqual({ one: 0, two: null });
    await show(page, "one", 'Text { text: "else" }');
    expect(await seen(page)).toEqual({ one: "else", two: "Basket 0" });
  });
});

// A shell's root and what is further in are uses alike.
test("A block keeps its state as it becomes the shell's root, and as it is one no longer", async ({ page }) => {
  await opened(page);
  await host(page, "one", "Column { Basket { id: b } }");
  await run(page, () => {
    window.block = window.hosts.one.live.object.children[0];
    window.block.add();
  });
  await show(page, "one", "Basket { id: b }");
  expect(await seen(page)).toEqual({ one: "Basket 1" });
  expect(await run(page, () => window.hosts.one.live.object === window.block)).toBe(true);
  await show(page, "one", "Column { Basket { id: b } }");
  expect(await seen(page)).toEqual({ one: "Basket 1" });
  // One written inside it, without an id either, is another.
  await show(page, "one", "Basket { Basket { } }");
  expect(await seen(page)).toEqual({ one: "Basket 0Basket 0" });
});

// What a shell writes inside a root is its own, and is carried to what it
// drops next, whatever the other writes inside the same one.
test("What each writes inside a root they share keeps its state from drop to drop", async ({ page }) => {
  await opened(page);
  const shell = (words) => `Panel { id: p; Text { objectName: "words"; property int said: 0; text: "${words} " + said } }`;
  const says = (name, said) =>
    run(
      page,
      ([name, said]) => {
        const at = (item) => (item.objectName === "words" ? item : (item.children ?? []).map(at).find(Boolean));
        at(window.hosts[name].live.object).said = said;
        window.flush();
      },
      [name, said],
    );
  await host(page, "one", shell("one"));
  await says("one", 3);
  await show(page, "one", shell("uno"));
  expect(await seen(page)).toEqual({ one: "uno 3" });
  await host(page, "two", shell("two"));
  await says("two", 5);
  await show(page, "two", shell("dos"));
  expect(await seen(page)).toEqual({ one: "", two: "dos 5" });
  await gone(page, "two");
  expect(await seen(page)).toEqual({ one: "uno 3" });
  await show(page, "one", shell("one"));
  expect(await seen(page)).toEqual({ one: "one 3" });
});

test.describe("three hosts", () => {
  const AT_ROOT = "Basket { id: b }";
  const INSIDE = "Column { Basket { id: b } }";
  const LEAVES = {
    "shows another": (page, name) => show(page, name, 'Text { text: "else" }'),
    "is taken off the page": (page, name) => gone(page, name),
  };
  for (const [what, shell] of [
    ["at the root", AT_ROOT],
    ["further in", INSIDE],
  ]) {
    for (const [how, leave] of Object.entries(LEAVES)) {
      // Who goes, in turn, and who has the block after each.
      for (const [order, had] of [
        [["three", "two"], ["two", "one"]],
        [["two", "three"], ["three", "one"]],
        [["one", "three"], ["three", "two"]],
      ]) {
        test(`A block ${what} is with ${had.join(", then ")} as ${order.join(", then ")} ${how}`, async ({ page }) => {
          await opened(page);
          for (const name of ["one", "two", "three"]) await host(page, name, shell);
          const has = async () => Object.entries(await seen(page)).flatMap(([name, text]) => (text === "Basket 0" ? [name] : []));
          expect(await has()).toEqual(["three"]);
          for (const [at, name] of order.entries()) {
            await leave(page, name);
            expect(await has()).toEqual([had[at]]);
          }
        });
      }
    }
  }
});

test.describe("a mount that fails", () => {
  for (const [what, shell] of [
    ["at the root", "Basket { id: b }"],
    ["further in", "Column { Basket { id: b } }"],
  ]) {
    test(`A shell that cannot be shown gives a block ${what} back`, async ({ page }) => {
      await opened(page);
      await host(page, "one", shell);
      await buy(page, "one", 0);
      await host(page, "two", 'Column { Text { text: "two" } }');
      await run(page, () => window.failing(window.hosts.one.live.object));
      await show(page, "two", shell);
      await expect(alert(page, "two")).toContainText("no room for it");
      expect(await seen(page)).toEqual({ one: "Basket 0", two: "two" });
      await expect(status(page, "one")).toHaveText("Your shell is shown");
      await expect(status(page, "two")).toHaveText("Your shell is shown");
    });
  }

  test("A waiting host whose next shell cannot be shown still waits, and has the block after", async ({ page }) => {
    await opened(page);
    await host(page, "one", "Basket { id: b }");
    await host(page, "two", "Basket { id: b }");
    await run(page, () => window.failing(window.hosts.two.live.object));
    await show(page, "one", "Basket { id: b }");
    await expect(alert(page, "one")).toContainText("no room for it");
    expect(await seen(page)).toEqual({ one: "", two: "Basket 0" });
    expect(await objects(page)).toEqual({ one: null, two: 0 });
    await gone(page, "two");
    expect(await seen(page)).toEqual({ one: "Basket 0" });
    expect((await objects(page)).one).toBe(0);
  });

  // With no live shell around it, `mount` itself lets go of what it made.
  for (const [what, shell] of [
    ["at the root", "Basket"],
    ["further in", "Column"],
  ]) {
    test(`\`mount\` that fails gives a block ${what} back, and leaves nothing in its element`, async ({ page }) => {
      await opened(page);
      const found = await run(
        page,
        async (shell) => {
          const Shell = shell === "Basket" ? await window.rooted(false) : window.Shell;
          const one = window.box("one");
          const two = window.box("two");
          const { object } = window.mount(Shell, one);
          window.flush();
          const before = one.textContent;
          window.failing(object);
          let said = null;
          try {
            window.mount(Shell, two);
          } catch (error) {
            said = error.message;
          }
          window.flush();
          return { said, same: one.textContent === before && before.includes("Basket 0"), left: two.childNodes.length };
        },
        shell,
      );
      expect(found).toEqual({ said: "no room for it", same: true, left: 0 });
    });
  }
});

// The shell that lets go has done nothing wrong: it goes as any does. The one
// the block cannot come back to does not show it, and says so.
test.describe("a block that cannot be put back", () => {
  test.use({ told: [/no room for it/] });
  const LOST = "Basket could not be shown again. Your shell is shown";
  const failing = (page, method) => run(page, (method) => window.failing(window.hosts.two.live.object, method), method);
  const LEAVES = {
    "shows another": (page, name) => show(page, name, 'Text { text: "else" }'),
    "is taken off the page": (page, name) => gone(page, name),
  };

  for (const [how, leave] of Object.entries(LEAVES)) {
    test(`is in no shell once the one that has it ${how}, until one shows it anew`, async ({ page }) => {
      await opened(page);
      await host(page, "one", "Basket { id: b }");
      await host(page, "two", "Basket { id: b }");
      await failing(page);
      await leave(page, "two");
      const two = how === "shows another" ? { two: "else" } : {};
      expect(await seen(page)).toEqual({ one: "", ...two });
      expect((await objects(page)).one).toBe(null);
      await expect(status(page, "one")).toHaveText(LOST);
      if (how === "shows another") {
        await expect(alert(page, "two")).toBeHidden();
        await expect(status(page, "two")).toHaveText("Your shell is shown");
        expect(await run(page, () => window.hosts.two.live.text)).toContain("else");
      }
      await host(page, "three", "Basket { id: b }");
      expect(await seen(page)).toEqual({ one: "", ...two, three: "Basket 0" });
      await show(page, "one", "Basket { id: b }");
      expect(await seen(page)).toEqual({ one: "Basket 0", ...two, three: "" });
      await expect(status(page, "one")).toHaveText("Your shell is shown");
    });
  }

  for (const [how, leave] of Object.entries(LEAVES)) {
    test(`goes to the shell before that one, with what that shell says of it, when the one that has it ${how}`, async ({ page }) => {
      await opened(page);
      const shell = (name, width) => `Basket { id: b; width: ${width}; Accessible.name: "${name}"; Text { text: " ${name}" } }`;
      await host(page, "one", shell("one", 70));
      await host(page, "two", shell("two", 80));
      await host(page, "three", shell("three", 90));
      await run(page, () => window.failing(window.hosts.three.live.object));
      await leave(page, "three");
      const three = how === "shows another" ? { three: "else" } : {};
      expect(await seen(page)).toEqual({ one: "Basket 0 one", two: "", ...three });
      const said = await run(page, () => {
        const { object } = window.hosts.one.live;
        return [object.width, object.$node.getAttribute("aria-label")];
      });
      expect(said).toEqual([70, "one"]);
      await expect(status(page, "one")).toHaveText("Your shell is shown");
      await expect(status(page, "two")).toHaveText(LOST);
      // It ended there: that shell going takes nothing from the one that has it.
      await gone(page, "two");
      expect(await seen(page)).toEqual({ one: "Basket 0 one", ...three });
    });
  }

  test("for what its shell writes inside it, further in", async ({ page }) => {
    await opened(page);
    const shell = (name) => `Column { Basket { id: b; Text { text: " ${name}" } } }`;
    await host(page, "one", shell("one"));
    await host(page, "two", shell("two"));
    await run(page, () => window.failing(window.hosts.two.live.object.children[0], "$add"));
    await show(page, "two", 'Text { text: "else" }');
    expect(await seen(page)).toEqual({ one: "", two: "else" });
    expect(await run(page, () => window.hosts.one.live.object.children.length)).toBe(0);
    await expect(status(page, "one")).toHaveText(LOST);
    await expect(alert(page, "two")).toBeHidden();
  });

  test("is no reason for it to stay: one whose own cannot be taken off goes back", async ({ page }) => {
    await opened(page);
    const shell = (name) => `Basket { id: b; Text { text: " ${name}" } }`;
    await host(page, "one", "Basket { id: b }");
    await host(page, "two", shell("two"));
    await failing(page, "$remove");
    await show(page, "two", 'Text { text: "else" }');
    expect((await seen(page)).two).toBe("else");
    expect((await seen(page)).one).toContain("Basket 0");
    await expect(alert(page, "two")).toBeHidden();
    await expect(status(page, "one")).toHaveText("Your shell is shown");
    await expect(status(page, "two")).toHaveText("Your shell is shown");
  });
});

// What a waiting shell sets of a block stays, under what the one that has it
// sets (docs/LJOS_WEB.md A9). What it writes inside does not show.
test.describe("what a waiting shell says of a block", () => {
  const listed = (name) => (name ? `Listed { id: l; Item { objectName: "${name}" } }` : "Listed { id: l }");
  test("written inside it, in a property, is not there while another shell has it", async ({ page }) => {
    await opened(page);
    await host(page, "one", listed("one"));
    expect(await seen(page)).toEqual({ one: "Listed one" });
    await host(page, "two", listed());
    expect(await seen(page)).toEqual({ one: "", two: "Listed " });
    await show(page, "two", listed("two"));
    expect(await seen(page)).toEqual({ one: "", two: "Listed two" });
    await gone(page, "two");
    expect(await seen(page)).toEqual({ one: "Listed one" });
  });

  test("set, is under what the other sets, however the block changes hands", async ({ page }) => {
    await opened(page);
    const shell = (width, height) => `Basket { id: b; width: ${width}${height ? `; height: ${height}` : ""} }`;
    const size = (name) =>
      run(
        page,
        (name) => {
          const { object } = window.hosts[name].live;
          return object && [object.width, object.height];
        },
        name,
      );
    await host(page, "one", shell(70, 30));
    // A shell made while another has it, and a reload of that shell.
    await host(page, "two", shell(80));
    expect(await size("two")).toEqual([80, 30]);
    await show(page, "two", shell(85, 50));
    expect(await size("two")).toEqual([85, 50]);
    // The one that waits, dropped again, has it, over the other.
    await show(page, "one", shell(75));
    expect(await size("one")).toEqual([75, 50]);
    // The one that has it, dropped again.
    await show(page, "one", shell(76));
    expect(await size("one")).toEqual([76, 50]);
    // Handed back.
    await gone(page, "one");
    expect(await size("two")).toEqual([85, 50]);
    await gone(page, "two");
    await host(page, "three", "Basket { id: b }");
    expect(await size("three")).toEqual([120, 40]);
  });
});

test.describe("what a block comes back to", () => {
  const leave = (page) => show(page, "two", 'Text { text: "else" }');

  test("`mount` and `dispose`: its own place among what is in the element", async ({ page }) => {
    await opened(page);
    const found = await run(page, async () => {
      const Shell = await window.rooted(false);
      const [one, two] = [window.box("one"), window.box("two")];
      one.append("before ");
      window.mount(Shell, one);
      one.append(" after");
      window.flush();
      const said = [one.textContent];
      const root = window.mount(Shell, two);
      window.flush();
      said.push(one.textContent, two.textContent);
      root.dispose();
      window.flush();
      said.push(one.textContent, two.textContent);
      return said;
    });
    expect(found).toEqual(["before Basket 0 after", "before  after", "Basket 0", "before Basket 0 after", ""]);
  });

  test("The room of its own host, as it is by then", async ({ page }) => {
    await opened(page);
    const shell = "Panel { id: p; anchors.fill: parent }";
    await host(page, "one", shell, "width: 200px");
    await host(page, "two", shell, "width: 300px");
    const width = () => run(page, () => window.hosts.two.live.object?.width ?? window.hosts.one.live.object.width);
    expect(await width()).toBe(300);
    await run(page, () => (window.hosts.one.element.style.width = "250px"));
    // The host that waits is another size now, and the block is not.
    await run(page, () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await width()).toBe(300);
    await gone(page, "two");
    expect(await run(page, () => window.hosts.one.live.object.width)).toBe(250);
  });

  test("What its own shell says of it", async ({ page }) => {
    await opened(page);
    const shell = (words, extra) => `Column {
    Panel {
        id: p
        width: ${extra}
        Accessible.name: "${words}"
        property int extra: ${extra}
        Text { text: "${words} " + p.extra }
    }
}`;
    await host(page, "one", shell("one", 70));
    await host(page, "two", shell("two", 90));
    const panel = (name) =>
      run(
        page,
        (name) => {
          const panel = window.hosts[name].live.object.children[0];
          return panel && [panel.width, panel.extra, panel.$node.getAttribute("aria-label")];
        },
        name,
      );
    expect(await seen(page)).toEqual({ one: "", two: "two 90" });
    expect([await panel("one"), await panel("two")]).toEqual([undefined, [90, 90, "two"]]);
    await leave(page);
    expect(await seen(page)).toEqual({ one: "one 70", two: "else" });
    expect(await panel("one")).toEqual([70, 70, "one"]);
  });

  test("What the site's own shell attaches to it, and reaches through it", async ({ page }) => {
    await opened(page);
    const found = await run(page, async () => {
      const [Uses, Less] = [await window.uses(), await window.uses(true)];
      const one = window.mount(Uses, window.box("one"));
      window.flush();
      const panel = one.object.children[0];
      const says = () => [panel.width, panel.height, panel.extra, panel.said];
      const said = [says()];
      const two = window.mount(Less, window.box("two"));
      window.flush();
      said.push(says()[0], one.object.children.length);
      two.dispose();
      window.flush();
      said.push(one.object.children.length, says());
      return said;
    });
    const own = [77, 44, 4, "extra 4 in inner"];
    expect(found).toEqual([own, 88, 1, 2, own]);
  });

  test("What its own shell writes inside it, where the block says no place for it", async ({ page }) => {
    await opened(page);
    const shell = (words) => `Column { Basket { id: b; Text { text: "${words}" } } }`;
    await host(page, "one", shell(" one"));
    await host(page, "two", shell(" two"));
    expect(await seen(page)).toEqual({ one: "", two: "Basket 0 two" });
    await leave(page);
    expect(await seen(page)).toEqual({ one: "Basket 0 one", two: "else" });
  });

  // One in space is no element: where it is, is whose child it is.
  test("The node it was in, in a View3D", async ({ page }) => {
    await opened(page);
    const found = await run(page, async () => {
      const Shell = await window.Spatial();
      const roots = [window.box("one"), window.box("two")].map((element) => window.mount(Shell, element));
      window.flush();
      const holders = roots.map(({ object }) => {
        const view = object.children.find((child) => child.objectName === "view");
        const queue = [view.scene ?? view];
        while (queue.length > 0) {
          const at = queue.shift();
          if (at.objectName === "holder") return at;
          queue.push(...(at.children ?? []), ...(at.data ?? []));
        }
        return null;
      });
      const inner = () => holders.map((holder) => holder.children.filter((child) => child.objectName === "inner").length);
      const said = [inner()];
      roots[1].dispose();
      window.flush();
      said.push(inner()[0]);
      return said;
    });
    expect(found).toEqual([[0, 1], 1]);
  });
});

// A positioner, a layout and a stack say where the instance is, how big and
// whether it is seen, as they do of any item, and such an item goes with them.
// The instance does not: what one place says of it is not said in the next.
test.describe("what a place says of where a block is", () => {
  const beside = "Rectangle { width: 50; height: 20 }";
  const PLACES = {
    "a Row": [`Row { topPadding: 7; ${beside} Basket { id: b } }`, [50, 7, 120, 40, true]],
    "a Column": [`Column { leftPadding: 7; ${beside} Basket { id: b } }`, [7, 20, 120, 40, true]],
  };
  const NEXT = {
    "the root": ["Basket { id: b }", [0, 0, 120, 40, true]],
    "an Item": ["Item { Basket { id: b } }", [0, 0, 120, 40, true]],
    "another Row": ["Row { Rectangle { width: 9; height: 9 } Basket { id: b } }", [9, 0, 120, 40, true]],
  };
  // Where the basket is in the host that has it, how big, and whether it is seen.
  const where = (page, name) =>
    run(
      page,
      (name) => {
        const { element, live } = window.hosts[name];
        const { object } = live;
        const { $node } = "bought" in object ? object : object.children.find((child) => "bought" in child);
        const [host, node] = [element.querySelector(".ljos-live-host"), $node].map((node) => node.getBoundingClientRect());
        return [node.x - host.x, node.y - host.y, node.width, node.height, $node.checkVisibility({ visibilityProperty: true })];
      },
      name,
    );

  for (const [to, [after, then]] of Object.entries(NEXT)) {
    for (const [from, [before, there]] of Object.entries(PLACES)) {
      test(`${from}, then ${to}`, async ({ page }) => {
        await opened(page);
        await host(page, "one", before);
        expect(await where(page, "one")).toEqual(there);
        await show(page, "one", after);
        expect(await where(page, "one")).toEqual(then);
      });

      test(`${from}, while ${to} of another host has it, and after`, async ({ page }) => {
        await opened(page);
        await host(page, "one", before);
        await host(page, "two", after);
        expect(await where(page, "two")).toEqual(then);
        await gone(page, "two");
        expect(await where(page, "one")).toEqual(there);
      });
    }

    test(`a Row that leaves it out, then ${to}`, async ({ page }) => {
      await opened(page);
      await host(page, "one", `Row { ${beside} Basket { id: b; width: 0 } }`);
      expect(await where(page, "one")).toEqual([0, 0, 0, 40, false]);
      await show(page, "one", after);
      expect(await where(page, "one")).toEqual(then);
    });

    test(`a Row that leaves it out, while ${to} of another host has it, and after`, async ({ page }) => {
      await opened(page);
      await host(page, "one", `Row { ${beside} Basket { id: b; width: 0 } }`);
      // The width it was set to is its own there too, as this one sets none.
      await host(page, "two", after);
      expect((await where(page, "two")).slice(2)).toEqual([0, 40, to !== "another Row"]);
      await gone(page, "two");
      expect(await where(page, "one")).toEqual([0, 0, 0, 40, false]);
    });
  }

  // A scene for a headset is no item, and has no size a Row could go by.
  for (const [to, after] of Object.entries({ "the root": "Head { id: h }", "an Item": "Item { Head { id: h } }" })) {
    test(`a Row that leaves out a block that is no item, while ${to} of another host has it, and after`, async ({ page }) => {
      await opened(page);
      const seen = (name) =>
        run(
          page,
          (name) => {
            const { object } = window.hosts[name].live;
            const head = [object, ...(object.children ?? [])].find((child) => child?.$xr);
            return head && getComputedStyle(head.$node).visibility;
          },
          name,
        );
      await host(page, "one", `Row { ${beside} Head { id: h } }`);
      expect(await seen("one")).toBe("hidden");
      await host(page, "two", after);
      expect(await seen("two")).toBe("visible");
      await gone(page, "two");
      expect(await seen("one")).toBe("hidden");
    });
  }

  // It is out of its place and in it again before the Row hears of it.
  for (const [from, [before, there]] of Object.entries(PLACES)) {
    test(`${from} has it back from a shell that cannot be shown`, async ({ page }) => {
      await opened(page);
      await host(page, "one", before);
      await host(page, "two", 'Text { text: "two" }');
      await run(page, () => window.failing(window.hosts.one.live.object.children.find((child) => "bought" in child)));
      await show(page, "two", "Basket { id: b }");
      await expect(alert(page, "two")).toContainText("no room for it");
      expect(await where(page, "one")).toEqual(there);
    });
  }

  // Ljos.Layout's row gives a block its own size, until it is given one.
  test("a size it is given in another shell is its size in the Row that sized it", async ({ page }) => {
    await opened(page);
    await run(page, async () => {
      window.one = window.mount(await window.arranged("given"), window.box("one"));
      window.flush();
      window.title = window.one.object.children[1];
    });
    const width = () => run(page, () => window.title.width);
    await host(page, "two", 'Title { id: title; text: "words" }');
    expect(await run(page, () => window.hosts.two.live.object === window.title)).toBe(true);
    const own = await width();
    await gone(page, "two");
    expect(await width()).toBe(Math.ceil(own));
    await host(page, "three", 'Title { id: title; text: "words" }');
    await run(page, () => (window.title.width = 200));
    await gone(page, "three");
    expect(await width()).toBe(200);
  });

  for (const [from, there] of [
    ["filled", [50, 0, 250, 90, true]],
    ["stacked", [0, 0, 0, 0, false]],
  ]) {
    test(`a site's own shell, ${from}, while the root of another has it, and after`, async ({ page }) => {
      await opened(page);
      const found = await run(
        page,
        async (from) => {
          const [Arranged, Rooted] = [await window.arranged(from), await window.rooted(false)];
          const said = [];
          const mounted = (Shell, name) => {
            const root = window.mount(Shell, window.box(name));
            window.flush();
            return root;
          };
          const look = ({ object }, block) => {
            const [host, node] = [object.$node.parentNode, block.$node].map((node) => node.getBoundingClientRect());
            const seen = block.$node.checkVisibility({ visibilityProperty: true });
            said.push([seen ? node.x - host.x : 0, seen ? node.y - host.y : 0, node.width, node.height, seen]);
          };
          const one = mounted(Arranged, "one");
          const block = one.object.children[1];
          look(one, block);
          const two = mounted(Rooted, "two");
          look(two, block);
          two.dispose();
          window.flush();
          look(one, block);
          return said;
        },
        from,
      );
      expect(found).toEqual([there, [0, 0, 120, 40, true], there]);
    });
  }
});
