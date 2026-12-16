import QtQuick

// Two files of one project, each told of a root of its own where the
// module `Alt` is (#454): each one's ShellLoader offers its part the `Alt`
// its own file was compiled against.
Item {
    objectName: "root"
    One { objectName: "one" }
    Two { objectName: "two" }
}
