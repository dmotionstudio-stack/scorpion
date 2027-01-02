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
  assert.match(a.stdout, /wlsunset -s 18:00 -S 06:00 -t 3000 -T 3001/, 'always on is one temperature: wlsunset refuses a day that is not cooler');
  assert.match(a.stdout, /\bon 3000\b/);
  const b = run(['on', '2800', '20:00', '06:00']);
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /wlsunset -s 20:00 -S 06:00 -t 2800 -T 6500/, 'with times, warm only between them');
});

// A stand-in that refuses what wlsunset 0.3.0 refuses, and otherwise keeps running.
const setsid = (process.env.PATH || '').split(path.delimiter).some((d) => fs.existsSync(path.join(d, 'setsid')));
test('on is only said when wlsunset goes on running', { skip: !bash || !setsid }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-'));
  const fake = path.join(dir, 'wlsunset');
  const env = { ...process.env, SCORPION_WLSUNSET: fake, SCORPION_NIGHTLIGHT_PID: path.join(dir, 'pid') };
  const go = (...args) => spawnSync(bash, [SCRIPT, ...args], { encoding: 'utf8', env });
  fs.writeFileSync(fake, '#!/bin/bash\nwhile [ $# -gt 0 ]; do case "$1" in -t) low=$2 ;; -T) high=$2 ;; esac; shift 2; done\n[ "$high" -gt "$low" ] || exit 1\nexec sleep 30\n', { mode: 0o755 });
  try {
    assert.equal(go('on', '3500').status, 0, 'always on');
    assert.match(go('status').stdout, /^on/);
    assert.equal(go('on', '3500', '20:00', '06:00').status, 0, 'in the evening');
  } finally { go('off'); }
  assert.match(go('status').stdout, /^off/);
  fs.writeFileSync(fake, '#!/bin/bash\nexit 1\n', { mode: 0o755 });
  const bad = go('on', '3500');
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.stdout, /on 3500/);
  assert.match(go('status').stdout, /^off/);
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
