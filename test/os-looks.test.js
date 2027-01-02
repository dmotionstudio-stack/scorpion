import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BODY_FONTS, TITLE_FONTS } from '../src/renderer/fonts-core.js';
import { LOOKS, currentLook, lookPatch } from '../src/renderer/looks-core.js';
import { ARMORED, frameColors, frameFiles } from '../src/renderer/frames-core.js';
import { TAIL_CHOICES, TAIL_SWITCHES } from '../src/renderer/tail-core.js';
import { applyOsFrames } from '../src/main/os-frames.js';
import { SHELL_EVENTS } from '../src/shared/shell-channels.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = read('src/renderer/themes.css');

test('every look uses choices that exist, and is recognised once applied', () => {
  for (const [id, look] of Object.entries(LOOKS)) {
    assert.ok(TITLE_FONTS.includes(look.fonts.title) && BODY_FONTS.includes(look.fonts.body), id);
    for (const [k, v] of Object.entries(look.tail)) assert.ok(TAIL_SWITCHES[k] ? typeof v === 'boolean' : TAIL_CHOICES[k].values.some(([x]) => x === v), `${id} ${k}`);
    const settings = { taskbar: { pinned: [1], tail: { corner: 'top-right' } } };
    const patch = lookPatch(id, settings);
    assert.equal(patch.taskbar.tail.corner, 'top-right', 'the corner stays');
    assert.deepEqual(patch.taskbar.pinned, [1]);
    assert.equal(currentLook({ ...settings, ...patch }), id);
  }
  assert.equal(currentLook({ fonts: { body: 'Nunito' } }), null);
  assert.equal(lookPatch('none', {}), null);
});

test('frames keep the armored gold by default, follow other themes, and have a high contrast', () => {
  assert.equal(frameColors(css, 'classic'), ARMORED);
  const other = frameColors(css, 'bone');
  assert.notEqual(other.panel, ARMORED.panel);
  assert.match(frameFiles(other).themerc, new RegExp(`window\\.active\\.title\\.bg\\.color: ${other.panel}`));
  assert.match(frameFiles(frameColors(css, 'bone', { contrast: true }), { contrast: true }).themerc, /border\.width: 2/);
});

test('the person\'s own frames are written and labwc told, only when they change', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'frames-'));
  const calls = [];
  const run = (cmd, args) => calls.push([cmd, ...args]);
  assert.equal(applyOsFrames({ theme: 'classic' }, { home, run, css }), false);
  assert.equal(applyOsFrames({ theme: 'bone' }, { home, run, css }), true);
  // labwc 0.7 only reads a theme from its openbox-3 folder.
  assert.ok(fs.existsSync(path.join(home, '.local/share/themes/Scorpion/openbox-3/themerc')));
  assert.ok(fs.existsSync(new URL('../os/rootfs/usr/share/themes/Scorpion/openbox-3/themerc', import.meta.url)));
  assert.equal(applyOsFrames({ theme: 'bone' }, { home, run, css }), false);
  assert.equal(applyOsFrames({ theme: 'classic' }, { home, run, css }), true, 'and back to gold');
  assert.deepEqual(calls, [['pkill', '-HUP', '-x', 'labwc'], ['pkill', '-HUP', '-x', 'labwc']]);
  fs.rmSync(home, { recursive: true, force: true });
});

test('Super+S opens Start and folders open in Scorpion Files', () => {
  assert.equal(SHELL_EVENTS.onShellStart, 'shell:start');
  const rc = read('os/rootfs/usr/share/scorpion/labwc/rc.xml');
  assert.match(rc, /key="W-s"><action name="Execute" command="scorpion --start"/);
  assert.match(rc, /key="W-e"><action name="Execute" command="\/usr\/lib\/scorpion-os\/scorpion-files"/);
  assert.match(read('os/rootfs/etc/xdg/mimeapps.list'), /^inode\/directory=scorpion-files\.desktop$/m);
  assert.match(read('os/rootfs/usr/share/applications/scorpion-files.desktop'), /^MimeType=inode\/directory;$/m);
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-files'), /^exec scorpion --files=/m);
});

test('a look or one switch leaves the other accessibility choices as they were', async () => {
  const store = await import('../src/main/store.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-'));
  try {
    store.initStore(dir);
    store.updateSettings({ access: { bigText: true, screenReader: true, keyboard: true } });
    store.updateSettings(lookPatch('easy', store.getSettings()));
    assert.deepEqual(store.getSettings().access, { bigText: true, screenReader: true, keyboard: true, contrast: true, stillness: true });
    store.updateSettings({ access: { contrast: false } });
    assert.deepEqual(store.getSettings().access, { bigText: true, screenReader: true, keyboard: true, contrast: false, stillness: true });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
