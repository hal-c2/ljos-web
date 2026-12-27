// Accessible: what an item is to someone who does not see it. A page says
// that with ARIA attributes on the item's element, and so does this: what
// reads the page aloud reads a QML program as it reads any other.
import { defineType, derived, effect, QtObject, slot } from "../object.ts";
import type { Dynamic, QmlType, QObject } from "../object.ts";

// What gives a control's role or name from the control.
type Says = number | string | ((item: Dynamic) => unknown);
interface Spoken {
  role: Says | undefined;
  name: Says | undefined;
  state: string | undefined;
  description: Says | undefined;
}

// What `aria` gives and `show` writes: role, name, description, ignored,
// labelled by, level, current, value now, least and most, whether it is
// disabled, and then one value for each of `states`. What is not given is
// not said.
type Said = string | null | undefined;
type Attributes = readonly [
  role?: Said,
  name?: unknown,
  description?: unknown,
  ignored?: Said,
  labelledBy?: Said,
  level?: Said,
  current?: Said,
  now?: Said,
  min?: Said,
  max?: Said,
  disabled?: Said,
  ...told: Said[],
];
type Value = [now: string, min: string, max: string];
const NO_VALUE = [null, null, null] as const;

// prettier-ignore
export const Role = {
  NoRole: 0, TitleBar: 1, MenuBar: 2, ScrollBar: 3, Grip: 4, Sound: 5, Cursor: 6, Caret: 7, AlertMessage: 8,
  Window: 9, Client: 10, PopupMenu: 11, MenuItem: 12, ToolTip: 13, Application: 14, Document: 15, Pane: 16,
  Chart: 17, Dialog: 18, Border: 19, Grouping: 20, Separator: 21, ToolBar: 22, StatusBar: 23, Table: 24,
  ColumnHeader: 25, RowHeader: 26, Column: 27, Row: 28, Cell: 29, Link: 30, HelpBalloon: 31, Assistant: 32,
  List: 33, ListItem: 34, Tree: 35, TreeItem: 36, PageTab: 37, PropertyPage: 38, Indicator: 39, Graphic: 40,
  StaticText: 41, EditableText: 42, Button: 43, PushButton: 43, CheckBox: 44, RadioButton: 45, ComboBox: 46,
  ProgressBar: 48, Dial: 49, HotkeyField: 50, Slider: 51, SpinBox: 52, Canvas: 53, Animation: 54, Equation: 55,
  ButtonDropDown: 56, ButtonMenu: 57, ButtonDropGrid: 58, Whitespace: 59, PageTabList: 60, Clock: 61,
  Splitter: 62, LayeredPane: 128, Terminal: 129, Desktop: 130, Paragraph: 131, WebDocument: 132, Section: 133,
  Notification: 134, Switch: 135, ColorChooser: 1028, Footer: 1038, Form: 1040, Heading: 1044, Note: 1051,
  ComplementaryContent: 1068, BlockQuote: 1073, UserRole: 65535,
  // Ljós's own, which Qt's Accessible has not, at the numbers native Ljós
  // gives them (ljos_a11y): a page's landmarks, and a dialog that alerts.
  AlertDialog: 0xf000, Banner: 0xf001, Main: 0xf002, Navigation: 0xf003, ContentInfo: 0xf004, Search: 0xf005,
};

