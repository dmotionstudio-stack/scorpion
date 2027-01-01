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
            model: 12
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
        picture: "slide-start.png"
        heading: qsTr("One button for everything")
        words: qsTr("Apps, files and settings, all from one search.")
    }
    Feature {
        picture: "slide-assistant.png"
        heading: qsTr("Scorpion AI, an app of its own")
        words: qsTr("Chat or talk, and let agents help. It opens when you want it and stays on this computer.")
    }
    Feature {
        picture: "slide-orb.jpg"
        heading: qsTr("The Orb")
        words: qsTr("Say its name or click it, then talk face to face.")
    }
    Feature {
        picture: "slide-human.jpg"
        heading: qsTr("The Humanoid")
        words: qsTr("A hologram figure that turns to you, listens and speaks.")
    }
    Feature {
        picture: "slide-settings.jpg"
        heading: qsTr("Make it yours")
        words: qsTr("Themes, sizes and accessibility in Settings.")
    }
    Feature {
        picture: "slide-chat.jpg"
        heading: qsTr("Chat, plan and build")
        words: qsTr("Ask anything. It works with your files and can write and run code.")
    }
    Feature {
        picture: "slide-agents.jpg"
        heading: qsTr("A team of agents")
        words: qsTr("Coder, researcher, writer, file organizer and more.")
    }
    Feature {
        picture: "slide-skills.jpg"
        heading: qsTr("Skills and schedules")
        words: qsTr("Teach it a job once, then run it again or on a timer.")
    }
    Feature {
        picture: "slide-memory.jpg"
        heading: qsTr("It remembers what you tell it")
        words: qsTr("Stored only on this computer. Edit or delete any of it.")
    }
    Feature {
        heading: qsTr("Private by design")
        words: qsTr("Models, voice, faces and hand gestures never leave this computer.")
    }
    Feature {
        heading: qsTr("Before you restart")
        words: qsTr("Installed beside Windows? The boot menu lets you pick either one.")
    }
}
