/* Scorpion OS installer: what shows while it installs. The logo stays still at the top; a slide for each thing to know,
   with a picture that slides in and slowly grows, every nine seconds (Feature.qml). */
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

    // The logo: the app's kunai, still.
    Image {
        source: "kunai.png"
        width: 64; height: 64
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        anchors.topMargin: 14
        fillMode: Image.PreserveAspectFit
        smooth: true
        z: 1
    }

    // Where in the show it is.
    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 14
        spacing: 8
        z: 1
        Repeater {
            model: 6
            Rectangle {
                width: index === presentation.currentSlide ? 26 : 8
                height: 8; radius: 4
                color: index === presentation.currentSlide ? "#f5c518" : "#4a3a08"
                Behavior on width { NumberAnimation { duration: 300; easing.type: Easing.OutCubic } }
            }
        }
    }

    Feature {
        picture: "slide-desktop.png"
        heading: qsTr("Scorpion OS is being installed")
        words: qsTr("Sit back: here is what you are getting.")
    }
    Feature {
        picture: "slide-desktop.png"
        heading: qsTr("A desktop of its own")
        words: qsTr("Your folders, the tail for your apps, and the assistant bar below.")
    }
    Feature {
        picture: "slide-start.png"
        heading: qsTr("Everything starts here")
        words: qsTr("The gold button opens your apps, recent things and settings. Or just type a question.")
    }
    Feature {
        picture: "slide-assistant.png"
        heading: qsTr("An assistant beside your work")
        words: qsTr("Type or talk to Scorpion in the glowing bar, without leaving what you are doing.")
    }
    Feature {
        heading: qsTr("Private by design")
        words: qsTr("Your AI runs on this computer: models, voice, faces and hand gestures never leave it.")
    }
    Feature {
        heading: qsTr("Before you restart")
        words: qsTr("Installed alongside Windows? The boot menu lets you pick Scorpion OS or Windows each time the computer starts.")
    }
}
