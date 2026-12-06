pragma Scripts: JavaScript
import Ljos.Core
import Ljos.Ui
import Site
import "review-bars.js" as Bars
import "logic/review.ts" as Review

// One group of a review chart as Ljos.Charts draws it: a bar for each
// entry, the least at the top, the runs' range across its end and its
// number past it (Review.barsCode). It is fetched once the page has come
// to life (later.js); until it draws, the group stands as its list
// (ReviewChart.qml), which a screen reader reads either way: the chart
// itself is not in the page's tree.
Item {
    id: bars

    property var names: []
    property var values: []
    property var lows: []
    property var highs: []
    // Each row's label past its end: a bar's number, or from how many runs
    // the bar over it comes (Review.drawnOf).
    property var labels: []
    property string unit: ""
    // What the chart is named, drawn: "reviewDrawn", "reviewDrawnCalm"
    // under less motion, a code measure's "reviewMeasureDrawn".
    property string prefix: "review"
    property var made: null
    // The site's face, by its one family (Review.faceOf), and the one
    // the chart is handed once the browser has it.
    readonly property string family: Review.faceOf(Theme.sans)
    property string face: ""
    readonly property bool drawn: chart.status === Loader.Ready && chart.item !== null

    objectName: bars.drawn ? bars.prefix + (Theme.calm ? "DrawnCalm" : "Drawn") : bars.prefix + "Drawing"
    Accessible.ignored: true

    // The chart follows the page's scheme, motion and face: the page's
    // toggles are the reader's.
    function hand(item) {
        item.dark = bind(() => Theme.dark);
        item.reducedMotion = bind(() => Theme.calm);
        item.fontFamily = bind(() => bars.face);
        item.accent = bind(() => String(Theme.accent));
        item.unit = bind(() => bars.unit);
        item.names = bind(() => bars.names);
        item.values = bind(() => bars.values);
        item.lows = bind(() => bars.lows);
        item.highs = bind(() => bars.highs);
        item.labels = bind(() => bars.labels);
    }

    // A look with another face: the chart keeps the one it has until
    // the browser has the new one.
    onFamilyChanged: {
        const want = bars.family;
        Bars.face(want).then(() => {
            if (bars.family === want) bars.face = want;
        });
    }

    // Drawn first once both the chart and a face of the site's have come
    // (the Loader waits on both), so it never measures in a fallback face
    // and paints in another. A look changed meanwhile sets its own face
    // (onFamilyChanged), which an older face coming late must not undo.
    Component.onCompleted: {
        const want = bars.family;
        Promise.all([Bars.bars(Review.barsCode()), Bars.face(want)]).then((both) => {
            if (bars.family === want) bars.face = want;
            bars.made = both[0];
        }, (error) => {
            console.warn("review chart: " + error.message);
        });
    }

    Loader {
        id: chart
        anchors.fill: parent
        source: bars.face === "" ? null : bars.made
        onLoaded: bars.hand(item)
    }
}
