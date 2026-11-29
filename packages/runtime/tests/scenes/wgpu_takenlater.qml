// A view nobody sees (beside the page, left of it), whose picture another
// view's square shows only once `taken`: what changes in the unseen view
// before then is in the picture the square is first given.
import QtQuick
import QtQuick3D

Rectangle {
    width: 400
    height: 300
    color: "#000000"
    property bool taken: false
    property color shade: "#ff0000"
    View3D {
        id: unseen
        x: -400
        width: 200
        height: 300
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Color
            clearColor: shade
        }
        OrthographicCamera {
            z: 500
        }
    }
    View3D {
        anchors.fill: parent
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Color
            clearColor: "#202020"
        }
        OrthographicCamera {
            z: 500
        }
        Model {
            source: "#Rectangle"
            visible: taken
            materials: PrincipledMaterial {
                lighting: PrincipledMaterial.NoLighting
                baseColorMap: Texture {
                    sourceItem: taken ? unseen : null
                }
            }
        }
    }
}
