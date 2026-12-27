import QtQuick

// Every key that has a signal of its own, each heard by name.
Item {
    id: root
    width: 200
    height: 100
    focus: true

    property var heard: []

    Keys.onLeftPressed: heard.push("left")
    Keys.onRightPressed: heard.push("right")
    Keys.onUpPressed: heard.push("up")
    Keys.onDownPressed: heard.push("down")
    Keys.onTabPressed: heard.push("tab")
    Keys.onBacktabPressed: heard.push("backtab")
    Keys.onAsteriskPressed: heard.push("asterisk")
    Keys.onNumberSignPressed: heard.push("numberSign")
    Keys.onEscapePressed: heard.push("escape")
    Keys.onReturnPressed: heard.push("return")
    Keys.onEnterPressed: heard.push("enter")
    Keys.onDeletePressed: heard.push("delete")
    Keys.onSpacePressed: heard.push("space")
    Keys.onBackPressed: heard.push("back")
    Keys.onCancelPressed: heard.push("cancel")
    Keys.onSelectPressed: heard.push("select")
    Keys.onYesPressed: heard.push("yes")
    Keys.onNoPressed: heard.push("no")
    Keys.onContext1Pressed: heard.push("context1")
    Keys.onContext2Pressed: heard.push("context2")
    Keys.onContext3Pressed: heard.push("context3")
    Keys.onContext4Pressed: heard.push("context4")
    Keys.onCallPressed: heard.push("call")
    Keys.onHangupPressed: heard.push("hangup")
    Keys.onFlipPressed: heard.push("flip")
    Keys.onMenuPressed: heard.push("menu")
    Keys.onVolumeUpPressed: heard.push("volumeUp")
    Keys.onVolumeDownPressed: heard.push("volumeDown")
    Keys.onDigit0Pressed: heard.push("digit0")
    Keys.onDigit5Pressed: heard.push("digit5")
    Keys.onDigit9Pressed: heard.push("digit9")
}
