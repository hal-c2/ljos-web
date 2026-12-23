// Qt's 3D, Lottie and media types under the names ljos-ui gives their
// modules, in a file of Ljós's API with no Qt import (ljosui.spec.js):
// Ljos.Scene3D, Ljos.Scene3D.Helpers, Ljos.Scene3D.Effects, Ljos.Lottie
// and Ljos.Media.
import Ljos.Ui
import Ljos.Scene3D
import Ljos.Scene3D.Effects
import Ljos.Scene3D.Helpers as Helpers
import Ljos.Lottie
import Ljos.Media

Item {
    id: root
    width: 200
    height: 100

    property alias node: node
    property alias cube: cube
    property alias master: master
    property alias lottie: lottie
    property alias player: player
    property int stopped: MediaPlayer.StoppedState
    property int ready: LottieAnimation.Ready

    Node {
        id: node
        x: 3
    }
    Helpers.CuboidGeometry {
        id: cube
        xExtent: 2
    }
    ColorMaster {
        id: master
    }
    LottieAnimation {
        id: lottie
        width: 10
        height: 10
    }
    MediaPlayer {
        id: player
    }
}
