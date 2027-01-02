// Scorpion OS's native Disks page (Settings > Storage > Disks): list the drives
// and their partitions, mount/unmount, eject a removable drive, and -- for a
// removable drive that is NOT the system disk -- format a partition or add and
// remove one. Reading the drives uses `lsblk -J`; mount, unmount and power-off
// use udisksctl (polkit lets a person do that to removable media without a
// password); format and partitioning erase data, so they go through
// scorpion-admin (pkexec), which checks for itself that the drive is removable
// and not the system disk. The parsers, the guard and the argument builders are
// plain functions, tested in test/os-disks.test.js.

// The filesystems a removable drive can be formatted to, plainest first.
export const FILESYSTEMS = [
  ['exfat', 'exFAT (Windows, Mac & Linux)'],
  ['vfat', 'FAT32 (most compatible; files up to 4 GB)'],
  ['ntfs', 'NTFS (Windows)'],
  ['ext4', 'Ext4 (Linux)'],
];
const FS_IDS = FILESYSTEMS.map(([id]) => id);
export const isFilesystem = (fs) => FS_IDS.includes(String(fs));

// A volume label: letters, numbers, spaces, dots and dashes, up to 32. Empty is fine.
export const LABEL = /^[\w .-]{0,32}$/;
export const isLabel = (s) => s === undefined || s === '' || LABEL.test(String(s));

// A whole-device or partition node: no slashes after /dev/, so nothing can be smuggled in.
const DEV = /^\/dev\/[a-zA-Z0-9]+$/;
export const isDev = (d) => DEV.test(String(d || ''));

const truthy = (v) => v === true || v === 1 || v === '1';
// A mount point that means the running system lives on this drive: it is protected.
export function isSystemMount(m) {
  if (!m) return false;
  if (m === '[SWAP]') return true;
  return m === '/' || m === '/cdrom' || m === '/boot' || m.startsWith('/boot/');
}
const mountsOf = (node) => [node?.mountpoint, ...(Array.isArray(node?.mountpoints) ? node.mountpoints : [])].filter(Boolean);

// `lsblk -J -b -o NAME,LABEL,FSTYPE,SIZE,RM,HOTPLUG,TRAN,TYPE,MOUNTPOINT,MOUNTPOINTS,MODEL,VENDOR`
// becomes a tidy list of whole disks, each with its partitions. `removable` is a
// USB/hot-plug/removable drive; `system` is set when the disk, or any partition on
// it, carries the running system (root, /boot or swap). A disk is safe to change
// only when removable && !system (see canModify).
export function parseDisks(out) {
  let tree;
  try { tree = JSON.parse(String(out || '{}')); } catch { return []; }
  const disks = [];
  for (const node of tree.blockdevices || []) {
    if (node.type !== 'disk') continue;
    const dev = `/dev/${node.name}`;
    if (!isDev(dev)) continue;
    const kids = Array.isArray(node.children) ? node.children : [];
    let system = mountsOf(node).some(isSystemMount);
    const partitions = [];
    for (const c of kids) {
      const cdev = `/dev/${c.name}`;
      const mounts = mountsOf(c);
      if (mounts.some(isSystemMount)) system = true;
      partitions.push({
        dev: isDev(cdev) ? cdev : null,
        name: String(c.name || ''),
        label: String(c.label || '').trim(),
        fstype: String(c.fstype || '').trim() || null,
        size: Number(c.size) || 0,
        mount: c.mountpoint || mounts.find((m) => m !== '[SWAP]') || null,
        free: 0,
      });
    }
    disks.push({
      dev,
      name: [node.vendor, node.model].map((x) => String(x || '').trim()).filter(Boolean).join(' ') || String(node.name),
      size: Number(node.size) || 0,
      removable: truthy(node.rm) || truthy(node.hotplug) || String(node.tran || '') === 'usb',
      system,
      partitions,
    });
  }
  return disks;
}

// THE GUARD. A partition may be formatted or deleted, and a disk may be
// partitioned, only when its drive is removable and is not the system disk.
// Everything else -- an internal disk, the system disk -- is refused. The same
// check is made again, on its own, by scorpion-admin.
export const canModify = (disk) => Boolean(disk) && disk.removable === true && disk.system !== true;

// The disk a partition belongs to, and the partition within it.
export function diskOf(disks, dev) {
  for (const d of disks || []) { const p = (d.partitions || []).find((x) => x.dev === dev); if (p) return { disk: d, part: p }; }
  return { disk: null, part: null };
}

// ---------- the commands these map to ----------
// udisksctl mount/unmount a partition by its block device.
export function mountArgs(dev) { if (!isDev(dev)) throw new Error('Which partition?'); return ['mount', '-b', dev]; }
export function unmountArgs(dev) { if (!isDev(dev)) throw new Error('Which partition?'); return ['unmount', '-b', dev]; }
export function powerOffArgs(dev) { if (!isDev(dev)) throw new Error('Which drive?'); return ['power-off', '-b', dev]; }

// scorpion-admin verbs for the destructive operations (run with pkexec). The
// caller has already checked canModify; these builders only validate the shape.
export function formatAdminArgs(dev, fs, label = '') {
  if (!isDev(dev)) throw new Error('Which partition?');
  if (!isFilesystem(fs)) throw new Error('Choose a filesystem.');
  if (!isLabel(label)) throw new Error("That label has characters a drive can't use.");
  return ['disk-format', dev, String(fs), String(label || '')];
}
export function partitionCreateAdminArgs(disk, fs) {
  if (!isDev(disk)) throw new Error('Which drive?');
  if (!isFilesystem(fs)) throw new Error('Choose a filesystem.');
  return ['disk-partition', 'create', disk, String(fs)];
}
export function partitionDeleteAdminArgs(part) {
  if (!isDev(part)) throw new Error('Which partition?');
  return ['disk-partition', 'delete', part];
}
