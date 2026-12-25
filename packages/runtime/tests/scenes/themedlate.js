// `themedlate.qml` with what puts a theme on the page (`ljos-web/theme`),
// for a test to call before any of the module's singletons is made.
import * as theme from "ljos-web/theme";
import Late from "./themedlate.qml";

window.theme = theme;

export default Late;
