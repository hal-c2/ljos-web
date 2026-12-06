import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/place.ts" as Place
import "logic/review.ts" as Review
import Site
import "../nav.js" as Nav
import "later.js" as Later

// The framework review: one mail app written in each framework. A reader
// picks which entries to compare, and every part of the page shows those
// alone: the entries' cards, each with its addresses and how its code is
// compiled; one set of charts, a pass at a time; the code measures; the
// same feature in each entry's code; each entry's MIME library; the same
// messages as each drew them; and each framework's words. The pick is
// kept in the address (`?compare=`), the review's own pick writing
// nothing there. What it says of the entries, and the page's words about
// them, are data (Review/review.json, carried in ReviewBuilt.data), so
// the page names no framework itself.
Column {
    id: page

    property bool wide: Place.wideIn(parent)
    property Flickable scroller

    readonly property Review.Review review: Review.reviewOf(ReviewBuilt.data)
    // The entries compared, by id, in the data's order: the review's own
    // pick as the build writes the page and as it comes to life, so the
    // page takes over what the build wrote; then the address's.
    property list<string> picked: page.review.picked
    readonly property Review.Review shown: Review.pickedOf(page.review, page.picked)
    // The page runs in a browser and has come to life: a pick can be made.
    property bool live: false
    // What nav.js gave the page for being told the address's pick when
    // a link or a step back goes to the review with another (Nav.pickWith).
    property int picking: 0
    // The heading a reader opened the page at (`#the-code`), landed on
    // once it stands, and where the code's heading stands in the rest.
    property string wanted: ""
    property real codeAt: -1
    // The pass the charts show, by its id: the GPU's first.
    property string pass: Review.firstOf(Review.passChoices(page.review))
    // What the first load leaves out (the code measures, the code, the
    // MIME libraries, the pictures and the words), fetched once the page has come to life.
    // Not `later`: that name is the page's call for after this frame.
    property Review.Later more: Review.notYet()
    // The picked review whole once the rest has come, for each card's
    // framework words.
    readonly property Review.Whole whole: Review.pickedWhole(Review.wholeOf(page.review, page.more), page.picked)
    property bool asked: false
    property bool failed: false

    // The page's reading measure: about 68 of the body's characters a
    // line, whatever the font and the size a reader asked for, not a
    // width fixed in pixels; the prose under it is set to it.
    FontMetrics {
        id: bodyMetrics
        font.family: Theme.sans
        font.size: Theme.bodySize
    }
    readonly property real measure: {
        // A call is not followed: the height is, and changes with the
        // font once it arrives.
        void bodyMetrics.height;
        const letters = bodyMetrics.advanceWidth("abcdefghijklmnopqrstuvwxyz");
        return typeof letters === "number" ? Math.ceil(letters / 26 * 68) : Theme.measure;
    }
    readonly property real headingSize: page.wide ? Theme.headlineSize - 2 : Theme.headlineSize - 6
    readonly property real headingLine: page.wide ? Theme.headlineLine - 4 : Theme.headlineLine - 8

    function askLater(): void {
        if (page.asked)
            return;
        page.asked = true;
        page.failed = false;
        const failed = (error: unknown): void => {
            // Asked again the next time: a network that failed once may not.
            page.asked = false;
            page.failed = true;
            console.warn(`the rest of the review did not load: ${error}`);
        };
        // A failure where there is no import() at all is said the same.
        try {
            // The rest is made in a turn of its own, not in the promise's
            // job: Ljós stops a job that runs past its slice, and making
            // the rest takes longer than that on a slow machine's debug
            // build, which left its charts' bars half made.
            Later.reviewLater().then((module: Later.Module) => {
                later(() => {
                    page.more = Review.laterOf(module.default);
                    if (!page.more.loaded)
                        failed("review-later.json is not the review's rest");
                });
            }, failed);
        } catch (error) {
            failed(error);
        }
    }

    // The pick an address names, taken only when it is not the one
    // shown: the same ids given again would make every part of the page
    // anew, and the page takes over what the build wrote.
    function repick(search: string): void {
        const asked = Review.pickOf(search, page.review);
        if (asked.join(",") !== page.picked.join(","))
            page.picked = asked;
    }

    function pick(id: string): void {
        page.picked = Review.toggled(page.review, page.picked, id);
        Nav.pickTo(Review.addressOf(page.picked, page.review));
    }

    // A heading of the page's, by its anchor, put under the shell's
    // header with room above it: the code's once the rest has come.
    function scrollToAnchor(anchor: string): void {
        page.wanted = anchor;
        page.landWanted();
    }
    function landWanted(): void {
        const scroller = page.scroller;
        if (scroller === null || page.wanted === "")
            return;
        let at = -1;
        if (page.wanted === "the-numbers")
            at = Place.topOf(numbersHeading.mapToItem(scroller.contentItem, 0, 0));
        else if (page.wanted === "the-code" && page.codeAt >= 0)
            at = Place.topOf(page.mapToItem(scroller.contentItem, 0, page.codeAt));
        if (at < 0)
            return;
        // The numbers stand under the cards, which grow by their
        // framework's words when the rest comes: a reader who opened the
        // page at them is landed on them again then (rest.onLoaded).
        if (page.wanted !== "the-numbers" || page.more.loaded)
            page.wanted = "";
        scroller.contentY = Math.max(0, Math.min(at - Theme.l, scroller.contentHeight - scroller.height));
    }

    width: parent !== null ? parent.width : 680
    spacing: page.wide ? Theme.xxxl : Theme.xxl
    topPadding: page.wide ? Theme.xl : Theme.m

    Component.onDestruction: Nav.pickDone(page.picking)
    Component.onCompleted: {
        // A reader's browser or the desktop (later.native.js reads the
        // rest as a file); never the build writing the page, whose first
        // load leaves the rest out.
        if (Nav.inBrowser() || Nav.onDesktop())
            later(() => {
                if (Nav.inBrowser()) {
                    page.repick(Nav.pickIn());
                    page.picking = Nav.pickWith("/review/", (search) => page.repick(search));
                }
                page.live = true;
                page.askLater();
            });
    }

    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: parent.width
            text: t`Totally biased review of mostly Rust UI frameworks`
            color: Theme.text
            font.family: Theme.sans
            font.size: page.wide ? Theme.displaySize : Theme.compactDisplaySize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.wide ? Theme.displayLine : Theme.compactDisplayLine
            wrap: Text.Wrap
            readonly property int headingLevel: 1
            Accessible.role: Accessible.Heading
        }
        Text {
            objectName: "reviewIntro"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: page.review.copy.intro
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        Text {
            objectName: "reviewIntro"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: t`The bias is the point: the people who make Ljós wrote this review. So every chart puts Ljós where its number puts it, and where it loses, it says so in the same words as for any other.`
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        Text {
            objectName: "reviewIntro"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            readonly property string runLink: Nav.anchor(page.review.repo.href, t`Run it yourself`, true, Theme.link)
            readonly property string published: t`Each app's whole code, its data and the scripts that measured them are in one repository, at the commit this page is built from.`
            format: Text.RichText
            text: `${published} ${runLink}`
            color: Theme.text
            linkColor: Theme.link
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
            onLinkActivated: (to) => Nav.go(to)
        }
    }

    ReviewPicker {
        width: parent.width
        review: page.review
        picked: page.picked
        live: page.live
        measure: page.measure
        onPick: (id) => page.pick(id)
    }

    // The entries picked, a card for each framework, every picked one at
    // once: its site, each entry with what it is, how its code is
    // compiled and its addresses, each linked once in the card, then the
    // framework's words once the rest has come (ReviewWords).
    Column {
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`The entries`

        Text {
            width: parent.width
            text: t`The entries`
            color: Theme.text
            font.family: Theme.sans
            font.size: page.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: page.review.copy.sections.frameworks
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        // As many cards a row as hold 480 pixels each, the framework's
        // words read in them at a comfortable measure; one on a phone.
        Flow {
            id: cards
            width: parent.width
            spacing: Theme.m
            readonly property int columns: Math.max(1, Math.floor((cards.width + Theme.m) / (480 + Theme.m)))
            readonly property real cell: Math.floor((cards.width - (cards.columns - 1) * Theme.m) / cards.columns)
            Accessible.role: Accessible.List
            Accessible.name: t`The entries`
            Repeater {
                model: Review.cardsOf(page.shown)
                Rectangle {
                    id: card
                    objectName: "reviewCard"
                    required property Review.Card modelData
                    readonly property Review.Family family: Review.familyOf(page.whole, card.modelData.id)
                    width: cards.cell
                    height: inside.height + 2 * Theme.m
                    radius: Theme.radius
                    fill: Theme.surface
                    border.color: Theme.border
                    border.width: 1
                    Accessible.role: Accessible.ListItem
                    Accessible.name: card.modelData.name

                    Column {
                        id: inside
                        x: Theme.m
                        y: Theme.m
                        width: card.width - 2 * Theme.m
                        spacing: Theme.s

                        // The framework's name, linked to its site.
                        Text {
                            width: parent.width
                            format: Text.RichText
                            text: card.modelData.site === "" ? Nav.escape(card.modelData.name) : Nav.anchor(card.modelData.site, card.modelData.name, false, Theme.text)
                            color: Theme.text
                            linkColor: Theme.text
                            font.family: Theme.sans
                            font.size: Theme.bodySize
                            font.weight: Font.Bold
                            lineHeightMode: Text.FixedHeight
                            lineHeight: Theme.bodyLine
                            wrap: Text.Wrap
                            onLinkActivated: (to) => Nav.go(to)
                            readonly property int headingLevel: 3
                            Accessible.role: Accessible.Heading
                        }
                        Repeater {
                            model: card.modelData.entries
                            Column {
                                id: entry
                                objectName: "reviewCardEntry"
                                required property Review.CardEntry modelData
                                width: inside.width
                                spacing: Theme.xxs
                                Accessible.role: Accessible.Grouping
                                Accessible.name: entry.modelData.name

                                Text {
                                    objectName: "reviewCardEntryName"
                                    visible: entry.modelData.titled
                                    width: parent.width
                                    text: entry.modelData.name
                                    format: Text.PlainText
                                    color: Theme.text
                                    font.family: Theme.sans
                                    font.size: Theme.captionSize + 1
                                    font.weight: Font.DemiBold
                                    lineHeightMode: Text.FixedHeight
                                    lineHeight: Theme.captionLine + 2
                                    wrap: Text.Wrap
                                    Accessible.ignored: true
                                }
                                Text {
                                    objectName: "reviewFacts"
                                    width: parent.width
                                    text: entry.modelData.facts
                                    format: Text.PlainText
                                    color: Theme.textMuted
                                    font.family: Theme.sans
                                    font.size: Theme.captionSize
                                    lineHeightMode: Text.FixedHeight
                                    lineHeight: Theme.captionLine
                                    wrap: Text.Wrap
                                }
                                // How its code is compiled, as a label: the
                                // footnote at the page's foot says why.
                                Rectangle {
                                    width: Math.min(compiled.implicitWidth + 2 * Theme.xs, entry.width)
                                    height: compiled.height + 4
                                    radius: Theme.radiusSmall
                                    fill: Theme.surfaceSelected
                                    border.color: Theme.border
                                    border.width: 1
                                    Text {
                                        id: compiled
                                        objectName: "reviewCompileLabel"
                                        x: Theme.xs
                                        y: 2
                                        width: Math.min(implicitWidth, entry.width - 2 * Theme.xs)
                                        text: entry.modelData.label
                                        format: Text.PlainText
                                        color: Theme.text
                                        font.family: Theme.sans
                                        font.size: Theme.captionSize
                                        font.weight: Font.DemiBold
                                        lineHeightMode: Text.FixedHeight
                                        lineHeight: Theme.captionLine
                                        wrap: Text.Wrap
                                    }
                                }
                                Repeater {
                                    model: entry.modelData.links
                                    LinkButton {
                                        required property Review.Link modelData
                                        quiet: true
                                        width: Math.min(implicitWidth, entry.width)
                                        wraps: true
                                        label: modelData.label
                                        href: modelData.href
                                    }
                                }
                            }
                        }
                        // Made only once the rest has come: the build's
                        // page has no words, and what hydration takes
                        // over must be what the build wrote.
                        Repeater {
                            model: page.more.loaded ? [card.family] : []
                            ReviewWords {
                                required property Review.Family modelData
                                width: inside.width
                                review: page.whole
                                family: modelData
                            }
                        }
                    }
                }
            }
        }
    }

    // The numbers: one set of charts, every entry in each, a pass at a
    // time. Not drawn at all where the commit has no results.
    Column {
        visible: page.shown.metrics.length > 0
        width: parent.width
        spacing: Theme.l
        Accessible.role: Accessible.Section
        Accessible.name: t`The numbers`

        Text {
            id: numbersHeading
            width: parent.width
            format: Text.RichText
            text: `<a name="the-numbers"></a>${Nav.escape(t`The numbers`)}`
            color: Theme.text
            font.family: Theme.sans
            font.size: page.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            objectName: "reviewNumbersAbout"
            text: page.review.copy.sections.numbers
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewChoices {
            width: parent.width
            name: t`Pass`
            choices: Review.passChoices(page.review)
            chosen: page.pass
            onChose: (id) => page.pass = id
        }
        // What the pass shown is, in the copy's words.
        Text {
            objectName: "reviewPassWhat"
            visible: text !== ""
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: Review.passWhat(page.shown, page.pass)
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine
            wrap: Text.Wrap
        }
        ReviewMeasured {
            width: parent.width
            review: page.shown
            pass: page.pass
        }
        // Said once for every chart split native and web.
        Text {
            visible: Review.splitIn(page.shown)
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: t`Native and web apps are measured differently here, so each has a scale of its own: compare within a group, not across.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
            font.italic: true
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine
            wrap: Text.Wrap
        }
        // Two charts a row where the row is wide enough for two, each
        // the half of the row this Flow has, so the right one ends at its
        // edge; one a row otherwise.
        Flow {
            id: charts
            width: parent.width
            spacing: Theme.xl
            readonly property real half: Math.floor((charts.width - Theme.xl) / 2)
            readonly property bool paired: page.wide && charts.half >= 420
            Repeater {
                model: page.shown.metrics
                ReviewChart {
                    required property Review.Metric modelData
                    objectName: "reviewChart"
                    width: charts.paired ? charts.half : charts.width
                    review: page.shown
                    metric: modelData
                    pass: page.pass
                }
            }
        }
        // The machine every pass ran on and where the numbers come from,
        // said once under the charts, in the copy's words. It links
        // nothing: "Run it yourself" links the review's repository once
        // for the page.
        Text {
            objectName: "reviewMachine"
            visible: (page.review.copy.machine ?? "") !== ""
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            format: Text.PlainText
            text: `${page.review.copy.machine ?? ""} ${page.review.copy.source ?? ""}`.trim()
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine
            wrap: Text.Wrap
        }
    }

    // The code measures, the code, the MIME libraries, the pictures and
    // the words: the rest of the review, which the first load leaves out
    // (scripts/build.mjs), fetched once the page is in a browser and has
    // come to life.
    ReviewRestLoader {
        id: rest
        width: parent.width
        active: page.more.loaded
        onLoaded: {
            item.width = bind(() => rest.width);
            item.more = bind(() => page.more);
            item.wide = bind(() => page.wide);
            item.scroller = bind(() => page.scroller);
            item.measure = bind(() => page.measure);
            item.headingSize = bind(() => page.headingSize);
            item.headingLine = bind(() => page.headingLine);
            item.picked = bind(() => page.picked);
            page.codeAt = bind(() => {
                const at = Review.codeAtIn(item);
                return at < 0 ? -1 : rest.y + at;
            });
            // A reader who opened the page at the code lands on it now,
            // and one at the numbers again, under the cards' words.
            later(() => page.landWanted());
        }
    }
    Text {
        objectName: "reviewWaiting"
        visible: !rest.active || rest.status !== Loader.Ready
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        width: Math.min(parent.width, page.measure)
        text: page.failed || rest.status === Loader.Error ? t`The rest of the review (how much code each is, each entry's code, its MIME library, its pictures and a few words on each framework) did not load. Reload the page to try again, or read it all in the repository.` : t`How much code each is, each entry's code, its MIME library, its pictures and a few words on each framework come once the page has loaded.`
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.bodySize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine
        wrap: Text.Wrap
    }

    // Why each entry's card says how its code is compiled, at the foot.
    Text {
        objectName: "reviewCompileFootnote"
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        width: Math.min(parent.width, page.measure)
        text: page.review.copy.compile_footnote
        format: Text.PlainText
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
}
