// Everything that paints a picture it loaded, each with a file of its own,
// `from` where the test says: loaded before any of it is shown. Every file is
// 40 by 20, and its left half is red, or anything at all where it is only
// the shape of a colour.
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Controls.impl
import QtQuick.Effects

Rectangle {
    id: root
    width: 300
    height: 200
    color: "white"

    property string from

    function at(file) {
        return from && from + "/" + file
    }

    function statuses() {
        const picture = [...icon.contentItem.children].find(item => item.status !== undefined)
        return [plain, tiled, named, drawing, packed, border, picture, tinted, patch, mask].map(item => item?.status)
    }

    function show() {
        shown.visible = true
    }

    Image { id: mask; visible: false; source: root.at("mask.png") }

    Item {
        id: shown
        visible: false

        Image { id: plain; source: root.at("plain.png") }
        Image { id: tiled; x: 50; width: 40; height: 40; fillMode: Image.Tile; verticalAlignment: Image.AlignTop; source: root.at("tiled.png") }
        Image { id: named; x: 100; source: root.at("named.png"); Accessible.name: "A flag" }
        Image { id: drawing; x: 150; width: 40; height: 20; source: root.at("drawing.svg") }
        Image { id: packed; x: 200; width: 40; height: 20; source: root.at("packed.svgz") }
        BorderImage { id: border; y: 50; width: 40; height: 20; border { left: 2; top: 2; right: 2; bottom: 2 } source: root.at("border.png") }
        Button { id: icon; x: 50; y: 50; width: 40; height: 20; padding: 0; icon { source: root.at("icon.png"); color: "red"; width: 40; height: 20 } }
        ColorImage { id: tinted; x: 100; y: 50; color: "red"; source: root.at("tinted.png") }
        NinePatchImage { id: patch; x: 150; y: 50; width: 40; height: 20; source: root.at("patch.png") }
        Rectangle { id: under; visible: false; x: 200; y: 50; width: 40; height: 20; color: "red" }
        MultiEffect { source: under; anchors.fill: under; maskEnabled: true; maskSource: mask }
    }
}
