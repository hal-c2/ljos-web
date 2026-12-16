import QtQuick
import Ljos.Blocks as Blocks
import App

// The page names its ShellLoader through a namespace it imports Ljos.Blocks
// as: it offers its modules all the same (#452).
Item {
    objectName: "root"
    Component.onCompleted: {
        Registry.said = "the page's, named";
        Tally.count = 3;
    }
    Blocks.ShellLoader { id: loader; objectName: "loader"; source: "user/Nested.ljos" }
}
