import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Components
import Site
import "logic/components.ts" as Cards

// A component in the page's gallery: its example, live and drawn by the
// page's look, made small enough to fit, over its name. Its sample is the
// card's own (ComponentSamples), so what the card's controls set shows
// here too, and its controls take what is pressed on them. The tile is
// an item of the gallery's list, not a control: the sample's own
// controls sit inside it, and a control holds none. Its name is the
// control that goes to the card, and so is a press anywhere else on it.
Rectangle {
    id: tile

    required property Cards.Card card
    required property ComponentSamples samples
    // Made once the deck comes to it, a tile at a time.
    property bool made: false
    signal chosen()

    readonly property real inset: Theme.s
    readonly property real stageHeight: tile.height - name.height - 2 * tile.inset

    objectName: `componentTile-${tile.card.id}`
    radius: Theme.radius
    fill: Look.base100
    border.color: area.containsMouse || name.activeFocus ? Theme.accent : Theme.border
    border.width: name.activeFocus ? 2 : 1
    clip: true
    Accessible.role: Accessible.ListItem
    Accessible.name: tile.card.name

    Loader {
        id: stage
        active: tile.made
        x: Math.round((tile.width - stage.width * stage.scale) / 2)
        y: tile.inset + Math.round((tile.stageHeight - stage.height * stage.scale) / 2)
        transformOrigin: Item.TopLeft
        // As large as it is written, or smaller where the tile is.
        scale: stage.width > 0 && stage.height > 0 ? Math.min(1, (tile.width - 2 * tile.inset) / stage.width, tile.stageHeight / stage.height) : 1
        component: tile.samples.of(tile.card.id)
    }
    // A popup's sample draws only once it is open, over the window: here
    // it is the button that opens it, which goes to its card.
    ComponentOpener {
        x: Math.round((tile.width - width) / 2)
        y: tile.inset + Math.round((tile.stageHeight - height) / 2)
        sample: stage.item
        name: tile.card.name
        opens: false
        activeFocusOnTab: false
        Accessible.ignored: true
        onAsked: tile.chosen()
    }

    // Its words are its name as a reader hears it, so what is seen is
    // what is said; the ink is the page's body text, which reads on
    // every ground the look gives a tile.
    Text {
        id: name
        x: tile.inset
        y: tile.height - height - tile.inset
        width: tile.width - 2 * tile.inset
        text: tile.card.name
        color: Theme.text
        font.family: Theme.sans
        font.size: Theme.captionSize
        font.weight: Font.DemiBold
        font.underline: area.containsMouse || name.activeFocus
        elide: Text.ElideRight
        align: Text.AlignHCenter
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: tile.card.name
        Accessible.description: t`Opens its card, with its controls and code`
        Accessible.onPressAction: () => tile.chosen()
        Keys.onPressed: (event: KeyEvent) => {
            if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                tile.chosen();
                event.accepted = true;
            }
        }
    }

    // Under the sample, so the sample's own controls take what is pressed
    // on them; the rest of the tile goes to the card.
    PointerArea {
        id: area
        z: -1
        anchors.fill: parent
        hoverEnabled: true
        Accessible.ignored: true
        cursorShape: Cursor.PointingHand
        onClicked: tile.chosen()
    }
}
