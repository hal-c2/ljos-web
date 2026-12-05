// TextInput, TextEdit: text the user edits. The editing is the browser's: an
// `<input>` and a `<textarea>` bring the caret, the selection, the clipboard,
// undo and the input methods. What QML reads of them (the text, where the
// cursor is, how large the text is) is kept as properties.
import { $string, defineType, derived, effect, flush, kinds, native, onChange, settle as settleAll, slot, typed } from "../object.ts";
import { color, css } from "./color.ts";
import { lazy, rules, sized } from "./compute.ts";
import { speaks } from "./Accessible.ts";
import { forceActiveFocus, MouseFocusReason, setFocus } from "./focus.ts";
import { advance, capitalized, describe, dress, font, fonts, metrics, overhang } from "./font.ts";
import { Item } from "./Item.js";
import { alignment } from "./LayoutMirroring.ts";
import { AltModifier, ControlModifier, Key, LeftButton, MetaModifier, ShiftModifier } from "./keycodes.ts";
import { CancelGrabExclusive, pressTaken, receive } from "./pointer.js";
import { offsetOf, plain, pointOf, wordAt } from "./richedit.js";
import { arrive, clothe, elements, markupInert, mightBeRichText, survey } from "./richtext.js";
import { anchorUnder, arrange, leading, linkAt } from "./Text.js";
import { listen } from "./tags.js";
import { untrack } from "#kernel";

rules(`
.qq-edit {
  position: absolute; box-sizing: border-box; margin: 0; padding: 0; border: 0; border-radius: 0; outline: 0;
  background: none; appearance: none; resize: none; overflow: hidden;
}
.qq-edit::selection, .qq-chosen ::selection { background: var(--qq-selection); color: var(--qq-selected); }
`);

const MANY = 2147483647;
// What of the page's own takes its own presses.
const NATIVE = "input,textarea,select,button,[contenteditable]";
const ALIGNS = { 1: "left", 2: "right", 4: "center", 8: "justify" };
const CAPITALS = ["", "uppercase", "lowercase", "", "capitalize"];

// `Qt.ImhDigitsOnly` and the like, as the keyboard a touch screen shows.
const KEYBOARDS = [
  [0x10000, "numeric"],
  [0x20000, "decimal"],
  [0x100000, "tel"],
  [0x200000, "email"],
  [0x400000, "url"],
];

const string = (self) => String(self.text ?? "");

