import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const url = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => fs.readFileSync(url(p), 'utf8');

test('the welcome video ships in the image as a valid MP4', () => {
  const p = 'os/rootfs/usr/share/scorpion-os/intro.mp4';
  const buf = fs.readFileSync(url(p));
  assert.ok(buf.length > 100_000, 'the video should actually be present');
  assert.equal(buf.toString('latin1', 4, 8), 'ftyp', 'should be an MP4 (ftyp box)');
});

test('the welcome video plays once, on the first login after install', () => {
  const s = read('os/rootfs/usr/lib/scorpion-os/first-boot-intro');
  assert.match(s, /intro\.mp4/, 'it should play the shipped video');
  assert.match(s, /mpv/, 'it should use mpv (already in the image)');
  assert.match(s, /intro-played/, 'a marker makes it play only once');
  assert.match(s, /boot=casper/, 'it must skip on the live ISO');
  assert.match(s, /--fullscreen/, 'it should play fullscreen');
  assert.match(s, /\|\| true/, 'a playback failure must not hold up the desktop');
});

test('the session autostart runs the intro before the desktop starts', () => {
  const a = read('os/rootfs/usr/share/scorpion/labwc/autostart');
  assert.match(a, /\/usr\/lib\/scorpion-os\/first-boot-intro[\s\S]*systemctl --user start scorpion-session\.target/,
    'the intro should run before the session services start');
});

test('the intro hook is made executable and mpv is installed', () => {
  const sh = read('os/build-iso.sh');
  assert.match(sh, /chmod 755[^\n]*\/usr\/lib\/scorpion-os\/\*/, 'build-iso chmods the scorpion-os scripts (incl. the intro hook)');
  assert.match(read('os/config/packages.list'), /^mpv$/m, 'mpv must be in the image');
});
