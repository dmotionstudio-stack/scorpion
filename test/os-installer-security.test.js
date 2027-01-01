import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const cal = 'os/rootfs/etc/calamares';
const modDir = 'os/rootfs/usr/lib/x86_64-linux-gnu/calamares/modules/scorpion-recoverykey';

test('the installer shows a disclaimer that must be acknowledged, right after welcome', () => {
  const s = read(`${cal}/settings.conf`);
  assert.match(s, /- welcome\s*\n\s*- license/, 'license (the disclaimer) should come right after welcome in the shown sequence');
  const lic = read(`${cal}/modules/license.conf`);
  assert.match(lic, /disclaimer\.html/, 'the license page should point at the disclaimer text');
  // Calamares ignores unknown keys, which leaves the page blank and Next unlocked.
  assert.match(lic, /^entries:/m, 'Calamares reads the list from "entries"');
  assert.match(lic, /^\s+required: true$/m, 'Next stays locked until it is ticked');
  assert.match(lic, /^\s+expand: true$/m, 'the text is shown without a click');
  const html = read(`${cal}/branding/scorpion/disclaimer.html`);
  assert.match(html, /install/i);
  assert.match(html, /recovery key/i, 'the disclaimer should mention the recovery key');
});

test('full-disk encryption is offered and can actually boot', () => {
  const part = read(`${cal}/modules/partition.conf`);
  assert.match(part, /enableLuksAutomatedPartitioning:\s*true/, 'the partition page should offer LUKS encryption');
  const pkgs = read('os/config/packages.list');
  assert.match(pkgs, /^cryptsetup-initramfs$/m, 'the unlock-at-boot hook package must be installed');
  const sh = read('os/build-iso.sh');
  assert.match(sh, /GRUB_ENABLE_CRYPTODISK=y/, 'GRUB must be able to unlock an encrypted disk at boot');
});

test('a recovery key is added when the disk is encrypted', () => {
  const s = read(`${cal}/settings.conf`);
  assert.match(s, /- fstab\s*\n\s*- scorpion-recoverykey/, 'the recovery-key job should run after fstab in the exec sequence');

  const desc = read(`${modDir}/module.desc`);
  assert.match(desc, /interface:\s*"?python"?/, 'the recovery-key module is a python job');
  assert.match(desc, /script:\s*"?main\.py"?/);

  const py = read(`${modDir}/main.py`);
  assert.match(py, /def run\(/, 'the module needs a run() entry point');
  assert.match(py, /luksAddKey/, 'it should add a LUKS key slot for the recovery key');
  assert.match(py, /scorpion-recovery-key\.txt/, 'it should save the key in the installed system');
  assert.match(py, /_show_key\(recovery_key\)/, 'the key must be shown: the saved copy is on the encrypted disk');
  assert.match(py, /input=text/, 'the key goes to the window on stdin, not the command line');
  assert.match(read('os/config/packages.list'), /^zenity$/m, 'the window that shows the key must be installed');
  // It must never fail the install: run() ends by returning None inside a guard.
  assert.match(py, /return None\s*#[^\n]*install must not fail/, 'the recovery-key step must never fail the install');
});

test('the recovery-key module sits on a path the installer searches', () => {
  const s = read(`${cal}/settings.conf`);
  assert.match(s, /modules-search:.*\/usr\/lib\/x86_64-linux-gnu\/calamares\/modules/, 'its directory must be on modules-search');
});
