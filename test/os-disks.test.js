import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseDisks, canModify, diskOf, isDev, isFilesystem, isLabel, FILESYSTEMS,
  mountArgs, unmountArgs, powerOffArgs, formatAdminArgs, partitionCreateAdminArgs, partitionDeleteAdminArgs,
} from '../src/main/os-disks.js';
import { PAGES, formValue } from '../src/renderer/os-pages.js';

// Scorpion OS's native Disks page (Settings > Storage > Disks) reads the drives with
// `lsblk -J`, mounts/unmounts/ejects with udisksctl, and -- only for a removable drive
// that is not the system disk -- formats and partitions through scorpion-admin.
const SAMPLE = JSON.stringify({
  blockdevices: [
    { name: 'nvme0n1', size: 500107862016, rm: false, hotplug: false, tran: 'nvme', type: 'disk', model: 'SSD 980', vendor: 'Samsung', mountpoint: null, mountpoints: [null],
      children: [
        { name: 'nvme0n1p1', size: 536870912, rm: false, type: 'part', fstype: 'vfat', label: '', mountpoint: '/boot/efi', mountpoints: ['/boot/efi'] },
        { name: 'nvme0n1p2', size: 499570991104, rm: false, type: 'part', fstype: 'ext4', label: '', mountpoint: '/', mountpoints: ['/'] },
      ] },
    { name: 'sdb', size: 32010928128, rm: true, hotplug: true, tran: 'usb', type: 'disk', model: 'Ultra', vendor: 'SanDisk', mountpoint: null, mountpoints: [null],
      children: [
        { name: 'sdb1', size: 21000000000, rm: true, type: 'part', fstype: 'exfat', label: 'KENZO', mountpoint: '/media/scorpion/KENZO', mountpoints: ['/media/scorpion/KENZO'] },
        { name: 'sdb2', size: 10000000000, rm: true, type: 'part', fstype: 'ext4', label: 'Backup', mountpoint: null, mountpoints: [null] },
      ] },
  ],
});

test('lsblk -J becomes tidy disks, with the system and removable ones flagged', () => {
  const out = parseDisks(SAMPLE);
  assert.equal(out.length, 2);
  const [sys, usb] = out;
  assert.deepEqual([sys.name, sys.dev, sys.removable, sys.system], ['Samsung SSD 980', '/dev/nvme0n1', false, true], 'root lives here, not removable');
  assert.deepEqual([usb.name, usb.dev, usb.removable, usb.system], ['SanDisk Ultra', '/dev/sdb', true, false], 'a USB drive');
  assert.equal(usb.partitions.length, 2);
  assert.deepEqual([usb.partitions[0].dev, usb.partitions[0].label, usb.partitions[0].fstype, usb.partitions[0].mount],
    ['/dev/sdb1', 'KENZO', 'exfat', '/media/scorpion/KENZO']);
  assert.deepEqual([usb.partitions[1].fstype, usb.partitions[1].mount], ['ext4', null], 'an unmounted partition');
});

test('bad input is safe', () => {
  for (const x of ['', 'not json', '{}', '[1,2]', JSON.stringify({ blockdevices: [{}] })]) assert.ok(Array.isArray(parseDisks(x)));
  assert.equal(parseDisks('nope').length, 0);
  assert.ok(FILESYSTEMS.length >= 3 && isFilesystem('exfat') && !isFilesystem('zfs'));
});

test('the guard lets only a removable, non-system drive be changed', () => {
  const [sys, usb] = parseDisks(SAMPLE);
  assert.equal(canModify(usb), true, 'a removable, non-system drive');
  assert.equal(canModify(sys), false, 'the system disk is protected');
  assert.equal(canModify({ removable: false, system: false }), false, 'an internal data disk is protected');
  assert.equal(canModify({ removable: true, system: true }), false);
  for (const bad of [null, undefined, {}]) assert.equal(canModify(bad), false);
  assert.equal(diskOf(parseDisks(SAMPLE), '/dev/sdb1').disk.dev, '/dev/sdb', 'a partition finds its disk');
  assert.equal(diskOf(parseDisks(SAMPLE), '/dev/nope').disk, null);
});

test('mount, unmount and eject build udisksctl args; a crafted device is refused', () => {
  assert.deepEqual(mountArgs('/dev/sdb1'), ['mount', '-b', '/dev/sdb1']);
  assert.deepEqual(unmountArgs('/dev/sdb1'), ['unmount', '-b', '/dev/sdb1']);
  assert.deepEqual(powerOffArgs('/dev/sdb'), ['power-off', '-b', '/dev/sdb']);
  assert.ok(isDev('/dev/nvme0n1p2') && isDev('/dev/sdb'));
  for (const bad of ['', 'sdb1', '/dev/sdb1; rm -rf /', '/dev/../etc/passwd', '/dev/sd b', '/dev/sdb1\n']) assert.equal(isDev(bad), false);
  assert.throws(() => mountArgs('/dev/sdb1; reboot'), /partition/);
});

