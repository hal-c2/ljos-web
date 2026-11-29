import QtQml

// What a face of `dumped/native/ljostypes.json`'s Player does, written as
// QML for the test: unlike the stand-in, it has a title and answers seek.
QtObject {
    enum State { Stopped, Playing }
    property int volume
    readonly property string title: "faced"
    signal finished(real position)
    function seek(position) {
        return "sought " + position
    }
}
