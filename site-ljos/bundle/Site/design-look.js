import { setTheme } from "ljos-web/theme";

// Ljos.Design's colours on this page: the shell's (Site/ControlsLook.ljos).
// Ljós's controls seed their theme from them and the components' look
// takes them while no theme is picked, so each draws in the shell's
// tokens without a role of its own written twice. They are put on the
// page as a theme is (ljos-web/theme), so a part of the page made later,
// a reader's example among them, has them as it is made. The theme's
// module comes with the look, so they are on as soon as it is: fetched
// after it, the controls would be painted in the blue meanwhile (#503).
export function follow(roles) {
    setTheme({
        file: "site-ljos/bundle/tokens.js",
        overrides: Object.keys(roles).map(function (role) {
            return { singleton: "Colors", role: role, value: roles[role] };
        }),
    });
}
