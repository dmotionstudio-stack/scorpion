import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { backupsOn } from '../src/main/os-pages.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS: back up your own files to an external disk, and restore them (os/rootfs/usr/bin/scorpion-backup,
// Settings -> Backup). Run here with a home folder and a "disk" of our own. rsync does the copy, so the
// round-trip part runs only where rsync is installed (Linux/CI); the rest uses the dry-run hook.
const root = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(root, 'os/rootfs/usr/bin/scorpion-backup');
const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));
const RSYNC = spawnSync('rsync', ['--version']).status === 0;
const run = (args, env = {}) => spawnSync(bash, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

test('the helper is made runnable in the image', () => {
  assert.match(fs.readFileSync(path.join(root, 'os/build-iso.sh'), 'utf8'), /chmod 755[^\n]*scorpion-backup/);
});

test('it copies the home folder to "Scorpion Backup" on the disk and skips caches', { skip: !bash }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  const home = path.join(dir, 'home'), dest = path.join(dir, 'disk');
  fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
  fs.mkdirSync(path.join(home, '.cache', 'junk'), { recursive: true });
  fs.mkdirSync(dest, { recursive: true });
  // The command it would run: the excludes and the per-person folder on the disk.
  const dry = run(['run', dest], { SCORPION_BACKUP_HOME: home, SCORPION_BACKUP_DRY: '1' });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /--exclude=\.cache/);
  assert.match(dry.stdout, /--exclude=\.local\/share\/Trash/);
  assert.match(dry.stdout, /Scorpion Backup\//);
  assert.doesNotMatch(dry.stdout, /\.wine/, 'Windows programs keep their files there');
  if (!RSYNC) return; // the real copy needs rsync (Linux/CI)
  fs.writeFileSync(path.join(home, 'Documents', 'note.txt'), 'hello');
  fs.writeFileSync(path.join(home, 'pic.jpg'), 'photo');
  fs.writeFileSync(path.join(home, '.cache', 'junk', 'x'), 'cache');
  const r = run(['run', dest], { SCORPION_BACKUP_HOME: home });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\t\d+\t\d+/);
  const box = path.join(dest, 'Scorpion Backup', spawnSync('id', ['-un'], { encoding: 'utf8' }).stdout.trim());
  assert.ok(fs.existsSync(path.join(box, 'Documents', 'note.txt')), 'documents copied');
  assert.ok(fs.existsSync(path.join(box, 'pic.jpg')), 'picture copied');
  assert.ok(!fs.existsSync(path.join(box, '.cache')), 'cache skipped');
  // A record of the backup, newest first, as JSON.
  const listed = run(['list', dest], { SCORPION_BACKUP_HOME: home });
  assert.equal(listed.status, 0, listed.stderr);
  const rows = JSON.parse(listed.stdout.trim());
  assert.equal(rows.length, 1);
  assert.ok(rows[0].date && rows[0].files >= 2);
  // Restore into a fresh home brings the files back.
  const home2 = path.join(dir, 'home2');
  fs.mkdirSync(home2, { recursive: true });
  const back = run(['restore', dest], { SCORPION_BACKUP_HOME: home2 });
  assert.equal(back.status, 0, back.stderr);
  assert.equal(fs.readFileSync(path.join(home2, 'Documents', 'note.txt'), 'utf8'), 'hello');
  assert.ok(!fs.existsSync(path.join(home2, '.scorpion-backup.log')), "the backup's own notes stay on the disk");
  // What was changed since the backup stays; what was lost comes back. Also from a backup under another name.
  fs.renameSync(box, path.join(dest, 'Scorpion Backup', 'someone'));
  const later = new Date(Date.now() + 60_000);
  fs.writeFileSync(path.join(home2, 'Documents', 'note.txt'), 'newer');
  fs.utimesSync(path.join(home2, 'Documents', 'note.txt'), later, later);
  fs.rmSync(path.join(home2, 'pic.jpg'));
  const named = run(['restore', dest, 'someone'], { SCORPION_BACKUP_HOME: home2 });
  assert.equal(named.status, 0, named.stderr);
  assert.equal(fs.readFileSync(path.join(home2, 'Documents', 'note.txt'), 'utf8'), 'newer');
  assert.equal(fs.readFileSync(path.join(home2, 'pic.jpg'), 'utf8'), 'photo');
});

