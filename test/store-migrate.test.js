import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../src/main/store.js';

// Settings written by an older Scorpion are brought up to date once, when read.
test('older settings are brought up to date, once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-settings-'));
  store.initStore(dir);
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ theme: 'smoke', taskbar: { layout: 'gravity', autoHide: true, show: { clock: false } }, wheel: { size: 'small' } }));
  const s = store.getSettings();
  assert.equal(s.settingsVersion, store.SETTINGS_VERSION);
  assert.equal(s.taskbar.layout, 'orbit', 'the removed taskbar falls back to the edge rail');
  assert.equal(s.taskbar.autoHide, true, 'what was set is kept');
  assert.equal(s.taskbar.show.clock, false);
  assert.equal(s.taskbar.show.mail, true, 'what was missing is filled in');
  assert.equal('wheel' in s, false, 'the intent wheel is gone, with its settings');
  // Saved at the new version: the steps don't run again.
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.equal(onDisk.settingsVersion, store.SETTINGS_VERSION);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('voice stops starting by itself, once: switched back on, it stays on (and the old hands setting is gone)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-settings-'));
  store.initStore(dir);
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ settingsVersion: 3, handsAlwaysOn: true, wakeWord: true }));
  let s = store.getSettings();
  assert.deepEqual([s.talkAtStart, s.wakeWord], [false, false]);
  assert.equal('handsAlwaysOn' in s, false);
  // The person turns them back on in Settings: the step doesn't run again.
  store.updateSettings({ talkAtStart: true });
  s = store.getSettings();
  assert.equal(s.talkAtStart, true);
  // A first start: both off.
  fs.rmSync(path.join(dir, 'settings.json'));
  assert.equal(store.getSettings().talkAtStart, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a first start writes nothing; settings from a newer Scorpion are left alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-settings-'));
  store.initStore(dir);
  assert.equal(store.getSettings().settingsVersion, store.SETTINGS_VERSION);
  assert.equal(fs.existsSync(path.join(dir, 'settings.json')), false);
  const newer = { settingsVersion: store.SETTINGS_VERSION + 5, taskbar: { layout: 'gravity' } };
  assert.deepEqual(store.migrateSettings(newer), newer);
  fs.rmSync(dir, { recursive: true, force: true });
});
