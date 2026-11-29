import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSwitch } from '../src/renderer/orb-commands.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../src/main/store.js';

test('face tracking can run without showing the camera view', () => {
  // Shown unless the person turns it off.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-tracking-'));
  try { store.initStore(dir); assert.equal(store.getSettings().trackingShown, true); store.updateSettings({ trackingShown: false }); assert.equal(store.getSettings().trackingShown, false); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const sw = (t) => parseSwitch(t);
  assert.deepEqual(sw('hide the camera view'), { key: 'camview', on: false });
  assert.deepEqual(sw('turn off the camera view'), { key: 'camview', on: false });
  assert.deepEqual(sw('hide the face tracking view please'), { key: 'camview', on: false });
  assert.deepEqual(sw('show the camera view'), { key: 'camview', on: true });
  // The tracking itself is still switched by its own words, and "show" is for the view only.
  assert.deepEqual(sw('turn on face tracking'), { key: 'face', on: true });
  for (const no of ['show me the orb', 'show the face', 'show the humanoid']) assert.equal(sw(no), null, no);
});

test('there are no hand gestures any more: no tracker, no model download, no hand switches', () => {
  const root = path.resolve(import.meta.dirname, '..');
  for (const gone of ['src/main/gestures.js', 'src/renderer/gestures.js', 'src/renderer/gestures-worker.js', 'src/renderer/hand-control.js']) assert.ok(!fs.existsSync(path.join(root, gone)), gone);
  assert.equal(parseSwitch('turn off hand gestures'), null);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(!pkg.dependencies['@mediapipe/tasks-vision']);
});
