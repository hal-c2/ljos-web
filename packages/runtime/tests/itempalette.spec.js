// A plain item's palette where nobody set a colour. Qt 6.11 reads the
// platform's palette there, which is not the same from one system to
// another; Ljós gives it the style's (ljos-ui's
// features/controls/item-palette.feature), and so does the web (#306).
import { expect, open, test } from "./open.js";

const ROLES = ["alternateBase", "base", "brightText", "button", "buttonText", "dark", "highlight", "highlightedText", "light", "link", "linkVisited", "mid", "midlight", "shadow", "text", "toolTipBase", "toolTipText", "window", "windowText", "placeholderText", "accent"];

// Basic's light palette, as ljos-ui's ljos_quick palette.rs has it.
const BASIC =
  "alternateBase:#f7f7f7 base:#ffffff brightText:#ffffff button:#e0e0e0 buttonText:#26282a dark:#353637 highlight:#0066ff highlightedText:#090909 light:#f6f6f6 link:#45a7d7 linkVisited:#ff00ff mid:#bdbdbd midlight:#e4e4e4 shadow:#28282a text:#353637 toolTipBase:#ffffff toolTipText:#000000 window:#ffffff windowText:#26282a placeholderText:#88353637 accent:#308cc6";
const BASIC_DISABLED = "base:#d6d6d6 buttonText:#4d26282a highlight:#f0f6ff text:#7f353637 windowText:#bdbebf accent:#919191";

// Fusion's light palette, as Qt 6.11 reports it for the style.
const FUSION =
  "alternateBase:#f7f7f7 base:#ffffff brightText:#ffffff button:#efefef buttonText:#000000 dark:#9f9f9f highlight:#308cc6 highlightedText:#ffffff light:#ffffff link:#0000ff linkVisited:#ff00ff mid:#b8b8b8 midlight:#cacaca shadow:#767676 text:#000000 toolTipBase:#ffffdc toolTipText:#000000 window:#efefef windowText:#000000 placeholderText:#80000000 accent:#308cc6";

const ask = (page, name, ...args) => page.evaluate(([name, args]) => window.scene[name](...args), [name, args]);

test("with no style imported, a plain item's palette is Basic's, as ljos-ui's is", async ({ page }) => {
  await open(page, "itempalette");
  expect(await ask(page, "roles", ROLES)).toBe(BASIC);
  expect(await ask(page, "disabledRoles", ["base", "buttonText", "highlight", "text", "windowText", "accent"])).toBe(BASIC_DISABLED);
  // A card filled with the highlight and labelled in highlightedText, and a
  // `Palette {}` nobody gave a colour.
  expect(await ask(page, "drawn")).toEqual(["#0066ff", "#090909", "#0066ff", "#ffffff"]);
});

test("in a dark scheme a plain item's palette is Basic's dark one", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "itempalette");
  expect(await ask(page, "roles", ["highlight", "highlightedText", "window", "windowText"])).toBe(
    "highlight:#0d69f2 highlightedText:#fdfdfd window:#000000 windowText:#d4d6d8",
  );
  // A `ColorGroup {}` nobody gave a colour follows the scheme as well.
  expect(await ask(page, "groupRoles", ["highlight", "window"])).toBe("highlight:#0d69f2 window:#000000");
});

test("with Fusion imported, a plain item's palette is Fusion's, and so is a button's", async ({ page }) => {
  await open(page, "itempalettefusion");
  expect(await ask(page, "roles", ROLES)).toBe(FUSION);
  expect(await ask(page, "buttonRoles", ["button", "buttonText", "highlight", "window"])).toBe(
    "button:#efefef buttonText:#000000 highlight:#308cc6 window:#efefef",
  );
  // A `ColorGroup {}` and a `Palette {}` nobody gave a colour are the style's too.
  expect(await ask(page, "bareRoles", ["button", "highlight", "window"])).toBe(
    "button:#efefef/#efefef highlight:#308cc6/#308cc6 window:#efefef/#efefef",
  );
});
