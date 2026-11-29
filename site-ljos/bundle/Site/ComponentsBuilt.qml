pragma Singleton
import Ljos.Core
import Site

// What the components page shows (Ljos.Components' registry.json), which
// the build writes into ComponentsData.qml, read by name as ReviewBuilt
// reads the review's. Its own singleton, so only the page's module
// carries it.
Object {
    readonly property unknown data: ComponentsData.data
}
