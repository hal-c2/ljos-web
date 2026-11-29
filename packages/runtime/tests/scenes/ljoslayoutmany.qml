import Ljos.Ui
import Ljos.Core
import Ljos.Layout

// A long Ljos.Layout Column, each child as tall as what it holds: a
// heading waiting for what a Loader will make. Each child says its size
// the first time it is asked, so the Column may be laid out once for each,
// with every child in the place it had: that is no loop, and nothing says
// it is one.
Item {
    width: 400
    height: 300

    Column {
        id: deck
        width: parent.width
        spacing: 8

        Column {
            width: parent.width
            Text { text: "Look"; height: 40 }
        }
        Repeater {
            id: slots
            model: 70
            Item {
                id: slot
                required property int index
                width: deck.width
                height: made.item !== null ? made.item.height : waiting.height

                Column {
                    id: waiting
                    visible: made.item === null
                    width: parent.width
                    height: slot.index % 2 === 0 ? 30 : 50
                    Text { text: "Card " + slot.index }
                }
                Loader {
                    id: made
                    active: false
                    sourceComponent: Component { Rectangle { height: 100 } }
                }
            }
        }
    }

    function read() {
        const last = slots.itemAt(69);
        return [slots.count, last.y, last.height, deck.height];
    }
}
