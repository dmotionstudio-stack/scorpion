import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SEGMENTS, TAIL_CHOICES, tailClicks, tailItems, tailLayout, tailOptions } from '../src/renderer/tail-core.js';
import { installerOpen } from '../src/renderer/tail-core.js';
import { SHELL_CALLS, SHELL_EVENTS } from '../src/shared/shell-channels.js';
import { addRecent, searchApps } from '../src/renderer/start-core.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the tail\'s choices: defaults, and anything unknown falls back to them', () => {
  const d = tailOptions(undefined);
  assert.deepEqual([d.corner, d.shape, d.unfold, d.speed, d.animate], ['bottom-left', 'curl', 'uncurl', 'normal', true]);
  const o = tailOptions({ corner: 'top-right', shape: 'spiral', glow: false });
  assert.deepEqual([o.corner, o.shape, o.glow], ['top-right', 'curl', false]);
});

test('more apps than segments: the last segment is "More"', () => {
  const list = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(tailItems(list.slice(0, 3)), { shown: [0, 1, 2], more: [] });
  const { shown, more } = tailItems(list);
  assert.equal(shown.length, SEGMENTS - 1);
  assert.deepEqual([...shown, ...more], list);
});

test('every position, shape, size and unfolding keeps the whole tail inside its window', () => {
  const values = (key) => TAIL_CHOICES[key].values.map(([v]) => v);
  for (const corner of values('corner')) for (const shape of values('shape')) for (const size of values('size')) for (const unfold of values('unfold')) {
    for (const progress of [0, 0.3, 0.7, 1]) {
      const l = tailLayout({ count: SEGMENTS, corner, shape, size, unfold }, progress);
      for (const p of [l.base, l.sting, ...l.segments]) assert.ok(p.x >= 0 && p.x <= l.width && p.y >= 0 && p.y <= l.height, `${corner} ${shape} ${size} ${unfold} ${progress}: ${p.x},${p.y}`);
    }
  }
});

test('folded, the segments are in the base and only the button and stinger take the pointer', () => {
  const o = { ...tailOptions({}), count: 5 };
  const out = tailLayout(o, 1);
  const folded = tailLayout(o, 0);
  for (const s of folded.segments) assert.deepEqual([Math.round(s.x), Math.round(s.y), s.opacity], [Math.round(folded.base.x), Math.round(folded.base.y), 0]);
  assert.ok(Math.hypot(folded.sting.x - folded.base.x, folded.sting.y - folded.base.y) < Math.hypot(out.sting.x - out.base.x, out.sting.y - out.base.y));
  assert.equal(tailClicks(folded, true, null).length, 2);
  assert.equal(tailClicks(out, false, [1, 2, 3, 4]).length, 2 + 5 + 1);
});

test('the shell host loads the tail and places it where its page says', () => {
  const host = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(host, /Panel\(self, "tail\.html"/);
  assert.doesNotMatch(host, /edge\.html"|set_dock|kind == "rail"/); // no side rail on Scorpion OS
  assert.match(host, /kind == "tail"/);
  assert.match(read('src/renderer/edge.js'), /type: 'dock', dock: 'tail'/);
  assert.equal(SHELL_EVENTS.onVoiceState, 'shell:voice');
  const bridge = read('src/renderer/shell-bridge.js');
  for (const name of [...Object.keys(SHELL_CALLS), ...Object.keys(SHELL_EVENTS)]) assert.ok(bridge.includes(name), `shell-bridge.js has ${name}`);
});

test('the start menu searches by the start of the name first, and keeps the recent apps', () => {
  const apps = ['Calculator', 'Files', 'Mail', 'Text Editor', 'Email Tool'].map((name) => ({ id: name, name }));
  assert.deepEqual(searchApps(apps, 'ma').map((a) => a.name), ['Mail', 'Email Tool']);
  assert.deepEqual(searchApps(apps, 'e').map((a) => a.name).slice(0, 2), ['Email Tool', 'Text Editor']);
  assert.equal(searchApps(apps, ''), apps);
  assert.deepEqual(searchApps(apps, 'zzz'), []);
  assert.deepEqual(addRecent(['a', 'b', 'c'], 'b', 3), ['b', 'a', 'c']);
  assert.deepEqual(addRecent(undefined, 'a'), ['a']);
});

test('the tail\'s gold button opens the start menu, which the shell host places in the corner', () => {
  assert.match(read('src/renderer/tail.js'), /name: 'start', corner/);
  const host = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(host, /"start\.html"/);
  assert.match(host, /def toggle_start/);
  for (const name of ['shellApps', 'shellAppIcons', 'shellRecent', 'shellPin', 'shellPower']) assert.ok(SHELL_CALLS[name], name);
});

test('the tail hides while the installer is open', () => {
  assert.equal(installerOpen([{ appId: 'firefox', exe: 'firefox.desktop' }]), false);
  assert.equal(installerOpen([{ appId: 'io.calamares.calamares', exe: 'calamares.desktop' }]), true);
  assert.equal(installerOpen([{ appId: 'calamares' }]), true);
});

test('the tail hears from the shell host that the pointer left, so it folds again', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
  assert.match(await read('../os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /window\.scorpionTailLeft\(\)/);
  assert.match(await read('../src/renderer/tail.js'), /window\.scorpionTailLeft = left;/);
});
