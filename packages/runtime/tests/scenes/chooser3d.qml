// A Repeater3D whose DelegateChooser matches no choice for a row: the row
// counts and has no node, and the nodes of the others are drawn.
import QtQuick
import QtQuick3D
import QtQml.Models

Rectangle {
    id: root
    width: 200
    height: 100
    color: "#202020"

    function read() {
        let objects = [];
        for (let i = 0; i < rep.count; i++) objects.push(rep.objectAt(i) ? rep.objectAt(i).objectName : null);
        let children = [];
        for (let i = 0; i < holder.children.length; i++) children.push(holder.children[i] === rep ? "rep" : holder.children[i].objectName);
        let own = [];
        for (let i = 0; i < rep.children.length; i++) own.push(rep.children[i].objectName);
        return { count: rep.count, objects: objects, children: children.join(","), own: own.join(",") };
    }
    function setKind(row, kind) { kinds.setProperty(row, "kind", kind) }

    ListModel {
        id: kinds
        ListElement { kind: "a" }
        ListElement { kind: "z" }
        ListElement { kind: "b" }
    }
    View3D {
        anchors.fill: parent
        camera: camera
        OrthographicCamera { id: camera; z: 500 }
        Node {
            id: holder
            Repeater3D {
                id: rep
                model: kinds
                delegate: DelegateChooser {
                    role: "kind"
                    DelegateChoice { roleValue: "a"; Model { objectName: "A" + index; source: "#Cube"; x: index * 60 - 60; scale: Qt.vector3d(0.3, 0.3, 0.3); materials: DefaultMaterial { lighting: DefaultMaterial.NoLighting; diffuseColor: "#ff0000" } } }
                    DelegateChoice { roleValue: "b"; Model { objectName: "B" + index; source: "#Cube"; x: index * 60 - 60; scale: Qt.vector3d(0.3, 0.3, 0.3); materials: DefaultMaterial { lighting: DefaultMaterial.NoLighting; diffuseColor: "#0000ff" } } }
                }
            }
        }
    }
}