// The roles ARIA has a word for. One it has none for is left unsaid: what
// the element holds is read as it is.
// prettier-ignore
const ARIA: Record<number, string | undefined> = {
  [Role.MenuBar]: "menubar", [Role.ScrollBar]: "scrollbar", [Role.AlertMessage]: "alert", [Role.PopupMenu]: "menu",
  [Role.MenuItem]: "menuitem", [Role.ToolTip]: "tooltip", [Role.Application]: "application",
  [Role.Document]: "document", [Role.Dialog]: "dialog", [Role.Grouping]: "group", [Role.Separator]: "separator",
  [Role.ToolBar]: "toolbar", [Role.StatusBar]: "status", [Role.Table]: "table", [Role.ColumnHeader]: "columnheader",
  [Role.RowHeader]: "rowheader", [Role.Row]: "row", [Role.Cell]: "cell", [Role.Link]: "link", [Role.List]: "list",
  [Role.ListItem]: "listitem", [Role.Tree]: "tree", [Role.TreeItem]: "treeitem", [Role.PageTab]: "tab",
  [Role.PropertyPage]: "tabpanel", [Role.Graphic]: "img", [Role.EditableText]: "textbox", [Role.Button]: "button",
  [Role.CheckBox]: "checkbox", [Role.RadioButton]: "radio", [Role.ComboBox]: "combobox",
  [Role.ProgressBar]: "progressbar", [Role.Dial]: "slider", [Role.Slider]: "slider", [Role.SpinBox]: "spinbutton",
  [Role.Equation]: "math", [Role.ButtonDropDown]: "button", [Role.ButtonMenu]: "button", [Role.PageTabList]: "tablist",
  [Role.Paragraph]: "paragraph", [Role.WebDocument]: "document", [Role.Notification]: "status", [Role.Switch]: "switch",
  [Role.Footer]: "contentinfo", [Role.Form]: "form", [Role.Heading]: "heading", [Role.Note]: "note",
  [Role.ComplementaryContent]: "complementary", [Role.BlockQuote]: "blockquote",
  // A splitter is what ARIA calls a focusable separator: one that moves,
  // and says where it is between its ends (a window splitter).
  [Role.Splitter]: "separator",
  // A section is a part of the page, as ARIA's region is: a named one is a
  // landmark a reader can go to, as Core-AAM maps it.
  [Role.Section]: "region",
  // A window's client area is what is inside its frame, between its
  // header and its footer: what the window is for, which is ARIA's
  // main. A page has one, as a window has one client area.
  [Role.Client]: "main",
  [Role.AlertDialog]: "alertdialog", [Role.Banner]: "banner", [Role.Main]: "main", [Role.Navigation]: "navigation",
  [Role.ContentInfo]: "contentinfo", [Role.Search]: "search",
};

const Polite = 0;
const Assertive = 1;

// What is announced is put where a reader listens: one place for all.
let live: HTMLDivElement | undefined;
function announce(message: unknown, politeness?: unknown): void {
  if (!live) {
    live = document.createElement("div");
    live.style.cssText = "position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);";
    document.body.append(live);
  }
  live.setAttribute("aria-live", politeness === Assertive ? "assertive" : "polite");
  live.textContent = String(message);
}

// The item's element says where it is found by another's `labelledBy`.
// An id no element of the page has: a prerendered page holds those its
// own count gave, and this one starts again from nothing.
let count = 0;
const fresh = (node: Element): string => {
  let id: string;
  do id = `qq-accessible-${++count}`;
  while (node.ownerDocument?.getElementById(id));
  return id;
};
const named = (item: QObject | null | undefined): string | null => (item?.$node ? (item.$node.id ||= fresh(item.$node)) : null);

// What a control is to a reader when its author says nothing: a role by
// its type and a name from its text or title, as native Ljós has them. A
// derived type says its own role over its base's, and keeps the base's
// name unless it says one: a `TabButton` is a tab named as any button is.
// `role` is a role's name, or what gives the number for an item; `name`
// what gives the name; `state` how the control's own `checked` is said:
// "checked" for one that checks, "selected" for a tab, which ARIA has
// selected rather than checked; `description` what gives the description,
// which only a type of an app's own has (`ljos::accessible`).
const spoken = new Map<QmlType, Spoken>();
export function speaks(Type: QmlType, role?: Says, name?: Says, state?: string, description?: Says): void {
  spoken.set(Type, { role: (Role as Record<string, number | undefined>)[role as string] ?? role, name, state, description });
}

// What the most derived of the item's types that has something gives.
function nearest<T>(item: QObject | null | undefined, of: (Type: QmlType) => T | undefined): T | undefined {
  const chain = item?.$type?.chain;
  for (let i = (chain?.length ?? 0) - 1; i >= 0; i--) {
    const value = of(chain![i]!);
    if (value !== undefined) return value;
  }
  return undefined;
}

// The ARIA word for a type whose role ARIA reads otherwise than Qt does:
// a swipe view is Qt's page tab list, but its pages are no tabs, and
// ARIA asks a tab list for tabs; to ARIA it is a group of them. Its
// `Accessible.role` still reads as Qt's, and one its author gives is said.
const written = new Map<QmlType, string>();
export function writes(Type: QmlType, word: string): void {
  written.set(Type, word);
}

function said(item: QObject | null | undefined, what: keyof Spoken): unknown {
  const value = nearest(item, (Type) => spoken.get(Type)?.[what]);
  return typeof value === "function" ? value(item as Dynamic) : value;
}

// The role an object is given by its type, for a popup's item by its popup.
export const roleOf = (object: QObject | null | undefined): unknown => said(object, "role") ?? Role.NoRole;

// A button's text, as it is said: `&` marks the next character as its
// mnemonic and goes, `&&` is one `&`, and a last `&` stays.
export const unmarked = (text: unknown): string => String(text ?? "").replace(/&(.)/gs, "$1");

