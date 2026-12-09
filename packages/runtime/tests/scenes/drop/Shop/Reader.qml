import QtQuick

// A block that is handed a Session: a property of the block's type takes the
// one a shell holds.
Text {
    property Session session
    text: session ? "Count " + session.count : "No session"
}
