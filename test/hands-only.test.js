import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Hand gestures only: they work on the orb, inside its apps and in Scorpion's own screens, and never move the real mouse (on Windows or a Mac).
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

test('the hand is never the real mouse: no pointer, click or wheel is sent to the system from the hand', () => {
  const app = read('src/renderer/app.js');
  assert.match(app, /const handIsMouse = \(\) => false;/);
  assert.ok(!/handAsMouse|api\.handMouse/.test(app));
});

test('the texts no longer say the hand is the mouse', () => {
  assert.ok(!/your hand is the mouse/i.test(read('src/renderer/index.html')));
  assert.ok(!/hand is the mouse/i.test(read('README.md')));
  assert.ok(!/Your hand is the mouse/.test(read('website/orb.html')));
});
