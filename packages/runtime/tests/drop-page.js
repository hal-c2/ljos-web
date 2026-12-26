// A site built with `liveShell`, for drop.spec.js and
// drop-hosts.spec.js: its own shell is scenes/drop/Shell.qml, over the block
// module scenes/drop/Shop. A test says what the site's publish hook answers (`window.publishing`) and reads
// what it was given (`window.published`).
import { liveShell } from "ljos-web/live";
import { flush, mount } from "ljos-web/object";
import { $reloaded } from "ljos-web/reload";
import Shell from "./scenes/drop/Shell.qml";
import Reaches from "./scenes/drop/Reaches.qml";
import UsesLess from "./scenes/drop/UsesLess.qml";
import Keeping from "./scenes/drop/Keeping.qml";
import { saved as databasesSaved } from "ljos-web/QtQuick/LocalStorage";

window.publishing = { answer: { url: "https://shells.example/1" } };
window.liveShell = liveShell;
window.mount = mount;
window.pictureOf = async (root) => (await import("ljos-web/picture")).picture(root);
window.Shell = Shell;
window.Reaches = Reaches;
window.Keeping = Keeping;
// Loaded by the spec that asks for it: the other specs' page has no View3D.
window.Spatial = async () => (await import("./scenes/drop/Spatial.qml")).default;
window.turning = async (atOnce) => (await (atOnce ? import("./scenes/drop/TurnsAtOnce.qml") : import("./scenes/drop/Turns.qml"))).default;
window.rooted = async (onFile) => (await (onFile ? import("./scenes/drop/RootedOnFile.qml") : import("./scenes/drop/Rooted.qml"))).default;
window.uses = async (less) => (await (less ? import("./scenes/drop/UsesLess.qml") : import("./scenes/drop/Uses.qml"))).default;
const ARRANGED = {
  filled: () => import("./scenes/drop/Filled.qml"),
  given: () => import("./scenes/drop/Given.ljos"),
  stacked: () => import("./scenes/drop/Stacked.qml"),
};
window.arranged = async (how) => (await ARRANGED[how]()).default;
window.databasesSaved = databasesSaved;
// As a dev server does on a save: the new root is made before the old one goes.
window.saved = (less) => $reloaded(Shell, less ? UsesLess : Shell);
const live = liveShell(Shell, document.getElementById("scene"), {
  allowedHosts: window.allowedHosts,
  publish: async (text, meta) => {
    window.published = { text, meta };
    if (window.publishing.error) throw new Error(window.publishing.error);
    return window.publishing.answer;
  },
});
Object.defineProperty(window, "scene", { get: () => live.object });
window.live = live;
window.flush = flush;
await live.idle();
window.ready = true;
