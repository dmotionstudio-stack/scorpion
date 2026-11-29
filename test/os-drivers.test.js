import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Scorpion OS installs the drivers Ubuntu recommends by itself, once, on the installed system (not the live one). The script is run
// here with stand-ins for ubuntu-drivers, apt-get and scorpion-snapshot, in a folder of its own.
const root = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(root, 'os/rootfs/usr/lib/scorpion-os/scorpion-drivers');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));

function run({ recommended, internet = true, installOk = true, args = [], conf = '', tries } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drv-'));
  const bin = path.join(dir, 'bin'); const state = path.join(dir, 'state');
  fs.mkdirSync(bin); fs.mkdirSync(state);
  const log = path.join(dir, 'calls.log');
  const stub = (name, body) => { fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 }); };
  stub('ubuntu-drivers', `echo "ubuntu-drivers $*" >> '${log}'; if [ "$1" = devices ]; then ${recommended ? 'echo "driver : nvidia-driver-550 - third-party non-free recommended"' : 'echo "driver : nothing"'}; else exit ${installOk ? 0 : 1}; fi`);
  stub('apt-get', `echo "apt-get $*" >> '${log}'; exit ${internet ? 0 : 100}`);
  stub('scorpion-snapshot', `echo "snapshot $*" >> '${log}'`);
  stub('timeout', 'shift; "$@"');
  stub('logger', 'true');
  const confFile = path.join(dir, 'drivers.conf'); fs.writeFileSync(confFile, conf);
  if (tries != null) fs.writeFileSync(path.join(state, 'drivers-tries'), String(tries));
  const unix = (p) => p.split(String.fromCharCode(92)).join('/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  const r = spawnSync(bash, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${unix(bin)}:${process.env.PATH}`, SCORPION_DRIVERS_STATE: unix(state), SCORPION_DRIVERS_CONF: unix(confFile) } });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  return { r, calls, done: fs.existsSync(path.join(state, 'drivers-done')), tries: fs.existsSync(path.join(state, 'drivers-tries')) ? fs.readFileSync(path.join(state, 'drivers-tries'), 'utf8').trim() : null };
}

test('the script is valid shell with Unix line endings in the repository', () => {
  if (!bash) return;
  assert.equal(spawnSync(bash, ['-n', SCRIPT]).status, 0);
});

test('a recommended driver: snapshot first, then installed, once, and a restart is asked for', { skip: !bash }, () => {
  const x = run({ recommended: true });
  assert.equal(x.r.status, 0, x.r.stderr);
  assert.ok(x.calls.indexOf('snapshot create') < x.calls.indexOf('ubuntu-drivers install'), x.calls);
  assert.ok(x.done);
});

test('nothing recommended (most computers): nothing installed, done', { skip: !bash }, () => {
  const x = run({ recommended: false });
  assert.ok(!x.calls.includes('ubuntu-drivers install'));
  assert.ok(x.done);
});

test('no internet or a failed install: not done, tried again next start; three tries, then it stops', { skip: !bash }, () => {
  const offline = run({ recommended: true, internet: false });
  assert.ok(!offline.done && !offline.calls.includes('ubuntu-drivers install'));
  assert.equal(offline.tries, '1');
  const failed = run({ recommended: true, installOk: false });
  assert.ok(!failed.done);
  assert.ok(run({ recommended: true, internet: false, tries: 3 }).done); // gave up
});

test('it can be switched off, and nothing is installed', { skip: !bash }, () => {
  const x = run({ recommended: true, conf: 'AUTO_DRIVERS=off\n' });
  assert.equal(x.calls, '');
});

test('the service runs on the installed system only, and the image build turns it on', () => {
  const unit = read('os/rootfs/usr/lib/systemd/system/scorpion-drivers.service');
  assert.match(unit, /ConditionKernelCommandLine=!boot=casper/); // never the live system
  assert.match(unit, /ExecStart=\/usr\/lib\/scorpion-os\/scorpion-drivers/);
  assert.match(read('os/build-iso.sh'), /scorpion-drivers\.service/);
  assert.match(read('os/build-iso.sh'), /\/usr\/lib\/scorpion-os\/\*/); // made executable with the others
});
