import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/place.ts" as Place
import "logic/light.ts" as Data
import Site
import "light.js" as Light

// How light a Ljós app is: apps built for a small 64-bit Arm machine,
// each one program, with what it weighs on disk and in memory as a Linux
// guest in the browser measured it. The numbers are data (Light/light.json,
// carried in LightBuilt.data); the page writes none of its own, and
// compares with no other toolkit, as none was measured in the same guest.
Column {
    id: light

    // Wide or not as it is made, from what loads it (PageView's Loader
    // says), so a phone never lays out the wide page first and then again.
    property bool wide: Place.wideIn(parent)
    // What the page scrolls in (PageView sets it once loaded).
    property Flickable scroller

    readonly property Data.Light data: Data.lightOf(LightBuilt.data)
    // Whether the reader asked for the guest, and whether the page has it
    // in the stage now (false where the page cannot show one: the desktop).
    property bool asked: false
    property bool booted: false

    width: parent !== null ? parent.width : 680
    spacing: light.wide ? Theme.xxl : Theme.xl
    topPadding: light.wide ? Theme.xl : Theme.m

    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: parent.width
            text: t`How light a Ljós app is`
            color: Theme.text
            font.family: Theme.sans
            font.size: light.wide ? Theme.displaySize : Theme.compactDisplaySize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: light.wide ? Theme.displayLine : Theme.compactDisplayLine
            wrap: Text.Wrap
            readonly property int headingLevel: 1
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            // Until the programs are published, the guest's desktop shows
            // the apps but cannot start them, so the page offers the guest
            // and not a run.
            text: light.data.guest.programsHosted ? t`Each app below is one program for 64-bit Arm, its QML compiled in, with no parser and only the parts of Ljós it asks for. Here is what each weighs, on disk and in memory, measured in a Debian guest that runs in this browser tab. Boot the same guest and run them yourself.` : t`Each app below is one program for 64-bit Arm, its QML compiled in, with no parser and only the parts of Ljós it asks for. Here is what each weighs, on disk and in memory, measured in a Debian guest that runs in this browser tab. Boot the same guest to see where they ran.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.subtitleSize - 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.subtitleLine - 2
            wrap: Text.Wrap
        }
        // When and from what: the numbers are one run's, so they say which.
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: light.data.measured.line
            color: Theme.textMuted
            font.family: Theme.mono
            font.size: Theme.captionSize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine
            wrap: Text.Wrap
        }
    }

    // The guest: its picture as it was measured, until the reader boots
    // it. Booted, the page's element for this item holds the guest's page
    // (light.js), which draws over the picture.
    Column {
        width: parent.width
        spacing: Theme.s

        Rectangle {
            id: stage
            objectName: "light-guest"
            width: parent.width
            // The poster's shape, or taller when a phone's narrow stage
            // would crop the words standing on it.
            height: Math.max(Math.round(width * 10 / 16), invite.height + 2 * Theme.m)
            radius: Theme.radiusLarge
            fill: Theme.stage
            border.color: Theme.stageEdge
            border.width: 1
            clip: true
            Accessible.role: Accessible.Section
            Accessible.name: t`The guest`

            Image {
                anchors.fill: parent
                visible: !light.booted
                source: Theme.dark ? light.data.poster.dark : light.data.poster.light
                fillMode: Image.PreserveAspectCrop
                Accessible.role: Accessible.Graphic
                Accessible.name: light.data.poster.alt
            }
            // The words stand on a ground of their own, not on the picture,
            // so they read in both schemes whatever the poster shows there.
            Rectangle {
                id: invite
                anchors.centerIn: parent
                width: Math.min(parent.width - 2 * Theme.m, 560)
                height: inviteWords.implicitHeight + 2 * Theme.l
                radius: Theme.radius
                fill: "#101114"
                visible: !light.booted
            }
            Column {
                id: inviteWords
                anchors.centerIn: parent
                width: invite.width - 2 * Theme.l
                visible: !light.booted
                spacing: Theme.m

                Text {
                    width: parent.width
                    text: light.asked ? t`The guest opens in your browser.` : t`Debian for 64-bit Arm, booted in this tab, with the apps on its desktop.`
                    color: "#ffffff"
                    font.family: Theme.sans
                    font.size: Theme.subtitleSize
                    font.weight: Font.DemiBold
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.subtitleLine
                    align: Text.AlignHCenter
                    wrap: Text.Wrap
                }
                // Centred in a row of its own: a Column places its
                // children's x itself.
                Item {
                    width: parent.width
                    height: bootButton.height
                    StageButton {
                        id: bootButton
                        anchors.horizontalCenter: parent.horizontalCenter
                        primary: true
                        text: t`Boot the guest`
                        onPressed: {
                            light.asked = true;
                            light.booted = Light.boot("light-guest", light.data.guest.address, t`A Debian guest with the Ljós apps on its desktop`);
                        }
                    }
                }
                Text {
                    width: parent.width
                    text: light.data.guest.download
                    color: "#ffffff"
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    align: Text.AlignHCenter
                    wrap: Text.Wrap
                }
            }
        }
        Text {
            width: Math.min(parent.width, Theme.measure)
            text: light.data.guest.programsHosted ? t`Open the launcher on the guest's desktop and pick a Ljós app. A program is fetched the first time it runs, as the sizes below say.` : t`The Ljós apps are on the guest's desktop, but their programs are not published yet, so they do not start there. The pictures below show them as they ran when they were measured.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine + 4
            wrap: Text.Wrap
        }
    }

    // The table: each app with what it weighs.
    Column {
        width: parent.width
        spacing: Theme.m

        Text {
            width: parent.width
            text: t`What each app weighs`
            color: Theme.text
            font.family: Theme.sans
            font.size: light.wide ? Theme.headlineSize : Theme.headlineSize - 4
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: light.wide ? Theme.headlineLine : Theme.headlineLine - 4
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }

        Repeater {
            model: light.data.apps
            Rectangle {
                id: card
                required property Data.App modelData
                width: light.width
                height: cardRow.implicitHeight + 2 * Theme.m
                radius: Theme.radius
                fill: Theme.surface
                border.color: Theme.divider
                border.width: 1
                Accessible.role: Accessible.Section
                Accessible.name: card.modelData.name

                Grid {
                    id: cardRow
                    x: Theme.m
                    y: Theme.m
                    width: parent.width - 2 * Theme.m
                    columns: light.wide ? 5 : 2
                    columnSpacing: Theme.l
                    rowSpacing: Theme.s

                    Repeater {
                        model: Data.cellsOf(card.modelData, [t`Program`, t`Download`, t`Memory (PSS)`, t`Peak (RSS)`])
                        Column {
                            required property Data.Cell modelData
                            required property int index
                            width: light.wide ? (index === 0 ? cardRow.width - 4 * (120 + Theme.l) : 120) : (cardRow.width - Theme.l) / 2
                            spacing: Theme.xxs

                            Text {
                                width: parent.width
                                text: modelData.label
                                color: modelData.strong ? Theme.text : Theme.textMuted
                                font.family: Theme.sans
                                font.size: modelData.strong ? Theme.bodySize : Theme.captionSize
                                font.weight: modelData.strong ? Font.Bold : Font.Normal
                                lineHeightMode: Text.FixedHeight
                                lineHeight: modelData.strong ? Theme.bodyLine : Theme.captionLine
                                wrap: Text.Wrap
                            }
                            Text {
                                width: parent.width
                                text: modelData.value
                                color: modelData.strong ? Theme.textMuted : Theme.text
                                font.family: modelData.strong ? Theme.sans : Theme.mono
                                font.size: modelData.strong ? Theme.captionSize + 1 : Theme.bodySize
                                lineHeightMode: Text.FixedHeight
                                lineHeight: modelData.strong ? Theme.captionLine + 4 : Theme.bodyLine
                                wrap: Text.Wrap
                            }
                        }
                    }
                }
            }
        }

        Text {
            width: Math.min(parent.width, Theme.measure)
            text: t`Program: the file as built, stripped. Download: the same file gzipped, as the guest fetches it. Memory: the process's proportional set size (PSS), its own pages and its share of those it shares, once the app had settled. Peak: the most resident memory it held at any time. MB is 1,000,000 bytes.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine + 4
            wrap: Text.Wrap
        }
    }

    // How the smartwatch's program came to its size, step by step.
    Column {
        width: parent.width
        spacing: Theme.m
        visible: light.data.steps.length > 0

        Text {
            width: parent.width
            text: t`Where the size goes`
            color: Theme.text
            font.family: Theme.sans
            font.size: light.wide ? Theme.headlineSize : Theme.headlineSize - 4
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: light.wide ? Theme.headlineLine : Theme.headlineLine - 4
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            width: Math.min(parent.width, Theme.measure)
            text: light.data.stepsIntro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        Repeater {
            model: light.data.steps
            Item {
                id: step
                required property Data.Step modelData
                width: light.width
                height: Math.max(stepWords.implicitHeight, stepSize.implicitHeight)
                Accessible.role: Accessible.StaticText
                Accessible.name: step.modelData.what + ": " + Data.megabytes(step.modelData.bytes)

                Text {
                    id: stepWords
                    width: parent.width - stepSize.width - Theme.l
                    text: step.modelData.what
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.bodySize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.bodyLine
                    wrap: Text.Wrap
                }
                Text {
                    id: stepSize
                    x: parent.width - width
                    width: 96
                    text: Data.megabytes(step.modelData.bytes)
                    elide: Text.ElideRight
                    color: Theme.text
                    font.family: Theme.mono
                    font.size: Theme.bodySize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.bodyLine
                    align: Text.AlignRight
                }
            }
        }
    }

    // The apps as the guest showed them, and the Observer attached to one.
    Column {
        width: parent.width
        spacing: Theme.m

        Text {
            width: parent.width
            text: t`As the guest showed them`
            color: Theme.text
            font.family: Theme.sans
            font.size: light.wide ? Theme.headlineSize : Theme.headlineSize - 4
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: light.wide ? Theme.headlineLine : Theme.headlineLine - 4
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Grid {
            width: parent.width
            columns: light.wide ? 2 : 1
            columnSpacing: Theme.l
            rowSpacing: Theme.l

            Repeater {
                model: light.data.pictures
                Column {
                    id: shot
                    required property Data.Picture modelData
                    width: light.wide ? (light.width - Theme.l) / 2 : light.width
                    spacing: Theme.xs

                    Image {
                        width: parent.width
                        height: Math.round(width * shot.modelData.height / shot.modelData.width)
                        source: Theme.dark && shot.modelData.dark !== "" ? shot.modelData.dark : shot.modelData.light
                        fillMode: Image.PreserveAspectFit
                        Accessible.role: Accessible.Graphic
                        Accessible.name: shot.modelData.alt
                    }
                    Text {
                        width: parent.width
                        text: shot.modelData.caption
                        color: Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.captionSize + 1
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine + 4
                        wrap: Text.Wrap
                    }
                }
            }
        }
    }

    // How the numbers were measured: the commits, the date, the guest and
    // each setting a reader's machine would not need.
    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: parent.width
            text: t`How this was measured`
            color: Theme.text
            font.family: Theme.sans
            font.size: light.wide ? Theme.headlineSize : Theme.headlineSize - 4
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: light.wide ? Theme.headlineLine : Theme.headlineLine - 4
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Repeater {
            model: light.data.how
            Text {
                required property string modelData
                width: Math.min(light.width, Theme.measure)
                text: modelData
                color: Theme.text
                font.family: Theme.sans
                font.size: Theme.bodySize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine
                wrap: Text.Wrap
            }
        }
        Repeater {
            model: light.data.settings
            Text {
                required property Data.Setting modelData
                width: Math.min(light.width, Theme.measure)
                text: modelData.name + ": " + modelData.why
                color: Theme.text
                font.family: Theme.sans
                font.size: Theme.bodySize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine
                wrap: Text.Wrap
            }
        }
        LinkButton {
            quiet: true
            label: t`The programs' source, at the commit measured`
            href: light.data.measured.source
        }
    }

    // The guest's licence: the kernel it boots is Linux.
    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: Math.min(parent.width, Theme.measure)
            text: light.data.licence
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine + 4
            wrap: Text.Wrap
        }
        LinkButton {
            quiet: true
            label: t`The guest kernel's source (GPL-2.0)`
            href: light.data.guest.kernelSource
        }
    }
}
