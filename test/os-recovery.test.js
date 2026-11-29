import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Two things for Scorpion OS users: Windows programs that fix their own missing components (and a window to add programs), and a
// recovery boot entry (go back to a snapshot, repair the boot loader, copy files out first). Run here with stand-ins for the system tools.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));
const unix = (p) => p.split(String.fromCharCode(92)).join('/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
const WIN = path.join(root, 'os/rootfs/usr/bin/scorpion-windows');
const REC = path.join(root, 'os/rootfs/usr/bin/scorpion-recovery');

test('a Wine log says which Windows component a program is missing', { skip: !bash }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wine-'));
  const log = path.join(dir, 'last.log');
  fs.writeFileSync(log, [
    'err:module:import_dll Library VCRUNTIME140.dll (which is needed by L"C:\\\\app\\\\app.exe") not found',
    'err:module:import_dll Library MSVCP140.dll (which is needed by L"C:\\\\app\\\\app.exe") not found',
    'err:module:import_dll Library mscoree.dll not found',
    'err:module:import_dll Library d3dx9_43.dll not found',
    'err:module:import_dll Library XAudio2_7.dll not found',
    'err:module:LdrInitializeThunk Importing dlls for L"C:\\\\app\\\\app.exe" failed, status c0000135',
  ].join('\n'));
  const r = spawnSync(bash, [WIN, '--components-for', unix(log)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').sort(), ['d3dx9', 'dotnet48', 'vcrun2022', 'xact']); // each once
  fs.writeFileSync(log, 'fixme:ntdll:something harmless\n');
  assert.equal(spawnSync(bash, [WIN, '--components-for', unix(log)], { encoding: 'utf8' }).stdout.trim(), '');
});

test('the launcher has the programs window and the retry, and its help lists them', { skip: !bash }, () => {
  const text = read('os/rootfs/usr/bin/scorpion-windows');
  assert.match(text, /--programs\)/);
  assert.match(text, /winetricks apps list/); // the popular programs: winetricks' own, each download checked
  assert.match(text, /wine start \/wait \/unix/); // waits, so a stop for a missing component is seen
  const help = spawnSync(bash, [WIN, '--help'], { encoding: 'utf8' }).stdout;
  assert.match(help, /--programs/);
  assert.match(help, /--add vcrun2022/);
  const desktop = read('os/rootfs/usr/share/applications/scorpion-windows-programs.desktop');
  assert.match(desktop, /^Exec=scorpion-windows --programs$/m);
  assert.ok(!/NoDisplay=true/.test(desktop), 'it is in the menu');
  assert.match(read('os/base/build-base-deb.sh'), /scorpion-windows-programs\.desktop/);
});

function recovery(args, top, extra = {}) {
  return spawnSync(bash, [REC, ...args], { encoding: 'utf8', env: { ...process.env, SCORPION_RECOVERY_TOP: unix(top), ...extra } });
}
function fakeVolume() {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'vol-'));
  for (const d of ['@', '@home', '@snapshots/20261101-100000', '@snapshots/20261105-120000']) fs.mkdirSync(path.join(top, d), { recursive: true });
  fs.writeFileSync(path.join(top, '@/state'), 'now');
  fs.writeFileSync(path.join(top, '@snapshots/20261101-100000/state'), 'old');
  fs.writeFileSync(path.join(top, '@snapshots/20261101-100000.info'), '2026-11-01T10:00:00+00:00\tFreshly installed\n');
  fs.writeFileSync(path.join(top, '@snapshots/20261105-120000.info'), '2026-11-05T12:00:00+00:00\tBefore installing drivers\n');
  fs.writeFileSync(path.join(top, '@home/my-file.txt'), 'precious');
  return top;
}

