import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const brand = 'os/rootfs/etc/calamares/branding/scorpion';

test('the live system starts on the desktop: nothing to choose before looking around', () => {
  assert.doesNotMatch(read('os/rootfs/usr/share/scorpion/labwc/autostart'), /scorpion-start|scorpion-install/);
  // Installing is a button on the desktop.
  assert.match(read('src/renderer/tray.js'), /shellInstall|Install/);
});

test('the installer keeps the session\'s language', () => {
  assert.match(read('os/rootfs/usr/bin/scorpion-install'), /--preserve-env=\S*LANG,LANGUAGE/);
});

test('the installer is full screen, with the step bar along the top', () => {
  const desc = read(`${brand}/branding.desc`);
  assert.match(desc, /^windowExpanding: fullscreen$/m);
  assert.match(desc, /^sidebar: qml,top$/m);
  assert.match(read(`${brand}/calamares-sidebar.qml`), /model: ViewManager/);
  assert.match(read(`${brand}/stylesheet.qss`), /QPushButton#view-button-next/);
});
