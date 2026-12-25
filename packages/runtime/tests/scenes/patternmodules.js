// Every type a module of the runtime exports from its index, which is every
// type a pattern can name, for each to be asked for in one: one that is only
// a function of the runtime's would be called. A type a module keeps to a
// file of its own (QtMultimedia's `AudioDevice`) is asked for where another
// exports it (Ljos.Media), and has no name to be asked by where none does.
import { Item } from "ljos-web/QtQuick";
import { $extract, $is } from "ljos-web/compiler/sugar";

// Functions that are no types: `qsTr`'s markers are called for what they
// give, and `XMLHttpRequest` is a class ljos-ui's engine calls and refuses
// as this one does.
const functions = new Set(["QT_TR_NOOP", "QT_TRID_NOOP", "QT_TRANSLATE_NOOP", "XMLHttpRequest"]);
const modules = import.meta.glob(["../../{Ljos,Qt*}/**/index.{js,ts}", "!**/impl/**", "!**/tests/**"]);

export default Item;
export const objects = {
  // What a type answers that does not stand for itself, by module and name.
  async asked() {
    const wrong = [];
    let types = 0;
    const subject = {};
    for (const [path, load] of Object.entries(modules)) {
      for (const [name, type] of Object.entries(await load())) {
        if (typeof type !== "function" || !/^[A-Z]/.test(name) || functions.has(name)) continue;
        types++;
        const said = [() => $is(subject, type), () => $is(type, type), () => $extract(subject, type, 1, 0)].map((ask) => {
          try {
            return ask();
          } catch (error) {
            return error.message;
          }
        });
        if (said[0] !== false || said[1] !== true || !/^an extractor's pattern has no custom matcher/.test(said[2])) {
          wrong.push(`${path.slice(6)} ${name}: ${said.join(", ")}`);
        }
      }
    }
    return { types, wrong };
  },
};
