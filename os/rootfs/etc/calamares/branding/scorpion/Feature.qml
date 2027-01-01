/* One slide of the installer's show: a heading, a line and (some of them) a picture, coming in as the slide does. */
import QtQuick 2.0;
import calamares.slideshow 1.0;

Slide {
    id: slide
    property string heading
    property string words
    property string picture: ""

    onVisibleChanged: if (visible) enter.restart()

    Column {
        id: text
        width: parent.width * 0.8
        anchors.horizontalCenter: parent.horizontalCenter
        y: slide.picture ? 92 : parent.height * 0.38
        spacing: 8
        Text { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.WordWrap; color: "#f5c518"; font.pixelSize: 26; font.family: "Chakra Petch"; text: slide.heading }
        Text { width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.WordWrap; color: "#f2eee2"; font.pixelSize: 17; text: slide.words }
    }

    Rectangle {
        id: frame
        visible: slide.picture !== ""
        anchors.top: text.bottom
        anchors.topMargin: 18
        width: Math.min(parent.width * 0.84, (parent.height - text.y - text.height - 60) * 16 / 9)
        height: width * 9 / 16
        x: (parent.width - width) / 2 + shift.x
        color: "#15130d"
        border.color: "#f5c518"
        clip: true
        transform: Translate { id: shift }
        Image {
            id: shot
            anchors.fill: parent
            anchors.margins: 2
            source: slide.picture
            fillMode: Image.PreserveAspectFit
            smooth: true
        }
    }

    ParallelAnimation {
        id: enter
        NumberAnimation { target: text; property: "opacity"; from: 0; to: 1; duration: 600 }
        NumberAnimation { target: frame; property: "opacity"; from: 0; to: 1; duration: 800 }
        NumberAnimation { target: shift; property: "x"; from: 90; to: 0; duration: 800; easing.type: Easing.OutCubic }
        NumberAnimation { target: shot; property: "scale"; from: 1.0; to: 1.07; duration: 9000 }
    }
}
