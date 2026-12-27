// tall.svg is a `viewBox` of 40 by 10 stretched over 40 by 40, all blue: as a
// particle's picture, and as the shape an emitter emits from.
import QtQuick
import QtQuick.Particles

Item {
    id: root
    width: 400; height: 300
    property alias system: system
    property alias painter: painter
    property alias one: one
    property alias mask: mask

    ParticleSystem {
        id: system
        anchors.fill: parent
        ImageParticle { id: painter; groups: ["one"]; source: "../../assets/drawn/tall.svg"; entryEffect: ImageParticle.None }
        Emitter { id: one; group: "one"; x: 200; y: 200; enabled: false; lifeSpan: 5000; size: 40 }
        Emitter { id: mask; group: "mask"; x: 50; y: 50; width: 40; height: 40; enabled: false; lifeSpan: 5000; shape: MaskShape { source: "../../assets/drawn/tall.svg" } }
    }
}
