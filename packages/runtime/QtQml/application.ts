// What there is one of for a whole program: `Application` (which is
// `Qt.application`), its style hints and the input method. On the web the
// program is the page, so these read the document and the browser.
import { createRoot, getOwner, onCleanup, runWithOwner } from "solid-js";
import { defineType, derived, flush, inside, QtObject, slot } from "../object.ts";
import { locale } from "./locale.ts";
import type { LocaleValue } from "./locale.ts";
import { enums } from "./namespace.ts";
import { uiRightToLeft } from "./uiLanguage.ts";
import { Rect } from "./values.ts";
import { untrack } from "#kernel";
import type { QObject, QmlType } from "../object.ts";

// The owner of every singleton: made as this module loads, which is never
// inside an effect, and never disposed. A singleton is first asked for
// wherever QML first reads it, a `Connections`' effect among them, and
// Solid refuses a root with no owner there.
const PAGE = createRoot(() => getOwner());

// An object made when first asked for, and owned by the page: it lasts as
// long as the page does. QML reads a singleton through its type
// (`Application.font`), so the type has the object's members too. What the
// system says (`readOnly`) a program cannot say instead: an assignment
// would set a value that outranks every later one the system provides, so
// it is refused as Qt refuses a read-only property.
export function singleton<I extends QObject>(Type: QmlType<I>, readOnly: readonly string[] = []): () => I {
  let made: I | undefined;
  const get = (): I => (made ??= runWithOwner(PAGE, () => createRoot(() => untrack(() => inside(null, () => Type({}))))));
  for (const key in Type.proto) {
    const refused = readOnly.includes(key);
    Object.defineProperty(Type, key, {
      get: () => (get() as Record<string, unknown>)[key],
      set: refused
        ? () => {
            throw new TypeError(`Cannot assign to read-only property "${key}"`);
          }
        : (value: unknown) => void ((get() as Record<string, unknown>)[key] = value),
      configurable: true,
    });
  }
  return get;
}

// Listens for as long as the object lives.
export function listen(target: EventTarget, event: string, handler: EventListener): void {
  target.addEventListener(event, handler);
  onCleanup(() => target.removeEventListener(event, handler));
}

const FONT = {
  family: "Sans Serif",
  styleName: "",
  bold: false,
  weight: 400,
  italic: false,
  underline: false,
  overline: false,
  strikeout: false,
  pointSize: 9,
  pixelSize: 12,
  // Ljós's name for the pixel size, as on every font: resolved with
  // it in the constructor, and read back as it.
  size: 12,
  capitalization: 0,
  letterSpacing: 0,
  wordSpacing: 0,
  hintingPreference: 0,
  kerning: true,
  preferShaping: true,
  features: {},
  variableAxes: {},
  contextFontMerging: false,
  preferTypoLineMetrics: false,
};

type FontValues = { -readonly [K in keyof typeof FONT]: (typeof FONT)[K] };

// A font as a value: what `Qt.font` makes and `Application.font` is. Its
// fields are FONT's, which the constructor assigns.
export interface Font extends FontValues {}
export class Font {
  constructor(given: Partial<FontValues> = {}) {
    Object.assign(this, FONT, given);
    // Either size says the other, and so do weight and boldness.
    // `size` is the pixel size by Ljós's name, resolved as an item's
    // font resolves it (`QtQuick/font.js`): a given `size` is the
    // pixel size unless a `pixelSize` was given directly, and either
    // pixel name wins over a `pointSize` given beside it but for the
    // three together, where the point size has always had the word.
    if ("size" in given && !("pixelSize" in given)) {
      this.pixelSize = given.size!;
      this.pointSize = (this.pixelSize * 72) / 96;
    } else if ("pixelSize" in given && !("pointSize" in given)) this.pointSize = (this.pixelSize * 72) / 96;
    else this.pixelSize = Math.round((this.pointSize * 96) / 72);
    this.size = this.pixelSize;
    if ("bold" in given && !("weight" in given)) this.weight = given.bold ? 700 : 400;
    else this.bold = this.weight > 500;
  }
  toString() {
    const flag = (on: boolean) => (on ? 1 : 0);
    const { family, pointSize, weight, italic, underline, strikeout } = this;
    return `QFont(${family},${pointSize},-1,5,${weight},${flag(italic)},${flag(underline)},${flag(strikeout)},0,0,0,0,0,0,0,1,,0,0)`;
  }
}

