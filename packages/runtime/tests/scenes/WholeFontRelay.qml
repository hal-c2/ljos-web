import QtQuick

// An alias of an alias of a label's font: what is bound to it reaches the
// label by being assigned, as the binding changes.
Item {
    property alias face: inner.face
    property alias shown: inner.shown
    WholeFontAliasCaption { id: inner }
}
