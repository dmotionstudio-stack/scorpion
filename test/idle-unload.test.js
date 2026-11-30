import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { idleDue } from '../src/main/idle-unload.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

test('the model is freed only when a time is set, a model is loaded, and it has been idle that long', () => {
  const base = { minutes: 15, last: 0, now: 15 * 60_000, ready: true };
  assert.equal(idleDue(base), true);
  assert.equal(idleDue({ ...base, now: 15 * 60_000 - 1 }), false); // not yet
  assert.equal(idleDue({ ...base, minutes: 0 }), false); // never (the default)
  assert.equal(idleDue({ ...base, ready: false }), false); // nothing loaded
  assert.equal(idleDue({ ...base, minutes: 'x' }), false);
});

test('off by default, set in Settings, checked on a timer, and never while a chat is answering', () => {
  assert.match(read('src/main/store.js'), /idleUnloadMinutes: 0/);
  assert.match(read('src/renderer/index.html'), /id="idle-unload"/);
  assert.match(read('src/renderer/app.js'), /\$\('#idle-unload'\)\.onchange = .*idleUnloadMinutes/);
  const main = read('src/main/main.js');
  assert.match(main, /if \(running\.size\) \{ lastModelUse = Date\.now\(\); return; \}/);
  assert.match(main, /setInterval\(\(\) => unloadIfIdle\(\)/);
});
