// Scorpion's start menu (start.html): the parts with no page.
export const PINNED_SHOWN = 12;
export const RECENT_SHOWN = 4;

// Apps matching what was typed: names that start with it first, then a word
// that does, then anywhere in the name.
export function searchApps(apps, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  if (!q) return apps;
  const rank = (a) => {
    const n = String(a.name).toLocaleLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(q))) return 1;
    return n.includes(q) ? 2 : 3;
  };
  return apps.map((a) => [rank(a), a]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).map(([, a]) => a);
}

// The computer's settings by the words people look for them with: each opens Settings at that page.
export const SETTINGS = [
  ['Network and Wi-Fi', 'network', 'internet wifi wireless cable vpn'], ['Sound', 'sound', 'audio volume speaker microphone mute'],
  ['Display', 'display', 'screen monitor resolution brightness arrangement'], ['Devices and Bluetooth', 'devices', 'bluetooth printer headphones mouse'],
  ['Accounts', 'accounts', 'account user person people password picture guest sign in login name'], ['Power and sleep', 'power', 'battery sleep lid lock power mode saver button idle'],
  ['Default apps', 'defaults', 'default browser open with email pdf music video file type'], ['Language and keyboard', 'language', 'language region keyboard layout french spanish german azerty num lock dates'],
  ['Storage', 'storage', 'disk space free up clean recycle bin usb drive eject format'],
  ['Backup', 'backup', 'backup back up copy files external disk usb restore rsync'],
  ['Personalization', 'look', 'theme colour color font size look appearance'], ['Desktop, taskbar and background', 'desktop', 'wallpaper picture tail taskbar side menu'],
  ['Date and time', 'clock', 'clock timezone time zone'], ['System and updates', 'system', 'update updates about version performance accessibility'],
];
export function searchSettings(query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  return q.length < 2 ? [] : SETTINGS.filter(([name, , words]) => `${name} ${words}`.toLocaleLowerCase().split(/[\s,]+/).some((w) => w.startsWith(q)) || name.toLocaleLowerCase().includes(q)).map(([name, section]) => ({ name, section }));
}

// The ids last launched, newest first.
export function addRecent(list, id, max = 8) {
  return [String(id), ...(Array.isArray(list) ? list : []).filter((x) => x !== String(id))].slice(0, max);
}