test('a missing disk and a wrong command are refused', { skip: !bash }, () => {
  const none = run(['run', path.join(os.tmpdir(), 'no-such-disk-xyz')], { SCORPION_BACKUP_DRY: '1' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /not here/);
  const bad = run(['wat'], { SCORPION_BACKUP_DRY: '1' });
  assert.equal(bad.status, 3);
});

// An rsync of our own that says what it is told, so what follows its results is tested everywhere.
function told(code, says, { links = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  const bin = path.join(dir, 'bin'), disk = path.join(dir, 'disk'), home = path.join(dir, 'home');
  for (const d of [bin, disk, home]) fs.mkdirSync(d);
  const sh = (name, text) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${text}\n`, { mode: 0o755 });
  sh('rsync', `[ "$1" = --version ] && exit 0\nprintf '%s\\n' "$*" >> "$TOLD/args"\necho 'Number of regular files transferred: 1,200'\necho 'Total transferred file size: 3,400 bytes'\n${says ? `echo '${says}' >&2` : ''}\nexit ${code}`);
  sh('ln', links ? 'rm -f "$3"; : > "$3"; exit 0' : 'exit 1');
  const script = `export TOLD="$(cd "$1" && pwd)"; PATH="$TOLD/bin:$PATH"; ${links ? '[() { if builtin [ "$1" = -L ]; then return 0; fi; builtin [ "$@"; }; ' : ''}shift; S="$1"; shift; set -- "$@"; . "$S"`;
  const go = (...args) => spawnSync(bash, ['-c', script, 'x', dir, SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, SCORPION_BACKUP_HOME: home } });
  return { dir, disk, go, args: () => fs.readFileSync(path.join(dir, 'args'), 'utf8').trim().split('\n').at(-1) };
}

test('a USB stick without links gets a plain copy, and a file that vanished meanwhile is no failure', { skip: !bash }, () => {
  const t = told(24, 'file has vanished: "/home/x/tmp"', { links: false });
  const r = t.go('run', t.disk);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\t1200\t3400\t0/);
  assert.match(t.args(), /-rt --modify-window=2 /);
  const [b] = backupsOn(t.disk);
  assert.deepEqual([b.files, b.bytes, b.missed], [1200, 3400, 0]);
  const back = t.go('restore', t.disk);
  assert.equal(back.status, 0, back.stderr);
  assert.match(t.args(), /--chmod=Du=rwx,Dgo=,Fu=rw,Fgo= --update/);
});

test('files that could not be copied are counted and listed; a full disk is a failure with its real reason', { skip: !bash }, () => {
  const some = told(23, 'rsync: [receiver] mkstemp "a:b" failed: Invalid argument (22)');
  const r = some.go('run', some.disk);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\t1200\t3400\t1/);
  const [b] = backupsOn(some.disk);
  assert.equal(b.missed, 1);
  assert.match(fs.readFileSync(path.join(some.disk, 'Scorpion Backup', b.who, 'not-copied.txt'), 'utf8'), /a:b/);
  for (const [code, says, why] of [[11, 'rsync: write failed: No space left on device (28)', /the disk is full/], [23, 'rsync: mkstemp failed: Read-only file system (30)', /Read-only/], [12, 'rsync: connection unexpectedly closed', /connection unexpectedly closed/]]) {
    const t = told(code, says);
    const bad = t.go('run', t.disk);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, why);
    assert.equal(backupsOn(t.disk).length, 0);
  }
  const t = told(0);
  for (const who of ['../x', '.', '..']) assert.equal(t.go('restore', t.disk, who).status, 1, who);
});

test('a backup made under another account name is offered too', () => {
  const disk = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
  for (const who of ['ann', 'maria', 'broken']) {
    fs.mkdirSync(path.join(disk, 'Scorpion Backup', who), { recursive: true });
    fs.writeFileSync(path.join(disk, 'Scorpion Backup', who, '.scorpion-backup.log'), who === 'broken' ? 'x' : '{"date":"2027-01-01T10:00:00+00:00","files":2,"bytes":5}\n');
  }
  const all = backupsOn(disk, 'maria');
  assert.deepEqual(all.map((b) => [b.who, b.mine]), [['maria', true], ['ann', false]]);
  assert.deepEqual(backupsOn(path.join(disk, 'none')), []);
  const html = PAGES.backup({ has: true, live: false, drives: [{ id: 'd', name: 'Stick', size: 9e9, free: 8e9, last: null, others: [{ ...all[1], who: '<img src=x>' }] }] });
  assert.match(html, /No backup yet/);
  assert.ok(html.includes('data-do="restore"') && !html.includes('<img src=x'));
});