test('recovery lists the snapshots, newest first, and undoes to one without touching /home', { skip: !bash }, () => {
  const top = fakeVolume();
  const list = recovery(['snapshots', 'dev'], top);
  assert.equal(list.status, 0, list.stderr);
  const rows = list.stdout.trim().split('\n').map((l) => l.split('\t'));
  assert.deepEqual(rows.map((r) => r[0]), ['20261105-120000', '20261101-100000']);
  assert.equal(rows[1][2], 'Freshly installed');
  // A stand-in btrfs that copies the folder (what a snapshot is).
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  fs.writeFileSync(path.join(bin, 'btrfs'), '#!/bin/bash\n[ "$2" = snapshot ] && cp -a "$3" "$4"\n', { mode: 0o755 });
  const undo = recovery(['undo', 'dev', '20261101-100000'], top, { PATH: `${unix(bin)}:${process.env.PATH}` });
  assert.equal(undo.status, 0, undo.stderr);
  assert.equal(fs.readFileSync(path.join(top, '@/state'), 'utf8'), 'old'); // the system is the snapshot
  const kept = fs.readdirSync(top).filter((n) => n.startsWith('@undone-'));
  assert.equal(kept.length, 1); // and what it was is kept
  assert.equal(fs.readFileSync(path.join(top, kept[0], 'state'), 'utf8'), 'now');
  assert.equal(fs.readFileSync(path.join(top, '@home/my-file.txt'), 'utf8'), 'precious');
  assert.notEqual(recovery(['undo', 'dev', 'nonsense'], top).status, 0);
});

test('an undo that fails changes nothing', { skip: !bash }, () => {
  const top = fakeVolume();
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  fs.writeFileSync(path.join(bin, 'btrfs'), '#!/bin/bash\nexit 1\n', { mode: 0o755 });
  const r = recovery(['undo', 'dev', '20261101-100000'], top, { PATH: `${unix(bin)}:${process.env.PATH}` });
  assert.notEqual(r.status, 0);
  assert.equal(fs.readFileSync(path.join(top, '@/state'), 'utf8'), 'now');
  assert.equal(fs.readdirSync(top).filter((n) => n.startsWith('@undone-')).length, 0);
});

test('recovery can copy the files out, and repairs the boot loader with the usual steps', { skip: !bash }, () => {
  const top = fakeVolume();
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'dest-'));
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  fs.writeFileSync(path.join(bin, 'rsync'), '#!/bin/bash\ncp -a "$2". "$3"\n', { mode: 0o755 });
  const b = recovery(['backup', 'dev', unix(dest)], top, { PATH: `${unix(bin)}:${process.env.PATH}` });
  assert.equal(b.status, 0, b.stderr);
  const copy = fs.readdirSync(dest)[0];
  assert.match(copy, /^scorpion-files-/);
  assert.equal(fs.readFileSync(path.join(dest, copy, 'my-file.txt'), 'utf8'), 'precious');
  // The boot repair, shown instead of done: the system is opened, the boot loader written and its menu rebuilt.
  const dry = spawnSync(bash, [REC, 'repair-boot', '/dev/sda2'], { encoding: 'utf8', env: { ...process.env, SCORPION_RECOVERY_TOP: unix(top), SCORPION_RECOVERY_DRY: '1' } });
  assert.match(dry.stdout, /mount -o subvol=@ \/dev\/sda2/);
  assert.match(dry.stdout, /grub-install/);
  assert.match(dry.stdout, /update-grub/);
});

test('the boot menu has a recovery entry, the live session opens the window for it, and the installed system does not keep it', () => {
  const build = read('os/build-iso.sh');
  assert.match(build, /menuentry "Scorpion OS recovery[^"]*" \{[^}]*scorpion\.recovery/s);
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/autostart'), /grep -qw scorpion\.recovery \/proc\/cmdline/);
  assert.match(build, /usr\/bin\/scorpion-recovery/); // made executable
  assert.match(read('os/rootfs/usr/lib/scorpion-os/after-install'), /scorpion-recovery\.desktop/);
  assert.match(read('os/rootfs/usr/share/applications/scorpion-recovery.desktop'), /^Exec=scorpion-recovery$/m);
});
