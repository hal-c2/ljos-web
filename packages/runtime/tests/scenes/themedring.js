// `themedring.qml` on a page that has a theme (`ljos-web/theme`) as the scene
// is made. A page's own is put on as it is mounted, so this one comes after.
import * as theme from "ljos-web/theme";
import Ring from "./themedring.qml";

window.theme = theme;

export default (props) => {
  theme.setTheme({ file: "theme.json", overrides: [{ singleton: "Spacing", role: "md", value: 31 }] });
  return Ring(props);
};
