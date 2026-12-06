.pragma library
// Ljos.Design's colours on this page: the shell's (Site/ControlsLook.ljos).
// Ljós's controls seed their theme from them and the components' look
// takes them while no theme is picked, so each draws in the shell's
// tokens without a role of its own written twice. They are put on the
// page as a theme is (ljos-web/theme), so a part of the page made later,
// a reader's example among them, has them as it is made.
var latest = null;

function follow(roles) {
    latest = Object.keys(roles).map(function (role) {
        return { singleton: "Colors", role: role, value: roles[role] };
    });
    // The theme's module is fetched once; what the last call said is
    // what goes on the page.
    return import("ljos-web/theme").then(function (theme) {
        theme.setTheme({ file: "site-ljos/bundle/tokens.js", overrides: latest });
    });
}
