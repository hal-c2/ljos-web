.pragma library
// What the Kestrel demo (WatchDemo.ljos) asks of the browser it runs in:
// the page's session storage and how it treats a picture of its own
// elements. A native run has no page: it keeps nothing and can always
// picture.

// The reader's choice for the turntable this visit: "turn", "hold", or
// "" for none yet (which turns, unless they ask for less motion). Kept in
// session storage, so a reload keeps it; a page that may not store keeps
// nothing.
var turnKey = "ljos.kestrel.turn";

function keptTurn() {
    try {
        var kept = globalThis.sessionStorage && globalThis.sessionStorage.getItem(turnKey);
        return kept === "turn" || kept === "hold" ? kept : "";
    } catch (error) {
        return "";
    }
}

function keepTurn(choice) {
    try {
        if (globalThis.sessionStorage)
            globalThis.sessionStorage.setItem(turnKey, choice);
    } catch (error) {
        // Storage a page may not use keeps nothing; the choice holds until
        // the page goes.
    }
}

// Calls `done` with whether this browser lets a page read back a picture
// of its own elements, which is what the 3D screen's texture is: it draws
// one to a canvas and reads a pixel. Safari, for one, will not.
function picturable(done) {
    var page = globalThis.document;
    if (!page || typeof globalThis.Image !== "function") {
        done(!page);
        return;
    }
    try {
        var image = new globalThis.Image();
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><foreignObject width="2" height="2"><div xmlns="http://www.w3.org/1999/xhtml" style="width:2px;height:2px;background:#fff"></div></foreignObject></svg>';
        image.onload = function () {
            try {
                var canvas = page.createElement("canvas");
                canvas.width = 2;
                canvas.height = 2;
                var pen = canvas.getContext("2d");
                pen.drawImage(image, 0, 0);
                pen.getImageData(0, 0, 1, 1);
                done(true);
            } catch (error) {
                done(false);
            }
        };
        image.onerror = function () {
            done(false);
        };
        image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    } catch (error) {
        done(false);
    }
}
