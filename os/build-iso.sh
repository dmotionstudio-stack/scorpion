#!/usr/bin/env bash
# Scorpion OS: builds the bootable live / installer ISO from Ubuntu 24.04 LTS
# packages, with Scorpion as the desktop. Run as root on Ubuntu 24.04 (the
# GitHub workflow .github/workflows/scorpion-os.yml does this):
#
#   sudo os/build-iso.sh release/scorpion_0.1.7_amd64.deb
#
# What it does:
#   1. debootstrap: an Ubuntu "noble" base system in work/chroot
#   2. installs the packages in config/packages.list (kernel, firmware and
#      drivers, NetworkManager, PipeWire, Bluetooth, the labwc session,
#      apps, the Calamares installer) and Firefox from Mozilla's repository
#   3. builds lswt (lists windows for Scorpion's taskbar; not in Ubuntu 24.04)
#   4. installs Scorpion's .deb and the files in rootfs/ (session, installer
#      settings, branding)
#   5. packs the system into casper/filesystem.squashfs (the live system)
#   6. makes it bootable: BIOS (GRUB) and UEFI with Secure Boot (Ubuntu's
#      signed shim and GRUB), from a DVD or a USB stick
#   7. writes out/scorpion-os-VERSION-amd64.iso and its SHA-256
#
# Environment: WORK (scratch folder, needs ~25 GB), OUT, MIRROR,
# SCORPION_OS_VERSION, BUNDLE (a folder with models/*.gguf and voice/: the
# built-in model and voice, in /usr/share/scorpion).
set -euo pipefail

OS_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$OS_DIR")"
DEB="$(realpath "${1:?usage: sudo os/build-iso.sh path/to/scorpion_VERSION_amd64.deb}")"
VERSION="${SCORPION_OS_VERSION:-0.1}"
SUITE=noble
MIRROR="${MIRROR:-http://archive.ubuntu.com/ubuntu}"
WORK="${WORK:-$OS_DIR/work}"
OUT="${OUT:-$OS_DIR/out}"
CHROOT="$WORK/chroot"
IMAGE="$WORK/image"
VARIANT="${SCORPION_OS_VARIANT:-full}" # lite: the same system without the built-in model and voice (BUNDLE not given): a much smaller image
ISO="$OUT/scorpion-os-$VERSION$([ "$VARIANT" = lite ] && echo -lite || true)-amd64.iso"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Run as root (sudo)."
[ -f "$DEB" ] || die "No such file: $DEB"
case "$(basename "$DEB")" in scorpion-os-base_*) die "That is the base package: give the scorpion_*.deb (the base package is found beside it).";; esac
for tool in debootstrap mksquashfs xorriso grub-mkstandalone mkfs.vfat mmd mcopy; do
  command -v "$tool" >/dev/null || die "Missing $tool. Install: apt-get install debootstrap squashfs-tools xorriso grub-pc-bin grub-efi-amd64-bin mtools dosfstools"
done
[ -f /usr/lib/grub/i386-pc/cdboot.img ] || die "Missing GRUB's BIOS images: apt-get install grub-pc-bin"