// `Qt.font({ family: "Arial", bold: true })`.
// `said` is the name the error gives the call: `Font.of()` in Ljós's API.
export function font(given: unknown, said = "Qt.font()"): Font {
  if (given === null || typeof given !== "object") throw new Error(`${said}: Invalid arguments`);
  const known = Object.keys(given).filter((key) => key in FONT);
  if (!known.length) throw new Error(`${said}: Invalid argument: no valid font subproperties specified`);
  return new Font(Object.fromEntries(known.map((key) => [key, (given as Record<string, unknown>)[key]])));
}

const { ApplicationState, ColorScheme } = enums;

function state() {
  if (document.visibilityState === "hidden") return ApplicationState.ApplicationHidden;
  return document.hasFocus() ? ApplicationState.ApplicationActive : ApplicationState.ApplicationInactive;
}

// What a reader asked their browser for: the browser tells when they
// change their mind, and the hints follow, as the scheme does.
const MORE_CONTRAST = matchMedia("(prefers-contrast: more)");
// Qt 6.12's: a reader who asked for less movement is answered with
// less of it, not none — a fade where a slide was.
const LESS_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
// The motion the page says on its root (`<html data-ljos-motion="reduce">`
// or `"no-preference"`), as a site keeps a reader's own pick for it, wins
// over the browser's, as `data-ljos-scheme` does for the scheme. Ljós's
// own animations ask it each time one starts (Ljos/Ui/motion.js).
export const lessMotion = (): boolean => {
  const said = document.documentElement?.getAttribute?.("data-ljos-motion");
  if (said === "reduce") return true;
  if (said === "no-preference") return false;
  return LESS_MOTION.matches;
};
const accessibilityAsked = () =>
  Object.freeze({
    contrastPreference: MORE_CONTRAST.matches ? enums.ContrastPreference.HighContrast : enums.ContrastPreference.NoPreference,
    motionPreference: lessMotion() ? enums.MotionPreference.ReducedMotion : enums.MotionPreference.NoPreference,
  });

// What of the browser's virtual keyboard a page can use, where there is one.
interface VirtualKeyboard extends EventTarget {
  readonly boundingRect: DOMRect;
  show(): void;
  hide(): void;
}
const virtualKeyboard = (): VirtualKeyboard | undefined =>
  (navigator as Navigator & { virtualKeyboard?: VirtualKeyboard }).virtualKeyboard;

