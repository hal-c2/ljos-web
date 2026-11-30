pragma Scripts: JavaScript
import Ljos.Ui
import "later.js" as Later

// A group's chart (ReviewBars), made by a Loader given its source as a
// lazy import, as ReviewRestLoader is: Ljos.Charts and the compiler come
// only once the page has come to life. ReviewChart sets the chart's
// numbers once it is made.
Loader {
    // The chart has drawn: the list under it steps back.
    readonly property bool drawn: item !== null && item.drawn === true
    source: Later.reviewBars
}