# Everything mounted into the chroot is unmounted again, even after an error.
MOUNTS=()
unmount_all() {
  local i
  for ((i = ${#MOUNTS[@]} - 1; i >= 0; i--)); do umount -lf "${MOUNTS[$i]}" 2>/dev/null || true; done
  MOUNTS=()
}
trap unmount_all EXIT
mount_in() { mount "$@"; MOUNTS+=("${!#}"); }
# A command inside the new system, with a clean environment.
in_chroot() { chroot "$CHROOT" /usr/bin/env -i HOME=/root TERM=dumb PATH=/usr/sbin:/usr/bin:/sbin:/bin LANG=C.UTF-8 DEBIAN_FRONTEND=noninteractive "$@"; }
# The package names in a list file (comments and blank lines skipped).
packages() { sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$1" | xargs; }
APT_INSTALL=(apt-get install -y --no-install-recommends -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

rm -rf "$WORK"
mkdir -p "$CHROOT" "$IMAGE" "$OUT"

log "1/7 Ubuntu $SUITE base system"
# APT_CACHE (the workflow's cache folder): the downloaded packages are kept there between builds.
CACHE_ARGS=()
[ -n "${APT_CACHE:-}" ] && { mkdir -p "$APT_CACHE/debootstrap" "$APT_CACHE/archives"; CACHE_ARGS=(--cache-dir="$APT_CACHE/debootstrap"); }
debootstrap --arch=amd64 --variant=minbase --components=main,restricted,universe,multiverse "${CACHE_ARGS[@]}" "$SUITE" "$CHROOT" "$MIRROR"

mount_in -t proc proc "$CHROOT/proc"
mount_in -t sysfs sysfs "$CHROOT/sys"
mount_in --bind /dev "$CHROOT/dev"
mount_in --bind /dev/pts "$CHROOT/dev/pts"
mount_in -t tmpfs tmpfs "$CHROOT/run"
# The packages apt downloads go to (and come from) the cache, which is mounted over the system's own folder, so none of them is in the image.
if [ -n "${APT_CACHE:-}" ]; then
  mkdir -p "$CHROOT/var/cache/apt/archives"
  mount_in --bind "$APT_CACHE/archives" "$CHROOT/var/cache/apt/archives"
fi
rm -f "$CHROOT/etc/resolv.conf"
cp /etc/resolv.conf "$CHROOT/etc/resolv.conf"

rm -f "$CHROOT/etc/apt/sources.list"
cat > "$CHROOT/etc/apt/sources.list.d/ubuntu.sources" <<EOF
Types: deb
URIs: $MIRROR
Suites: $SUITE $SUITE-updates $SUITE-backports
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: http://security.ubuntu.com/ubuntu
Suites: $SUITE-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
EOF
# Services don't start inside the build.
printf '#!/bin/sh\nexit 101\n' > "$CHROOT/usr/sbin/policy-rc.d"
chmod 755 "$CHROOT/usr/sbin/policy-rc.d"
echo scorpion > "$CHROOT/etc/hostname"

log "2/7 System packages: kernel, drivers, network, sound, session, apps, installer"
in_chroot apt-get update
in_chroot "${APT_INSTALL[@]}" $(packages "$OS_DIR/config/packages.list")
for p in $(packages "$OS_DIR/config/packages-optional.list"); do
  in_chroot "${APT_INSTALL[@]}" "$p" || echo "(optional package $p skipped)"
done

# Windows programs (.exe, .msi): Wine, 64-bit and 32-bit (many installers and older programs are 32-bit), with winetricks for the
# components some of them need. Each package is optional, so a change in Ubuntu's archive never stops the build.
in_chroot dpkg --add-architecture i386
in_chroot apt-get update
for p in $(packages "$OS_DIR/config/packages-windows.list"); do
  in_chroot "${APT_INSTALL[@]}" "$p" || echo "(Windows support package $p skipped)"
done
in_chroot sh -c 'command -v wine >/dev/null' || echo "WARNING: Wine did not install: Windows programs will not run on this image."

# Firefox from Mozilla's own repository (Ubuntu's is a snap, which can't be
# set up inside an image build).
install -d -m 755 "$CHROOT/etc/apt/keyrings"
curl -fsSL https://packages.mozilla.org/apt/repo-signing-key.gpg -o "$CHROOT/etc/apt/keyrings/packages.mozilla.org.asc"
cat > "$CHROOT/etc/apt/sources.list.d/mozilla.sources" <<'EOF'
Types: deb
URIs: https://packages.mozilla.org/apt
Suites: mozilla
Components: main
Architectures: amd64
Signed-By: /etc/apt/keyrings/packages.mozilla.org.asc
EOF
cat > "$CHROOT/etc/apt/preferences.d/mozilla" <<'EOF'
Package: *
Pin: origin packages.mozilla.org
Pin-Priority: 1000
EOF
in_chroot apt-get update
in_chroot "${APT_INSTALL[@]}" firefox
# Flathub for apps (system-wide; Scorpion's agent installs apps from it).
in_chroot flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo

log "3/7 lswt (the window list for Scorpion's taskbar)"
in_chroot "${APT_INSTALL[@]}" gcc make libc6-dev libwayland-dev libwayland-bin git
in_chroot sh -c 'cd /tmp && (git clone --depth 1 --branch v2.0.0 https://git.sr.ht/~leon_plickat/lswt || git clone --depth 1 https://git.sr.ht/~leon_plickat/lswt) && make -C lswt && make -C lswt install PREFIX=/usr && rm -rf lswt'
in_chroot apt-get purge -y gcc make libc6-dev libwayland-dev git
in_chroot apt-get autoremove -y --purge
in_chroot lswt --help >/dev/null 2>&1 || in_chroot test -x /usr/bin/lswt || die "lswt didn't build"

log "4/7 Scorpion and the Scorpion OS files"
# The scorpion package depends on scorpion-os-base (built next to it), so both are installed together.
cp "$DEB" "$CHROOT/tmp/scorpion.deb"
BASE_DEBS=()
for b in "$(dirname "$DEB")"/scorpion-os-base_*_amd64.deb; do
  [ -e "$b" ] || continue
  cp "$b" "$CHROOT/tmp/scorpion-os-base.deb"; BASE_DEBS=(/tmp/scorpion-os-base.deb)
done
in_chroot "${APT_INSTALL[@]}" /tmp/scorpion.deb "${BASE_DEBS[@]}"
rm -f "$CHROOT/tmp/scorpion.deb" "$CHROOT/tmp/scorpion-os-base.deb"
# System files belong to root: the checkout's owner (the build user) would
# make sudo ignore /etc/sudoers.d and leave files writable by user 1001.
cp -a --no-preserve=ownership "$OS_DIR/rootfs/." "$CHROOT/"
sh "$OS_DIR/patch-calamares.sh" "$CHROOT" # installs onto Btrfs (see the file)
# The installer slideshow (branding show.qml) in the languages Scorpion OS ships:
# compile each lang/calamares-scorpion_<lang>.ts to the .qm Calamares loads by the
# chosen language, then drop the .ts sources from the image. (Calamares' own pages
# are translated by its package; these are Scorpion's own slideshow strings.)
BRAND_LANG="$CHROOT/etc/calamares/branding/scorpion/lang"
LRELEASE="$(command -v lrelease || command -v lrelease-qt5 || true)"
[ -n "$LRELEASE" ] || { echo "build-iso: lrelease not found; install qttools5-dev-tools" >&2; exit 1; }
for ts in "$BRAND_LANG"/calamares-scorpion_*.ts; do
  [ -e "$ts" ] || continue
  "$LRELEASE" -silent "$ts" -qm "${ts%.ts}.qm"
done
rm -f "$BRAND_LANG"/calamares-scorpion_*.ts
chmod 755 "$CHROOT/usr/bin/scorpion-session" "$CHROOT/usr/bin/scorpion-install" "$CHROOT/usr/bin/scorpion-windows" "$CHROOT/usr/bin/scorpion-recovery" "$CHROOT/usr/bin/scorpion-backup" "$CHROOT/usr/bin/scorpion-nightlight" "$CHROOT"/usr/lib/scorpion-os/*
chmod 600 "$CHROOT/etc/netplan/01-network-manager-all.yaml"
# The design's defaults for apps (usr/share/glib-2.0/schemas) and its fonts.
in_chroot /usr/lib/x86_64-linux-gnu/glib-2.0/glib-compile-schemas /usr/share/glib-2.0/schemas
in_chroot fc-cache -f
# The terminal's prompt (etc/scorpion/bashrc).
printf '\n. /etc/scorpion/bashrc\n' >> "$CHROOT/etc/bash.bashrc"
# System snapshots: the command, its sudo rule (checked: a broken sudoers file
# would lock sudo out) and apt's hook (checked: a broken one stops apt).
chmod 755 "$CHROOT/usr/bin/scorpion-snapshot"
chmod 440 "$CHROOT/etc/sudoers.d/scorpion-snapshot" "$CHROOT/etc/sudoers.d/scorpion-update"
in_chroot visudo -cf /etc/sudoers.d/scorpion-snapshot
in_chroot visudo -cf /etc/sudoers.d/scorpion-update
in_chroot apt-config dump >/dev/null

# Updates are Scorpion's (Settings → This computer, and its "Updates ready"
# notice): Ubuntu's pop-up doesn't appear. Software Updater stays installed
# for anyone who wants it, and security updates still install by themselves
# (unattended-upgrades).
in_chroot apt-get purge -y update-notifier update-notifier-common >/dev/null 2>&1 || true
rm -f "$CHROOT/etc/xdg/autostart/update-notifier.desktop"

# No account, no advertising ID, no tracking. The ubuntu-minimal base ships none
# of Ubuntu's phone-home tools, but purge them in case a dependency pulls one in,
# and silence the motd news fetch. No usage data is sent. The system still goes
# online for updates (all of them by default, see 52scorpion-auto-upgrades),
# drivers and the clock. (There is no advertising ID on Linux to begin with.)
in_chroot apt-get purge -y ubuntu-report popularity-contest apport whoopsie >/dev/null 2>&1 || true
in_chroot systemctl disable --now motd-news.timer >/dev/null 2>&1 || true
in_chroot systemctl mask motd-news.service motd-news.timer >/dev/null 2>&1 || true
if [ -f "$CHROOT/etc/default/motd-news" ]; then
  sed -i 's/^ENABLED=.*/ENABLED=0/' "$CHROOT/etc/default/motd-news"
fi

# The text console speaks for Scorpion OS, not Ubuntu (login messages, legal note).
for f in "$CHROOT"/etc/update-motd.d/*; do [ -f "$f" ] && chmod -x "$f"; done
install -m 755 /dev/stdin "$CHROOT/etc/update-motd.d/00-scorpion" <<'EOF'
#!/bin/sh
printf '\nWelcome to Scorpion OS. Type exit to leave this console;\nCtrl+Alt+F7 goes back to the desktop.\n\n'
EOF
cat > "$CHROOT/etc/legal" <<'EOF'
Scorpion OS is built from Ubuntu's free software; each program keeps its own
license, listed in /usr/share/doc/*/copyright.
EOF
# Scorpion's mark for the sign-in screen (lightdm-gtk-greeter.conf).
install -D -m 644 "$OS_DIR/rootfs/etc/calamares/branding/scorpion/logo.png" "$CHROOT/usr/share/pixmaps/scorpion-os.png"

# The built-in model and voice: Scorpion talks and answers from the first
# minute, with no download (read from here; nothing is copied to the user).
if [ -n "${BUNDLE:-}" ] && [ -d "$BUNDLE" ]; then
  install -d -m 755 "$CHROOT/usr/share/scorpion/models" "$CHROOT/usr/share/scorpion/voice"
  find "$BUNDLE/models" -maxdepth 1 -name "*.gguf" -exec cp {} "$CHROOT/usr/share/scorpion/models/" \;
  [ -f "$BUNDLE/voice/installed.json" ] && cp -a --no-preserve=ownership "$BUNDLE/voice/." "$CHROOT/usr/share/scorpion/voice/"
  chmod -R a+rX "$CHROOT/usr/share/scorpion"
  du -sh "$CHROOT/usr/share/scorpion"/*
fi

# The system's name (Ubuntu's name and logo are Canonical's trademarks, so a
# system built from it carries its own). The Ubuntu files stay for the tools
# that read them (lsb-release).
in_chroot dpkg-divert --local --no-rename --add /usr/lib/os-release
cat > "$CHROOT/usr/lib/os-release" <<EOF
PRETTY_NAME="Scorpion OS $VERSION"
NAME="Scorpion OS"
VERSION_ID="24.04"
VERSION="$VERSION (based on Ubuntu 24.04 LTS)"
VERSION_CODENAME=noble
ID=scorpion
ID_LIKE="ubuntu debian"
HOME_URL="https://github.com/dmotionstudio-stack/scorpion"
SUPPORT_URL="https://github.com/dmotionstudio-stack/scorpion/issues"
BUG_REPORT_URL="https://github.com/dmotionstudio-stack/scorpion/issues"
UBUNTU_CODENAME=noble
LOGO=scorpion
EOF
ln -sf ../usr/lib/os-release "$CHROOT/etc/os-release"
# The boot splash shows Scorpion's logo, at a size made for it (Plymouth draws
# it at its own pixel size, so the 1024-pixel app icon filled the screen).
for f in /usr/share/plymouth/ubuntu-logo.png /usr/share/plymouth/themes/spinner/watermark.png /usr/share/plymouth/themes/spinner/bgrt-fallback.png; do
  [ -e "$CHROOT$f" ] && install -m 644 "$OS_DIR/rootfs/usr/share/scorpion/boot/logo.png" "$CHROOT$f"
done
# The animated boot splash: the gold kunai with a turning ring (its theme and art
# are in the rootfs, under themes/scorpion). The later update-initramfs bakes it in.
# Ubuntu picks the splash with update-alternatives (it has no plymouth-set-default-theme).
SPLASH=/usr/share/plymouth/themes/scorpion/scorpion.plymouth
in_chroot update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth "$SPLASH" 200
in_chroot update-alternatives --set default.plymouth "$SPLASH"
# The installed system's boot menu has the live system's theme.
install -D -m 644 "$OS_DIR/grub/theme/theme.txt" "$CHROOT/boot/grub/themes/scorpion/theme.txt"
install -m 644 "$CHROOT/usr/share/plymouth/themes/scorpion/kunai.png" "$CHROOT/boot/grub/themes/scorpion/kunai.png"
mkdir -p "$CHROOT/etc/default/grub.d"
cat > "$CHROOT/etc/default/grub.d/50-scorpion.cfg" <<'EOF'
# Scorpion OS: its own name in the boot menu, and Windows listed too.
GRUB_DISTRIBUTOR="Scorpion OS"
GRUB_DISABLE_OS_PROBER=false
# No boot menu at startup (Esc shows it); with Windows or another system on the
# computer it stays, to choose between them.
GRUB_TIMEOUT_STYLE=hidden
GRUB_TIMEOUT=2
# After a start that didn't finish (power cut, forced off) Ubuntu shows the menu for 30 seconds: here for 3, long enough to
# press a key and choose the previous kernel. (On some disks GRUB can't note that a start finished, and uses this every time.)
GRUB_RECORDFAIL_TIMEOUT=3
# When the menu is shown (Esc, or another system to choose), it is Scorpion's, not GNU GRUB's blue one.
GRUB_THEME=/boot/grub/themes/scorpion/theme.txt
if command -v os-prober >/dev/null 2>&1 && [ -n "$(os-prober 2>/dev/null)" ]; then
  GRUB_TIMEOUT_STYLE=menu
  GRUB_TIMEOUT=10
  GRUB_RECORDFAIL_TIMEOUT=10
fi
# Let GRUB unlock an encrypted disk at boot (harmless when nothing is encrypted).
GRUB_ENABLE_CRYPTODISK=y
EOF

in_chroot locale-gen en_US.UTF-8
echo 'LANG=en_US.UTF-8' > "$CHROOT/etc/default/locale"
in_chroot systemctl set-default graphical.target
in_chroot systemctl enable NetworkManager.service bluetooth.service lightdm.service scorpion-boot-report.service scorpion-drivers.service || true
in_chroot update-initramfs -u -k all

# Tidy up: nothing from the build machine stays in the system.
rm -f "$CHROOT/usr/sbin/policy-rc.d"
[ -n "${APT_CACHE:-}" ] || in_chroot apt-get clean # (with the cache mounted, clean would empty the cache: it is not part of the image)
rm -rf "$CHROOT"/tmp/* "$CHROOT"/var/tmp/* "$CHROOT"/var/lib/apt/lists/*
truncate -s 0 "$CHROOT/etc/machine-id"
rm -f "$CHROOT/var/lib/dbus/machine-id"
find "$CHROOT/var/log" -type f -exec truncate -s 0 {} +
rm -f "$CHROOT/etc/resolv.conf"
ln -s ../run/systemd/resolve/stub-resolv.conf "$CHROOT/etc/resolv.conf"
in_chroot dpkg-query -W --showformat='${Package} ${Version}\n' > "$WORK/filesystem.manifest"
unmount_all

log "5/7 The live system (squashfs)"
# Nothing in the system folders may belong to the build user.
stray="$(find "$CHROOT/etc" "$CHROOT/usr" "$CHROOT/opt" -xdev -uid "$(id -u "${SUDO_USER:-nobody}" 2>/dev/null || echo 65534)" -print -quit 2>/dev/null)"
[ -z "$stray" ] || die "$stray belongs to the build user, not root"
mkdir -p "$IMAGE/casper" "$IMAGE/.disk" "$IMAGE/boot/grub/fonts" "$IMAGE/EFI/boot"
KERNEL="$(ls -1 "$CHROOT"/boot/vmlinuz-* | sort -V | tail -n 1)"
INITRD="$CHROOT/boot/initrd.img-${KERNEL##*/vmlinuz-}"
cp "$KERNEL" "$IMAGE/casper/vmlinuz"
cp "$INITRD" "$IMAGE/casper/initrd"
cp "$WORK/filesystem.manifest" "$IMAGE/casper/filesystem.manifest"
mksquashfs "$CHROOT" "$IMAGE/casper/filesystem.squashfs" -noappend -comp xz -b 1M -Xbcj x86 -wildcards -e 'proc/*' 'sys/*' 'dev/*' 'run/*'
du -sx --block-size=1 "$CHROOT" | cut -f1 > "$IMAGE/casper/filesystem.size"
echo "Scorpion OS $VERSION \"Noble\" - amd64 ($(date -u +%Y%m%d))" > "$IMAGE/.disk/info"
touch "$IMAGE/.disk/base_installable"
echo "full_cd/single" > "$IMAGE/.disk/cd_type"
cp "$CHROOT/usr/share/grub/unicode.pf2" "$IMAGE/boot/grub/fonts/"

log "6/7 Boot menu, BIOS and UEFI (Secure Boot)"
cat > "$IMAGE/boot/grub/grub.cfg" <<'EOF'
# Scorpion OS live / installer boot menu.
set default=0
# No menu unless asked for: press Esc while it starts.
set timeout=3
set timeout_style=hidden
if loadfont /boot/grub/fonts/unicode.pf2; then
  set gfxmode=auto
  insmod all_video
  insmod gfxterm
  terminal_output gfxterm
  insmod png
  insmod gfxmenu
  set theme=/boot/grub/themes/scorpion/theme.txt
fi
# Fallback colours if the graphical theme can't load (text-mode menu).
set menu_color_normal=light-gray/black
set menu_color_highlight=black/yellow

menuentry "Try or install Scorpion OS" {
  set gfxpayload=keep
  linux /casper/vmlinuz boot=casper ignore_uuid quiet splash ---
  initrd /casper/initrd
}
# Persistent: changes (chats, models, settings, apps) are kept on the USB stick.
# The first time, casper makes a "writable" partition in the stick's free space.
menuentry "Scorpion OS, keeping my changes on this USB stick" {
  set gfxpayload=keep
  linux /casper/vmlinuz boot=casper ignore_uuid persistent quiet splash ---
  initrd /casper/initrd
}
# Recovery: fixes a Scorpion OS that is already installed on this computer (go back to a snapshot, repair the boot loader, copy files
# out first). The live session opens the recovery window by itself (labwc autostart); nothing is erased.
menuentry "Scorpion OS recovery (repair or restore an installed system)" {
  set gfxpayload=keep
  linux /casper/vmlinuz boot=casper ignore_uuid scorpion.recovery quiet splash ---
  initrd /casper/initrd
}
menuentry "Scorpion OS (safe graphics)" {
  set gfxpayload=keep
  linux /casper/vmlinuz boot=casper ignore_uuid nomodeset quiet splash ---
  initrd /casper/initrd
}
menuentry "Scorpion OS (copy to memory first; the USB stick can then be removed)" {
  set gfxpayload=keep
  linux /casper/vmlinuz boot=casper ignore_uuid toram quiet splash ---
  initrd /casper/initrd
}
if [ "$grub_platform" = "efi" ]; then
  menuentry "Boot from the next disk (Windows)" { exit 1 }
  menuentry "UEFI firmware settings" { fwsetup }
fi
EOF
# The boot-menu theme (gold kunai on black), with the same art as the splash.
install -d "$IMAGE/boot/grub/themes/scorpion"
install -m 644 "$OS_DIR/grub/theme/theme.txt" "$IMAGE/boot/grub/themes/scorpion/theme.txt"
install -m 644 "$CHROOT/usr/share/plymouth/themes/scorpion/kunai.png" "$IMAGE/boot/grub/themes/scorpion/kunai.png"

# The little config built into the boot images: find this disc, read its menu.
cat > "$WORK/embedded.cfg" <<'EOF'
search --no-floppy --set=root --file /.disk/info
set prefix=($root)/boot/grub
configfile ($root)/boot/grub/grub.cfg
EOF

# BIOS: GRUB from the El Torito boot image, and the USB stick's MBR.
grub-mkstandalone --format=i386-pc --output="$WORK/core.img" \
  --install-modules="linux16 linux normal iso9660 biosdisk memdisk search tar ls configfile all_video gfxterm gfxmenu png font echo test" \
  --modules="linux16 linux normal iso9660 biosdisk search configfile" --locales="" --fonts="" \
  "boot/grub/grub.cfg=$WORK/embedded.cfg"
cat /usr/lib/grub/i386-pc/cdboot.img "$WORK/core.img" > "$IMAGE/boot/grub/bios.img"

# UEFI: Ubuntu's Microsoft-signed shim and Canonical-signed GRUB for discs
# (gcdx64), so it boots with Secure Boot on; unsigned GRUB if they're missing.
SHIM="$(ls "$CHROOT"/usr/lib/shim/shimx64.efi.signed.latest "$CHROOT"/usr/lib/shim/shimx64.efi.signed 2>/dev/null | head -n 1 || true)"
GCD="$CHROOT/usr/lib/grub/x86_64-efi-signed/gcdx64.efi.signed"
MM="$CHROOT/usr/lib/shim/mmx64.efi"
if [ -n "$SHIM" ] && [ -f "$GCD" ]; then
  cp "$SHIM" "$IMAGE/EFI/boot/bootx64.efi"
  cp "$GCD" "$IMAGE/EFI/boot/grubx64.efi"
  [ -f "$MM" ] && cp "$MM" "$IMAGE/EFI/boot/mmx64.efi"
else
  echo "WARNING: signed shim/GRUB not found; this ISO needs Secure Boot turned off." >&2
  grub-mkstandalone --format=x86_64-efi --output="$IMAGE/EFI/boot/bootx64.efi" \
    --install-modules="part_gpt part_msdos fat iso9660 normal search search_fs_file configfile linux all_video gfxterm gfxmenu png font echo test" \
    --locales="" --fonts="" "boot/grub/grub.cfg=$WORK/embedded.cfg"
fi
# The EFI system partition image inside the ISO.
EFI_IMG="$WORK/efiboot.img"
EFI_KB=$(( $(du -sk "$IMAGE/EFI" | cut -f1) + 2048 ))
dd if=/dev/zero of="$EFI_IMG" bs=1k count="$EFI_KB" status=none
mkfs.vfat -n SCORPIONEFI "$EFI_IMG" >/dev/null
mmd -i "$EFI_IMG" ::/EFI ::/EFI/boot
mcopy -i "$EFI_IMG" "$IMAGE"/EFI/boot/* ::/EFI/boot/

# Checksums of the disc's files, for casper's "check disc for defects".
(cd "$IMAGE" && find . -type f ! -name md5sum.txt ! -path './boot/grub/bios.img' -print0 | sort -z | xargs -0 md5sum > md5sum.txt)

log "7/7 The ISO"
rm -f "$ISO"
(cd "$IMAGE" && xorriso -as mkisofs \
  -iso-level 3 -full-iso9660-filenames -joliet -joliet-long -rational-rock \
  -volid "SCORPION_OS" \
  -eltorito-boot boot/grub/bios.img -no-emul-boot -boot-load-size 4 -boot-info-table \
  --eltorito-catalog boot/grub/boot.cat \
  --grub2-boot-info --grub2-mbr /usr/lib/grub/i386-pc/boot_hybrid.img \
  -eltorito-alt-boot -e EFI/efiboot.img -no-emul-boot \
  -append_partition 2 0xef "$EFI_IMG" \
  -output "$ISO" \
  -graft-points . /EFI/efiboot.img="$EFI_IMG")
(cd "$OUT" && sha256sum "$(basename "$ISO")" > "$(basename "$ISO").sha256")
log "Done: $ISO ($(du -h "$ISO" | cut -f1))"
