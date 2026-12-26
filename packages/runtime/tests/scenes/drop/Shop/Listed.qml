import QtQuick

// A block that has what is written inside a use of it in a property.
Text {
    objectName: "listed"
    default property list<QtObject> things
    text: "Listed " + things.map((thing) => thing.objectName).join(" ")
}
