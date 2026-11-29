#!/usr/bin/env bash
# Builds scorpion-os-base: the parts of Scorpion OS that are not Scorpion itself (Windows programs through Wine, for now), as a package in
# Scorpion's update repository. An install made from an older image gets them through Software Updater, with no terminal: the scorpion
# package depends on this one, so the next Scorpion update brings it along.
#   bash os/base/build-base-deb.sh <output folder>
# The files that also sit in the image (os/rootfs) are packaged from there, so there is one copy.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OS="$HERE/.."
OUT="$(realpath -m "${1:?usage: build-base-deb.sh <output folder>}")"
VERSION="1.0.$(date -u +%Y%m%d%H%M%S)" # the time: each build is newer than the last
PKG="$(mktemp -d)"
trap 'rm -rf "$PKG"' EXIT

install -d "$PKG/DEBIAN" "$PKG/usr/bin" "$PKG/usr/share/applications" "$PKG/etc/xdg" "$PKG/usr/lib/scorpion-os" "$PKG/usr/lib/systemd/system"
install -m 755 "$OS/rootfs/usr/bin/scorpion-windows" "$PKG/usr/bin/scorpion-windows"
install -m 644 "$OS/rootfs/usr/share/applications/scorpion-windows.desktop" "$OS/rootfs/usr/share/applications/scorpion-windows-programs.desktop" "$PKG/usr/share/applications/"
install -m 644 "$OS/rootfs/etc/xdg/mimeapps.list" "$PKG/etc/xdg/mimeapps.list"
install -m 755 "$HERE/enable-wine32" "$PKG/usr/lib/scorpion-os/enable-wine32"
install -m 644 "$HERE/scorpion-wine32.service" "$PKG/usr/lib/systemd/system/scorpion-wine32.service"
install -m 755 "$HERE/postinst" "$PKG/DEBIAN/postinst"

cat > "$PKG/DEBIAN/control" <<CTL
Package: scorpion-os-base
Version: $VERSION
Architecture: amd64
Maintainer: Scorpion <support@scorpionai.tech>
Section: metapackages
Priority: optional
Depends: wine, wine64, libwine, fonts-wine, winetricks, cabextract, unzip, zenity
Description: Scorpion OS base: Windows programs (Wine)
 Runs Windows programs (.exe, .msi) on Scorpion OS with Wine, with the scorpion-windows launcher
 and the file associations. 32-bit support (wine32) is added after the install.
CTL
mkdir -p "$OUT"
dpkg-deb -Zxz --root-owner-group -b "$PKG" "$OUT/scorpion-os-base_${VERSION}_amd64.deb"
dpkg-deb -f "$OUT"/scorpion-os-base_*_amd64.deb Package Version
