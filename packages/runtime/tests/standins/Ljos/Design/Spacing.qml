pragma Singleton
import QtQuick

// Every step Ljós's own has, in its order, so that what reads the others
// (the Observer) is laid out; `md` is one a test can tell from Ljós's.
QtObject {
    readonly property int unit: 4
    readonly property int none: 0
    readonly property int xxs: 4
    readonly property int xs: 8
    readonly property int sm: 10
    readonly property int md: 12
    readonly property int lg: 24
    readonly property int xl: 32
    readonly property int xxl: 48
    readonly property int xxxl: 64
}
