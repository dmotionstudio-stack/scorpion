# Testing Scorpion

A change isn't done until it has run where people will use it. Unit tests and
page previews come first because they're fast, but they stand in for the real
thing: before building the next feature on top of a change, check it on its
target.

## What runs by itself

| Where | What | When |
|---|---|---|
| `npm test` | Unit tests (gestures, the shell's placement, settings migrations, the shell API, the OS theme files…) | Every push to main and every pull request, on Windows, macOS and Linux (`.github/workflows/test.yml`), and every release build |
| `scripts/smoke-test.mjs` | The packaged app on Windows and both Macs: it starts, its window and page load, the model engine runs in a process of its own and reports the hardware, the Windows helper builds and lists windows, older settings are brought up to date, updates from GitHub are on (and the Windows build has the updater's app-update.yml) | The release workflow, after building; a failure stops the release |
| `scripts/verify-release.mjs` | A release went out: the GitHub release has all 12 files, `latest.yml` and `latest-mac.yml` name the version, the signed checksums match what R2 serves, the website sells the version | After every Release run that succeeded (`.github/workflows/verify-release.yml`); by hand: `node scripts/verify-release.mjs 0.1.88` |
| `os/test/boot-test.mjs` | Scorpion OS in QEMU: boots to the session; Scorpion comes back after it crashes; the screen locks, and the lock comes back after swaylock crashes; the machine sleeps, wakes, and shows its lock screen (judged by pictures, which must not be black); the UEFI and BIOS boot menus | The Scorpion OS workflow, after building the ISO |

## What to check by hand, by area

- **Windows desktop features** (the taskbars, the wheel, the
  desktop background, the hand mouse): a test copy with its own data folder
  (`SCORPION_DATA_DIR`), driven through Chrome's debugging protocol. Test
  copies set `taskbarAlwaysOn: false` (never hide the Windows taskbar) and use
  auto-hide, or put the work area back afterwards.
- **Anything in `os/`**: an ISO from the Scorpion OS workflow, booted in a VM
  (VirtualBox or QEMU): the live session at least, and the installed system
  for anything about installing, starting up, sleeping or updating.
- **The model engine**: a test copy loading a real model and answering
  (`window.scorpion.loadModel()`, then a chat); the reply's text is in the
  message's `blocks`.
- **Gestures**: the synthetic-hand tests in `test/gestures.test.js` measure
  lag and shiver; feel comes only from a real camera and hand.

## Not yet tried on a real computer

These are covered by tests against recorded or sample output only. Each needs one run by a person; tick it off here when done, and say
what broke.

**Scorpion OS** (installed, not the live USB session, with the internet on)
- [ ] Home → Store → Store tab: install an app (VLC), open it, then remove it (Installed tab). An app's page shows its screenshots.
- [ ] Store → Windows tab: add 7-Zip, open it from "Added so far", remove it (its own uninstaller should open).
- [ ] Store → Windows tab → *Open a Windows program (.exe or .msi)…* with a downloaded installer.
- [ ] Apps → My apps → right-click an app from the Store → *Uninstall…*.
- [ ] Voice: "get 7-Zip for Windows" asks first, then installs.
- [ ] After a system update installs, the *Restart now* notice appears anywhere in Scorpion; *Later* hides it; *Restart now* asks first.
- [ ] A new terminal (foot) opens with readable text at the automatic interface size (16.5 pt at 150%).
- [ ] Settings → Look → Interface size, Automatic, on a 1080p screen: the window is at 150%.

**Windows** (the installed app)
- [x] Home → Store: install VLC, open it, update something from Updates, remove VLC. *Tried on 5 December 2026 with 0.1.89
  (Updates was looked at, not used: 12 apps listed). Install worked once Windows' administrator prompt was answered. Broke:
  Open did nothing for 5 minutes after the install (the app list was kept; fixed: it looks again); Remove failed with
  error 1730 (a silent uninstall can't ask for administrator rights; fixed: no --silent); the hint said "Search Flathub"
  (fixed). Fixed after: Windows' administrator prompt starts minimized on the taskbar (Windows' rule; the Store now says
  where to find it); Installed offered Remove for Edge and the runtimes (now "Part of Windows", and refused); its note
  spoke of Scorpion OS; error notices vanished at once (toast(text, 'error') was taken as 0 ms).*

**Mac** (the installed app)
- [ ] Without Homebrew: the Store says so; *Set it up…* opens Terminal with Homebrew's installer.
- [ ] With Homebrew: install VLC from the Store, open it, remove it.

**Voice** (any system, with the small talking model installed)
- [x] "Hi, how are you?" is answered at once, with no long silence first. *Passed on Windows on 5 December 2026 (0.1.89, LFM3 1.7B).*
- [x] After a finished question, Scorpion answers within about a second; with a fan on, it still stops listening. *Passed on Windows on 5 December 2026 (0.1.89, LFM3 1.7B).*
- [x] A long sentence with pauses ("I want to go to the store and… buy milk") is not cut off. *Passed on Windows on 5 December 2026 (0.1.89, LFM3 1.7B).*

## Writing a new check

- Add a step to `os/rootfs/usr/lib/scorpion-os/boot-test-steps` that writes
  a `SCORPION-…` line to the console, and teach `os/test/boot-test.mjs` to
  wait for it (and take a picture if it's about the screen).
- Add a check to `scripts/smoke-test.mjs` for anything the packaged app must
  do on start.
- A setting whose meaning changes gets a step at the end of `MIGRATIONS` in
  `src/main/store.js` (never edit or reorder the shipped ones) and a case in
  `test/store-migrate.test.js`.
