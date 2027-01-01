// Scorpion OS: the installer's steps as a thin progress bar along the top,
// in place of the sidebar (branding.desc: "sidebar: qml,top").
import io.calamares.ui 1.0
import io.calamares.core 1.0
import QtQuick 2.3

Rectangle {
    id: bar
    height: 48
    color: "#0e0d0b"

    Row {
        id: segments
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: 14 }
        spacing: 6

        Repeater {
            id: steps
            model: ViewManager

            Rectangle {
                width: (segments.width - segments.spacing * (steps.count - 1)) / steps.count
                height: 4
                radius: 2
                color: index <= ViewManager.currentStepIndex ? "#f5c518" : "#2c2921"

                // The current step's name, under the left edge of the bar.
                Text {
                    visible: index === ViewManager.currentStepIndex
                    x: -index * (parent.width + segments.spacing)
                    y: 10
                    color: "#a9a395"
                    font.pixelSize: 13
                    text: qsTr("Step %1 of %2").arg(index + 1).arg(steps.count) + "  ·  " + display
                }
            }
        }
    }
}