// The properties and the listeners the two share. `changed` is called when
// the user has changed the text; `home` says where the cursor goes when the
// program does: to the end in a TextInput, to the start in a TextEdit.
function editor(self, field, { changed, home, finished, rich = () => false }) {
  field.className = "qq-edit";
  self.$node.append(field);
  // The field itself, for whoever moves the focus about.
  self.$input = field;
  // While a TextEdit shows rich text the field is put away: what is selected
  // is the TextEdit's own (`$press`).
  const state = (self.$edit = { field, rich, font: lazy(self, () => describe(self.font)) });

  // Where an input method began composing, while it is: Qt keeps what it
  // composes out of `text` and the selection until it is committed, so
  // the properties stay what they were then (#318).
  let composed = null;

  // What the field says of its selection, as the properties.
  const sync = () => {
    if (composed) return false;
    const start = field.selectionStart ?? 0;
    const end = field.selectionEnd ?? 0;
    const first = slot(self, "selectionStart").write(start);
    const last = slot(self, "selectionEnd").write(end);
    const cursor = slot(self, "cursorPosition").write(field.selectionDirection === "backward" ? start : end);
    return first || last || cursor;
  };
  const settle = () => void (sync() && flush());
  state.sync = sync;
  // A key that moves the cursor here and now, as Qt's do, rather than
  // after the press as the browser would. With `extend` the selection
  // still begins where it began.
  state.move = (cursor, extend) => {
    const backward = field.selectionDirection === "backward";
    const anchor = extend ? (backward ? field.selectionEnd : field.selectionStart) : cursor;
    field.setSelectionRange(Math.min(anchor, cursor), Math.max(anchor, cursor), cursor < anchor ? "backward" : "forward");
    settle();
  };
  // A change the program makes to the text and to the selection at once.
  state.put = (text, start, end, backward) => {
    field.value = text;
    field.setSelectionRange(start, end, backward ? "backward" : "forward");
    slot(self, "text").write(field.value);
    sync();
    flush();
  };

  // A validator turns down what the user types, not what the program sets,
  // so the field is put back as it was before the keystroke.
  let before = null;
  const taken = () => ({ text: field.value, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection });
  field.addEventListener("beforeinput", () => void (composed || (before = taken())));
  // What the user typed, or an input method committed: the text, once.
  const typed = () => {
    if (before && self.validator?.$validate(field.value) === 0) {
      field.value = before.text;
      field.setSelectionRange(before.start, before.end, before.direction);
      return;
    }
    slot(self, "text").write(field.value);
    sync();
    flush();
    changed?.();
  };
  field.addEventListener("input", (event) => {
    // Still being composed: the preedit text, not the text.
    if (composed || event.isComposing) return;
    // The input that follows the end of a composition (as Safari sends
    // it) says again what the end has given the text.
    if (field.value === string(self)) return;
    typed();
  });
  for (const name of ["select", "selectionchange", "keyup", "mouseup"]) field.addEventListener(name, settle);
  // What an input method is composing, not yet committed: the field holds
  // it as it is composed, the properties hold it as `preeditText`.
  const composing = (text) => void (slot(self, "preeditText").write(text) && flush());
  field.addEventListener("compositionstart", () => {
    before = taken();
    composed = before;
  });
  field.addEventListener("compositionupdate", (event) => composing(event.data ?? ""));
  field.addEventListener("compositionend", () => {
    composed = null;
    composing("");
    if (field.value !== string(self)) typed();
    else settle();
  });

  // `selectByMouse: false`: a drag moves the cursor and selects nothing.
  let pressed = false;
  field.addEventListener("mousedown", () => void (pressed = true));
  field.addEventListener("mouseup", () => void (pressed = false));
  field.addEventListener("mousemove", (event) => {
    if (!pressed || event.buttons === 0 || self.selectByMouse) return;
    const cursor = field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd;
    if (field.selectionStart !== field.selectionEnd) field.setSelectionRange(cursor, cursor);
  });
  field.addEventListener("dblclick", () => {
    if (self.selectByMouse) return;
    field.setSelectionRange(field.selectionEnd, field.selectionEnd);
    settle();
  });

  // Which item has focus is decided as for any item (focus.ts). The field
  // has the browser's while its item has active focus, and when the user
  // puts the browser's in the field, the item is given it.
  field.addEventListener("focus", () => {
    if (!self.$active) forceActiveFocus(self);
    sync();
    settleAll();
  });
  field.addEventListener("blur", () => {
    // A page that is left altogether gives the field its focus back when it
    // is returned to: the item keeps its own meanwhile. So does a TextEdit
    // whose text turns rich: the field is put away, not left.
    if (self.$active && document.hasFocus() && !untrack(rich)) setFocus(self, false);
    sync();
    settleAll();
    finished();
  });
  // A press beside the text, inside the item, is a press on the item. So is
  // one on what lies over the field and takes no press, as a style's
  // placeholder does: in Qt a Text passes a press on to what is under it.
  // A heading's element is another as its level changes (tags.js): the
  // listener goes with it.
  listen(self, "mousedown", (event) => {
    if (!self.activeFocusOnPress || !self.enabled || event.defaultPrevented) return;
    const { target } = event;
    if (target !== self.$node) {
      if (field.contains(target) || pressTaken()) return;
      // A field or a button of the page's own inside this one has it.
      const native = target.closest?.(NATIVE);
      if (native && self.$node.contains(native)) return;
    }
    event.preventDefault();
    if (rich()) forceActiveFocus(self, MouseFocusReason);
    else field.focus();
  });
  effect(
    () => Boolean(self.activeFocus) && !rich(),
    (wanted) => {
      if (wanted === (document.activeElement === field)) return;
      // `focus: true` on a field that is not in the page yet.
      if (!field.isConnected) return void (wanted && queueMicrotask(() => self.$active && field.focus()));
      // The listeners read what they like: they are run, not kept up to date.
      untrack(() => (wanted ? field.focus() : field.blur()));
    },
  );

  onChange(self, "cursorPosition", () => {
    if (untrack(rich)) return;
    const wanted = self.cursorPosition;
    // What the field said is not something to tell it.
    if (wanted === (field.selectionDirection === "backward" ? field.selectionStart : field.selectionEnd)) return;
    // Qt ignores a position outside the text.
    if (Number.isInteger(wanted) && wanted >= 0 && wanted <= field.value.length) field.setSelectionRange(wanted, wanted);
    sync();
  });

  effect(
    () => string(self),
    (text) => {
      if (field.value === text) return;
      field.value = text;
      const cursor = home(text);
      field.setSelectionRange(cursor, cursor);
      sync();
    },
  );

  effect(
    () => ({
      font: state.font(),
      color: css(self.color),
      selection: css(self.selectionColor),
      selected: css(self.selectedTextColor),
      align: ALIGNS[self.effectiveHorizontalAlignment] ?? "left",
      capitals: CAPITALS[self.font.capitalization] ?? "",
      readOnly: Boolean(self.readOnly),
      enabled: Boolean(self.enabled),
      hints: self.inputMethodHints,
    }),
    (next) => {
      const style = field.style;
      dress(style, next.font);
      style.lineHeight = `${metrics(next.font).height}px`;
      style.color = next.color;
      style.caretColor = next.color;
      style.setProperty("--qq-selection", next.selection);
      style.setProperty("--qq-selected", next.selected);
      style.textAlign = next.align;
      style.textTransform = next.capitals;
      field.readOnly = next.readOnly;
      // A field that is not enabled is not there for the mouse: a press on
      // it is for what is under it, as the text of a combo box is.
      style.pointerEvents = next.enabled ? "" : "none";
      field.inputMode = KEYBOARDS.find(([hint]) => next.hints & hint)?.[1] ?? "";
      field.autocapitalize = next.hints & 0x4 ? "off" : "";
      field.spellcheck = !(next.hints & 0x40);
    },
  );
}

