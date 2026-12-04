import QtQuick
import "moduletyped/scenes.ts" as Scenes

// #274: a property typed with a module's type is held as a `var` is.
Item {
    property Scenes.MaybeScene scene
    property Scenes.Scene given: Scenes.made(3)
    property Item item

    function unset() { return [scene === undefined, item === null, given.yaw] }
    function set(yaw) { scene = Scenes.made(yaw); return scene.yaw }
    function cleared() { scene = undefined; return scene === undefined }
}
