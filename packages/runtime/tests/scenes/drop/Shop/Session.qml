import QtQuick

// A block that is no item: what a shell shows of it is what it reads.
QtObject {
    property int count: 0
    function bump() {
        count = count + 1
    }
}
