import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const u = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => fs.readFileSync(u(p), 'utf8');
const bytes = (p) => fs.readFileSync(u(p));
const isPng = (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

const theme = 'os/rootfs/usr/share/plymouth/themes/scorpion';
const brand = 'os/rootfs/etc/calamares/branding/scorpion';

test('the boot art is the kunai, shared by splash, menu and installer', () => {
  for (const p of [`${theme}/kunai.png`, `${brand}/kunai.png`]) {
    assert.ok(isPng(bytes(p)), `${p} should be a PNG`);
  }
  // The installer and the splash use the very same kunai, so they can't drift.
  assert.deepEqual(bytes(`${brand}/kunai.png`), bytes(`${theme}/kunai.png`), 'the installer and splash kunai should be identical — regenerate with make-os-boot-art.mjs');
});

test('the Plymouth splash shows the kunai, still (no spin), with a turning ring and a glow', () => {
  const desc = read(`${theme}/scorpion.plymouth`);
  assert.match(desc, /ModuleName=script/, 'the splash should be a Plymouth script theme');
  assert.match(desc, /ImageDir=\/usr\/share\/plymouth\/themes\/scorpion/);
  assert.match(desc, /ScriptFile=\/usr\/share\/plymouth\/themes\/scorpion\/scorpion\.script/);
  const script = read(`${theme}/scorpion.script`);
  assert.match(script, /Image\("kunai\.png"\)/, 'the splash should draw the kunai');
  assert.doesNotMatch(script, /\.Rotate\(/, 'the logo must not spin');
  // What moves is around the logo, never the logo.
  assert.match(script, /SetRefreshFunction/);
  assert.doesNotMatch(script, /kunai\.sprite\.Set(Image|Opacity)/);
  for (let i = 0; i < 30; i++) assert.ok(isPng(bytes(`${theme}/ring-${i}.png`)), `ring-${i}.png`);
  assert.ok(isPng(bytes(`${theme}/glow.png`)));
});

test('the GRUB boot menu has a graphical theme with the kunai and a countdown', () => {
  const t = read('os/grub/theme/theme.txt');
  assert.match(t, /file = "kunai\.png"/, 'the menu theme should show the kunai');
  assert.match(t, /\+ boot_menu/, 'the menu theme needs a boot_menu');
  assert.match(t, /id = "__timeout__"/, 'the menu theme should show the countdown');
  assert.match(t, /#f5c518/, 'the selection should be Scorpion gold');
});

test('the build ships and enables all three surfaces', () => {
  const sh = read('os/build-iso.sh');
  // Splash: the scorpion theme becomes the boot default.
  assert.match(sh, /SPLASH=\/usr\/share\/plymouth\/themes\/scorpion\/scorpion\.plymouth/);
  assert.match(sh, /update-alternatives --set default\.plymouth "\$SPLASH"/, 'build should set the scorpion splash as default');
  assert.doesNotMatch(sh, /in_chroot plymouth-set-default-theme/, 'Ubuntu has no such command: the splash was never applied');
  // Menu: the theme and its art are copied onto the ISO, and GRUB is told to use it.
  assert.match(sh, /boot\/grub\/themes\/scorpion\/theme\.txt/, 'build should install the GRUB theme onto the ISO');
  assert.match(sh, /set theme=\/boot\/grub\/themes\/scorpion\/theme\.txt/, 'grub.cfg should select the theme');
  // The theme needs its renderer modules built into both the BIOS and EFI images.
  const biosEfi = [...sh.matchAll(/--install-modules="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(biosEfi.length >= 2, 'both the BIOS and EFI images should set install-modules');
  for (const list of biosEfi) {
    assert.ok(/\bgfxmenu\b/.test(list) && /\bpng\b/.test(list), 'each GRUB image needs gfxmenu and png for the theme');
  }
});

test('the installer slideshow uses the same kunai, still (no spin)', () => {
  const qml = read(`${brand}/show.qml`);
  assert.match(qml, /source: "kunai\.png"/, 'the slideshow should show the kunai');
  assert.doesNotMatch(qml, /RotationAnimation/, 'the installer logo must not spin');
});

test('no boot menu at startup, except to choose Windows', () => {
  const sh = read('os/build-iso.sh');
  assert.match(sh, /^set timeout_style=hidden$/m, 'the live system starts without the menu (Esc shows it)');
  assert.match(sh, /GRUB_TIMEOUT_STYLE=hidden/);
  assert.match(sh, /^GRUB_RECORDFAIL_TIMEOUT=3$/m, 'after a failed start there is time to choose the previous kernel, but not 30 seconds of it');
  assert.match(sh, /GRUB_THEME=\/boot\/grub\/themes\/scorpion\/theme\.txt/);
  assert.match(sh, /os-prober[^\n]*; then\r?\n\s+GRUB_TIMEOUT_STYLE=menu/, 'another system on the disk keeps the menu');
});
