pragma Singleton
import Ljos.Core
import Site

// What the charts page is built from (ChartsData.qml, written by the
// build from the pinned ljos-charts): which commit the charts are, and
// the bench table they measured. Its own singleton, so only the charts
// page's module carries it.
Object {
    readonly property unknown data: ChartsData.data
}
