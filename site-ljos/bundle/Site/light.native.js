.pragma library
// light.js as the desktop runs it (`mise run site:native`): the desktop
// has no frame for another page, so the guest opens in the browser.
function boot(name, address, title) {
    Qt.openUrlExternally("https://ljos.dev" + address);
    return false;
}