// What a control that checks or is selected says when its author does
// not: whether it can be, whether it is and, checked, whether it is partly.
const OWN: Record<string, Record<string, string | true> | undefined> = {
  checked: { checkable: "checkable", checked: "checked", checkStateMixed: "checkState" },
  selected: { selectable: true, selected: "checked" },
};
function ofControl(item: Dynamic, name: string): boolean {
  const from = OWN[said(item, "state") as string]?.[name];
  if (from === undefined) return false;
  if (from === true) return true;
  if (from === "checkState") return item.checkState === 1;
  return Boolean(item[from]);
}

// A state is said of an item that is in it, or that says it can be. Its
// attribute is its name, as ARIA writes one.
const states: readonly (readonly [name: string, able?: string])[] = [
  ["checked", "checkable"],
  ["pressed"],
  ["selected", "selectable"],
  ["readOnly"],
  ["multiLine"],
  // Ljós's own, which Qt's Accessible has not: what opens says whether it
  // is open, and what is modal says so.
  ["expanded", "expandable"],
  ["modal"],
];

// Where Qt's words and ARIA's part. ARIA allows `aria-checked` on few
// roles: a button that checks is a toggle, said with `aria-pressed`, and
// a menu item that checks is a role of its own. A heading has a level,
// which Qt's roles do not carry: an author gives it as the heading's own
// `headingLevel` property, and one no author gives is ARIA's own
// default. A name on an element with no role is no name to ARIA, so a
// named item whose role says nothing is a named group, as native Ljós
// tells it. A control of a value says it and where it lies, as Qt's
// value interface does; a slider or scroll bar with none to say is no
// slider to ARIA, which asks one of it, and is a group too. Nor is a
// picture nobody names (by its name or another's text) an image: ARIA
// asks an image for a name, and one with none says nothing. ARIA has no
// selected list item: the one chosen is its list's current; nor a
// selected link: the one chosen is the page the reader is on. A progress
// bar under way at a pace it cannot tell has no value to say, as ARIA
// asks of one. A combo box always says whether it is open.
const HEADING_LEVEL = "2";
export function levelOf(item: Dynamic | null): string {
  const level = Number(item?.headingLevel);
  return Number.isInteger(level) && level >= 1 ? String(level) : HEADING_LEVEL;
}
const VALUED = new Set(["slider", "spinbutton", "progressbar", "scrollbar", "separator"]);
const OWES_VALUE = new Set(["slider", "scrollbar"]);
// A value and the ends it lies between, when all three are numbers.
function between(now: number, from: number, to: number): Value | null {
  const value = [now, Math.min(from, to), Math.max(from, to)];
  return value.every(Number.isFinite) ? (value.map(String) as Value) : null;
}
// A splitter says where it is as a slider's handle does, by its own
// `value`, `minimumValue` and `maximumValue`, or by its view's
// `SplitHandle`; a separator that does not move says nothing.
function splitterValue(item: Dynamic): Value | null {
  const handle = item.$attached?.SplitHandle as Dynamic | undefined;
  const of = (name: string) => Number(name in item ? item[name] : handle?.[name]);
  return between(of("value"), of("minimumValue"), of("maximumValue"));
}
function valueOf(item: Dynamic | null, role: string | null): Value | null {
  if (role === null || !VALUED.has(role) || !item) return null;
  if (role === "separator") return splitterValue(item);
  if (role === "progressbar" && item.indeterminate) return null;
  const value = between(Number(item.value), Number(item.from), Number(item.to));
  if (value || role !== "scrollbar") return value;
  // A scroll bar's value is how far along it is, of all it can go.
  const [position, size] = [Number(item.position), Number(item.size)];
  return between(Math.round((100 * position) / (size >= 1 ? Infinity : 1 - size)), 0, 100);
}
function worded(
  item: Dynamic | null,
  role: string | null,
  name: unknown,
  labelled: boolean,
  told: (string | null)[],
  value: Value | null,
): [role: string | null, level: string | null, current: string | null] {
  const at = (state: string) => states.findIndex(([own]) => own === state);
  const checked = told[at("checked")] ?? null;
  if (role === "button" && checked !== null) {
    told[at("pressed")] = checked;
    told[at("checked")] = null;
  }
  if (role === "menuitem" && checked !== null) role = "menuitemcheckbox";
  let current: string | null = null;
  if (role === "listitem" || role === "link") {
    if (told[at("selected")] === "true") current = role === "link" ? "page" : "true";
    told[at("selected")] = null;
  }
  // ARIA asks a combo box whether it is open. One whose author does not
  // say is open while its popup shows, and one with no popup is shut.
  if (role === "combobox") told[at("expanded")] ??= String(Boolean((item?.popup as Dynamic | null | undefined)?.visible));
  if (role !== null && OWES_VALUE.has(role) && !value) role = null;
  if (role === "img" && !name && !labelled) role = null;
  if (!role && name) role = "group";
  return [role, role === "heading" ? levelOf(item) : null, current];
}

