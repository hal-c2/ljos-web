import QtQuick
import QtQuick.Templates as T

T.Button {
    pressesOnEnter: true
    T.ToolButton { pressesOnEnter: true }
    T.Slider { fullKeyboard: true }
    T.RangeSlider { fullKeyboard: true }
    T.MenuBar { menubarKeys: true }
    T.SplitView { windowSplitter: true; collapseDuration: 200 }
}
