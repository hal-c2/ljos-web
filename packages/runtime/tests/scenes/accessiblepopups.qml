// A popup that has a title is named by it, as native Ljós names it: a
// dialog by the title over it, and a menu by the title that names it in
// the menu it is in, which is what its popup's page is given.
import QtQuick
import QtQuick.Templates as T

Item {
    id: root
    width: 400
    height: 300

    function step() { menu.open(); dialog.open() }
    function retitle() { menu.title = "More" }

    T.Menu {
        id: menu
        title: "Options"
        width: 120; height: 60
        T.MenuItem { text: "Copy"; width: 120; height: 30 }
    }
    T.Dialog {
        id: dialog
        title: "Settings"
        x: 200; width: 120; height: 60
    }
}
