.pragma library
.import "charts-live.js" as Live
// The one chart every group of the review is drawn with (Review.barsCode,
// handed in by ReviewBars.ljos), compiled once for the page and shared:
// each group sets its own numbers on the chart it makes.
var made = null;

function bars(code) {
    if (!made) {
        made = Live.compile("review-bars", code);
        made.catch(function () {
            made = null;
        });
    }
    return made;
}

// Settles once the browser has the family's faces the chart draws with
// (its labels' and its numbers'), so the chart measures and paints in
// them rather than in the fallback it would take before they come. A
// family the page has no face of, or a page with no FontFaceSet, settles
// at once: the chart then draws in what the browser has.
var faces = {};

function face(family) {
    var document = globalThis.document;
    if (family === "" || !document || !document.fonts || typeof document.fonts.load !== "function") return Promise.resolve(family);
    if (!faces[family]) {
        var name = '"' + family.replace(/["\\]/g, "") + '"';
        var sample = "Ljós 0123456789";
        faces[family] = Promise.all([document.fonts.load("400 12px " + name, sample), document.fonts.load("600 12px " + name, sample)]).then(
            function () {
                return family;
            },
            function () {
                return family;
            }
        );
    }
    return faces[family];
}
