import "ljos-web/runtime.css";
import { mount } from "ljos-web/object";

const scenes = { Main: () => import("../qml/Main.ljos"), Gauges: () => import("../qml/Gauges.ljos"), Dials: () => import("../qml/Dials.ljos"), Label: () => import("../qml/Label.ljos"), Facets: () => import("../qml/Facets.ljos"), Plots: () => import("../qml/Plots.ljos"), Badges: () => import("../qml/Badges.ljos") };
const name = new URLSearchParams(location.search).get("scene") ?? "Main";
const { default: Scene } = await scenes[name]();
const { object } = mount(Scene, document.getElementById("app"));

window.scene = object;
window.ready = true;