// A heading that is one of HTML's (tags.js) says its level by being the
// element of it, which it stays as the level changes; ARIA says only
// what no element can, a level past 6 on an `h6`. A heading that is a
// `div` (one in another, or moved into one) says its level with ARIA.
// Which it is, is asked of the element written to, as it is written.
function spokenLevel(node: Element, level: unknown): unknown {
  return level && /^h[1-6]$/.test(node.localName) && Number(level) <= 6 ? null : level;
}

// Whether anything inside an item is told to a reader, which is what is
// shown and has a role or a name, as in native Ljós's tree.
const holds = (item: Dynamic): boolean =>
  (item.children as Dynamic[]).some((child) => {
    const self = child.$attached?.Accessible as Dynamic | undefined;
    return child.visible && ((!self?.ignored && (self ? self.role || self.name : roleOf(child) || said(child, "name"))) || holds(child));
  });

// The attributes of an item's element, from its `Accessible` object when it
// has one and from what its type says when it does not. A state the author
// set is theirs; one they did not is the control's.
function aria(self: Dynamic | null, item: Dynamic): Attributes {
  // An ignored item is left out and what is inside it stays, as in native
  // Ljós and Qt. `aria-hidden` takes out all an element holds, so it is for
  // one that holds nothing that is told: its words and its pictures are in
  // no native tree either. One that holds something is no more than a box
  // to a reader, whatever its element is.
  if (self?.ignored && (self.$track(), holds(item))) return ["none"];
  const own = (name: string) => (self && slot(self, name)!.explicit() ? Boolean(self[name]) : ofControl(item, name));
  const name = self ? self.name : (said(item, "name") ?? "");
  const told = states.map(([state, able]) =>
    own(state) || (able && own(able)) ? (state === "checked" && own("checkStateMixed") ? "mixed" : String(own(state))) : null,
  );
  const typed = self && slot(self, "role")!.explicit() ? undefined : nearest(item, (Type) => written.get(Type));
  const asked = self?.searchEdit ? "searchbox" : (typed ?? ARIA[(self ? self.role : roleOf(item)) as number] ?? null);
  const value = valueOf(item, asked);
  const labelledBy = named(self?.labelledBy as QObject | null | undefined);
  const [role, level, current] = worded(item, asked, name, Boolean(labelledBy), told, value);
  // What takes no input says so, as native Ljós does: `enabled` reads
  // false inside what is disabled too. Something no role names is not
  // a control to say it of.
  const disabled = role !== null && item.enabled === false ? "true" : null;
  return [
    role,
    name,
    self ? self.description : (said(item, "description") ?? ""),
    self?.ignored ? "true" : null,
    labelledBy,
    level,
    current,
    ...(value ?? NO_VALUE),
    disabled,
    ...told,
  ];
}

// The attribute each of `Attributes` is written to, in their order.
const LEVEL = "aria-level";
// prettier-ignore
const attributes: readonly string[] = [
  "role", "aria-label", "aria-description", "aria-hidden", "aria-labelledby", LEVEL, "aria-current",
  "aria-valuenow", "aria-valuemin", "aria-valuemax", "aria-disabled", ...states.map(([state]) => `aria-${state.toLowerCase()}`),
];
// An element that is something to a reader by itself (tags.js) was made for
// a role the item no longer has when none is said on it: it is a box then.
// These are none, or stay what they are to a browser that can focus them.
const PLAIN = /^(div|label|a|button|input|textarea)$/;
function show(node: Element, said: Attributes): void {
  attributes.forEach((name, at) => {
    const value =
      name === LEVEL ? spokenLevel(node, said[at])
      : at || said[0] || PLAIN.test(node.localName) ? said[at]
      : "none";
    if ((value ?? "") === "") node.removeAttribute(name);
    else node.setAttribute(name, value as string);
  });
}

