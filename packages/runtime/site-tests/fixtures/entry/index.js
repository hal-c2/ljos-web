// Mounts what `?panel` or `?main` names, each brought by a script of its own.
import { mount } from "ljos-web/object";

const { default: Shown } = await (location.search === "?panel" ? import("./panel.js") : import("./main.js"));
window.shown = Shown;
mount(Shown, document.getElementById("page"));
