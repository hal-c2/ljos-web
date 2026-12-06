// A page that shows a Label from Qt Quick Controls at once, and has the
// whole module later (`later.js`), as a page whose readers compile QML
// in it hands the compiler every type: `site-tests/first-load.spec.js`.
import QtQuick
import QtQuick.Controls
import "later.js" as Later

Column {
    property var whole: Later.whole

    Label { text: "said at once" }
}