// Where the selection is after `count` characters went in (or, negative,
// came out) at `position`.
const moved = (index, position, count) =>
  count >= 0 ? (index >= position ? index + count : index) : index <= position ? index : Math.max(index + count, position);

const methods = {
  selectAll() {
    this.select(0, this.$edit.field.value.length);
  },
  // From `start` to `end`: the cursor is at `end`, which may come first.
  select(start, end) {
    const { field, sync } = this.$edit;
    const length = field.value.length;
    if (!(start >= 0 && end >= 0 && start <= length && end <= length)) return;
    field.setSelectionRange(Math.min(start, end), Math.max(start, end), end < start ? "backward" : "forward");
    if (sync()) flush();
  },
  deselect() {
    const cursor = this.cursorPosition;
    this.select(cursor, cursor);
  },
  clear() {
    this.$edit.put("", 0, 0);
  },
  insert(position, text) {
    const { field, put } = this.$edit;
    const whole = field.value;
    if (!(position >= 0 && position <= whole.length)) return;
    const added = String(text);
    const at = (index) => moved(index, position, added.length);
    put(
      whole.slice(0, position) + added + whole.slice(position),
      at(field.selectionStart),
      at(field.selectionEnd),
      field.selectionDirection === "backward",
    );
  },
  remove(start, end) {
    const { field, put } = this.$edit;
    const whole = field.value;
    const from = Math.max(Math.min(start, end), 0);
    const to = Math.min(Math.max(start, end), whole.length);
    if (!(from < to)) return;
    const at = (index) => moved(index, from, from - to);
    put(
      whole.slice(0, from) + whole.slice(to),
      at(field.selectionStart),
      at(field.selectionEnd),
      field.selectionDirection === "backward",
    );
  },
  getText(start, end) {
    return string(this).slice(Math.min(start, end), Math.max(start, end));
  },
};

const MOVES = [Key.Key_Left, Key.Key_Right, Key.Key_Home, Key.Key_End];
const LINES = [Key.Key_Up, Key.Key_Down, Key.Key_PageUp, Key.Key_PageDown];
const ERASES = [Key.Key_Backspace, Key.Key_Delete];
// Select all, copy, paste, cut, undo, redo.
const COMMANDS = [..."ACVXZY"].map((letter) => letter.charCodeAt(0));
const [SELECT_ALL, COPY] = COMMANDS;

