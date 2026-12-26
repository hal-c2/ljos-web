import QtQuick
import Ljos.Blocks
// A contribution two Slots show, one of them in what goes: its delegate, and
// what is in it, throw as they are told.
Item {
  objectName: "root"
  property alias page: page
  Row { objectName: "left"; Slot { objectName: "left-slot"; name: "status" } }
  Loader {
    id: page
    sourceComponent: Item {
      Component.onDestruction: console.log("page ended")
      Row { objectName: "right"; Slot { objectName: "right-slot"; name: "status" } }
    }
  }
  Contribution {
    slot: "status"
    Item {
      objectName: "shown"
      Item { objectName: "part"; Component.onDestruction: { throw new Error("the part at its end") } }
      Component.onDestruction: { throw new Error("the whole at its end") }
    }
  }
}
