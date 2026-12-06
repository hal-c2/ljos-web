.pragma library
// design-look.js as the desktop runs it (`mise run site:native`): the
// desktop has no ljos-web/theme to put Ljos.Design's colours on a page
// with, and a module it cannot load is no answer to wait on. So
// Ljos.Design keeps its own colours there; Ljós's controls still take
// the shell's accent and corners from Site/ControlsLook.ljos's Bindings.
function follow(roles) {
    return Promise.resolve();
}
