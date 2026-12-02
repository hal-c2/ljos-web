.pragma library
// The light page's guest (Site/LightPage.qml): the unkernel page, a
// Debian guest with the Ljós apps on its desktop, put into the stage
// only when the reader asks. Its kernel and disk are some 90 MB, which no
// page's first load may carry (tests/payload.spec.js), so until then the
// stage shows the picture of the guest as it was measured. Ljós draws no
// frame of another page, so the page's own element for the stage (the
// item's objectName, data-object-name) is given one.
function boot(name, address, title) {
    var page = globalThis.document;
    if (!page)
        return false;
    var stage = page.querySelector('[data-object-name="' + name + '"]');
    if (!stage)
        return false;
    if (stage.querySelector("iframe"))
        return true;
    var frame = page.createElement("iframe");
    // The address is the site's, from its root; the light page stands one
    // below it, so it is read from there and holds under a project path
    // (github.io's preview) as at ljos.dev.
    frame.src = new URL(".." + address, page.baseURI).href;
    frame.title = title;
    // The guest takes the keyboard and the pointer while it has them, and
    // copies to and from the reader's clipboard when asked.
    frame.allow = "clipboard-read; clipboard-write; fullscreen";
    frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;background:#000;";
    stage.appendChild(frame);
    return true;
}

// Whether the reader had the guest fill the page: kept, so the page they
// come back to has the guest as they left it. Where nothing can be kept
// (storage off, the build) it is the page's own width.
var filledKey = "ljos.dev:light-filled";

function filled() {
    try {
        return globalThis.localStorage ? globalThis.localStorage.getItem(filledKey) === "true" : false;
    } catch (error) {
        return false;
    }
}

function keepFilled(on) {
    try {
        if (!globalThis.localStorage)
            return;
        if (on)
            globalThis.localStorage.setItem(filledKey, "true");
        else
            globalThis.localStorage.removeItem(filledKey);
    } catch (error) {
    }
}
