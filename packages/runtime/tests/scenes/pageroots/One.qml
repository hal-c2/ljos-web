import QtQuick
import Ljos.Blocks
import Alt

Item {
    property string said: Said.word
    ShellLoader { objectName: "loader"; source: "user/Part.ljos" }
}
