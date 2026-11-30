import QtQuick

// An object property that is not a group: what is said of the object it
// holds (`target.height`) is said of that object, not of a group's member.
Item {
    property Item target: Item { width: 1 }
}
