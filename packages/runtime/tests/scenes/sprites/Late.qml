import QtQuick

// Items whose sheets, one each and `from` where the test says, are there
// before they are painted: one that is not shown yet, and a sequence whose
// second sprite comes after its first.
Item {
    id: late
    width: 300; height: 200
    property string from
    property alias played: played
    property alias listed: listed

    AnimatedSprite { id: played; visible: false; width: 20; height: 20; source: late.from && late.from + "/played.png"; frameCount: 4; frameDuration: 100 }
    SpriteSequence {
        id: listed
        x: 50; width: 20; height: 20
        Sprite { name: "first"; source: late.from && late.from + "/first.png"; frameCount: 4; frameDuration: 100; to: { "second": 1 } }
        Sprite { name: "second"; source: late.from && late.from + "/second.png"; frameCount: 4; frameDuration: 100 }
    }
}
