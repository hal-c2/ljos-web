import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/place.ts" as Place
import "logic/review.ts" as Review
import Site
import "../nav.js" as Nav
import "later.js" as Later

// The framework review: one mail app written in each framework, every
// entry on the page at once. Its entries and how each is compiled; one
// set of charts, a pass at a time; the code measures; the same feature
// in every entry's code; each entry's MIME library; the same messages
// as each drew them; each framework in a few words; and where to find
// each one. What it says of the entries is data (Review/review.json,
// carried in ReviewBuilt.data), so the page names no framework itself.
Column {
    id: page

    property bool wide: Place.wideIn(parent)
    property Flickable scroller

    readonly property Review.Review review: Review.reviewOf(ReviewBuilt.data)
    // The page runs in a browser and has come to life: a bar made from
    // here on eases in. The bars the build drew stand as they are.
    property bool live: false
    // The pass the charts show, by its id: the GPU's first.
    property string pass: Review.firstOf(Review.passChoices(page.review))
    // What the first load leaves out (the code measures, the code, the
    // MIME libraries, the pictures and the words), fetched once the page has come to life.
    // Not `later`: that name is the page's call for after this frame.
    property Review.Later more: Review.notYet()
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

    width: parent !== null ? parent.width : 680
    spacing: page.wide ? Theme.xxxl : Theme.xxl
    topPadding: page.wide ? Theme.xl : Theme.m

    Component.onCompleted: {
        // A reader's browser or the desktop (later.native.js reads the
        // rest as a file); never the build writing the page, whose first
        // load leaves the rest out.
        if (Nav.inBrowser() || Nav.onDesktop())
            later(() => {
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
            text: t`One app, written in each framework: a mail reader over generated .eml files, with folders, threads, HTML and plain parts, attachments, ranked search and reply drafts. Every entry follows the same spec, and the same scripts measured each on the same machine.`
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

    // The entries, and how each one's code is compiled.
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
            objectName: "reviewCompile"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, page.measure)
            text: t`How an entry's code is compiled moves its numbers, so each says how. Qt Quick is measured both ways: ahead of time, its QML compiled into the program by qmlcachegen, and compiled at run time, built with INBOX_NO_CACHEGEN=ON and run with QML_DISABLE_DISK_CACHE=1 so nothing is kept between runs. Both stand in the same charts. CXX-Qt's QML is compiled ahead of time, Qt Bridge's at run time, and Ljós compiles at load: ljos run compiles the QML and TypeScript to its own IR in memory as the window opens. The table quotes each entry.`
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewFacts {
            objectName: "reviewEntries"
            width: parent.width
            wide: page.wide
            name: t`The entries`
            columns: [t`Entry`, t`Kind`, t`Written in`, t`Version`, t`Runs on`, t`How its code is compiled`]
            shares: [1.1, 0.6, 1.2, 1.1, 1.1, 3.2]
            rows: Review.entryRows(page.review)
        }
    }

    // The numbers: one set of charts, every entry in each, a pass at a
    // time. Not drawn at all where the commit has no results.
    Column {
        visible: page.review.metrics.length > 0
        width: parent.width
        spacing: Theme.l
        Accessible.role: Accessible.Section
        Accessible.name: t`The numbers`

        Text {
            width: parent.width
            text: t`The numbers`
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
            text: t`Each bar is the median of its runs, the line across its end the least to the most, and the bars stand the least first. Lower is better on every chart. The native apps share a scale, the web apps another. Under each chart, the command that measured it and how the pass ran: what drew, the machine, the runs and its load. The numbers compare with each other, not with your computer.`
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
                model: page.review.metrics
                ReviewChart {
                    required property Review.Metric modelData
                    objectName: "reviewChart"
                    width: charts.paired ? charts.half : charts.width
                    review: page.review
                    metric: modelData
                    pass: page.pass
                    live: page.live
                }
            }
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

    // Every entry a link away, each address once.
    Column {
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`Where to find each one`

        Text {
            width: parent.width
            text: t`Where to find each one`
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
        // Entries that share an address stand under one item, its names,
        // and each address is linked once (Review.foundIn).
        Flow {
            id: places
            width: parent.width
            spacing: Theme.m
            Accessible.role: Accessible.List
            Accessible.name: t`Where to find each one`
            Repeater {
                model: Review.foundIn(page.review)
                Column {
                    id: found
                    objectName: "reviewFound"
                    required property Review.Found modelData
                    width: page.wide ? Math.floor((places.width - 2 * Theme.m) / 3) : places.width
                    spacing: Theme.xxs
                    Accessible.role: Accessible.ListItem
                    Accessible.name: found.modelData.names.join(", ")
                    Text {
                        width: parent.width
                        text: found.modelData.names.join(", ")
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize + 1
                        font.weight: Font.DemiBold
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                        Accessible.ignored: true
                    }
                    LinkButton {
                        quiet: true
                        width: Math.min(implicitWidth, found.width)
                        wraps: true
                        label: found.modelData.label
                        href: found.modelData.href
                    }
                }
            }
        }
    }
}
