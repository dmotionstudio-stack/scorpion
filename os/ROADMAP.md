# Scorpion OS — road to a fully functional desktop

Living checklist of what stands between Scorpion OS and a complete, Windows‑11‑class
desktop. Status tags: **[done]**, **[partial]**, **[missing]**. Grounded in the code
(packages.list, the Settings panels, the app launchers, the system helpers), not a guess.

## Already working (baseline)
- Themed, multilingual installer (disk encryption, recovery key, welcome video)
- Desktop shell: the tail/taskbar, window snapping, start menu, notifications, quick settings
- Scorpion AI split out as its own app, apart from the OS
- 11 Settings sections, including 5 native pages (Accounts, Power and sleep, Default apps, Language and keyboard, Storage)
- Native basics for Wi‑Fi, Bluetooth, volume, brightness
- Core apps: Files, Browser, Notes, Drawing, Clock, Terminal, Photos, Tasks
- Wine for Windows programs; a Flatpak app store; the Decepticon Security Lab

## A. Make Settings feel like one system (replace stock GTK dialogs)
- [ ] **Display** — native multi‑monitor arrangement, resolution, refresh, rotation, **per‑monitor scale**, night light (replaces `wdisplays`)
- [ ] **Network** — native advanced: saved networks, manual IP/DNS, VPN, hotspot, hidden SSID, proxy (replaces `nm-connection-editor`); restyle the blue "Wi‑Fi networks available" popup
- [ ] **Sound** — per‑app volume, mic level + test, device profiles (replaces `pavucontrol`)
- [ ] **Bluetooth** — native pairing + file send/receive (replaces `blueman`)
- [ ] **Printers & scanners** — native add/manage + queue, plus scanning/SANE (replaces `system-config-printer`)
- [ ] **Disks** — native format/mount/eject/partition basics (reduce reliance on `gnome-disks`)

## B. Everyday apps missing for Windows‑11 parity
- [ ] Calendar (+ reminders/events)
- [ ] Mail client
- [ ] Camera app (photo/video capture)
- [ ] Contacts / address book
- [ ] Calculator (not in packages — add)
- [ ] Screenshot/recording UI (grim/slurp exist) with annotate + screen recording
- [ ] Friendly music/video player UI; basic photo editing
- [ ] (optional) Weather, Maps

## C. System services that work but need a friendly page
- [ ] Software updates — native page (check/list/install/history) + "updates ready" notice; Ubuntu release‑upgrade path (`update-manager`, `unattended-upgrades`, `scorpion-update` exist)
- [ ] Backup & restore — native page over `scorpion-snapshot`/btrfs/rsync + `scorpion-recovery` (restore points, schedule)
- [ ] Date & time — timezone, auto/manual clock, 24‑hour, NTP
- [ ] Notifications & Do Not Disturb (Linux) — currently Windows‑only
- [ ] Accessibility — screen reader (`orca`), high contrast, large text/cursor, on‑screen keyboard (`wvkbd`), sticky keys, reduce motion
- [ ] Firewall — add `ufw` + a simple on/off page
- [ ] Privacy dashboard — camera/mic/location permission overview

## D. Hardware robustness on real machines
- [ ] **Wake from sleep** (laptop issue — needs `s2idle` result, then suspend/resume config + hibernate)
- [ ] Per‑monitor scaling + hotplug (TV/projector), "fit every screen"
- [ ] Printing/scanning tested on real hardware
- [ ] Drivers page (`ubuntu-drivers`: NVIDIA, Wi‑Fi, printer); fingerprint login (`fprintd`)
- [ ] Battery health (charge limit), thermald tuning

## E. Desktop polish (the Windows‑11 feel)
- [ ] Window switcher (Alt‑Tab) in Scorpion style
- [ ] Virtual desktops / workspaces UI + gestures
- [ ] Per‑monitor taskbar + per‑monitor wallpaper
- [ ] Keyboard‑shortcuts settings page (view/customize the shortcuts already built)
- Known small bugs:
  - [x] Leftover "Start Scorpion in full screen" toggle shown on the OS desktop — hidden on desktop
  - [ ] Window min/max/close buttons stay one pixel size when the interface is enlarged
  - [ ] Blue "Wi‑Fi networks available" popup isn't Scorpion‑styled
  - [ ] Winetricks pop‑up buttons
  - [ ] (unconfirmed) "Personalization" heading on the side‑menu options — not reproduced in current code
  - [ ] (unconfirmed) Random freeze seen twice in the test VM — most likely WHPX/KVM emulation, not the OS (the VM logs `host doesn't support requested feature: …svm` and `WHPX: Failed to set register`). Treat as an OS bug only if it also freezes on real hardware; watch for it in the real‑hardware test matrix (§G).

## F. Installer & lifecycle
- [ ] Custom/manual partitioning; dual‑boot alongside an existing OS, tested
- [ ] OEM / first‑boot mode (buyer creates their own account)
- [ ] Release upgrades (24.04 → next) path and testing
- [ ] Secure Boot (`shim-signed`) verified end‑to‑end on real hardware

## G. Trust, quality, reach
- [ ] Localize Scorpion's own UI (today the Language page translates other apps only)
- [ ] Automated tests for the new settings backends; a real‑hardware test matrix
- [ ] In‑OS help/docs
- [ ] Performance on low‑end hardware (Jasper Lake laptop)

---
_Suggested order: clear the small known bugs → Display/multi‑monitor → Updates & Backup (plumbing already exists) → missing everyday apps → remaining native settings → hardware/lifecycle._
