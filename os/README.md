# Scorpion OS

A complete operating system with Scorpion as the desktop, built from Ubuntu
24.04 LTS. It runs straight from a USB stick without installing anything, and
installs on a computer alone or alongside Windows. It comes with a model and the
voice built in (Qwen3 4B by default), so Scorpion chats and talks from the first
minute with no internet, and new versions of Scorpion arrive through Software
Updater. See
[../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for how it is put together.

## Get the ISO

The ISO is built by GitHub Actions (building one needs Linux; Windows can't):

1. On GitHub, open **Actions → Scorpion OS → Run workflow**.
2. About an hour later, the run has three parts: **Scorpion for Linux** (the
   `.deb` and AppImage), **Scorpion OS ISO**, and **Boot test** (QEMU starts the
   ISO and checks Scorpion comes up; its pictures are in the
   `boot-test-pictures` artifact).
3. Download the `scorpion-os-iso` artifact: `scorpion-os-0.1-amd64.iso` and its
   `.sha256` (about 5.8 GB with the two built-in models).

The run also publishes that Scorpion build to the update repository (part
**Update repository**). Options in **Run workflow**: **model** picks the built-in
models (catalog ids, comma separated: `qwen3.5-4b,qwen3-1.7b,lfm3-1.7b,embeddinggemma-2` by default, or
either one alone, or `none` for a 1.9 GB ISO without one), and
**publish** can be turned off for a test build.

**Which model it uses.** With more than one model built in, Scorpion measures the
computer the first time it starts (processor cores, memory and its speed, graphics
card) and uses the most capable model that answers comfortably there: a slow computer
gets the small one, a fast one the bigger one. **Settings → Models** shows the
estimate for each model and why; choosing a model by hand keeps it until
**Automatic** is chosen again. How long a model *thinks* before it answers is the
**Thinking** switch at the top of every chat (Auto turns it off where the model
is slow).

To build on your own Ubuntu 24.04 machine (about 25 GB free, an hour):

```bash
sudo apt-get install debootstrap squashfs-tools xorriso grub-pc-bin grub-efi-amd64-bin mtools dosfstools qttools5-dev-tools
npm ci && npx electron-builder --linux deb --x64
sudo os/build-iso.sh release/scorpion_0.1.7_amd64.deb
```

## Make a USB stick

Any stick of 8 GB or more; **everything on it is erased**.

- **Windows**: [Rufus](https://rufus.ie): pick the stick, **SELECT** the ISO,
  keep **GPT** for current PCs, **START**, and choose **ISO image mode** if asked.
  Or [balenaEtcher](https://etcher.balena.io).
- **Linux**: `sudo dd if=scorpion-os-0.1-amd64.iso of=/dev/sdX bs=4M status=progress oflag=sync`
  (check `/dev/sdX` with `lsblk` first).
- **One stick for everything**: [Ventoy](https://www.ventoy.net) turns a stick
  into a boot menu: copy the ISO onto it like a normal file, and also the
  portable Scorpion for Windows folder. The same stick then boots Scorpion OS and
  runs Scorpion on any Windows PC.

## Start from the stick (nothing is installed)

1. Plug the stick in and restart. Open the boot menu: usually **F12**, **F9**,
   **F11** or **Esc** at power-on (Dell F12, HP F9, Lenovo F12, ASUS F8 or Esc,
   Acer F12, Microsoft Surface: hold volume down). Or, from Windows: **Settings →
   System → Recovery → Advanced startup → Restart now → Use a device**.
2. Pick the USB stick. Scorpion OS starts by itself. For the Scorpion OS menu
   (the other ways to start, below), press **Esc** while it starts.
3. Scorpion opens as the desktop. Nothing on the computer changes; what you do is
   forgotten when you turn it off.

### Keep your changes on the stick

Press **Esc** while it starts, pick **Scorpion OS, keeping my changes on this
USB stick** in the menu
instead. The first time, Scorpion OS makes a `writable` partition in the stick's
free space (so use a stick bigger than the ISO: 16 GB or more is comfortable).
From then on everything you do is kept on the stick: chats, memories, models you
download, Wi-Fi networks, settings and apps you install. Choose the same entry
each time. The stick then carries your whole AI from one computer to the next.

This works with sticks written by Rufus (ISO mode), balenaEtcher or `dd`. Rufus
can also make the space itself: its **Persistent partition size** slider.

Secure Boot can stay on (the stick boots through Ubuntu's signed shim). If a
computer refuses, turn Secure Boot off in its firmware settings, or try **Safe
graphics** in the menu for a black screen.

## Try it in a virtual machine

VirtualBox (7.x): a new VM of type **Ubuntu (64-bit)**, 4 processors, 6 GB of
memory or more, 40 GB disk, **Enable EFI**, the ISO in the optical drive. Keep
**3D acceleration off**: the session then draws in software (it detects that
there is no usable GPU), and the orb uses the software 3D renderer, slower but
complete. QEMU/KVM with virtio graphics works the same way.

## Install alongside Windows

Before you start, in Windows:

- **Back up** anything important.
- **Make room**: 40 GB or more free on drive C:.
- **BitLocker**: if drive C: is encrypted (Settings → Privacy & security → Device
  encryption, or BitLocker), **turn it off** and wait for decryption to finish,
  or have the recovery key at hand. The installer can't shrink an encrypted drive.
- **Fast Startup**: turn it off (Control Panel → Power Options → Choose what the
  power buttons do → Turn on fast startup), so Windows' drive isn't left locked.

Then, from the stick: double-click **Install Scorpion OS** (in Apps), and:

1. Language, time zone, keyboard.
2. **Disk**: **Install alongside**, then drag the divider to share the space
   between Windows and Scorpion OS. (**Erase disk** replaces Windows: everything
   on the disk is lost.)
3. Your name, the computer's name, and a password.
4. **Install**, then restart and remove the stick.

From then on, each start shows a menu: **Scorpion OS** or **Windows Boot
Manager**. To make Windows the default, in Scorpion OS edit `/etc/default/grub`
(`GRUB_DEFAULT`) and run `sudo update-grub`.

## After installing

- **NVIDIA graphics**: the first time the installed system starts with the
  internet connected, it installs the driver Ubuntu recommends by itself
  (`scorpion-drivers`, after a snapshot) and Scorpion says **Restart to finish**.
  It tries again at the next start if there was no internet (three tries). Turn
  it off with `AUTO_DRIVERS=off` in `/etc/scorpion/drivers.conf`; by hand:
  labwc's menu (or Scorpion's settings) → **Additional drivers**. Scorpion's
  models then run on the GPU through Vulkan.
- **Updates**: **Software Updater** (`update-manager`) brings Ubuntu's updates
  and new versions of Scorpion, from Scorpion's own repository
  (<https://dmotionstudio-stack.github.io/scorpion/apt>, signed with the key in
  `/etc/apt/keyrings/scorpion.asc`, fingerprint
  `B877 3FEF A9EA F3C1 7AD1 70EA 466E E54B 849C DE26`). An installed system updates itself:
  every day, in the background and with a snapshot first, security fixes, Ubuntu's
  updates and new versions of Scorpion install by themselves (`unattended-upgrades`;
  it never restarts on its own, Scorpion says when a restart would finish them). **Settings → General →
  This computer → Install updates by themselves** chooses Everything (the default), Security fixes
  only, or Nothing; in a terminal, `sudo /usr/lib/scorpion-os/scorpion-update auto get|off|security|all`.
  The live USB session doesn't download updates in the background. Upgrades to a newer Ubuntu
  release aren't offered: a new Scorpion OS version comes as a new ISO.
- **Snapshots and undo**: Scorpion OS installs on Btrfs (the system in `@`,
  your files in `@home`). It takes a snapshot of the system right after
  installing, before every package install or removal, and Scorpion's agent takes
  one before it changes the system. To go back:

  ```bash
  scorpion-snapshot list
  ```

  ```bash
  sudo scorpion-snapshot undo 20261025-143000
  ```

  The system is as it was then from the next restart; your files in `/home` stay
  as they are. The newest 10 snapshots are kept (`/etc/scorpion/snapshots.conf`).
  Choosing ext4 in the installer turns this off.
- **The Store** (Home → Store, or Apps → Store): Scorpion's own app store, with no terminal.
  - **Store tab**: Flathub's popular apps, new ones and categories, with search. Click an app's name for its page
    (screenshots, description, who makes it, licence), then Install, Open or Remove.
  - **Windows tab**: popular Windows programs (7-Zip, Notepad++ and the rest of winetricks' own list), one click to add
    each, the ones added so far, and *Open a Windows program (.exe or .msi)…* for an installer of your own. They run
    with Wine (see Windows programs below).
  - **Installed** and **Updates** tabs: open or remove what you added, update one app or all.
  - **By voice**: "install VLC" or "get 7-Zip for Windows". Scorpion finds it and asks before installing. A snapshot
    is taken first.
  - Needs the internet. On the live USB session nothing is added (it would be gone at the next restart): install
    Scorpion OS first.
- **Uninstall**: right-click an app in Apps → My apps. Apps from the Store and Windows programs can be removed (a
  Windows program's own uninstaller opens); apps that came with Scorpion OS are not offered.
- **Apps from Flathub** also work from a terminal: `flatpak install flathub <app>`.
- **Settings pages**: Accounts (people, password, guest), Power and sleep (waits, lid, power button), Default apps,
  Language and keyboard, and Storage. One person's choices are in `~/.config/scorpion-os/session.json`; what changes the whole
  computer goes through `scorpion-admin`, which asks for an administrator's password. A removed person's files stay in
  `/home/removed-…`, for administrators only. The guest's files are erased at every sign-in and sign-out.
- **Interface size** (Settings → Look): Automatic zooms all of Scorpion to fit the screen, 150% on 1080p, 175% on 1440p
  and 200% on 4K; or pick 100% to 250%. The system's own apps (GTK) and the terminal (foot, 11 pt at 100%) follow it.
- **After a system update**, a notice says "Updates are installed. Restart to finish." with **Restart now** (it asks
  first) and **Later**.
- **The built-in model and voice** are in `/usr/share/scorpion`. Models you
  download in **Settings → Models** go to your own folder, as usual.
- **Wi-Fi**: the rail's network icon, or `nm-connection-editor`.
- **Customize the session**: copy `/usr/share/scorpion/labwc` to `~/.config/labwc`
  and edit `rc.xml` (keys, window rules), `autostart` and `menu.xml`.

## Windows programs

Scorpion OS runs Windows programs (`.exe` and `.msi`) with **Wine**, 64-bit and 32-bit, with **winetricks** for the extra
components some of them need. Nothing to set up:

- **Double-click an .exe or .msi** in Files (or open it from Scorpion): it opens with Wine. The first time, Scorpion OS
  makes the Windows folder (`~/.wine`, "C:" for the programs), which takes a minute. A program that installs itself
  adds its entries to the apps list.
- **Ask Scorpion** (online): "install 7-Zip for Windows" or "get Notepad++". It downloads the installer
  (`download_file`, which asks first) and opens it with `open_path` (which asks again before running a program).
- **From a terminal:** `scorpion-windows setup.exe`; `scorpion-windows --add vcrun2022` (also `dotnet48`, `corefonts`,
  `d3dx9`) adds a Windows component for a program that asks for it; `--list` shows what is installed; `--reset` starts over.
- **What to expect:** Wine runs most everyday programs and many games, not all. Programs that need Windows drivers or kernel
  parts, games with anti-cheat, and some Microsoft and Adobe suites do not work. A program Wine cannot run fails like it would
  on any Linux. Running a program from the internet is as safe as running it on Windows: only run ones you trust. The
  packages are listed in `config/packages-windows.list` (about 0.5 GB more in the image).

## Keys in the Scorpion session

| Keys | |
|---|---|
| Super+Alt+Space | The orb, with search ready |
| Ctrl+Esc | Leave full screen |
| Alt+Tab | Switch windows |
| Super+Up / Down / Left / Right | Maximize / minimize / snap left / snap right |
| Super+Return | Terminal |
| Super+E | Files |
| Super+L | Lock |
| Print | Screenshot to Pictures/Screenshots |

## What isn't there yet

- Scorpion's Windows-only features: taking over the Windows taskbar, apps
  framed inside the orb, the Windows Settings pages. (Windows programs themselves run, through Wine: see above.)
- The rail's notification count and per-app mail badges.
- The installer follows the language picked on its first page in English, Spanish,
  French and German (Calamares' own pages and Scorpion's slideshow); other
  languages show Calamares' pages where it has them and the slideshow in English.
- Tested by the automatic boot test in QEMU and by installing in VirtualBox. Real
  computers vary; please report what works and what doesn't.

## Windows programs window, and recovery

- **Windows programs** (menu entry, or `scorpion-windows --programs`): open an .exe or .msi, add a popular program from winetricks'
  own list (each download is checked by winetricks), add Windows components, or start over. A program that stops for a missing
  component (Visual C++, .NET, DirectX, XAudio) is recognised from Wine's log (`scorpion-windows --components-for LOG`); Scorpion
  offers to add it and runs the program again.
- **Recovery** (boot menu: *Scorpion OS recovery*): from the USB stick, fixes an installed Scorpion OS without erasing anything:
  go back to a snapshot (`@undone-<time>` keeps what it was; `/home` is never touched), repair the boot loader, copy your files to an
  external disk first, or open a terminal inside the installed system. Also by command: `scorpion-recovery --help`. It works on
  systems installed on Btrfs (the installer's default). Reinstalling while keeping your files is not part of it.