// Whether a key is one the field itself does something with, as Qt's does:
// it is accepted, and what the browser does with it is what was done. Any
// other is offered to the items the field is in. `Keys` handlers of the
// field come before this, and one that accepts the key keeps it from the
// field.
function edits(self, event, lines) {
  const { key, modifiers } = event;
  if (modifiers & (ControlModifier | MetaModifier)) {
    if (MOVES.includes(key) || ERASES.includes(key)) return true;
    return !(modifiers & AltModifier) && COMMANDS.includes(key);
  }
  if (MOVES.includes(key) || (lines && LINES.includes(key))) return true;
  if (self.readOnly) return false;
  if (ERASES.includes(key)) return true;
  // What types a character.
  return event.text !== "" && event.text >= " " && event.text !== "\x7f";
}

const padding = derived((self) => self.padding);

// What the two have in common.
const shared = {
  text: $string,
  font,
  color: typed(kinds.color, color("black")),
  selectionColor: "#000080",
  selectedTextColor: "white",
  horizontalAlignment: 1,
  effectiveHorizontalAlignment: derived(alignment),
  verticalAlignment: 32,
  readOnly: false,
  selectByMouse: true,
  activeFocusOnPress: true,
  inputMethodHints: 0,
  // What an input method is composing and has not committed (Qt's).
  preeditText: "",
  cursorPosition: 0,
  selectionStart: 0,
  selectionEnd: 0,
  selectedText: derived((self) => string(self).slice(self.selectionStart, self.selectionEnd)),
  length: derived((self) => string(self).length),
  padding: 0,
  leftPadding: padding,
  topPadding: padding,
  rightPadding: padding,
  bottomPadding: padding,
};

const ALIGNMENTS = {
  AlignLeft: 1,
  AlignRight: 2,
  AlignHCenter: 4,
  AlignJustify: 8,
  AlignTop: 32,
  AlignBottom: 64,
  AlignVCenter: 128,
};

// How far down the room the text starts: `verticalAlignment`.
const dropped = (align, room) => (align === 64 ? room : align === 128 ? room / 2 : 0);

// What an echo mode shows of the text.
function displayed(self) {
  const text = string(self);
  const mode = self.echoMode;
  if (mode === 1) return "";
  if (mode === 2 || (mode === 3 && !self.activeFocus)) return String(self.passwordCharacter).repeat(text.length);
  return text;
}

function line(self) {
  fonts();
  return metrics(self.$edit.font());
}

