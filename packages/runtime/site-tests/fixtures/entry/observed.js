// The inspector as the whole of its module gives it, which the plugin
// writes, and as the QML beside it holds it.
import { Inspector } from "ljos-web/Ljos/Observer";
import InspectorSession from "ljos-web/observer/InspectorSession.qml";

window.shown = [Inspector, InspectorSession];
