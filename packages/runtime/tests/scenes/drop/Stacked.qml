import QtQuick
import QtQuick.Layouts
import Shop

// A site's shell with a block on the page of a StackLayout that is not shown.
StackLayout {
    width: 300
    height: 90
    Text { text: "shown" }
    Basket { id: basket }
}