export const TextInput = defineType("TextInput", Item, {
  properties: {
    ...shared,
    echoMode: 0,
    passwordCharacter: "●",
    maximumLength: 32767,
    validator: null,
    displayText: derived(displayed),
    acceptableInput: derived((self) => (self.validator ? self.validator.$validate(string(self)) === 2 : true)),
    contentWidth: derived((self) => {
      fonts();
      const shown = capitalized(self.displayText, self.font.capitalization);
      const spec = self.$edit.font();
      return advance(spec, shown) + overhang(spec, shown);
    }),
    contentHeight: derived((self) => line(self).height),
    // Qt leaves room for the cursor after the last character.
    implicitWidth: derived((self) => Math.ceil(self.contentWidth) + self.leftPadding + self.rightPadding),
    implicitHeight: derived((self) => self.contentHeight + self.topPadding + self.bottomPadding),
    baselineOffset: derived((self) => {
      const face = line(self);
      const room = self.height - self.topPadding - self.bottomPadding - face.height;
      return self.topPadding + dropped(self.verticalAlignment, room) + face.ascent;
    }),
  },
  resolve: {
    // The text is never longer than `maximumLength`, whoever sets it.
    text: (self, own) => String(own() ?? "").slice(0, Math.max(self.maximumLength, 0)),
  },
  signals: ["accepted", "editingFinished", "textEdited"],
  enums: { ...ALIGNMENTS, Normal: 0, NoEcho: 1, Password: 2, PasswordEchoOnEdit: 3 },
  methods: {
    ...methods,
    $keyPressed(event) {
      const key = event.key;
      if (key === Key.Key_Return || key === Key.Key_Enter) {
        // Said, and left for whatever is around the field, as in Qt.
        if (!this.acceptableInput) return;
        this.accepted();
        this.editingFinished();
        return;
      }
      // An arrow that would leave the text moves nothing: it is for whoever
      // navigates with the arrows, unless it takes a selection away.
      if (key === Key.Key_Left || key === Key.Key_Right) {
        const { selectionStart, selectionEnd, value } = this.$edit.field;
        if (selectionStart === selectionEnd && selectionEnd === (key === Key.Key_Left ? 0 : value.length)) return;
      }
      // Home and End move the cursor as they are pressed: the browser's
      // would move it only after the press, and some systems' not at all.
      if ((key === Key.Key_Home || key === Key.Key_End) && !(event.modifiers & (AltModifier | MetaModifier))) {
        const { field } = this.$edit;
        this.$edit.move(key === Key.Key_Home ? 0 : field.value.length, (event.modifiers & ShiftModifier) !== 0);
        event.accepted = true;
        return true;
      }
      event.accepted = edits(this, event, false);
    },
  },
  setup(self) {
    const field = document.createElement("input");
    // What is typed runs the way it is written (see Text.js).
    field.dir = "auto";
    const finished = () => {
      if (self.acceptableInput) self.editingFinished();
    };
    editor(self, field, { changed: () => self.textEdited(), home: (text) => text.length, finished });
    effect(
      () => {
        const face = line(self);
        const room = self.height - self.topPadding - self.bottomPadding - face.height;
        const mode = self.echoMode;
        return {
          left: self.leftPadding,
          top: self.topPadding + dropped(self.verticalAlignment, room),
          width: Math.max(self.width - self.leftPadding - self.rightPadding, 0),
          height: face.height,
          // The browser has no field that shows nothing: one that hides
          // what is typed is the nearest.
          hidden: mode === 1 || mode === 2 || (mode === 3 && !self.activeFocus),
          most: Math.max(self.maximumLength, 0),
        };
      },
      (next) => {
        const style = field.style;
        style.left = `${next.left}px`;
        style.top = `${next.top}px`;
        style.width = `${next.width}px`;
        style.height = `${next.height}px`;
        field.type = next.hidden ? "password" : "text";
        field.maxLength = next.most;
      },
    );
  },
});

// The font of a TextEdit, with how far apart its tab stops are.
function tabbing(self) {
  return { ...self.$edit.font(), tab: self.tabStopDistance };
}

// The lines of a TextEdit: the browser breaks them in the field, and they
// are broken here too, as Text breaks them, for what the size is.
function laid(self) {
  fonts();
  const spec = tabbing(self);
  const face = metrics(spec);
  const wide = sized(self, "width");
  const limit = wide ? Math.max(self.width - self.leftPadding - self.rightPadding, 0) : Infinity;
  const text = capitalized(string(self), self.font.capitalization);
  const made = arrange(text, spec, limit, wide ? self.wrapMode : 0, 3, MANY, Infinity, face.height, self.effectiveHorizontalAlignment, true);
  made.height = made.count * face.height;
  return made;
}

// Whether a TextEdit shows its text as rich text: it is told the text is,
// or `TextEdit.AutoText` finds it looks it, and it is read only. Rich text
// that is edited is not done: the field edits the markup as plain text.
function richness(self) {
  const format = native(self, "textFormat");
  return Boolean(self.readOnly) && (format === 1 || (format === 2 && mightBeRichText(string(self))));
}

// Rich text laid out as Text lays it out, `limit` wide. The survey is held
// with it, and so the copies of the pictures it made (richtext.js).
function surveyed(self, limit) {
  fonts();
  const font = self.$edit.font();
  const mode = limit === Infinity ? 0 : self.wrapMode;
  const look = { kind: 2, font, line: leading(font, 1, false), pitch: metrics(font).height, limit, mode, most: MANY, elide: 3 };
  const found = survey(string(self), look);
  return { found, look, width: found.width, height: found.height, count: found.lines, ascent: found.ascent };
}

// What the TextEdit counts its characters in: the plain text of what it
// shows, which is what it was given unless that is rich text.
const whole = (self) => self.$edit.plain()?.text ?? string(self);

