// An item as a picture in a scene: a red square with a blue one in its
// corner, the Texture's item, shown on the page at the left and on a sheet
// in the view at the right. After a step the red is green: the view draws
// it again though nothing of the scene changed.
import QtQuick
import QtQuick3D

Rectangle {
    id: root
    width: 400
    height: 300
    color: "#202020"

    function step() {
        face.color = "#00ff00";
    }
    function paint(colour: string) {
        face.color = colour;
    }

    Rectangle {
        id: face
        width: 64
        height: 64
        color: "#ff0000"
        Rectangle {
            width: 32
            height: 32
            color: "#0000ff"
        }
    }

    View3D {
        x: 100
        width: 300
        height: 300
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Color
            clearColor: "black"
        }
        OrthographicCamera {
            z: 100
        }
        Model {
            source: "#Rectangle"
            scale: Qt.vector3d(2, 2, 1)
            materials: PrincipledMaterial {
                lighting: PrincipledMaterial.NoLighting
                baseColorMap: Texture {
                    sourceItem: face
                    magFilter: Texture.Nearest
                    minFilter: Texture.Nearest
                }
            }
        }
    }
}
