/* Scorpion OS installer: what shows while it installs. The logo stays at the
   top and breathes, with a gold ring turning around it; the messages below
   change every nine seconds. */
import QtQuick 2.0;
import calamares.slideshow 1.0;

Presentation {
    id: presentation

    function onActivate() { }
    function onLeave() { }

    Timer {
        interval: 9000
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: presentation.goToNextSlide()
    }

    Rectangle { anchors.fill: parent; color: "#0e0d0b"; z: -1 }

    Item {
        id: mark
        width: 190; height: 190
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        anchors.topMargin: parent.height * 0.12
        z: 1

        // A soft, steady glow behind the logo (it does not move).
        Rectangle {
            id: glow
            anchors.centerIn: parent
            width: 150; height: 150; radius: 75
            color: "#f5c518"
            opacity: 0.16
        }

        // The logo: the app's kunai, still.
        Image {
            source: "kunai.png"
            width: 150; height: 150
            anchors.centerIn: parent
            fillMode: Image.PreserveAspectFit
            smooth: true
        }
    }

    Slide {
        Text { anchors.horizontalCenter: parent.horizontalCenter; y: parent.height * 0.12 + 220; color: "#f2eee2"; font.pixelSize: 22; text: qsTr("Scorpion OS is being installed") }
    }
    Slide {
        Text { anchors.horizontalCenter: parent.horizontalCenter; y: parent.height * 0.12 + 220; width: parent.width * 0.7; wrapMode: Text.WordWrap; horizontalAlignment: Text.AlignHCenter; color: "#f2eee2"; font.pixelSize: 18
               text: qsTr("Your AI runs on this computer: models, voice, faces and hand gestures never leave it.") }
    }
    Slide {
        Text { anchors.horizontalCenter: parent.horizontalCenter; y: parent.height * 0.12 + 220; width: parent.width * 0.7; wrapMode: Text.WordWrap; horizontalAlignment: Text.AlignHCenter; color: "#f2eee2"; font.pixelSize: 18
               text: qsTr("Installed alongside Windows? The boot menu lets you pick Scorpion OS or Windows each time the computer starts.") }
    }
}
