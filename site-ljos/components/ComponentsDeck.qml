import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Design
import Ljos.Components
import "logic/components.ts" as Cards
import Site

// What the components page runs (Site/ComponentsPage.qml): the look's
// panel and a live card for each component with an example, read from
// ComponentsData. A module of its own, fetched once the page runs
// (later.js), so the page's first load carries neither Ljos.Components
// nor its catalogue, and the page as written is its words and names.
Column {
    id: deck

    property bool wide: false
    property Flickable scroller

    readonly property Cards.Data data: Cards.dataOf(ComponentsBuilt.data)
    readonly property Cards.Card lookCard: Cards.lookCard(deck.data)
    readonly property string singleton: deck.data.look !== null ? deck.data.look.singleton : "Look"
    // The look's knobs the reader set, as [name, code]: the theme first.
    property list<var> lookSets: []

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
    Component.onCompleted: {
        samples.seed(true);
        making.start();
    }
    Component.onDestruction: {
        samples.seed(false);
        for (const one of deck.lookSets)
            samples.resetLook(one[0]);
        Look.theme = "";
    }

    function setLook(knob: Cards.Knob, value: var): void {
        Look[knob.name] = value;
        const code = Cards.codeOf(knob, value);
        // A theme picked gives every colour back to it.
        if (knob.name === "theme") {
            for (const one of deck.lookSets.filter((set) => set[0] !== "theme"))
                samples.resetLook(one[0]);
            deck.lookSets = value === "" ? [] : [["theme", code]];
            return;
        }
        const at = deck.lookSets.findIndex((one) => one[0] === knob.name);
        const next = deck.lookSets.slice();
        if (at >= 0)
            next[at] = [knob.name, code];
        else
            next.push([knob.name, code]);
        deck.lookSets = next;
    }

    function resetLook(): void {
        for (const one of deck.lookSets)
            samples.resetLook(one[0]);
        Look.theme = "";
        deck.lookSets = [];
    }

    // The look's knobs: the theme for every component on the page, and
    // its colours and measures one at a time.
    Column {
        visible: deck.lookCard !== null
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`Look`

        ComponentHeading {
            width: parent.width
            text: t`Look`
            wide: deck.wide
        }
        Select {
            id: themes
            width: Math.min(parent.width, 320)
            label: t`Theme`
            hint: t`Applies to every component on the page`
            readonly property list<string> names: [""].concat(Look.themes)
            model: themes.names.map((name: string) => Cards.choiceName(name, t`Ljós`))
            currentIndex: themes.names.indexOf(Look.theme)
            onActivated: (index: int) => {
                const knob = deck.lookCard.knobs.find((one) => one.name === "theme");
                deck.setLook(knob, themes.names[index]);
            }
        }
        Flow {
            width: parent.width
            spacing: Theme.m
            Repeater {
                model: deck.lookCard !== null ? Cards.lookKnobs(deck.lookCard).filter((knob) => knob.name !== "theme") : []
                ComponentKnob {
                    required property Cards.Knob modelData
                    width: deck.wide ? Math.floor((deck.width - 2 * Theme.m) / 3) : deck.width
                    knob: modelData
                    value: Look[modelData.name]
                    onChanged: (value) => deck.setLook(modelData, value)
                }
            }
        }
        StageButton {
            visible: deck.lookSets.length > 0
            text: t`Back to Ljós's own look`
            onPressed: deck.resetLook()
        }
        ComponentTable {
            visible: deck.lookCard !== null
            width: parent.width
            card: deck.lookCard
        }
    }

    // How far down the reader is: two screens past what the view shows.
    readonly property real reach: deck.scroller !== null ? deck.scroller.contentY + 2 * deck.scroller.height : 0
    property int unseen: cards.count

    // Where an item is in the view's content.
    function offset(item: Item): real {
        let y = 0;
        const root = deck.scroller !== null ? deck.scroller.contentItem : null;
        for (let at = item; at !== null && at !== root; at = at.parent)
            y += at.y;
        return y;
    }

    onReachChanged: {
        if (deck.unseen > 0)
            making.start();
    }

    // A card at a time, each on a turn of its own: a card made moves the
    // ones below it, which may then be near too, and that is the next
    // turn's layout, not this one's. Where the cards are is read here, once
    // they are all placed, not by each as the Repeater makes it.
    Timer {
        id: making
        interval: 16
        onTriggered: {
            if (deck.scroller === null || deck.scroller.height <= 0)
                return;
            for (let i = 0; i < cards.count; i++) {
                const slot = cards.itemAt(i);
                if (slot === null || slot.seen)
                    continue;
                if (deck.offset(slot) >= deck.reach)
                    return;
                slot.seen = true;
                deck.unseen -= 1;
                making.start();
                return;
            }
        }
    }

    // A card is made once the reader nears it, or passes it, and stays:
    // seventy made at once are more than a phone holds. Until then it is
    // its heading, as the page was written.
    Repeater {
        id: cards
        model: Cards.cards(deck.data)
        Item {
            id: slot
            required property Cards.Card modelData
            property bool seen: false

            width: deck.width
            height: made.item !== null ? made.item.height : waiting.height

            ComponentWaiting {
                id: waiting
                visible: made.item === null
                width: parent.width
                name: slot.modelData.name
                wide: deck.wide
            }
            Loader {
                id: made
                active: slot.seen
                sourceComponent: Component {
                    ComponentCard {
                        modelData: slot.modelData
                        width: deck.width
                        samples: samples
                        lookSets: deck.lookSets
                        singleton: deck.singleton
                        live: ComponentsBuilt.data.live[slot.modelData.id] ?? null
                        wide: deck.wide
                        scroller: deck.scroller
                    }
                }
            }
        }
    }
}
