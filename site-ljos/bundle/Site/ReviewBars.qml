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
    property string unit: ""
    // What the chart is named, drawn: "reviewDrawn", "reviewDrawnCalm"
    // under less motion, a code measure's "reviewMeasureDrawn".
    property string prefix: "review"
    property var made: null
    readonly property bool drawn: chart.status === Loader.Ready && chart.item !== null

    objectName: bars.drawn ? bars.prefix + (Theme.calm ? "DrawnCalm" : "Drawn") : bars.prefix + "Drawing"
    Accessible.ignored: true

    // The chart follows the page's scheme, motion and face: the page's
    // toggles are the reader's.
    function hand(item) {
        item.dark = bind(() => Theme.dark);
        item.reducedMotion = bind(() => Theme.calm);
        item.fontFamily = bind(() => Theme.sans);
        item.accent = bind(() => String(Theme.accent));
        item.unit = bind(() => bars.unit);
        item.names = bind(() => bars.names);
        item.values = bind(() => bars.values);
        item.lows = bind(() => bars.lows);
        item.highs = bind(() => bars.highs);
    }

    Component.onCompleted: Bars.bars(Review.barsCode()).then((made) => {
        bars.made = made;
    }, (error) => {
        console.warn("review chart: " + error.message);
    })

    Loader {
        id: chart
        anchors.fill: parent
        source: bars.made
        onLoaded: bars.hand(item)
    }
}
