import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPINE, SPINE_ICONS, spineLayout, spineOf } from '../src/renderer/os-settings-core.js';
import { GENERAL_SECTIONS, OS_SECTIONS, sectionsFor } from '../src/renderer/settings-nav.js';
import { footConfig, FOOT_COLORS } from '../src/main/linux-control.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('every Settings tab has a place on the tail, with an icon', () => {
  const placed = SPINE.flatMap((s) => s.sections);
  for (const [id] of [...OS_SECTIONS, ...GENERAL_SECTIONS]) assert.equal(placed.filter((x) => x === id).length, 1, id);
  for (const s of SPINE) assert.ok(SPINE_ICONS[s.id], s.id);
  assert.equal(spineOf('settings', 'desktop'), 'look');
  assert.equal(spineOf('models', null), 'scorpion');
  assert.deepEqual(sectionsFor(false, false, true).slice(0, 4), OS_SECTIONS);
  assert.deepEqual(sectionsFor(false, false), sectionsFor(false, false, false));
  assert.ok(!sectionsFor(false, false).some(([id]) => id === 'network'), 'only on Scorpion OS');
});

test('the spine runs down and ends in a stinger inside its box', () => {
  const { nodes, sting, height, width } = spineLayout(SPINE.length);
  assert.equal(nodes.length, SPINE.length);
  for (let i = 1; i < nodes.length; i++) assert.ok(nodes[i].y - nodes[i - 1].y >= nodes[i].r + nodes[i - 1].r, 'segments do not overlap');
  for (const n of nodes) assert.ok(n.x - n.r >= 0 && n.x < width);
  assert.ok(sting.y < height);
});

test('the terminal is armored, also after Scorpion resizes it', () => {
  assert.ok(read('os/rootfs/etc/xdg/foot/foot.ini').includes(FOOT_COLORS), 'the image and the app use the same colours');
  assert.ok(footConfig(1.5).includes(FOOT_COLORS));
  for (const k of ['network', 'sound', 'display', 'devices']) assert.match(read('src/renderer/index.html'), new RegExp(`data-os-panel="${k}"`));
});

test('the terminal has its own prompt on Scorpion OS', () => {
  assert.match(read('os/build-iso.sh'), /\. \/etc\/scorpion\/bashrc/);
  assert.match(read('os/rootfs/etc/scorpion/bashrc'), /PROMPT_COMMAND=__scorpion_prompt/);
});

test('the app knows it is on Scorpion OS before the shell host has connected', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8'), /scorpionOs: desktop\.hosted\(\) \|\| OS_DESKTOP,/);
});

test('the desktop menu sits above the icons layer, or nothing on it can be clicked', () => {
  const html = fs.readFileSync(new URL('../src/renderer/wallpaper.html', import.meta.url), 'utf8');
  assert.match(html, /\.drawer \{ z-index: 1; position: fixed;/);
});
