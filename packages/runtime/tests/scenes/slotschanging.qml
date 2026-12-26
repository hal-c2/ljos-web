import QtQuick
import Ljos.Blocks
// A contribution two Slots show, whose first delegate throws as it goes.
Item {
  id: root
  objectName: "root"
  property bool second: false
  Row { objectName: "left"; Slot { objectName: "left-slot"; name: "status" } }
  Row { objectName: "right"; Slot { objectName: "right-slot"; name: "status" } }
  Component { id: one; Text { objectName: "one"; text: "one"; Component.onDestruction: { throw new Error("one at its end") } } }
  Component { id: other; Text { objectName: "other"; text: "other" } }
  Contribution { slot: "status"; delegate: root.second ? other : one }
}