test('format and partition send validated scorpion-admin args', () => {
  assert.deepEqual(formatAdminArgs('/dev/sdb1', 'exfat', 'Photos'), ['disk-format', '/dev/sdb1', 'exfat', 'Photos']);
  assert.deepEqual(formatAdminArgs('/dev/sdb1', 'ext4'), ['disk-format', '/dev/sdb1', 'ext4', ''], 'a label is optional');
  assert.throws(() => formatAdminArgs('/dev/sdb1', 'zfs', ''), /filesystem/);
  assert.throws(() => formatAdminArgs('sdb1', 'ext4', ''), /partition/);
  assert.throws(() => formatAdminArgs('/dev/sdb1', 'ext4', 'a\nrm'), /label/, 'no newlines in a label');
  assert.ok(isLabel('') && isLabel('My Drive') && !isLabel('a\tb') && !isLabel('x'.repeat(40)));
  assert.deepEqual(partitionCreateAdminArgs('/dev/sdb', 'ext4'), ['disk-partition', 'create', '/dev/sdb', 'ext4']);
  assert.throws(() => partitionCreateAdminArgs('/dev/sdb', 'bad'), /filesystem/);
  assert.deepEqual(partitionDeleteAdminArgs('/dev/sdb1'), ['disk-partition', 'delete', '/dev/sdb1']);
  assert.throws(() => partitionDeleteAdminArgs('/dev/../x'), /partition/);
});

test('the page draws controls safely, and never destructive ones for the system disk', () => {
  const disks = parseDisks(SAMPLE);
  disks[1].partitions[0].label = '<img src=x onerror=alert(1)>'; // an attacker-named volume
  const html = PAGES.disks({ disks, filesystems: FILESYSTEMS }, { form: '' });
  assert.ok(!html.includes('<img src=x'), 'label escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  assert.match(html, /system disk/);
  assert.match(html, /Protected/, 'the system disk is protected');
  // The removable drive gets eject and, per partition, format and delete; the unmounted one gets mount.
  assert.equal((html.match(/data-do="eject"/g) || []).length, 1, 'only the removable drive can be ejected');
  assert.equal((html.match(/data-show="format:/g) || []).length, 2, 'format only for the two USB partitions');
  assert.equal((html.match(/data-do="deletePartition"/g) || []).length, 2);
  assert.match(html, /data-show="newpart:\/dev\/sdb"/, 'the removable drive can gain a partition');
  assert.equal((html.match(/data-do="mount"/g) || []).length, 1, 'only the unmounted, formatted partition offers Mount');
  assert.equal((html.match(/data-do="unmount"/g) || []).length, 1, 'the mounted partition offers Unmount');
  // No control -- destructive or not -- acts on the system disk or its partitions.
  assert.doesNotMatch(html, /data-(show|value)="[^"]*nvme/, 'no control carries a system device');
});

test('the format form asks to confirm, and confirmation is required', () => {
  const disks = parseDisks(SAMPLE);
  const html = PAGES.disks({ disks, filesystems: FILESYSTEMS }, { form: 'format:/dev/sdb1' });
  assert.match(html, /os-erase/, 'a clearly-worded erase warning');
  assert.match(html, /cannot be undone/);
  assert.match(html, /data-form="format"/);
  assert.match(html, /name="fs"/);
  assert.match(html, /name="ack"/, 'an I-understand box');
  // The whole-drive form appears for New partition.
  assert.match(PAGES.disks({ disks, filesystems: FILESYSTEMS }, { form: 'newpart:/dev/sdb' }), /data-form="partition"/);
  // formValue refuses format/partition until the box is ticked.
  assert.equal(formValue('format', [['dev', '/dev/sdb1'], ['fs', 'exfat'], ['label', 'KENZO']]).problem !== undefined, true, 'unticked is refused');
  const ok = formValue('format', [['dev', '/dev/sdb1'], ['fs', 'exfat'], ['label', 'KENZO'], ['ack', 'on']]);
  assert.deepEqual(ok.value, { dev: '/dev/sdb1', fs: 'exfat', label: 'KENZO' }, 'ticked: the ack is dropped');
  assert.equal(formValue('partition', [['dev', '/dev/sdb'], ['fs', 'ext4']]).problem !== undefined, true);
  assert.deepEqual(formValue('partition', [['dev', '/dev/sdb'], ['fs', 'ext4'], ['ack', 'on']]).value, { dev: '/dev/sdb', fs: 'ext4' });
});

test('the image ships the tools the Disks page needs', () => {
  const list = fs.readFileSync(path.join(path.resolve(import.meta.dirname, '..'), 'os/config/packages.list'), 'utf8');
  for (const pkg of ['udisks2', 'exfatprogs', 'dosfstools', 'ntfs-3g']) assert.match(list, new RegExp(`^${pkg}$`, 'm'), `${pkg} is installed`);
});
