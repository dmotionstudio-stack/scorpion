import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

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
});

test('a missing disk and a wrong command are refused', { skip: !bash }, () => {
  const none = run(['run', path.join(os.tmpdir(), 'no-such-disk-xyz')], { SCORPION_BACKUP_DRY: '1' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /not here/);
  const bad = run(['wat'], { SCORPION_BACKUP_DRY: '1' });
  assert.equal(bad.status, 3);
});