// Where in the text a point of the page is, as a press or a drag puts the
// cursor there: above the text is its start, below it its end, beside a
// line the end of that line nearest it.
function caretAt(self, point) {
  const content = self.$markup;
  const made = self.$edit.plain();
  const frame = content.getBoundingClientRect();
  if (point.clientY < frame.top) return 0;
  if (point.clientY >= frame.bottom) return made.text.length;
  const x = Math.min(Math.max(point.clientX, frame.left), frame.right - 0.5);
  let node = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const found = document.caretPositionFromPoint(x, point.clientY);
    node = found?.offsetNode;
    offset = found?.offset ?? 0;
  } else {
    const found = document.caretRangeFromPoint?.(x, point.clientY);
    node = found?.startContainer;
    offset = found?.startOffset ?? 0;
  }
  if (node && content.contains(node)) return offsetOf(made, node, offset);
  return x <= frame.left ? 0 : made.text.length;
}

const WRAPS = {
  0: ["pre", "normal", "normal"],
  1: ["pre-wrap", "normal", "normal"],
  3: ["pre-wrap", "normal", "break-all"],
  4: ["pre-wrap", "anywhere", "normal"],
};

export const TextEdit = defineType("TextEdit", Item, {
  properties: {
    ...shared,
    wrapMode: 0,
    tabStopDistance: 80,
    textFormat: 0,
    persistentSelection: false,
    hoveredLink: "",
    selectedText: derived((self) => whole(self).slice(self.selectionStart, self.selectionEnd)),
    length: derived((self) => whole(self).length),
    lineCount: derived((self) => self.$edit.layout().count),
    contentWidth: derived((self) => self.$edit.layout().width),
    contentHeight: derived((self) => self.$edit.layout().height),
    paintedWidth: derived((self) => self.$edit.layout().width),
    paintedHeight: derived((self) => self.$edit.layout().height),
    implicitWidth: derived((self) => self.$edit.natural() + self.leftPadding + self.rightPadding),
    implicitHeight: derived((self) => self.contentHeight + self.topPadding + self.bottomPadding),
    baselineOffset: derived((self) => {
      const room = self.height - self.topPadding - self.bottomPadding - self.contentHeight;
      const ascent = self.$edit.rich() ? self.$edit.layout().ascent : line(self).ascent;
      return self.topPadding + dropped(self.verticalAlignment, room) + ascent;
    }),
  },
  signals: ["editingFinished", "linkActivated", "linkHovered"],
  enums: {
    ...ALIGNMENTS,
    NoWrap: 0,
    WordWrap: 1,
    WrapAnywhere: 3,
    WrapAtWordBoundaryOrAnywhere: 4,
    Wrap: 4,
    PlainText: 0,
    RichText: 1,
    AutoText: 2,
    MarkdownText: 3,
  },
  methods: {
    ...methods,
    // Rich text is selected in its plain text's characters.
    select(start, end) {
      const state = this.$edit;
      if (!state.rich()) return methods.select.call(this, start, end);
      const length = this.length;
      if (!(start >= 0 && end >= 0 && start <= length && end <= length)) return;
      state.choose(start, end);
    },
    selectAll() {
      this.select(0, this.length);
    },
    getText(start, end) {
      return whole(this).slice(Math.min(start, end), Math.max(start, end));
    },
    linkAt(x, y) {
      return this.$edit.rich() ? linkAt(this, x, y, true) : "";
    },
    $keyPressed(event) {
      if (this.$edit.rich()) {
        // Shown, not edited: what is selected can be copied, and all of it
        // selected. The browser copies what the page has selected, which
        // is what is shown selected here.
        const command = event.modifiers & (ControlModifier | MetaModifier) && !(event.modifiers & AltModifier);
        if (command && event.key === SELECT_ALL) {
          this.selectAll();
          event.accepted = true;
          return true;
        }
        event.accepted = Boolean(command && event.key === COPY);
        return;
      }
      const enter = event.key === Key.Key_Return || event.key === Key.Key_Enter;
      event.accepted = enter ? !this.readOnly : edits(this, event, true);
    },
    // A new paragraph at the end.
    append(text) {
      const { field, put } = this.$edit;
      const whole = field.value;
      put(
        whole === "" ? String(text) : `${whole}\n${text}`,
        field.selectionStart,
        field.selectionEnd,
        field.selectionDirection === "backward",
      );
    },
    // Rich text takes a left press, as Qt's does: to select what is
    // dragged over, a word on a double click, and to follow a link that
    // is let go over again with nothing selected. A Flickable around it
    // still sees the press, and takes it once it drags. What was selected
    // when it was pressed (the link last followed, which a press without
    // selectByMouse leaves selected) does not stop it, as in Qt.
    $press(point) {
      const state = this.$edit;
      if (!state.rich() || point.button !== LeftButton) return false;
      state.pressed = anchorUnder(this, point);
      state.had = this.selectionStart !== this.selectionEnd;
      if (this.activeFocusOnPress && this.enabled) forceActiveFocus(this, MouseFocusReason);
      if (!this.selectByMouse) return state.pressed !== null;
      const at = caretAt(this, point);
      if (point.double) {
        const [start, end] = wordAt(whole(this), at);
        state.choose(start, end);
        return true;
      }
      const anchor = point.modifiers & ShiftModifier ? (this.cursorPosition === this.selectionStart ? this.selectionEnd : this.selectionStart) : at;
      state.selecting = anchor;
      state.choose(anchor, at);
      return true;
    },
    $move(point) {
      const state = this.$edit;
      // Text that turned plain meanwhile has no markup to point into.
      if (state.selecting !== null && state.rich()) state.choose(state.selecting, caretAt(this, point));
    },
    $release(point) {
      const state = this.$edit;
      const pressed = state.pressed;
      state.pressed = null;
      state.selecting = null;
      const anchor = state.rich() ? anchorUnder(this, point) : null;
      if (pressed && anchor === pressed && (state.had || this.selectionStart === this.selectionEnd)) {
        // Qt selects the link it follows.
        const mark = state.plain()?.marks.get(anchor);
        if (mark) state.choose(mark.start, mark.end);
        this.linkActivated(anchor.dataset.link);
      }
      state.hover(anchor?.dataset.link ?? "");
    },
    $grab(transition) {
      if (transition !== CancelGrabExclusive) return;
      const state = this.$edit;
      state.pressed = null;
      state.selecting = null;
      state.hover("");
    },
  },
  setup(self) {
    const field = document.createElement("textarea");
    // What is typed runs the way it is written (see Text.js).
    field.dir = "auto";
    const rich = lazy(self, () => richness(self));
    editor(self, field, { home: () => 0, finished: () => self.editingFinished(), rich });
    const state = self.$edit;
    // The nodes rich text is shown in, and its plain text.
    state.plain = lazy(self, () => {
      if (!rich()) return null;
      markupInert();
      const nodes = [...elements(string(self)).childNodes];
      return { ...plain(nodes), nodes };
    });
    state.layout = lazy(self, () => {
      if (!rich()) return laid(self);
      return surveyed(self, sized(self, "width") ? Math.max(self.width - self.leftPadding - self.rightPadding, 0) : Infinity);
    });
    // Apart from the layout, which depends on the width: a binding of
    // `width` may read this one.
    state.natural = lazy(self, () => {
      if (rich()) return surveyed(self, Infinity).width;
      fonts();
      const spec = tabbing(self);
      let width = 0;
      for (const paragraph of capitalized(string(self), self.font.capitalization).split("\n")) {
        width = Math.max(width, advance(spec, paragraph) + overhang(spec, paragraph));
      }
      return width;
    });
    effect(
      () => {
        const height = Math.max(self.height - self.topPadding - self.bottomPadding, 0);
        return {
          left: self.leftPadding,
          top: self.topPadding,
          width: Math.max(self.width - self.leftPadding - self.rightPadding, 0),
          height,
          // The field fills the item, so that a press anywhere in it puts
          // the cursor in the text: the alignment is room above the text.
          above: Math.max(dropped(self.verticalAlignment, height - self.contentHeight), 0),
          wrap: WRAPS[sized(self, "width") ? self.wrapMode : 0] ?? WRAPS[0],
          tab: self.tabStopDistance,
        };
      },
      (next) => {
        const style = field.style;
        style.left = `${next.left}px`;
        style.top = `${next.top}px`;
        style.width = `${next.width}px`;
        style.height = `${next.height}px`;
        style.paddingTop = `${next.above}px`;
        [style.whiteSpace, style.overflowWrap, style.wordBreak] = next.wrap;
        style.tabSize = `${next.tab}px`;
      },
    );

    // Rich text is shown as Text shows it (Text.js), and what is selected
    // of it as the page's selection. Plain text has no markup: only the
    // field.
    const content = document.createElement("div");
    content.className = "qq-text";
    state.pressed = null;
    state.selecting = null;
    state.had = false;
    state.choose = (anchor, cursor) => {
      const first = slot(self, "selectionStart").write(Math.min(anchor, cursor));
      const last = slot(self, "selectionEnd").write(Math.max(anchor, cursor));
      const moved = slot(self, "cursorPosition").write(cursor);
      if (first || last || moved) flush();
    };
    const hover = (state.hover = (link) => {
      if (!slot(self, "hoveredLink").write(link)) return;
      flush();
      self.linkHovered(link);
    });
    let listening = false;
    const hearLinks = () => {
      listening = true;
      receive(self);
      const linked = (event) => event.target.closest?.("a[data-link]")?.dataset.link;
      // A pointer's press is the TextEdit's ($press): what comes here to
      // be followed is a click no pointer made, as on a Text.
      content.addEventListener("click", (event) => {
        const link = linked(event);
        if (link === undefined || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (event.detail === 0) self.linkActivated(link);
      });
      content.addEventListener("mouseover", (event) => state.pressed || hover(linked(event) ?? ""));
      content.addEventListener("mouseout", () => state.pressed || hover(""));
      // A load doesn't bubble: it is heard on its way down.
      content.addEventListener("load", arrive, true);
    };
    let shown = null;
    effect(
      () => {
        if (!rich()) return null;
        const made = state.layout();
        const room = self.height - self.topPadding - self.bottomPadding;
        return {
          made,
          model: state.plain(),
          left: self.leftPadding,
          top: self.topPadding + Math.max(dropped(self.verticalAlignment, room - made.height), 0),
          align: ALIGNS[self.effectiveHorizontalAlignment] ?? "left",
          color: css(self.color),
          selection: css(self.selectionColor),
          selected: css(self.selectedTextColor),
          start: self.selectionStart,
          end: self.selectionEnd,
          cursor: self.cursorPosition,
        };
      },
      (next) => {
        // A prerender's document has no selection: what is selected is
        // shown once the page runs.
        const selection = content.ownerDocument.getSelection?.() ?? null;
        const ours = () => selection !== null && selection.rangeCount > 0 && content.contains(selection.anchorNode);
        if (!next) {
          if (!shown) return;
          if (ours()) selection.removeAllRanges();
          content.replaceChildren();
          content.remove();
          delete self.$markup;
          field.style.display = "";
          hover("");
          shown = null;
          return;
        }
        field.style.display = "none";
        if (!shown) {
          self.$node.append(content);
          self.$markup = content;
        }
        if (shown?.model !== next.model) content.replaceChildren(...next.model.nodes);
        clothe(content, next.made.look);
        content.classList.add("qq-chosen");
        const style = content.style;
        style.left = `${next.left}px`;
        style.top = `${next.top}px`;
        style.textAlign = next.align;
        style.color = next.color;
        style.setProperty("--qq-link", "#0000ff");
        style.setProperty("--qq-selection", next.selection);
        style.setProperty("--qq-selected", next.selected);
        if (!listening) hearLinks();
        const { start, end, cursor } = next;
        if (start === end) {
          if (ours()) selection.removeAllRanges();
        } else if (selection) {
          const [anchorNode, anchorOffset] = pointOf(next.model, cursor === start ? end : start, content);
          const [focusNode, focusOffset] = pointOf(next.model, cursor, content);
          selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
        }
        shown = next;
      },
    );
    // Qt lets what was selected go with the focus, unless it persists.
    effect(
      () => !self.activeFocus && rich() && !self.persistentSelection,
      (lost) => {
        if (lost) untrack(() => self.deselect());
      },
    );
  },
});

// An editable field says it is one, and is called by what it asks
// for until it is given a name: a TextField dressed by a style is
// this same field with a placeholder of its own.
speaks(TextInput, "EditableText", (self) => self.placeholderText || undefined);
speaks(TextEdit, "EditableText", (self) => self.placeholderText || undefined);
