import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Scorpion OS: night light warms the screen after dark (os/rootfs/usr/bin/scorpion-nightlight,
// Settings -> System -> Display). It wraps wlsunset; here the dry hook prints the command it would run.
const root = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(root, 'os/rootfs/usr/bin/scorpion-nightlight');
const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));
const run = (args) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-'));
  return spawnSync(bash, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, SCORPION_NIGHTLIGHT_DRY: '1', SCORPION_NIGHTLIGHT_PID: path.join(dir, 'pid') } });
};

test('the helper is made runnable in the image', () => {
  assert.match(fs.readFileSync(path.join(root, 'os/build-iso.sh'), 'utf8'), /chmod 755[^\n]*scorpion-nightlight/);
});

test('it warms the screen, to one temperature always or to a warmer one in the evening', { skip: !bash }, () => {
  const a = run(['on', '3000']);
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /wlsunset -t 3000 -T 3000/, 'always on is one constant temperature');
  assert.match(a.stdout, /\bon 3000\b/);
  const b = run(['on', '2800', '20:00', '06:00']);
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /wlsunset -s 20:00 -S 06:00 -t 2800 -T 6500/, 'with times, warm only between them');
});

test('off and status, and odd input is refused', { skip: !bash }, () => {
  assert.match(run(['off']).stdout, /^off/m);
  assert.match(run(['status']).stdout, /off/);
  assert.equal(run(['on', '900']).status, 1, 'too cool');
  assert.equal(run(['on', '9000']).status, 1, 'too warm');
  assert.equal(run(['on', '3000', '9:99', '06:00']).status, 1, 'a time that is not HH:MM');
  assert.equal(run(['on']).status, 3, 'a temperature is needed');
  assert.equal(run(['wat']).status, 3, 'an unknown command');
});