// Its numbers are Qt's own defaults: no browser says how far a drag starts.
const StyleHints = defineType("StyleHints", QtObject, {
  properties: {
    // What a style draws stronger edges for: the browser knows.
    accessibility: derived(() => accessibilityAsked()),
    colorScheme: ColorScheme.Light,
    cursorFlashTime: 1000,
    fontSmoothingGamma: 1.7,
    keyboardAutoRepeatRate: 30,
    keyboardAutoRepeatRateF: 30,
    keyboardInputInterval: 400,
    mouseDoubleClickInterval: 400,
    mouseDoubleClickDistance: 5,
    touchDoubleTapDistance: 10,
    mousePressAndHoldInterval: 800,
    mouseQuickSelectionThreshold: 10,
    passwordMaskCharacter: "●",
    passwordMaskDelay: 0,
    setFocusOnTouchRelease: false,
    showIsFullScreen: false,
    showIsMaximized: false,
    showShortcutsInContextMenus: true,
    contextMenuTrigger: 0,
    menuSelectionWraps: true,
    singleClickActivation: false,
    startDragDistance: 10,
    startDragTime: 500,
    startDragVelocity: 0,
    tabFocusBehavior: 255,
    useHoverEffects: derived(() => matchMedia("(hover: hover)").matches),
    useRtlExtensions: false,
    wheelScrollLines: 3,
  },
  setup(self) {
    const accessibility = slot(self, "accessibility");
    const ask = () => {
      accessibility.provide(accessibilityAsked());
      flush();
    };
    for (const query of [MORE_CONTRAST, LESS_MOTION]) listen(query, "change", ask);
    // The scheme the browser asks pages for, until the program sets its
    // own — or the page's own choice, where its root says one
    // (`<html data-ljos-scheme="dark">`, the attribute a prerendered
    // page in both schemes is shown by, and a reader's pick is said
    // with while the page is open), which wins over the browser's.
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    const scheme = slot(self, "colorScheme");
    const said = () => {
      const chosen = root?.getAttribute?.("data-ljos-scheme");
      if (chosen === "dark") return ColorScheme.Dark;
      if (chosen === "light") return ColorScheme.Light;
      return dark.matches ? ColorScheme.Dark : ColorScheme.Light;
    };
    scheme.provide(said());
    const follow = () => {
      scheme.provide(said());
      flush();
    };
    listen(dark, "change", follow);
    if (root && typeof MutationObserver === "function") {
      const watch = new MutationObserver(follow);
      watch.observe(root, { attributes: true, attributeFilter: ["data-ljos-scheme"] });
      const motion = new MutationObserver(ask);
      motion.observe(root, { attributes: true, attributeFilter: ["data-ljos-motion"] });
      onCleanup(() => {
        watch.disconnect();
        motion.disconnect();
      });
    }
  },
});

export const styleHints = singleton(StyleHints);

// The on-screen keyboard is the browser's, and so is composition: what a
// page can do is ask for the keyboard and see where it is.
const InputMethod = defineType("InputMethod", QtObject, {
  properties: {
    visible: false,
    keyboardRectangle: derived(() => new Rect(0, 0, 0, 0)),
    locale: derived(() => locale()),
    inputDirection: derived((self) => (self.locale as LocaleValue).textDirection),
  },
  methods: {
    show() {
      virtualKeyboard()?.show();
    },
    hide() {
      virtualKeyboard()?.hide();
    },
    // The browser commits and resets a composition itself.
    commit() {},
    reset() {},
    update() {},
  },
  setup(self) {
    const keyboard = virtualKeyboard();
    if (!keyboard) return;
    listen(keyboard, "geometrychange", () => {
      const { x, y, width, height } = keyboard.boundingRect;
      slot(self, "keyboardRectangle").provide(new Rect(x, y, width, height));
      slot(self, "visible").provide(height > 0);
      flush();
    });
  },
});

export const inputMethod = singleton(InputMethod);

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
// are there no arguments.
function started(): string[] {
  const address = (globalThis as { location?: { href?: string } }).location?.href;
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

// `quit` and `exit` are what `Qt.quit()` and `Qt.exit(code)` emit: a page
// cannot end itself, so whoever embeds the program decides what ending is.
export const Application = defineType("Application", QtObject, {
  properties: {
    name: "",
    version: "",
    organization: "",
    domain: "",
    displayName: derived((self) => self.name),
    arguments: derived(started),
    state: ApplicationState.ApplicationActive,
    active: derived((self) => self.state === ApplicationState.ApplicationActive),
    // The direction of the UI language at every moment, as in native Ljós
    // (Qt works it out once, at start): an application with a language
    // menu mirrors when Arabic is picked, where it binds LayoutMirroring
    // to this. One whose language no one chose follows its page's `dir`.
    layoutDirection: derived(() => (uiRightToLeft() ? 1 : 0)),
    font: derived(() => DEFAULT_FONT),
    styleHints: derived(() => styleHints()),
    supportsMultipleWindows: false,
  },
  signals: ["aboutToQuit", "quit", "exit"],
  setup(self) {
    const now = slot(self, "state");
    const update = () => {
      now.provide(state());
      flush();
    };
    now.provide(state());
    listen(document, "visibilitychange", update);
    listen(window, "focus", update);
    listen(window, "blur", update);
  },
});

const DEFAULT_FONT = new Font();

export const application = singleton(Application);
