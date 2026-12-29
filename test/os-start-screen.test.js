import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const brand = 'os/rootfs/etc/calamares/branding/scorpion';

test('the live system opens on the start screen, before the desktop', () => {
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/autostart'),
    /\/usr\/lib\/scorpion-os\/scorpion-start[\s\S]*systemctl --user start scorpion-session\.target/);
});

test('the start screen only shows on a plain live boot', () => {
  const py = read('os/rootfs/usr/lib/scorpion-os/scorpion-start');
  assert.match(py, /"boot=casper" in words/);
  // Without the scorpion.test skip, the boot test would wait on this screen and no image could be published.
  for (const word of ['scorpion.recovery', 'scorpion.test', 'persistent']) assert.ok(py.includes(`"${word}"`), word);
  assert.match(read('os/test/boot-test.mjs'), /scorpion\.test/);
});

test('the installer opens in the language picked on the start screen', () => {
  assert.match(read('os/rootfs/usr/bin/scorpion-install'), /--preserve-env=\S*LANG,LANGUAGE/);
});

test('the installer is full screen, with the step bar along the top', () => {
  const desc = read(`${brand}/branding.desc`);
  assert.match(desc, /^windowExpanding: fullscreen$/m);
  assert.match(desc, /^sidebar: qml,top$/m);
  assert.match(read(`${brand}/calamares-sidebar.qml`), /model: ViewManager/);
  assert.match(read(`${brand}/stylesheet.qss`), /QPushButton#view-button-next/);
});
