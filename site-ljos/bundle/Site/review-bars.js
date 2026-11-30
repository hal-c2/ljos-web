.pragma library
.import "charts-live.js" as Live
// The one chart every group of the review is drawn with (Review.barsCode,
// handed in by ReviewBars.qml), compiled once for the page and shared:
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