// Where an item's saying goes: on its element, but a text box's is
// its field — the form element inside it is what a reader edits,
// and a name on the box around it names that, not this. The field
// may be made after the item is (a control's content), so where
// the saying goes is asked for as it is shown, and a saying shown
// on the box moves to the field when the field stands. ARIA lets a
// text field be a combo box or a spin box as well, so one whose author
// says it is says that on its own field; a control of either kind that
// only has a field inside it is what is around that field.
function shower(item: Dynamic): (attributes: Attributes | null) => void {
  let shown: Element | null = null;
  return (attributes) => {
    if (!attributes) return;
    const role = attributes[0];
    const box = role === "textbox" || role === "searchbox";
    const field =
      box || role === "combobox" || role === "spinbutton"
        ? ((item.$input as Element | null | undefined) ?? (box && item.$node?.querySelector?.("input.qq-edit, textarea.qq-edit")))
        : null;
    const node = field || item.$node;
    if (!node) return;
    if (shown && shown !== node) show(shown, []);
    shown = node;
    show(node, attributes);
  };
}

// A control whose type says what it is says it on its element, before
// anything asks for its `Accessible` object; once something has, that
// object says it.
export function described(object: QObject): void {
  const item = object as Dynamic;
  const node = item.$node;
  if (!node || nearest(item, (Type) => spoken.get(Type)?.role) === undefined) return;
  effect(
    (): Attributes | null => (item.$attached?.Accessible ? null : aria(null, item)),
    shower(item),
  );
}

const AccessibleAttached = defineType("AccessibleAttached", QtObject, {
  properties: {
    // Derived: what the author gives is the first assignment.
    role: derived((self) => roleOf(self.$props.$attachee)),
    name: derived((self) => said(self.$props.$attachee, "name") ?? ""),
    description: derived((self) => said(self.$props.$attachee, "description") ?? ""),
    id: "",
    ignored: false,
    labelledBy: null as QObject | null,
    labelFor: null as QObject | null,
    checkable: false,
    checked: false,
    editable: false,
    focusable: false,
    focused: false,
    multiLine: false,
    readOnly: false,
    selected: false,
    selectable: false,
    expandable: false,
    expanded: false,
    modal: false,
    pressed: false,
    checkStateMixed: false,
    defaultButton: false,
    passwordEdit: false,
    selectableText: false,
    searchEdit: false,
  },
  // The actions are asked for by what reads the page; a browser asks for
  // them by clicking, which the item hears as it hears any click.
  signals: [
    "pressAction",
    "toggleAction",
    "increaseAction",
    "decreaseAction",
    "scrollUpAction",
    "scrollDownAction",
    "scrollLeftAction",
    "scrollRightAction",
    "previousPageAction",
    "nextPageAction",
  ],
  enums: { ...Role, Polite, Assertive },
  methods: {
    announce,
    setIgnored(ignored: unknown) {
      slot(this, "ignored").write(Boolean(ignored));
    },
    // The text of what is marked up, as it is read.
    stripHtml(html: unknown): string {
      return new DOMParser().parseFromString(String(html), "text/html").body.textContent ?? "";
    },
    // The browser tells of an element's changes itself.
    valueChanged() {},
    cursorPositionChanged() {},
  },
  setup(self, props) {
    const attachee = props.$attachee as Dynamic | undefined;
    const node = attachee?.$node;
    if (!node) return;
    // An item a script is the first to say something of is told from now
    // on, which what is around it and left out asked before (`holds`).
    for (let up = attachee!.$parent; up; up = up.$parent) up.$attached?.Accessible?.$touch((version) => version + 1);
    effect(
      () => aria(self as unknown as Dynamic, attachee!),
      shower(attachee!),
    );
    // What an item is the label for is labelled by it. A label that is a
    // `label` (tags.js) is the label of the field it labels, when that
    // has one: a press on the label puts the reader in the field.
    // The field is read with the item it is in, where a change of either
    // is tracked: the apply only writes.
    effect(
      () => {
        const target = self.labelFor as Dynamic | null;
        return [target?.$node ?? null, (target?.$input as Element | null | undefined) ?? null] as const;
      },
      ([labelled, field]) => {
        labelled?.setAttribute("aria-labelledby", named(attachee)!);
        if (node.localName !== "label") return;
        const input = field ?? labelled?.querySelector?.("input.qq-edit, textarea.qq-edit") ?? null;
        if (input) node.setAttribute("for", (input.id ||= fresh(input)));
        else node.removeAttribute("for");
      },
    );
  },
});

// `Accessible.announce(...)` is said of the type as well as of an item,
// and the exported type says so.
export const Accessible = Object.assign(
  defineType("Accessible", QtObject, {
    enums: { ...Role, Polite, Assertive },
    attached: AccessibleAttached,
  }),
  { announce },
);
