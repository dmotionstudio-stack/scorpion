import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PANELS, PANEL_IDS, PRESETS, MAX_SHORTCUTS, defaultLayout, cleanLayout, sideOf, placePanel, movePanel, toggleShortcut, applyPreset, presetOf, chatsByDay } from '../src/shared/home-layout.js';
import { createPcLoad } from '../src/main/pc-load.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('Home starts calm: no panels, the scorpion and a few shortcuts', () => {
  const d = cleanLayout(null);
  assert.deepEqual([d.left, d.right, d.scorpion], [[], [], 'large']);
  assert.ok(d.shortcuts.length >= 1 && d.shortcuts.length <= 4);
  assert.equal(presetOf(d), 'calm');
});

test('a saved layout is made safe: unknown and repeated panels go, wrong values get their first value', () => {
  const l = cleanLayout({ left: ['chats', 'nope', 'chats'], right: ['chats', 'pc', 7], scorpion: 'huge', shortcuts: ['a', 'a', 3, 'b', 'c', 'd', 'e', 'f', 'g'], title: false, extra: 1 });
  assert.deepEqual([l.left, l.right, l.scorpion, l.title, l.motion], [['chats'], ['pc'], 'large', false, true]);
  assert.deepEqual(l.shortcuts, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.ok(!('extra' in l));
  for (const bad of [[], 'x', 4, { left: 'chats' }]) assert.deepEqual(cleanLayout(bad), defaultLayout());
  assert.deepEqual(cleanLayout({ shortcuts: [] }).shortcuts, [], 'no shortcuts is a choice, and is kept');
});

test('a panel is on one side at a time, goes before another, moves in its column and can be taken off', () => {
  let l = placePanel(null, 'chats', 'left');
  l = placePanel(l, 'pc', 'left');
  l = placePanel(l, 'week', 'left', 'pc');
  assert.deepEqual(l.left, ['chats', 'week', 'pc']);
  l = placePanel(l, 'chats', 'right');
  assert.deepEqual([l.left, l.right, sideOf(l, 'chats')], [['week', 'pc'], ['chats'], 'right']);
  assert.deepEqual(movePanel(l, 'pc', -1).left, ['pc', 'week']);
  assert.deepEqual(movePanel(l, 'week', -1).left, ['week', 'pc'], 'already at the top');
  assert.deepEqual(placePanel(l, 'pc', 'left', 'pc').left, ['week', 'pc'], 'dropped on itself');
  assert.equal(sideOf(placePanel(l, 'pc', 'off'), 'pc'), 'off');
  assert.deepEqual(placePanel(l, 'nope', 'left'), l);
});

test('presets change the panels and nothing else', () => {
  const mine = { ...defaultLayout(), scorpion: 'small', shortcuts: ['docs'], title: false };
  for (const id of Object.keys(PRESETS)) {
    const l = applyPreset(mine, id);
    assert.equal(presetOf(l), id);
    assert.deepEqual([l.scorpion, l.shortcuts, l.title], ['small', ['docs'], false]);
    assert.deepEqual(cleanLayout(l), l, `${id} only uses panels that exist`);
  }
  assert.deepEqual([...PRESETS.full.left, ...PRESETS.full.right].sort(), [...PANEL_IDS].sort(), 'Everything is everything');
  assert.equal(presetOf(placePanel(null, 'pc', 'left')), null);
});

test('shortcuts: on, off, and never more than fit', () => {
  let l = toggleShortcut({ ...defaultLayout(), shortcuts: [] }, 'docs');
  assert.deepEqual(l.shortcuts, ['docs']);
  assert.deepEqual(toggleShortcut(l, 'docs').shortcuts, []);
  for (const k of 'abcdefgh') l = toggleShortcut(l, k);
  assert.equal(l.shortcuts.length, MAX_SHORTCUTS);
});

test('chats by day: seven days, oldest first, by the calendar', () => {
  const now = new Date(2026, 11, 27, 9).getTime();
  const days = chatsByDay([{ updatedAt: now }, { updatedAt: new Date(2026, 11, 27, 0, 5).getTime() }, { updatedAt: new Date(2026, 11, 26, 23, 55).getTime() }, { updatedAt: new Date(2026, 11, 21, 12).getTime() }, { updatedAt: new Date(2026, 11, 20, 12).getTime() }, {}], now);
  assert.deepEqual(days.map((d) => d.count), [1, 0, 0, 0, 0, 1, 2]);
  assert.equal(days[6].label, 'Sun');
});

test('the computer panel: the processor is measured between two looks', () => {
  let t = { user: 100, nice: 0, sys: 0, idle: 100, irq: 0 };
  const load = createPcLoad({ sys: { cpus: () => [{ times: t }], totalmem: () => 1000, freemem: () => 250 } });
  assert.deepEqual(load(), { cpu: null, memory: 75, memoryTotal: 1000 });
  t = { ...t, user: 130, idle: 170 };
  assert.equal(load().cpu, 30);
  assert.equal(load().cpu, 30, 'no time passed: the last answer');
});

test('every panel is drawn, and both Homes can switch to the other look', () => {
  const js = read('src/renderer/home-control.js');
  for (const p of PANELS) assert.match(js, new RegExp(`^    ${p.id}: \\(\\) =>`, 'm'), p.id);
  assert.match(js, /data-original>Switch to the original look/);
  assert.match(read('src/renderer/home-ui.js'), /id="home-look"/);
  assert.match(read('src/renderer/themes.css'), /html\[data-theme="control"\]/);
  assert.match(read('src/main/main.js'), /THEME_BG = \{ control:/);
  assert.match(read('src/main/flavor.js'), /theme: 'classic'/, 'Scorpion Voice keeps its gold');
});
