import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Design
import Ljos.Components
import "logic/components.ts" as Cards
import Site
import Ljos.Controls as C
import "later.js" as Later

// What the components page runs (Site/ComponentsPage.qml): every
// component live in a gallery, under the one theme switch for them all;
// the look's colours and measures; and a card for each component, with
// its controls, its code and its knobs. Read from ComponentsData. A
// module of its own, fetched once the page runs (later.js), so the
// page's first load carries neither Ljos.Components nor its catalogue,
// and the page as written is its words and names.
//
// The deck's controls are set in the shell's face, as an example's on its
// stage are: a control takes the font of the nearest control around it
// that was given one, and this one draws nothing and lays nothing out.
C.Control {
    id: faced

    property alias wide: deck.wide
    property alias scroller: deck.scroller

    padding: 0
    font.family: Theme.sans
    implicitHeight: deck.implicitHeight

    Column {
        id: deck
        width: faced.width

        property bool wide: false
        property Flickable scroller

        readonly property Cards.Data data: Cards.dataOf(ComponentsBuilt.data)
        readonly property bool hasLook: Cards.hasLook(deck.data)
        readonly property Cards.Card lookCard: Cards.lookCardOr(deck.data)
        readonly property string singleton: Cards.singletonOf(deck.data)
        readonly property list<Cards.Card> all: Cards.cards(deck.data)
        // The look's knobs the reader set, as [name, code]: the theme first.
        property list<Cards.Setting> lookSets: []

        spacing: deck.wide ? Theme.xxxl : Theme.xxl

        ComponentSamples {
            id: samples
        }

        // The look follows the site's light or dark while no theme is
        // picked, and sets Ljos.Controls' theme only while the page is
        // here: the rest of the site keeps its own.
        Binding {
            target: Colors
            property: "dark"
            value: Theme.dark
        }
        // While no theme is picked the look is the shell's: its colours come
        // through Ljos.Design (Site/ControlsLook.qml), its corners from here,
        // the small radius on a field as on every control of the site's. A
        // picked theme gives the controls its own states and corners.
        Binding {
            target: Theme
            property: "controlsOwnLook"
            value: Look.theme !== ""
        }
        // Fetched with the deck, never with a page's first load (later.js:
        // the deck is drawn from Site, beside it).
        Loader { source: Later.controlsLook }
        function shellCorners(name: string): void {
            switch (name) {
            case "radiusField": Look.radiusField = bind(() => Look.named ? Look.picked.radiusField : Theme.radiusSmall); break
            case "radiusSelector": Look.radiusSelector = bind(() => Look.named ? Look.picked.radiusSelector : Math.round(Theme.radiusSmall / 2)); break
            case "radiusBox": Look.radiusBox = bind(() => Look.named ? Look.picked.radiusBox : Theme.radius); break
            }
        }
        function giveBack(name: string): void {
            samples.resetLook(name);
            deck.shellCorners(name);
        }
        Component.onCompleted: {
            for (const name of ["radiusField", "radiusSelector", "radiusBox"])
                deck.shellCorners(name);
            samples.seed(true);
            tiling.start();
            making.start();
        }
        Component.onDestruction: {
            samples.seed(false);
            for (const name of ["radiusField", "radiusSelector", "radiusBox"])
                samples.resetLook(name);
            for (const one of deck.lookSets)
                samples.resetLook(one[0]);
            Look.theme = "";
        }

        function setLook(knob: Cards.Knob, value: unknown): void {
            Look[knob.name] = value;
            const code = Cards.codeOf(knob, value);
            // A theme picked gives every colour back to it.
            if (knob.name === "theme") {
                for (const one of Cards.withoutSetting(deck.lookSets, "theme"))
                    deck.giveBack(one[0]);
                deck.lookSets = value === "" ? [] : Cards.withSetting([], "theme", code);
                return;
            }
            deck.lookSets = Cards.withSetting(deck.lookSets, knob.name, code);
        }

        function resetLook(): void {
            for (const one of deck.lookSets)
                deck.giveBack(one[0]);
            Look.theme = "";
            deck.lookSets = [];
        }

        // Every component, live, under the theme they share: the page's
        // first screen shows them, and each goes to its card.
        Column {
            // The page's head draws it only near the screen (head.html).
            objectName: "componentGallery"
            width: parent.width
            spacing: Theme.m
            Accessible.role: Accessible.Section
            Accessible.name: t`Every component`

            ComponentHeading {
                width: parent.width
                text: t`Every component`
                wide: deck.wide
            }
            Text {
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: t`${deck.all.length} components, all running live.`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.bodySize - 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine - 2
                wrap: Text.Wrap
            }
            Select {
                id: themes
                visible: deck.hasLook
                width: Math.min(parent.width, 320)
                // Its label says what it applies to, with no hint under it:
                // Select's hint ink reads on the look's grounds, not the page's.
                label: t`Theme for every component`
                readonly property list<string> names: [""].concat(Look.themes)
                model: themes.names.map((name: string) => Cards.choiceName(name, t`Ljós`))
                currentIndex: themes.names.indexOf(Look.theme)
                onActivated: (index: int) => {
                    const knob = Cards.knobNamed(deck.lookCard, "theme");
                    if (knob !== undefined)
                        deck.setLook(knob, themes.names[index] ?? "");
                }
            }
            Flow {
                id: gallery
                // As many as fit at 260 wide, one on a phone: narrower, a
                // sample would be cut or drawn too small to read.
                readonly property int across: Math.max(1, Math.floor((gallery.width + Theme.s) / (260 + Theme.s)))
                readonly property real tileWidth: Math.floor((gallery.width - (gallery.across - 1) * Theme.s) / gallery.across)
                width: parent.width
                spacing: Theme.s
                Accessible.role: Accessible.List
                Accessible.name: t`Every component`
                Repeater {
                    id: tiles
                    model: deck.all
                    ComponentTile {
                        required property Cards.Card modelData
                        required property int index
                        width: gallery.tileWidth
                        height: deck.wide ? 168 : 148
                        card: modelData
                        samples: samples
                        made: index < deck.tilesMade
                        onChosen: deck.open(modelData.id)
                    }
                }
            }
        }

        // The tiles are made from the first, a few on each turn, whether or
        // not the reader scrolls: the whole gallery is there in a moment, and
        // no turn makes so many that the page stops answering.
        property int tilesMade: 0
        Timer {
            id: tiling
            interval: 16
            onTriggered: {
                deck.tilesMade = Math.min(deck.all.length, deck.tilesMade + (deck.wide ? 6 : 3));
                if (deck.tilesMade < deck.all.length)
                    tiling.start();
            }
        }

        // The look's colours and measures, one at a time.
        Column {
            visible: deck.hasLook
            width: parent.width
            spacing: Theme.m
            Accessible.role: Accessible.Section
            Accessible.name: t`Look`

            ComponentHeading {
                width: parent.width
                text: t`Look`
                wide: deck.wide
            }
            Text {
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: t`The theme's colours and measures. Every component follows them.`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.bodySize - 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine - 2
                wrap: Text.Wrap
            }
            Flow {
                width: parent.width
                spacing: Theme.m
                Repeater {
                    model: Cards.lookKnobs(deck.lookCard).filter((knob: Cards.Knob) => knob.name !== "theme")
                    ComponentKnob {
                        required property Cards.Knob modelData
                        width: deck.wide ? Math.floor((deck.width - 2 * Theme.m) / 3) : deck.width
                        knob: modelData
                        value: Look[modelData.name]
                        onChanged: (value: unknown) => deck.setLook(modelData, value)
                    }
                }
            }
            StageButton {
                visible: deck.lookSets.length > 0
                text: t`Back to Ljós's own look`
                onPressed: deck.resetLook()
            }
            ComponentTable {
                width: parent.width
                card: deck.lookCard
            }
        }

        // How far down the reader is: two screens past what the view shows.
        readonly property real reach: deck.scroller !== null ? deck.scroller.contentY + 2 * deck.scroller.height : 0
        // The cards made, by component id, and those near enough to be made.
        property list<string> made: []
        property list<string> asked: []

        // Where an item is in the view's content.
        function offset(item: Item): real {
            let y = 0;
            const root = deck.scroller !== null ? deck.scroller.contentItem : undefined;
            for (let at = item; at !== null && at !== root; at = at.parent)
                y += at.y;
            return y;
        }

        function ask(id: string): void {
            if (!deck.made.includes(id) && !deck.asked.includes(id)) {
                deck.asked = deck.asked.concat([id]);
                making.start();
            }
        }

        // A card's page: made now, and scrolled to once it is placed. The
        // cards above it are made then too, as they are near once the view
        // is there, and each one made moves it down: it is kept at the top of
        // the view, a turn at a time, for a few seconds, or until the reader
        // scrolls it themselves.
        property string going: ""
        property int settled: 0
        // Where the view was put last, -1 before it is: a view somewhere
        // else is the reader's scroll, and theirs wins.
        property real landed: -1
        function open(id: string): void {
            deck.going = id;
            deck.settled = 0;
            deck.landed = -1;
            if (!deck.made.includes(id))
                deck.made = deck.made.concat([id]);
            for (const one of deck.all) {
                if (one.id === id)
                    break;
                deck.ask(one.id);
            }
            placing.start();
        }
        Timer {
            id: placing
            interval: 16
            repeat: true
            onTriggered: {
                const moved = deck.landed >= 0 && deck.scroller !== null && Math.abs(deck.scroller.contentY - deck.landed) > 1;
                if (!moved) {
                    for (let i = 0; i < cards.count; i++) {
                        if (deck.all[i]?.id === deck.going)
                            deck.goTo(i);
                    }
                }
                deck.settled = deck.asked.length > 0 ? 0 : deck.settled + 1;
                if (moved || deck.settled > 180) {
                    placing.stop();
                    deck.going = "";
                }
            }
        }
        signal goTo(index: int)

        // A card at a time, each on a turn of its own: a card made moves the
        // ones below it, which may then be near too, and that is the next
        // turn's layout, not this one's.
        Timer {
            id: making
            interval: 16
            onTriggered: {
                const next = deck.asked[0];
                if (next === undefined)
                    return;
                deck.asked = deck.asked.slice(1);
                if (!deck.made.includes(next))
                    deck.made = deck.made.concat([next]);
                if (deck.asked.length > 0)
                    making.start();
            }
        }

        // A card is made once the reader nears it, or passes it, and stays:
        // seventy made at once are more than a phone holds. Until then it is
        // its heading, as the page was written.
        Repeater {
            id: cards
            model: deck.all
            Item {
                id: slot
                required property Cards.Card modelData
                required property int index
                readonly property bool seen: deck.made.includes(slot.modelData.id)
                readonly property bool near: deck.scroller !== null && deck.scroller.height > 0 && deck.offset(slot) < deck.reach

                width: deck.width
                height: built.item !== null ? built.height : waiting.height
                onNearChanged: {
                    if (slot.near)
                        deck.ask(slot.modelData.id);
                }
                Component.onCompleted: {
                    if (slot.near)
                        deck.ask(slot.modelData.id);
                }

                Connections {
                    target: deck
                    function onGoTo(index: int): void {
                        if (index === slot.index && deck.scroller !== null) {
                            deck.scroller.contentY = Math.max(0, Math.min(deck.offset(slot), deck.scroller.contentHeight - deck.scroller.height));
                            deck.landed = deck.scroller.contentY;
                        }
                    }
                }

                ComponentWaiting {
                    id: waiting
                    visible: built.item === null
                    width: parent.width
                    name: slot.modelData.name
                    wide: deck.wide
                }
                Loader {
                    id: built
                    active: slot.seen
                    component: Component {
                        ComponentCard {
                            modelData: slot.modelData
                            width: deck.width
                            samples: samples
                            lookSets: deck.lookSets
                            singleton: deck.singleton
                            live: Cards.liveIn(deck.data, slot.modelData.id)
                            wide: deck.wide
                            scroller: deck.scroller
                        }
                    }
                }
            }
        }
    }
}
