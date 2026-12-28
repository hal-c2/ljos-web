// Two grounds whose shapes are files the test gives, a mesh's triangles and
// a picture's heights, with a ball that falls on each, and a body of a
// mesh's hull with nothing on it.
import QtQuick
import QtQuick3D
import QtQuick3D.Physics

Item {
    id: root
    width: 400
    height: 300

    property int frames: 0
    property alias mesh: triangles
    property alias heights: field
    property alias hull: convex

    PhysicsWorld {
        scene: view.scene
        minimumTimestep: 10
        maximumTimestep: 10
        onFrameDone: root.frames++
    }

    View3D {
        id: view
        anchors.fill: parent

        PerspectiveCamera {
            z: 600
        }

        StaticRigidBody {
            collisionShapes: TriangleMeshShape {
                id: triangles
            }
        }

        DynamicRigidBody {
            id: onMesh
            y: 100
            collisionShapes: SphereShape {
                diameter: 20
            }
        }

        StaticRigidBody {
            x: 3000
            collisionShapes: HeightFieldShape {
                id: field
            }
        }

        StaticRigidBody {
            x: 6000
            collisionShapes: ConvexMeshShape {
                id: convex
            }
        }

        DynamicRigidBody {
            id: onField
            position: Qt.vector3d(3000, 100, 0)
            collisionShapes: SphereShape {
                diameter: 20
            }
        }
    }

    // Both balls above their grounds again.
    function lift() {
        onMesh.reset(Qt.vector3d(0, 100, 0), Qt.vector3d(0, 0, 0))
        onField.reset(Qt.vector3d(3000, 100, 0), Qt.vector3d(0, 0, 0))
    }

    function read() {
        return {
            frames: frames,
            onMesh: Math.round(onMesh.position.y),
            onField: Math.round(onField.position.y)
        }
    }
}
