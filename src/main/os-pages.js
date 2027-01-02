// Scorpion OS's Settings: Accounts, Power and sleep, Default apps, Language and keyboard, Storage. Each page is read whole
// (osPage) and changed one thing at a time. What belongs to one person is done as that person; what belongs to the whole
// computer goes through scorpion-admin, which asks for an administrator's password (pkexec).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { run, quickState, isLiveSession, parseDesktopEntry, desktopFiles, listApps, openSettings, levelOf, systemControl, parseVolume, parseBtDevices,
  networkInfo, wifiConnect, wifiDisconnect, wifiRadio, wifiRescan, connForget, connAutoconnect, vpnUp, vpnDown, vpnImport,
  hotspotOn, hotspotOff, setProxy, ipArgs, ipArgsFrom, readIpConfig, applyIp } from './linux-control.js';
import { cleanPrefs, isPref, LOCALE, DISPLAY_SCALES, DISPLAY_TRANSFORMS, MAX_SCREENS, NIGHT_SCHEDULES, SCREEN_SIDES, SCAN_RESOLUTIONS, SCAN_FORMATS } from './os-prefs.js';
import { createDrives } from './drives.js';
import { parseDisks, canModify, diskOf, mountArgs, unmountArgs, powerOffArgs, formatAdminArgs, partitionCreateAdminArgs, partitionDeleteAdminArgs, isDev, FILESYSTEMS } from './os-disks.js';

const LIB = '/usr/lib/scorpion-os';
const config = (...p) => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), ...p);
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, text);
  fs.renameSync(`${file}.new`, file);
}
// The administrator's helper. Closing the password box is not an error worth a scary message.
async function admin(args, { input, timeout = 15 * 60_000 } = {}) {
  try { return await run('pkexec', [`${LIB}/scorpion-admin`, ...args], { timeout, input }); } catch (err) {
    throw new Error(/dismissed|not authorized|authentication failed/i.test(err.message) ? 'Not changed: an administrator has to allow it.' : err.message);
  }
}

// ---------- what the session's programs read ----------
const prefsFile = () => config('scorpion-os', 'session.json');
export function readPrefs() { try { return cleanPrefs(JSON.parse(readText(prefsFile()) || '{}')); } catch { return cleanPrefs({}); } }
const IDLE = ['lock', 'screen', 'sleepBattery', 'sleepAc', 'lockAfterSleep'];
const POWER = ['saverLow', 'lid', 'powerKey'];
const KEYS = ['keyboards', 'repeat', 'numlock'];
async function setPrefs(changes) {
  for (const [k, v] of Object.entries(changes)) if (!isPref(k, v)) throw new Error('That choice is not one of the list.');
  writeText(prefsFile(), `${JSON.stringify({ ...readPrefs(), ...changes }, null, 2)}\n`);
  const touched = (list) => list.some((k) => Object.hasOwn(changes, k));
  if (touched(IDLE)) await run('systemctl', ['--user', 'restart', 'scorpion-idle.service']);
  if (touched(POWER)) await run('systemctl', ['--user', 'restart', 'scorpion-power.service']);
  return touched(KEYS) ? keyboardNow() : null;
}
// The window manager reads its folder again. It can only do that in the folder it started with: after the first choice, at the next sign-in.
async function keyboardNow() {
  const dir = await run(`${LIB}/scorpion-session-config`, ['labwc']);
  const running = await run('pgrep', ['-a', '-u', String(process.getuid?.() ?? ''), '-x', 'labwc']).catch(() => '');
  const here = running.includes(`--config-dir ${dir}`) && dir !== '/usr/share/scorpion/labwc';
  if (here) await run('pkill', ['-HUP', '-u', String(process.getuid()), '-x', 'labwc']);
  return here ? null : 'Saved. The keyboard changes the next time you sign in.';
}

// ---------- accounts ----------
export function parsePeople(passwd, group) {
  const admins = (String(group).split('\n').find((l) => l.startsWith('sudo:')) || '').split(':')[3]?.split(',').filter(Boolean) || [];
  return String(passwd).split('\n').map((l) => l.split(':')).filter((c) => c.length >= 7 && Number(c[2]) >= 1000 && Number(c[2]) < 60000)
    .map(([name, , uid, , gecos]) => ({ name, uid: Number(uid), full: gecos.split(',')[0].trim() || name, admin: admins.includes(name) }));
}
// An account name made from a person's name: "Zoé O'Neil" is zoe.
export function accountName(full, taken = []) {
  const base = String(full).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().split(/\s+/)[0].replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '').slice(0, 24) || 'person';
  let name = base;
  for (let i = 2; taken.includes(name) || name === 'guest' || name === 'root'; i++) name = `${base}${i}`;
  return name;
}
const ACCOUNTS = ['--system', 'call', 'org.freedesktop.Accounts'];
// The sign-in screen's own record of a person, which they may change themselves.
async function accountsPath(name) {
  const out = await run('busctl', [...ACCOUNTS, '/org/freedesktop/Accounts', 'org.freedesktop.Accounts', 'FindUserByName', 's', name], { timeout: 5000 });
  const found = /"(\/org\/freedesktop\/Accounts\/User\d+)"/.exec(out)?.[1];
  if (!found) throw new Error('Your account was not found.');
  return found;
}
const accountCall = async (name, method, value) => run('busctl', [...ACCOUNTS, await accountsPath(name), 'org.freedesktop.Accounts.User', method, 's', value], { timeout: 60_000 });
const face = () => path.join(os.homedir(), '.face');
function accounts() {
  const everyone = parsePeople(readText('/etc/passwd'), readText('/etc/group'));
  const mine = os.userInfo().username;
  const picture = (() => { try { return `data:image/png;base64,${fs.readFileSync(face()).toString('base64')}`; } catch { return null; } })();
  return {
    me: { ...(everyone.find((p) => p.name === mine) || { name: mine, full: mine, admin: false }), picture },
    others: everyone.filter((p) => p.name !== mine && p.name !== 'guest'),
    guest: everyone.some((p) => p.name === 'guest'),
    autologin: /^autologin-user=(.+)$/m.exec(readText('/etc/lightdm/lightdm.conf.d/60-scorpion-autologin.conf'))?.[1] === mine,
    lockAfterSleep: readPrefs().lockAfterSleep,
    encrypted: fs.existsSync('/etc/crypttab') && /^\s*[^#\s]/m.test(readText('/etc/crypttab')),
  };
}
const goodPassword = (p) => { if (typeof p !== 'string' || p.length < 4 || /[\n\r]/.test(p)) throw new Error('The password needs at least 4 characters.'); return p; };
const notLive = () => { if (isLiveSession()) throw new Error('Install Scorpion OS first: accounts are not kept while it runs from the USB stick.'); };
const ACCOUNT_ACTIONS = {
  async picture(_, { pickPicture }) {
    const png = await pickPicture();
    if (!png) return null;
    fs.writeFileSync(face(), png);
    await accountCall(os.userInfo().username, 'SetIconFile', face()).catch(() => {}); // the sign-in screen's copy
    return 'Your picture has changed.';
  },
  async name({ full }) {
    notLive();
    const name = String(full || '').trim();
    if (!name || name.length > 60 || /[:,\p{Cc}]/u.test(name)) throw new Error('Write a name without commas or colons.');
    await accountCall(os.userInfo().username, 'SetRealName', name);
    return 'Your name has changed.';
  },
  async password({ current, next }) {
    notLive();
    goodPassword(next);
    if (!current || /[\n\r]/.test(current)) throw new Error('Write your current password too.');
    // passwd asks for the one in use first, and changes the keyring's with it.
    await run('passwd', [], { input: `${current}\n${next}\n${next}\n`, timeout: 30_000 }).catch((err) => {
      throw new Error(/token manipulation|authentication/i.test(err.message) ? 'The current password is not right, or the new one is too simple or too much like it.' : err.message);
    });
    return 'Your password has changed.';
  },
  async autologin({ on }) { notLive(); await admin(['autologin', on ? os.userInfo().username : '-']); return null; },
  async guest({ on }) { notLive(); await admin(['guest', on ? 'on' : 'off']); return on ? 'The guest can sign in from the sign-in screen.' : null; },
  async add({ full, password, isAdmin }) {
    notLive();
    const name = String(full || '').trim();
    if (!name) throw new Error('Write their name.');
    await admin(['person-add', accountName(name, parsePeople(readText('/etc/passwd'), '').map((p) => p.name)), isAdmin === true ? 'admin' : 'normal', name], { input: goodPassword(password) });
    return `${name} can sign in now.`;
  },
  async remove({ name }) {
    notLive();
    const kept = (await admin(['person-remove', String(name)])).trim();
    return kept ? `Removed. Their files are kept in ${kept}.` : 'Removed.';
  },
  lockAfterSleep: ({ on }) => setPrefs({ lockAfterSleep: on === true }),
};

// ---------- power and sleep ----------
async function power() {
  const { battery } = await quickState();
  return { battery, lid: fs.existsSync('/proc/acpi/button/lid') || Number.isFinite(battery?.battery), prefs: readPrefs() };
}

// ---------- default apps ----------
export const KINDS = [
  ['web', 'Web browser', ['x-scheme-handler/http', 'x-scheme-handler/https', 'text/html', 'application/xhtml+xml']],
  ['mail', 'Email', ['x-scheme-handler/mailto']],
  ['photos', 'Photos', ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'image/tiff', 'image/svg+xml']],
  ['music', 'Music', ['audio/mpeg', 'audio/flac', 'audio/ogg', 'audio/x-wav', 'audio/wav', 'audio/mp4', 'audio/aac', 'audio/x-vorbis+ogg', 'audio/x-opus+ogg']],
  ['videos', 'Videos', ['video/mp4', 'video/x-matroska', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/mpeg', 'video/ogg']],
  ['pdf', 'PDF files', ['application/pdf']],
  ['text', 'Text files', ['text/plain', 'text/markdown', 'text/csv']],
  ['folders', 'Folders', ['inode/directory']],
];
// Sections of an ini-like file, changed in place: everything else in it is kept.
export function setDefaults(text, types, id) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  let start = lines.findIndex((l) => l.trim() === '[Default Applications]');
  if (start < 0) { while (lines.length && !lines.at(-1).trim()) lines.pop(); if (lines.length) lines.push(''); start = lines.push('[Default Applications]') - 1; }
  let end = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l));
  if (end < 0) end = lines.length;
  const kept = lines.slice(start + 1, end).filter((l) => l.trim() && !types.includes(l.split('=')[0].trim()));
  return [...lines.slice(0, start + 1), ...kept, ...types.map((t) => `${t}=${id};`), ...(end < lines.length ? ['', ...lines.slice(end)] : [''])].join('\n');
}
export function dropDefaults(text) {
  let inside = false;
  return String(text).replace(/\r\n/g, '\n').split('\n').filter((l) => { if (/^\s*\[/.test(l)) inside = l.trim() === '[Default Applications]'; return !inside; }).join('\n');
}
// "png" and ".PNG" are image/png: the longest matching ending of the system's list (weight:type:*.ending).
export function typeOfEnding(globs, ending) {
  const want = `*.${String(ending).trim().toLowerCase().replace(/^\*?\.?/, '')}`;
  return String(globs).split('\n').filter((l) => !l.startsWith('#')).map((l) => l.split(':')).filter((c) => c[2]?.toLowerCase() === want).sort((a, b) => Number(b[0]) - Number(a[0]))[0]?.[1] || null;
}
function openers() {
  const found = [];
  for (const [id, file] of desktopFiles()) {
    let e;
    try { e = parseDesktopEntry(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (e.Hidden === 'true' || !e.Name || !e.Exec || !e.MimeType || (e.NoDisplay === 'true' && !id.startsWith('scorpion-files'))) continue;
    found.push({ id, name: e.Name, types: e.MimeType.split(';').map((t) => t.trim()).filter(Boolean) });
  }
  return found;
}
const userDefaults = () => config('mimeapps.list');
const defaultFor = (type) => run('xdg-mime', ['query', 'default', type], { timeout: 8000 }).then((s) => s.trim().split(/[;\n]/)[0] || null, () => null);
async function row(all, types) {
  const now = await defaultFor(types[0]);
  // text/plain is what the system falls back on for every kind of text.
  const apps = all.filter((a) => a.types.includes(types[0])).map(({ id, name }) => ({ id, name }));
  if (now && !apps.some((a) => a.id === now)) apps.push({ id: now, name: all.find((a) => a.id === now)?.name || now.replace(/\.desktop$/, '') });
  return { now, apps: apps.sort((a, b) => a.name.localeCompare(b.name)) };
}
async function defaults() {
  const all = openers();
  return { kinds: await Promise.all(KINDS.map(async ([id, label, types]) => ({ id, label, ...(await row(all, types)) }))) };
}
function saveDefault(types, app) {
  const opener = openers().find((a) => a.id === app);
  if (!opener || !opener.types.includes(types[0])) throw new Error("That app doesn't open this.");
  writeText(userDefaults(), setDefaults(readText(userDefaults()), types.filter((t) => opener.types.includes(t)), app));
}
const endingType = (ending) => {
  const type = typeOfEnding(readText('/usr/share/mime/globs2'), ending);
  if (!type) throw new Error('This system doesn\'t know that ending. Write it like .png');
  return type;
};
const DEFAULT_ACTIONS = {
  kind({ kind, app }) { const k = KINDS.find(([id]) => id === kind); if (!k) throw new Error('Which kind of file?'); saveDefault(k[2], String(app)); return null; },
  async ending({ ending }) { const type = endingType(ending); return { found: { ending: String(ending).trim(), type, ...(await row(openers(), [type])) } }; },
  async endingApp({ ending, app }) { saveDefault([endingType(ending)], String(app)); return 'Saved.'; },
  reset() { writeText(userDefaults(), dropDefaults(readText(userDefaults()))); return 'Every kind of file opens with its original app again.'; },
};

// ---------- language and keyboard ----------
export const LANGUAGES = [['en_US.UTF-8', 'English'], ['fr_FR.UTF-8', 'Français'], ['es_ES.UTF-8', 'Español'], ['de_DE.UTF-8', 'Deutsch'], ['it_IT.UTF-8', 'Italiano'], ['pt_BR.UTF-8', 'Português'], ['nl_NL.UTF-8', 'Nederlands'], ['pl_PL.UTF-8', 'Polski']];
// One way of writing dates and money for each country: in the chosen language where it is spoken there,
// else in the one most people there speak.
export function regionsFor(supported, language = 'en_US.UTF-8') {
  const short = String(language).split('_')[0];
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const found = new Map();
  const rank = (locale, country) => (locale.startsWith(`${short}_`) ? 2 : locale.startsWith(`${new Intl.Locale(`und-${country}`).maximize().language}_`) ? 1 : 0);
  for (const l of String(supported).split('\n')) {
    const [name, letters] = l.trim().split(/\s+/);
    const locale = letters === 'UTF-8' && /^[a-z]+_[A-Z]{2}$/.test(name) ? `${name}.UTF-8` : name; // Hindi is only "hi_IN UTF-8" there
    if (!LOCALE.test(locale)) continue;
    const country = locale.slice(-8, -6);
    if (!found.has(country) || rank(locale, country) > rank(found.get(country), country)) found.set(country, locale);
  }
  return [...found].map(([c, locale]) => [locale, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1]));
}
export function exampleOf(locale, when = new Date(2026, 11, 31, 14, 25)) {
  const tag = String(locale).split('.')[0].replace('_', '-');
  const money = { US: 'USD', GB: 'GBP', CA: 'CAD', HT: 'HTG', BR: 'BRL', MX: 'MXN', CH: 'CHF', JP: 'JPY', CN: 'CNY', IN: 'INR', PL: 'PLN', DO: 'DOP' }[tag.split('-').at(-1)];
  return [when.toLocaleDateString(tag, { dateStyle: 'full' }), when.toLocaleTimeString(tag, { timeStyle: 'short' }), (1234.5).toLocaleString(tag, money ? { style: 'currency', currency: money } : { minimumFractionDigits: 2 })].join(' · ');
}
// xkb's own list (evdev.lst): "us" English (US); "fr(bepo)" French (BEPO).
export function parseKeyboards(lst) {
  const found = [];
  let part = '';
  for (const l of String(lst).split('\n')) {
    if (l.startsWith('!')) { part = l.slice(1).trim(); continue; }
    const m = part === 'layout' ? /^\s+(\S+)\s+(.+)$/.exec(l) : part === 'variant' ? /^\s+(\S+)\s+(\w+):\s+(.+)$/.exec(l) : null;
    if (m) found.push(part === 'layout' ? [m[1], m[2].trim()] : [`${m[2]}(${m[1]})`, m[3].trim()]);
  }
  return found.filter(([id]) => isPref('keyboards', [id])).sort((a, b) => a[1].localeCompare(b[1]));
}
const systemKeyboards = () => {
  const text = readText('/etc/default/keyboard');
  const get = (k) => (new RegExp(`^${k}="?([^"\\n]*)"?`, 'm').exec(text)?.[1] || '').split(',');
  const variants = get('XKBVARIANT');
  const list = get('XKBLAYOUT').filter(Boolean).map((l, i) => (variants[i] ? `${l}(${variants[i]})` : l));
  return list.length ? list : ['us'];
};
function language() {
  const p = readPrefs();
  const now = LOCALE.test(process.env.LANG || '') ? process.env.LANG : 'en_US.UTF-8';
  const lang = p.language || now;
  const region = p.region || (LOCALE.test(process.env.LC_TIME || '') ? process.env.LC_TIME : lang);
  const regions = regionsFor(readText('/usr/share/i18n/SUPPORTED'), lang);
  if (!regions.some(([l]) => l === region)) regions.unshift([region, new Intl.DisplayNames(['en'], { type: 'region' }).of(region.slice(-8, -6))]);
  return { languages: LANGUAGES.some(([l]) => l === lang) ? LANGUAGES : [[lang, lang.split('.')[0]], ...LANGUAGES], language: lang, region, regions, example: exampleOf(region),
    keyboards: p.keyboards.length ? p.keyboards : systemKeyboards(), all: parseKeyboards(readText('/usr/share/X11/xkb/rules/evdev.lst')), repeat: p.repeat ?? 30, numlock: p.numlock === true };
}
const installed = async (locale) => (await run('locale', ['-a']).catch(() => '')).split('\n').some((l) => l.toLowerCase().replace('utf8', 'utf-8') === locale.toLowerCase());
const LANGUAGE_ACTIONS = {
  async language({ locale }) {
    if (!LANGUAGES.some(([l]) => l === locale)) throw new Error('That language is not in the list.');
    let apps = '';
    if (locale !== 'en_US.UTF-8') apps = (await admin(['language', locale, 'apps'])).trim();
    await setPrefs({ language: locale });
    return `Saved. Apps use it the next time you sign in.${apps === 'no-apps' ? " Their words could not be downloaded: choose it again when you're online." : ''}`;
  },
  async region({ locale }) {
    if (!regionsFor(readText('/usr/share/i18n/SUPPORTED')).some(([l]) => l.slice(-8) === String(locale).slice(-8)) || !LOCALE.test(locale)) throw new Error('That region is not in the list.');
    if (!(await installed(locale))) await admin(['language', locale]);
    await setPrefs({ region: locale });
    return 'Saved. Apps use it the next time you sign in.';
  },
  keyboards: ({ list }) => {
    if (!Array.isArray(list) || !list.length) throw new Error('One keyboard has to stay.');
    return setPrefs({ keyboards: list });
  },
  repeat: ({ level }) => setPrefs({ repeat: Number(level) }),
  numlock: ({ on }) => setPrefs({ numlock: on === true }),
};

// ---------- storage ----------
const trash = () => path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'Trash');
const thumbs = () => path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'thumbnails');
// Bytes used by these folders on their own disk (du says the sum even where it may not look into some). Run from the stick, files come
// from several layers, which du takes for other disks.
export function sizeOf(dirs) {
  const here = dirs.filter((d) => fs.existsSync(d));
  if (!here.length) return Promise.resolve(0);
  return new Promise((resolve) => {
    let out = '';
    const du = spawn('du', [isLiveSession() ? '-sB1' : '-sxB1', '-c', '--', ...here], { stdio: ['ignore', 'pipe', 'ignore'] });
    const late = setTimeout(() => du.kill(), 90_000);
    du.stdout.on('data', (d) => { out += d; });
    du.on('error', () => { clearTimeout(late); resolve(0); });
    du.on('close', () => { clearTimeout(late); resolve(Number(/^(\d+)\s+total$/m.exec(out)?.[1]) || 0); });
  });
}
let sizes = null;
async function storage({ modelsDir }, { fresh = false } = {}) {
  const disk = fs.statfsSync('/');
  const total = disk.blocks * disk.bsize;
  const used = total - disk.bfree * disk.bsize;
  const list = (await createDrives().list()).filter((d) => d.mount !== '/cdrom').map((d) => { let free = 0; try { const s = fs.statfsSync(d.mount); free = s.bavail * s.bsize; } catch { /* taken out meanwhile */ } return { id: d.id, name: d.name, size: d.size, free, mount: d.mount }; });
  if (fresh || !sizes || Date.now() - sizes.at > 5 * 60_000) {
    const home = os.homedir();
    const [apps, models, bin, files, cache, packages] = await Promise.all([
      sizeOf(['/usr', '/opt', '/snap', '/var/lib/flatpak', path.join(home, '.local/share/flatpak'), path.join(home, '.wine')]), sizeOf([modelsDir]), sizeOf([trash()]), sizeOf([home]), sizeOf([thumbs()]), sizeOf(['/var/cache/apt/archives'])]);
    const inHome = await sizeOf([path.join(home, '.local/share/flatpak'), path.join(home, '.wine')]);
    const mine = modelsDir.startsWith(`${home}/`) ? models : 0;
    sizes = { at: Date.now(), apps, models, bin, files: Math.max(0, files - mine - bin - inHome), cache, packages };
  }
  const { apps, models, bin, files, cache, packages } = sizes;
  // Run from the stick, the apps are on the stick, not on this disk.
  if (isLiveSession()) return { total, used, apps: 0, models, bin, files: Math.min(files, used), system: Math.max(0, used - models - bin - files), free: { bin, cache, packages: 0 }, drives: list, binDays: readPrefs().binDays };
  return { total, used, apps, models, bin, files, system: Math.max(0, used - apps - models - bin - files), free: { bin, cache, packages }, drives: list, binDays: readPrefs().binDays };
}
// What was put in the Recycle Bin more than this many days ago: [name in the bin].
export function oldInBin(infos, days, now = Date.now()) {
  return infos.filter(({ text }) => { const at = Date.parse(/^DeletionDate=(\S+)/m.exec(text)?.[1] || ''); return Number.isFinite(at) && now - at > days * 86_400_000; }).map(({ name }) => name);
}
export function emptyOldBin(days = readPrefs().binDays, dir = trash(), now = Date.now()) {
  if (!days) return 0;
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'info')).filter((f) => f.endsWith('.trashinfo')); } catch { return 0; }
  const old = oldInBin(names.map((f) => ({ name: f.slice(0, -'.trashinfo'.length), text: readText(path.join(dir, 'info', f)) })), days, now);
  for (const name of old) {
    fs.rmSync(path.join(dir, 'files', name), { recursive: true, force: true });
    fs.rmSync(path.join(dir, 'info', `${name}.trashinfo`), { force: true });
  }
  return old.length;
}
const STORAGE_ACTIONS = {
  look: () => { sizes = null; return null; },
  async clean({ what = [] }) {
    sizes = null;
    if (what.includes('bin')) await run('gio', ['trash', '--empty'], { timeout: 10 * 60_000 });
    if (what.includes('cache')) fs.rmSync(thumbs(), { recursive: true, force: true });
    if (what.includes('packages')) await admin(['clean']);
    return 'Done.';
  },
  async binDays({ on }) { await setPrefs({ binDays: on ? 30 : 0 }); emptyOldBin(); sizes = null; return null; },
  async eject({ id }) {
    const drives = createDrives();
    await drives.list();
    await drives.eject(String(id));
    return 'You can unplug it now.';
  },
};

// ---------- disks (Settings > Storage > Disks: drives, partitions, mount, format) ----------
async function listDisks() {
  try { return parseDisks(await run('lsblk', ['-J', '-b', '-o', 'NAME,LABEL,FSTYPE,SIZE,RM,HOTPLUG,TRAN,TYPE,MOUNTPOINT,MOUNTPOINTS,MODEL,VENDOR'])); } catch { return []; }
}
// Free space on each mounted partition, filled in on top of what lsblk says.
function withFree(disks) {
  for (const d of disks) for (const p of d.partitions) {
    if (p.mount) { try { const s = fs.statfsSync(p.mount); p.free = s.bavail * s.bsize; } catch { /* unplugged meanwhile */ } }
  }
  return disks;
}
async function disks() { return { disks: withFree(await listDisks()), filesystems: FILESYSTEMS }; }
// The drive a partition sits on, refusing anything that isn't a removable, non-system drive.
async function modifiablePart(dev) {
  if (!isDev(dev)) throw new Error('Which partition?');
  const { disk, part } = diskOf(await listDisks(), dev);
  if (!disk) throw new Error('That partition is not here any more.');
  if (!canModify(disk)) throw new Error('This drive is protected. Only a removable drive that is not the system disk can be changed here.');
  return { disk, part };
}
async function modifiableDisk(dev) {
  if (!isDev(dev)) throw new Error('Which drive?');
  const disk = (await listDisks()).find((d) => d.dev === dev);
  if (!disk) throw new Error('That drive is not here any more.');
  if (!canModify(disk)) throw new Error('This drive is protected. Only a removable drive that is not the system disk can be changed here.');
  return disk;
}
const DISK_ACTIONS = {
  look: () => null,
  async mount({ dev }) { await run('udisksctl', mountArgs(dev)); return 'Mounted.'; },
  async unmount({ dev }) { await run('udisksctl', unmountArgs(dev)); return 'Unmounted. It is safe to change or unplug now.'; },
  async eject({ dev }) {
    const disk = await modifiableDisk(dev);
    for (const p of disk.partitions) if (p.mount && p.dev) await run('udisksctl', unmountArgs(p.dev)).catch(() => {});
    await run('udisksctl', powerOffArgs(disk.dev)).catch(() => {});
    return 'You can unplug it now.';
  },
  async format({ dev, fs: fsId, label }) {
    await modifiablePart(dev);
    await admin(formatAdminArgs(dev, fsId, label));
    return 'The drive was formatted.';
  },
  async partition({ dev, fs: fsId }) {
    await modifiableDisk(dev);
    await admin(partitionCreateAdminArgs(dev, fsId));
    return 'A new partition was made.';
  },
  async deletePartition({ dev }) {
    await modifiablePart(dev);
    await admin(partitionDeleteAdminArgs(dev));
    return 'The partition was deleted.';
  },
};

// ---------- display and screens (wlr-randr on Scorpion OS's Wayland) ----------
const WLR = 'wlr-randr';
export { DISPLAY_SCALES, DISPLAY_TRANSFORMS };
// wlr-randr's plain-text listing (the shipped 0.3.0 has no --json). One block per screen:
//   NAME "make model (NAME)"
//     Make: ... / Model: ... / Enabled: yes|no
//     Modes:
//       1920x1080 px, 60.000000 Hz (preferred, current)
//     Position: 0,0 / Transform: normal / Scale: 1.000000
export function parseDisplays(text) {
  const clean = (x) => String(x || '').replace(/\(null\)/gi, '').trim();
  const raw = [];
  let cur = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { // column 0: a new screen, its name the first token
      cur = { name: line.trim().split(/\s+/)[0], make: '', model: '', on: true, scale: 1, transform: 'normal', x: 0, y: 0, modes: [], props: false };
      raw.push(cur);
      continue;
    }
    if (!cur) continue;
    const t = line.trim();
    let m;
    if ((m = /^Make:\s*(.*)$/.exec(t))) cur.make = clean(m[1]);
    else if ((m = /^Model:\s*(.*)$/.exec(t))) cur.model = clean(m[1]);
    else if ((m = /^Enabled:\s*(\w+)/.exec(t))) cur.on = /^yes$/i.test(m[1]);
    else if ((m = /^Position:\s*(-?\d+)\s*,\s*(-?\d+)/.exec(t))) { cur.x = Number(m[1]); cur.y = Number(m[2]); }
    else if ((m = /^Transform:\s*(\S+)/.exec(t))) cur.transform = m[1];
    else if ((m = /^Scale:\s*([\d.]+)/.exec(t))) cur.scale = Number(m[1]) || 1;
    else if ((m = /^(\d+)x(\d+)\s+px,\s*([\d.]+)\s*Hz\b(.*)$/.exec(t))) cur.modes.push({ w: Number(m[1]), h: Number(m[2]), refresh: Math.round(Number(m[3]) * 1000) / 1000, current: /\bcurrent\b/.test(m[4] || '') });
    else continue;
    cur.props = true; // a recognised detail line: this is a real screen, not stray text
  }
  return raw.filter((o) => o.props).map((o) => {
    const modes = o.modes.filter((m) => m.w > 0 && m.h > 0);
    const at = modes.find((m) => m.current) || null;
    const seen = new Set();
    const uniq = modes.filter((m) => { const k = `${m.w}x${m.h}@${m.refresh}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b.w - a.w || b.h - a.h || b.refresh - a.refresh);
    return {
      name: o.name,
      label: [o.make, o.model].filter((x) => x && x !== 'Unknown').join(' ') || o.name || 'Screen',
      on: o.on, scale: Number(o.scale) || 1, transform: String(o.transform || 'normal'),
      x: o.x, y: o.y,
      w: at?.w || 0, h: at?.h || 0, refresh: at?.refresh || 0, modes: uniq,
    };
  }).filter((o) => o.name);
}
async function currentDisplays() { try { return parseDisplays(await run(WLR, [], { timeout: 5000 })); } catch { return []; } }
const findScreen = (outs, name) => { const o = outs.find((x) => x.name === String(name)); if (!o) throw new Error('That screen is not connected any more.'); return o; };
// What a screen is set to, as it is kept in session.json (under screenKey: this screen on this socket).
export const screenKey = (o) => `${o.name} ${o.label}`.slice(0, 200);
const nearest = (list, n) => list.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
export const screenChoice = (o) => ({ on: o.on, mode: o.w ? `${o.w}x${o.h}@${o.refresh}` : null, scale: nearest(DISPLAY_SCALES, o.scale), transform: DISPLAY_TRANSFORMS.includes(o.transform) ? o.transform : 'normal' });
// Night light warms the screen after dark (wlsunset). The warmth slider (0 coolest, 100 warmest) is a colour temperature in kelvin.
const NIGHTLIGHT = '/usr/bin/scorpion-nightlight';
const warmthK = (w) => Math.round(4500 - Math.max(0, Math.min(100, Number(w) || 0)) * 20); // 0 -> 4500K, 100 -> 2500K
async function applyNightlight(n) {
  if (process.platform !== 'linux') return;
  if (!n || !n.on) { await run(NIGHTLIGHT, ['off']).catch(() => {}); return; }
  const args = n.schedule === 'custom' ? ['on', String(warmthK(n.warmth)), n.from, n.to] : ['on', String(warmthK(n.warmth))];
  await run(NIGHTLIGHT, args);
}
// Put the kept night-light setting back at sign-in (main.js), like the screens.
export async function restoreNightlight() { if (process.platform === 'linux') await applyNightlight(readPrefs().nightlight); }
// The room a screen takes on the desktop: its picture at its size, turned when it stands upright.
const roomOf = (s) => {
  const w = Math.floor(s.w / (s.scale || 1)), h = Math.floor(s.h / (s.scale || 1));
  return /90|270/.test(s.transform) ? { w: h, h: w } : { w, h };
};
// Where a screen sits next to the main one: the side its x,y works out to.
export function screenPlace(o, main) {
  if (!main || o.name === main.name) return null;
  const a = roomOf(o), m = roomOf(main);
  if (o.y + a.h <= main.y + 1) return 'above';
  if (o.y >= main.y + m.h - 1) return 'below';
  return o.x + a.w <= main.x + 1 ? 'left' : 'right';
}
// The main screen of those that are on: the one named, the one kept as it, the one in the corner, or the first.
export function mainScreen(outs, saved = {}, name = null) {
  const on = outs.filter((o) => o.on);
  return on.find((o) => o.name === name) || on.find((o) => saved[screenKey(o)]?.side === 'main') || on.find((o) => o.x === 0 && o.y === 0) || on[0] || null;
}
// Every screen's x,y: each on its side of the main one (sideOf), past any screen that is there already. None is negative: XWayland
// ignores clicks there (xorg/xserver issue 899), and Scorpion runs through it.
export function layoutScreens(outs, main, sideOf) {
  const at = [{ name: main.name, x: 0, y: 0, ...roomOf(main) }];
  for (const o of outs) {
    if (!o.on || o.name === main.name) continue;
    const side = sideOf(o), r = roomOf(o), m = at[0];
    const p = { name: o.name, x: side === 'left' ? -r.w : side === 'right' ? m.w : 0, y: side === 'above' ? -r.h : side === 'below' ? m.h : 0, ...r };
    for (let b; (b = at.find((q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h));) {
      if (side === 'left') p.x = b.x - p.w; else if (side === 'above') p.y = b.y - p.h; else if (side === 'below') p.y = b.y + b.h; else p.x = b.x + b.w;
    }
    at.push(p);
  }
  const x = Math.min(...at.map((p) => p.x)), y = Math.min(...at.map((p) => p.y));
  return Object.fromEntries(at.map((p) => [p.name, { x: p.x - x, y: p.y - y }]));
}
// Nearest to the main screen first, so that screens on the same side keep their order.
const nearestFirst = (outs, main) => [...outs].sort((a, b) => Math.hypot(a.x - main.x, a.y - main.y) - Math.hypot(b.x - main.x, b.y - main.y));
// Moves the screens (in one go) to where layoutScreens puts them.
async function placeScreens(outs, main, sideOf) {
  const at = layoutScreens(outs, main, sideOf);
  const args = outs.filter((o) => at[o.name] && (at[o.name].x !== o.x || at[o.name].y !== o.y)).flatMap((o) => ['--output', o.name, '--pos', `${at[o.name].x},${at[o.name].y}`]);
  if (args.length) await run(WLR, args);
}
// The wlr-randr calls that bring the screens (outs) to what wanted(screen) says ({ on, mode, scale, transform, x, y }; nothing: it stays as it
// is). One screen always stays on, and is on before another goes off.
export function screenSteps(outs, wanted) {
  const plan = outs.map((o) => { const want = wanted(o); return { o, want, on: want ? want.on : o.on }; });
  if (plan.length && !plan.some((p) => p.on)) plan[0].on = true;
  const change = [], off = [];
  for (const { o, want, on } of plan) {
    if (!on) { if (o.on) off.push(['--output', o.name, '--off']); continue; }
    const args = ['--output', o.name];
    if (!o.on) args.push('--on');
    if (want) {
      const now = screenChoice(o);
      if (want.mode && want.mode !== now.mode && o.modes.some((m) => `${m.w}x${m.h}@${m.refresh}` === want.mode)) args.push('--mode', `${want.mode}Hz`);
      if (Math.abs(want.scale - o.scale) > 0.01) args.push('--scale', String(want.scale));
      if (want.transform !== o.transform) args.push('--transform', want.transform);
      if (Number.isFinite(want.x) && (want.x !== o.x || want.y !== o.y)) args.push('--pos', `${want.x},${want.y}`);
    }
    if (args.length > 2) change.push(args);
  }
  return [...change, ...off];
}
async function setScreens(wanted) {
  for (const args of screenSteps(await currentDisplays(), wanted)) await run(WLR, args).catch((err) => console.error('screens:', err.message));
}
// The choices kept for the screens that are connected: when the session starts, and when one is plugged in or taken out (main.js).
export async function restoreScreens() {
  if (process.platform !== 'linux' || trial) return;
  const saved = readPrefs().screens;
  const kept = (o) => (Object.hasOwn(saved, screenKey(o)) ? saved[screenKey(o)] : null);
  await setScreens((o) => { const want = kept(o); return want && { ...want, x: undefined, y: undefined }; });
  const outs = (await currentDisplays()).filter((o) => o.on);
  if (!outs.some((o) => kept(o)?.side)) return; // never arranged
  const main = mainScreen(outs, saved), keys = Object.keys(saved);
  const order = (o) => (kept(o) ? keys.indexOf(screenKey(o)) : keys.length);
  await placeScreens(outs.sort((a, b) => order(a) - order(b)), main, (o) => { const side = kept(o)?.side; return SCREEN_SIDES.includes(side) ? side : 'right'; });
}
// A change is tried first: without a yes the screens go back by themselves, since the new picture may not be seen at all.
export const TRY_MS = 15_000;
let trial = null; // { before: the screens as they were, touched: names, main: the main screen's name, until, timer }
const startTimer = () => { trial.until = Date.now() + TRY_MS; trial.timer = setTimeout(() => { undoScreens().catch((err) => console.error('screens:', err.message)); }, TRY_MS); };
// args: what changes on the screen called name. side: where it goes, when that is the change. The screens around it move along.
async function tryScreen(outs, name, args, side = null) {
  const fresh = !trial;
  if (fresh) trial = { before: outs, touched: new Set(), main: null }; else clearTimeout(trial.timer);
  let changed = !fresh;
  try {
    if (args.length) { await run(WLR, ['--output', name, ...args]); changed = true; }
    trial.touched.add(name);
    const now = (await currentDisplays()).filter((o) => o.on);
    if (!now.length) throw new Error('The screens could not be read.');
    const was = outs.filter((o) => o.on && now.some((n) => n.name === o.name));
    const saved = readPrefs().screens;
    const main = mainScreen(was, saved, trial.main) || now[0];
    trial.main = main.name;
    const sideOf = (o) => {
      if (side && o.name === name) return side;
      const before = was.find((w) => w.name === o.name);
      if (before) return screenPlace(before, main);
      const kept = saved[screenKey(o)]?.side; // it was off
      return SCREEN_SIDES.includes(kept) ? kept : 'right';
    };
    const order = nearestFirst(was, main).map((o) => o.name).filter((n) => !side || n !== name); // the one that is moved goes last
    const rank = (o) => (order.includes(o.name) ? order.indexOf(o.name) : order.length);
    await placeScreens(now.sort((a, b) => rank(a) - rank(b)), now.find((o) => o.name === main.name), sideOf);
  } catch (err) { if (changed) startTimer(); else trial = null; throw err; }
  startTimer();
}
async function undoScreens() {
  if (!trial) return;
  const { before, timer } = trial;
  clearTimeout(timer);
  try { await setScreens((o) => { const was = before.find((b) => b.name === o.name); return was ? { ...screenChoice(was), scale: was.scale, transform: was.transform, x: was.x, y: was.y } : null; }); } finally { trial = null; }
}
async function keepScreens() {
  if (!trial) throw new Error('The screens already went back to how they were.');
  const { touched, main: mainName } = trial;
  const outs = await currentDisplays();
  if (!outs.length) throw new Error('The screens could not be read, so they go back to how they were.');
  if (trial) clearTimeout(trial.timer);
  trial = null;
  const saved = { ...readPrefs().screens };
  const main = mainScreen(outs, saved, mainName);
  const several = outs.filter((o) => o.on).length > 1; // then each one's side is kept too, nearest first
  for (const o of main ? nearestFirst(outs, main) : outs) {
    const key = screenKey(o), before = saved[key]?.side;
    if (!touched.has(o.name) && !(several && o.on)) continue;
    const side = several && o.on ? screenPlace(o, main) || 'main' : before === 'main' ? undefined : before;
    delete saved[key];
    saved[key] = { ...screenChoice(o), ...(side && { side }) };
  }
  await setPrefs({ screens: Object.fromEntries(Object.entries(saved).slice(-MAX_SCREENS)) });
}
async function display() {
  const brightness = await levelOf('brightness').catch(() => null);
  const outputs = await currentDisplays();
  return { brightness, outputs, canScreens: outputs.length > 0, trying: trial ? Math.max(0, trial.until - Date.now()) : null, nightlight: readPrefs().nightlight, main: mainScreen(outputs, readPrefs().screens, trial?.main)?.name };
}
const DISPLAY_ACTIONS = {
  brightness: ({ level }) => systemControl('brightness', Number(level)),
  async mode({ name, res }) {
    const m = /^(\d+)x(\d+)@([\d.]+)$/.exec(String(res || ''));
    if (!m) throw new Error('Which resolution?');
    const w = Number(m[1]), h = Number(m[2]), refresh = Number(m[3]);
    const outs = await currentDisplays();
    const o = findScreen(outs, name);
    if (!o.modes.some((x) => x.w === w && x.h === h && x.refresh === refresh)) throw new Error('That screen does not have that resolution.');
    await tryScreen(outs, o.name, ['--mode', `${w}x${h}@${refresh}Hz`]);
    return null;
  },
  async scale({ name, scale }) {
    if (!DISPLAY_SCALES.includes(Number(scale))) throw new Error('That size is not one of the list.');
    const outs = await currentDisplays();
    await tryScreen(outs, findScreen(outs, name).name, ['--scale', String(Number(scale))]);
    return null;
  },
  async rotate({ name, transform }) {
    if (!DISPLAY_TRANSFORMS.includes(String(transform))) throw new Error('Unknown orientation.');
    const outs = await currentDisplays();
    await tryScreen(outs, findScreen(outs, name).name, ['--transform', String(transform)]);
    return null;
  },
  async screen({ name, on }) {
    const outs = await currentDisplays();
    const o = findScreen(outs, name);
    if (!on && outs.filter((x) => x.on).length <= 1) throw new Error('At least one screen has to stay on.');
    await tryScreen(outs, o.name, [on ? '--on' : '--off']);
    return null;
  },
  keep: async () => { await keepScreens(); return 'Kept.'; },
  undo: async () => { await undoScreens(); return null; },
  async nightlight(opts) {
    const n = { ...readPrefs().nightlight };
    if ('on' in opts) n.on = opts.on === true || opts.on === 'true';
    if ('warmth' in opts) n.warmth = Math.max(0, Math.min(100, Math.round(Number(opts.warmth))));
    if ('schedule' in opts) n.schedule = NIGHT_SCHEDULES.includes(opts.schedule) ? opts.schedule : n.schedule;
    if ('from' in opts && /^([01]\d|2[0-3]):[0-5]\d$/.test(opts.from)) n.from = opts.from;
    if ('to' in opts && /^([01]\d|2[0-3]):[0-5]\d$/.test(opts.to)) n.to = opts.to;
    if (!isPref('nightlight', n)) throw new Error('That night light setting is not valid.');
    await applyNightlight(n); // kept only when it works
    await setPrefs({ nightlight: n });
    return null;
  },
  async arrange({ name, place }) {
    if (!SCREEN_SIDES.includes(place)) throw new Error('Unknown position.');
    const outs = await currentDisplays();
    const o = findScreen(outs, name);
    const main = mainScreen(outs, readPrefs().screens, trial?.main);
    if (!o.on || outs.filter((x) => x.on).length < 2) throw new Error('There is only one screen.');
    if (o.name === main.name) throw new Error('The other screens are placed around this one.');
    await tryScreen(outs, o.name, [], place);
    return null;
  },
  advanced: () => openSettings('display').then(() => null),
};

// ---------- backup (your files to an external disk) ----------
const BACKUP = '/usr/bin/scorpion-backup';
// Every backup on a disk that this person can read: after installing anew the account may have another name. Their own first.
export function backupsOn(mount, me = os.userInfo().username) {
  const box = path.join(mount, 'Scorpion Backup');
  let names = [];
  try { names = fs.readdirSync(box); } catch { return []; } // none yet, or unplugged meanwhile
  return names.filter((who) => !who.startsWith('.')).flatMap((who) => {
    try {
      const j = JSON.parse(readText(path.join(box, who, '.scorpion-backup.log')).trim().split('\n').at(-1));
      return [{ who, mine: who === me, date: j.date, files: Number(j.files) || 0, bytes: Number(j.bytes) || 0, missed: Number(j.missed) || 0 }];
    } catch { return []; }
  }).sort((a, b) => b.mine - a.mine || a.who.localeCompare(b.who));
}
async function backupMount(id) {
  const d = (await createDrives().list()).find((x) => x.id === String(id));
  if (!d || !d.mount) throw new Error('That disk is not here any more.');
  return d.mount;
}
async function backupTargets() {
  const list = (await createDrives().list()).filter((d) => d.mount && d.mount !== '/' && d.mount !== '/cdrom');
  return list.map((d) => {
    let free = 0; try { const s = fs.statfsSync(d.mount); free = s.bavail * s.bsize; } catch { /* unplugged meanwhile */ }
    const backups = backupsOn(d.mount);
    return { id: d.id, name: d.name, size: d.size, free, mount: d.mount, last: backups.find((b) => b.mine) || null, others: backups.filter((b) => !b.mine) };
  });
}
async function backup() {
  if (!fs.existsSync(BACKUP)) return { has: false, drives: [] };
  return { has: true, drives: await backupTargets() };
}
const BACKUP_ACTIONS = {
  look: () => null,
  async run({ id }) {
    const out = await run(BACKUP, ['run', await backupMount(id)], { timeout: 6 * 60 * 60_000 });
    const [, files, missed] = (/(?:^|\n)done\t(\d+)\t\d+(?:\t(\d+))?/.exec(out) || []).map(Number);
    if (missed) return `Backed up, except ${missed} file${missed === 1 ? '' : 's'} that could not be copied. They are listed in not-copied.txt, beside the backup on the disk.`;
    return files ? `Backed up. ${files} file${files === 1 ? '' : 's'} copied to the disk.` : 'Backed up. Everything was already up to date.';
  },
  async restore({ id, who }) {
    const mount = await backupMount(id);
    if (who !== undefined && !backupsOn(mount).some((b) => b.who === who)) throw new Error('That backup is not on the disk any more.');
    const out = await run(BACKUP, ['restore', mount, ...(who === undefined ? [] : [who])], { timeout: 6 * 60 * 60_000 });
    const missed = Number(/(?:^|\n)done\t\d+\t\d+\t(\d+)/.exec(out)?.[1]) || 0;
    return missed ? `Your files were copied back, except ${missed} that could not be.` : 'Your files were copied back from the disk.';
  },
};

// ---------- sound (PipeWire: wpctl for the default output/input and the device lists, pactl for the per-app streams and card profiles) ----------
const AUDIO_SINK = '@DEFAULT_AUDIO_SINK@';
const AUDIO_SOURCE = '@DEFAULT_AUDIO_SOURCE@';
const clampVol = (level) => Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
// `wpctl status` lists the audio nodes under the Audio block; its Sinks: and Sources: subsections are the outputs and inputs.
//   ├─ Sinks:
//   │  *   46. Built-in Audio Analog Stereo        [vol: 0.40]
//   │      47. HDMI / DisplayPort 1 Output         [vol: 1.00 MUTED]
//   ├─ Sources:
//   │  *   48. Built-in Audio Analog Stereo        [vol: 1.00]
// The * marks the default. (linux-control's parseSinks does the Sinks block alone; this does both.)
export function parseAudioNodes(out) {
  const sinks = [], sources = [];
  let audio = false, into = null;
  for (const raw of String(out).split('\n')) {
    const line = raw.replace(/[│├└─]/g, ' ');
    if (/^\S/.test(raw)) { audio = /^Audio\b/.test(raw.trim()); into = null; continue; }
    if (!audio) continue;
    if (/^\s*\w[\w ]*:\s*$/.test(line)) { into = /^\s*Sinks:\s*$/.test(line) ? sinks : /^\s*Sources:\s*$/.test(line) ? sources : null; continue; }
    if (!into) continue;
    const m = /^\s*(\*)?\s*(\d+)\.\s+(.+?)\s*(?:\[vol:[^\]]*\])?\s*$/.exec(line);
    if (m) into.push({ id: Number(m[2]), name: m[3], active: Boolean(m[1]) });
  }
  return { sinks, sources };
}
// `pactl list sink-inputs`: one block per app that is playing sound. Its friendly name is application.name
// (else media.name or node.name); the first percentage on the Volume line is its level.
export function parseSinkInputs(out) {
  const blocks = [];
  let cur = null;
  for (const raw of String(out).split('\n')) {
    const head = /^Sink Input #(\d+)/.exec(raw);
    if (head) { cur = { index: Number(head[1]), level: 0, muted: false, app: '', media: '', node: '' }; blocks.push(cur); continue; }
    if (!cur) continue;
    const t = raw.trim();
    let m;
    if (/^Mute:/i.test(t)) cur.muted = /\byes\b/i.test(t);
    else if (/^Volume:/i.test(t)) { const p = /(\d+)%/.exec(t); if (p) cur.level = Number(p[1]); }
    else if ((m = /^application\.name\s*=\s*"(.*)"$/.exec(t))) cur.app = m[1];
    else if ((m = /^media\.name\s*=\s*"(.*)"$/.exec(t))) cur.media = m[1];
    else if ((m = /^node\.name\s*=\s*"(.*)"$/.exec(t))) cur.node = m[1];
  }
  return blocks.map(({ index, level, muted, app, media, node }) => ({ index, level, muted, name: app || media || node || `Stream ${index}` }));
}
// `pactl list cards`: each card's Profiles and its Active Profile. A profile line is "id: Description (… available: yes)";
// the id can hold colons and plus signs (output:analog-stereo+input:analog-stereo). device.description is the friendly name.
export function parseCards(out) {
  const cards = [];
  let cur = null, mode = null;
  for (const raw of String(out).split('\n')) {
    if (/^Card #\d+/.test(raw)) { cur = { card: '', label: '', active: null, profiles: [] }; cards.push(cur); mode = null; continue; }
    if (!cur) continue;
    const t = raw.trim();
    let m;
    if (/^Profiles:\s*$/.test(t)) { mode = 'profiles'; continue; }
    if ((m = /^Active Profile:\s*(.+?)\s*$/.exec(t))) { cur.active = m[1]; mode = null; continue; }
    if (!cur.card && (m = /^Name:\s*(.+?)\s*$/.exec(t))) { cur.card = m[1]; continue; }
    if ((m = /^device\.description\s*=\s*"(.*)"$/.exec(t))) { cur.label = m[1]; continue; }
    if (mode === 'profiles') {
      const p = /^([\w:+._-]+):\s+(.+?)\s+\((?:.*?\bavailable:\s*(\w+))?.*\)\s*$/.exec(t);
      if (p) { if (p[3] !== 'no') cur.profiles.push({ id: p[1], name: p[2] }); }
      else if (/:\s*$/.test(t)) mode = null; // the start of the next section
    }
  }
  return cards.filter((c) => c.card && c.profiles.length).map((c) => ({ card: c.card, label: c.label || c.card, active: c.active, profiles: c.profiles }));
}
async function sound() {
  const status = await run('wpctl', ['status']).catch(() => '');
  const { sinks, sources } = parseAudioNodes(status);
  const [out, inp, appsText, cardsText] = await Promise.all([
    run('wpctl', ['get-volume', AUDIO_SINK]).then(parseVolume, () => null),
    run('wpctl', ['get-volume', AUDIO_SOURCE]).then(parseVolume, () => null),
    run('pactl', ['list', 'sink-inputs']).catch(() => ''),
    run('pactl', ['list', 'cards']).catch(() => ''),
  ]);
  return { sink: out, source: inp, outputs: sinks, inputs: sources, apps: parseSinkInputs(appsText), cards: parseCards(cardsText) };
}
const setNodeVolume = async (node, level) => { await run('wpctl', ['set-mute', node, '0']).catch(() => {}); await run('wpctl', ['set-volume', '-l', '1.0', node, (clampVol(level) / 100).toFixed(2)]); };
const setDefaultNode = async (id, what) => { if (!Number.isInteger(Number(id))) throw new Error(`Which ${what}?`); await run('wpctl', ['set-default', String(Number(id))]); };
const SOUND_ACTIONS = {
  volume: ({ level }) => setNodeVolume(AUDIO_SINK, level).then(() => null),
  mute: ({ on }) => run('wpctl', ['set-mute', AUDIO_SINK, on ? '0' : '1']).then(() => null),
  inputVolume: ({ level }) => setNodeVolume(AUDIO_SOURCE, level).then(() => null),
  inputMute: ({ on }) => run('wpctl', ['set-mute', AUDIO_SOURCE, on ? '0' : '1']).then(() => null),
  output: ({ id }) => setDefaultNode(id, 'output').then(() => 'Sound output changed.'),
  input: ({ id }) => setDefaultNode(id, 'microphone').then(() => 'Microphone changed.'),
  async appVolume({ index, level }) {
    if (!Number.isInteger(Number(index))) throw new Error('Which app?');
    await run('pactl', ['set-sink-input-mute', String(Number(index)), '0']).catch(() => {});
    await run('pactl', ['set-sink-input-volume', String(Number(index)), `${clampVol(level)}%`]);
    return null;
  },
  appMute({ index, on }) {
    if (!Number.isInteger(Number(index))) throw new Error('Which app?');
    return run('pactl', ['set-sink-input-mute', String(Number(index)), on ? '0' : '1']).then(() => null);
  },
  async profile({ card, profile }) {
    if (typeof card !== 'string' || !card || typeof profile !== 'string' || !profile) throw new Error('Which profile?');
    const c = parseCards(await run('pactl', ['list', 'cards']).catch(() => '')).find((x) => x.card === card);
    if (!c || !c.profiles.some((p) => p.id === profile)) throw new Error('That profile is not one this device offers.');
    await run('pactl', ['set-card-profile', card, profile]);
    return null;
  },
  advanced: () => openSettings('sound').then(() => null),
};

// ---------- Bluetooth (BlueZ via bluetoothctl to pair/connect; bt-obex for files) ----------
// The Bluetooth page reads the adapter and devices with bluetoothctl (plain text, parsed below), and pairs through an
// interactive bluetoothctl session so the confirm/passkey step can be shown to the person. File send and receive use
// bt-obex (bluez-tools, with bluez-obexd). Pairing and file transfer need a real radio, so only the parsing and
// argument-building are covered by tests; the live pieces are noted where they run.
const BT_MAC = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/i;
const btClean = (s) => String(s || '').replace(/\u001b\[[0-9;]*m/g, ''); // colour codes, during a scan
const btUp = (mac) => { const m = String(mac).toUpperCase(); if (!BT_MAC.test(m)) throw new Error('Which device?'); return m; };

// `bluetoothctl show`: the adapter, and whether it is powered, findable (discoverable) and pairable.
export function parseBtShow(out) {
  const text = btClean(out);
  if (!/^Controller /m.test(text)) return { adapter: null, powered: false, discoverable: false, pairable: false };
  const get = (k) => new RegExp(`^\\s*${k}:\\s*(.*)$`, 'm').exec(text)?.[1]?.trim() || '';
  const yes = (k) => /^yes$/i.test(get(k));
  return { adapter: get('Alias') || get('Name') || 'Bluetooth', powered: yes('Powered'), discoverable: yes('Discoverable'), pairable: yes('Pairable') };
}
// `bluetoothctl info <mac>`: a device's name and kind, whether it is paired/trusted/connected, and its battery if it says.
export function parseBtInfo(out) {
  const text = btClean(out);
  const get = (k) => new RegExp(`^\\s*${k}:\\s*(.*)$`, 'm').exec(text)?.[1]?.trim() || '';
  const yes = (k) => /^yes$/i.test(get(k));
  const batt = /Battery Percentage:.*?\((\d+)\)/.exec(text);
  return { name: get('Alias') || get('Name') || '', icon: get('Icon'), paired: yes('Paired'), trusted: yes('Trusted'), connected: yes('Connected'), battery: batt ? Number(batt[1]) : null };
}
// What the pairing agent asks on one line: a code to confirm, a code to type on the other device, a PIN/passkey to enter, or the result.
export function parsePairPrompt(line) {
  const t = btClean(line).replace(/^\s*\[[^\]]*\]\s*/, '').trim(); // drop "[agent]"/"[bluetooth]" and colour
  let m;
  if (/Pairing successful/i.test(t)) return { kind: 'success' };
  if ((m = /\b(Failed to pair|Authentication \w+|Connection Timeout|Device \w+ not available|Device unreachable|AlreadyExists|org\.bluez\.Error\.\w+)\b[:\s]*(.*)$/i.exec(t))) return { kind: 'fail', value: (m[2] || m[1]).trim() };
  if ((m = /Confirm passkey\s*(\d{1,6})/i.exec(t))) return { kind: 'confirm', value: m[1].padStart(6, '0') };
  if (/Confirm pairing|Authorize (service|connection)|Request authorization/i.test(t)) return { kind: 'confirm', value: null };
  if (/Enter passkey/i.test(t)) return { kind: 'passkey', value: null };
  if (/Enter PIN code/i.test(t)) return { kind: 'pin', value: null };
  if ((m = /Passkey\s*:?\s*(\d{1,6})/i.exec(t))) return { kind: 'display', value: m[1].padStart(6, '0') };
  if ((m = /PIN code\s*:?\s*(\S+)/i.exec(t))) return { kind: 'display', value: m[1] };
  return null;
}
// A plain-words kind from BlueZ's icon name, for the device list.
export function btTypeLabel(icon) {
  return {
    'audio-headset': 'Headphones', 'audio-headphones': 'Headphones', 'audio-card': 'Speaker', 'audio-speakers': 'Speaker',
    phone: 'Phone', computer: 'Computer', 'input-keyboard': 'Keyboard', 'input-mouse': 'Mouse', 'input-gaming': 'Game controller',
    'input-tablet': 'Tablet', 'camera-photo': 'Camera', printer: 'Printer', 'network-wireless': 'Network', watch: 'Watch',
  }[String(icon)] || '';
}
// The bt-obex arguments that push a file to a device ("bt-obex -p <mac> <file>").
export function btSendArgs(mac, file) {
  const m = btUp(mac);
  if (!file) throw new Error('Which file?');
  return ['-p', m, String(file)];
}

const DOWNLOADS = () => path.join(os.homedir(), 'Downloads');
// A background scan (bluetoothctl scan on): while it runs, nearby devices show up in `bluetoothctl devices`.
let btScan = null;
function btScanStart() { if (btScan || process.platform !== 'linux') return; const proc = spawn('bluetoothctl', ['scan', 'on'], { stdio: 'ignore' }); proc.on('error', () => {}); btScan = { proc }; }
function btScanStop() { if (!btScan) return; try { btScan.proc.kill(); } catch { /* gone */ } run('bluetoothctl', ['scan', 'off']).catch(() => {}); btScan = null; }
// A one-shot message shown once after pairing ends (success or the reason it failed).
let btPairMsg = null;
// The pairing in progress: an interactive bluetoothctl whose agent prompts we parse and answer.
let btPair = null; // { mac, name, proc, prompt }
function btPairStart(mac, name) {
  btPairCancel();
  if (process.platform !== 'linux') return;
  const proc = spawn('bluetoothctl', [], { stdio: ['pipe', 'pipe', 'pipe'] });
  const st = { mac, name, proc, prompt: null };
  btPair = st;
  const onData = (buf) => {
    if (btPair !== st) return;
    for (const raw of String(buf).split('\n')) {
      const p = parsePairPrompt(raw);
      if (!p) continue;
      if (p.kind === 'success') { btPairMsg = { ok: true, text: `Paired with ${st.name}.` }; btPairFinish(st.mac); return; }
      if (p.kind === 'fail') { btPairMsg = { ok: false, text: p.value || 'Pairing did not work.' }; btPairEnd(); return; }
      st.prompt = p;
    }
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('error', () => { if (btPair === st) { btPairMsg = { ok: false, text: 'bluetoothctl is not available.' }; btPair = null; } });
  try { proc.stdin.write(`power on\nagent on\ndefault-agent\npair ${mac}\n`); } catch { /* exited at once */ }
}
function btPairRespond(ok, code) {
  if (!btPair) throw new Error('No pairing is waiting for an answer.');
  const kind = btPair.prompt?.kind;
  const accept = ok === true || (ok !== false && code !== undefined && code !== null && String(code) !== '');
  if (!accept) { btPairCancel(); return; }
  try {
    if (kind === 'confirm') btPair.proc.stdin.write('yes\n');
    else if (kind === 'pin' || kind === 'passkey') btPair.proc.stdin.write(`${String(code ?? '')}\n`);
    // 'display': nothing to send; the other device accepts.
  } catch { /* exited */ }
  if (btPair) btPair.prompt = null;
}
async function btPairFinish(mac) {
  await run('bluetoothctl', ['trust', mac]).catch(() => {});
  await run('bluetoothctl', ['--timeout', '15', 'connect', mac], { timeout: 25_000 }).catch(() => {});
  btPairEnd();
}
function btPairEnd() { if (!btPair) return; try { btPair.proc.stdin.write('quit\n'); } catch { /* gone */ } try { btPair.proc.kill(); } catch { /* gone */ } btPair = null; }
function btPairCancel() { if (!btPair) return; try { btPair.proc.stdin.write(`cancel-pairing ${btPair.mac}\nquit\n`); } catch { /* gone */ } try { btPair.proc.kill(); } catch { /* gone */ } btPair = null; }
// Receiving files: bt-obex runs an OBEX server that saves what others send into Downloads while the toggle is on.
let btReceiver = null;
function btReceiveStart() {
  if (btReceiver || process.platform !== 'linux') return;
  fs.mkdirSync(DOWNLOADS(), { recursive: true });
  const proc = spawn('bt-obex', ['-s', DOWNLOADS()], { stdio: 'ignore' });
  proc.on('error', () => {});
  proc.on('exit', () => { if (btReceiver && btReceiver.proc === proc) btReceiver = null; });
  btReceiver = { proc };
}
function btReceiveStop() { if (!btReceiver) return; try { btReceiver.proc.kill(); } catch { /* gone */ } btReceiver = null; }
// Start the file receiver again at sign-in if it was left on (main.js), like the screens and night light.
export async function restoreBtReceive() { if (process.platform === 'linux' && readPrefs().btReceive) btReceiveStart(); }

async function bluetooth() {
  const show = parseBtShow(await run('bluetoothctl', ['show']).catch(() => ''));
  if (!show.adapter) return { adapter: null };
  let devices = [], nearby = [];
  if (show.powered) {
    const known = parseBtDevices(await run('bluetoothctl', ['devices']).catch(() => ''));
    const all = await Promise.all(known.slice(0, 40).map(async (d) => {
      const info = parseBtInfo(await run('bluetoothctl', ['info', d.mac]).catch(() => ''));
      return { mac: d.mac, name: info.name || d.name, type: btTypeLabel(info.icon), paired: info.paired, trusted: info.trusted, connected: info.connected, battery: info.battery };
    }));
    devices = all.filter((d) => d.paired).sort((a, b) => b.connected - a.connected || a.name.localeCompare(b.name));
    nearby = all.filter((d) => !d.paired).sort((a, b) => a.name.localeCompare(b.name));
  } else { btScanStop(); btPairCancel(); }
  const msg = btPairMsg; btPairMsg = null;
  return {
    adapter: show.adapter, on: show.powered, discoverable: show.discoverable,
    devices, nearby, scanning: Boolean(btScan),
    pairing: btPair ? { mac: btPair.mac, name: btPair.name, prompt: btPair.prompt } : null,
    pairResult: msg, receive: readPrefs().btReceive,
  };
}
const BLUETOOTH_ACTIONS = {
  async power({ on }) { await run('bluetoothctl', ['power', on ? 'on' : 'off']); if (!on) { btScanStop(); btPairCancel(); } return null; },
  async discoverable({ on }) { await run('bluetoothctl', ['discoverable', on ? 'on' : 'off']); await run('bluetoothctl', ['pairable', on ? 'on' : 'off']).catch(() => {}); return null; },
  scan({ on }) { if (on) btScanStart(); else btScanStop(); return null; },
  pair({ mac, name }) { const m = btUp(mac); btPairStart(m, String(name || mac)); return null; },
  pairRespond({ ok, code }) { btPairRespond(ok, code); return null; },
  pairCancel() { btPairCancel(); return null; },
  async connect({ mac }) {
    const m = btUp(mac);
    await run('bluetoothctl', ['power', 'on']).catch(() => {});
    await run('bluetoothctl', ['trust', m]).catch(() => {});
    await run('bluetoothctl', ['--timeout', '15', 'connect', m], { timeout: 25_000 });
    return 'Connected.';
  },
  async disconnect({ mac }) { await run('bluetoothctl', ['disconnect', btUp(mac)]); return null; },
  async remove({ mac }) { await run('bluetoothctl', ['remove', btUp(mac)]); return 'Removed.'; },
  async send({ mac, name }, { pickFile }) {
    const m = btUp(mac);
    const file = pickFile ? await pickFile() : null;
    if (!file) return null;
    const proc = spawn('bt-obex', btSendArgs(m, file), { detached: true, stdio: 'ignore' }); // its own transfer, left to run
    proc.on('error', () => {});
    proc.unref();
    return `Sending the file to ${String(name || m)}…`;
  },
  async receive({ on }) { await setPrefs({ btReceive: on === true }); if (on) btReceiveStart(); else btReceiveStop(); return null; },
};

// ---------- printers and scanners (CUPS and SANE) ----------
export { SCAN_RESOLUTIONS, SCAN_FORMATS };
// lpstat -l -p: one block per installed printer. The first line holds the name and state; indented lines carry extra detail.
//   printer Office_LaserJet is idle.  enabled since ...
//   \tDescription: HP LaserJet
//   \tLocation: Main office
// The system default comes from `lpstat -d` ("system default destination: NAME"), passed in as def.
export function parsePrinters(text, def = null) {
  const out = [];
  let cur = null;
  for (const raw of String(text || '').split('\n')) {
    let m;
    if ((m = /^printer\s+(\S+)\s+(.*)$/.exec(raw))) {
      const state = /\b(printing|processing)\b/i.test(m[2]) ? 'printing' : /\b(disabled|stopped)\b/i.test(m[2]) ? 'stopped' : 'idle';
      cur = { name: m[1], label: m[1].replace(/_/g, ' '), info: '', location: '', state, default: m[1] === def };
      out.push(cur);
    } else if (cur && (m = /^\s+Description:\s*(.*)$/.exec(raw))) cur.info = m[1].trim();
    else if (cur && (m = /^\s+Location:\s*(.*)$/.exec(raw))) cur.location = m[1].trim();
  }
  return out;
}
// lpstat -o: one waiting job a line, "DEST-NUM  user  size-bytes  date". The job id (DEST-NUM) is what `cancel` takes.
export function parseJobs(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const m = /^(\S+)-(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(raw.trim());
    if (m) out.push({ id: `${m[1]}-${m[2]}`, num: Number(m[2]), printer: m[1], printerLabel: m[1].replace(/_/g, ' '), user: m[3], size: Number(m[4]), when: m[5].trim() });
  }
  return out;
}
// scanimage -L: "device `ID' is a DESCRIPTION". The id is passed to scanimage -d.
export function parseScanners(text) {
  const out = [];
  const re = /device `([^']+)' is a (.+)$/gm;
  let m;
  while ((m = re.exec(String(text || '')))) out.push({ id: m[1], label: m[2].trim() });
  return out;
}
// A readable name from a printer's device URI (dnssd name, usb make/model, or the host of an ipp address).
export function deviceLabel(uri, scheme) {
  try {
    if (scheme === 'dnssd') { const n = decodeURIComponent(String(uri).slice(8).split('/')[0]); return n.replace(/\._(ipp|ipps|pdl-datastream|printer)\._tcp.*$/i, '').trim() || n; }
    if (scheme === 'usb') { const parts = String(uri).slice(6).split('?')[0].split('/').filter(Boolean).map((s) => decodeURIComponent(s)); return parts.join(' ') || String(uri); }
    return new URL(String(uri).replace(/^ipps?:/, 'http:')).hostname || String(uri);
  } catch { return String(uri); }
}
// lpinfo -v: "CLASS URI" a line. Only the driverless-capable schemes are offered for a one-click add; duplicates are dropped.
export function parseDeviceUris(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').split('\n')) {
    const m = /^(\w+)\s+(\S+)$/.exec(raw.trim());
    if (!m) continue;
    const uri = m[2];
    const scheme = (uri.split(':')[0] || '').toLowerCase();
    if (!['ipp', 'ipps', 'dnssd', 'usb'].includes(scheme) || seen.has(uri)) continue;
    seen.add(uri);
    out.push({ uri, scheme, label: deviceLabel(uri, scheme) });
  }
  return out;
}
// A CUPS queue name from a label: letters, digits, '.', '_' and '-' only (no spaces, '/' or '#'), kept short.
export function queueName(label) {
  const base = String(label || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+|[._-]+$/g, '').slice(0, 60);
  return base || 'printer';
}
// lpadmin: add a driverless printer (IPP Everywhere), enabled and accepting jobs.
export function addPrinterArgs(name, uri) { return ['-p', name, '-E', '-v', uri, '-m', 'everywhere']; }
// scanimage: scan one page from a device to a file, at a resolution and format.
export function scanArgs({ device, resolution, format, outfile }) { return ['-d', device, '--resolution', String(resolution), '--format', format, '-o', outfile]; }

const okName = (n) => { if (!n || !/^[\w.+-]{1,127}$/.test(String(n))) throw new Error('Which printer?'); return String(n); };
let foundPrinters = null; // driverless printers from the last discovery (kept until the next Find, like storage's sizes)
let foundScanners = null; // scanners from the last discovery
const TESTPAGE = ['/usr/share/cups/data/testprint', '/usr/share/cups/data/default-testpage.pdf'];
async function printers() {
  const [pText, dText, oText] = await Promise.all([
    run('lpstat', ['-l', '-p']).catch(() => ''), run('lpstat', ['-d']).catch(() => ''), run('lpstat', ['-o']).catch(() => '')]);
  const def = /system default destination:\s*(\S+)/.exec(dText)?.[1] || null;
  return { printers: parsePrinters(pText, def), jobs: parseJobs(oText), scan: readPrefs().scan, foundPrinters, foundScanners };
}
const PRINTER_ACTIONS = {
  async find() {
    const text = await run('lpinfo', ['-v'], { timeout: 60_000 }).catch((err) => { throw new Error(/is not installed/.test(err.message) ? 'Printer support is not installed on this system.' : err.message); });
    foundPrinters = parseDeviceUris(text);
    return foundPrinters.length ? null : 'No printers were found. Make sure the printer is turned on and on the same network or plugged in.';
  },
  async add({ uri, label }) {
    if (!uri || typeof uri !== 'string') throw new Error('Which printer?');
    const taken = parsePrinters(await run('lpstat', ['-p']).catch(() => '')).map((p) => p.name);
    let name = queueName(label || uri);
    for (let i = 2, base = name; taken.includes(name); i++) name = `${base}_${i}`;
    await run('lpadmin', addPrinterArgs(name, uri), { timeout: 60_000 });
    if (foundPrinters) foundPrinters = foundPrinters.filter((d) => d.uri !== uri);
    return `${label || name} is ready to use.`;
  },
  async default({ name }) { await run('lpadmin', ['-d', okName(name)]); return null; },
  async test({ name }) {
    const page = TESTPAGE.find((f) => fs.existsSync(f)) || TESTPAGE[0];
    await run('lp', ['-d', okName(name), page]);
    return 'A test page was sent to the printer.';
  },
  async remove({ name }) { await run('lpadmin', ['-x', okName(name)]); return 'The printer was removed.'; },
  async cancel({ id }) { if (!/^[\w.+-]+-\d+$/.test(String(id))) throw new Error('Which job?'); await run('cancel', [String(id)]); return null; },
  async scanFind() {
    const text = await run('scanimage', ['-L'], { timeout: 90_000 }).catch((err) => { throw new Error(/is not installed/.test(err.message) ? 'Scanning support is not installed on this system.' : err.message); });
    foundScanners = parseScanners(text);
    return foundScanners.length ? null : 'No scanners were found. Make sure the scanner is turned on and connected.';
  },
  resolution: ({ value }) => setPrefs({ scan: { ...readPrefs().scan, resolution: Number(value) } }),
  format: ({ value }) => setPrefs({ scan: { ...readPrefs().scan, format: String(value) } }),
  async scan({ device }) {
    if (!device || typeof device !== 'string') throw new Error('Find a scanner first.');
    const { resolution, format } = readPrefs().scan;
    const dir = path.join(os.homedir(), 'Documents', 'Scans');
    fs.mkdirSync(dir, { recursive: true });
    const ext = format === 'jpeg' ? 'jpg' : format;
    const outfile = path.join(dir, `Scan ${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.${ext}`);
    await run('scanimage', scanArgs({ device, resolution, format, outfile }), { timeout: 10 * 60_000 });
    return `Scanned to ${outfile}.`;
  },
};

// ---------- network (NetworkManager, the native Network page) ----------
// A change to the IP settings can drop the connection, so it is tried first and
// goes back by itself if it is not kept — the Display page's safety pattern.
const NET_TRY_MS = 15_000;
let netTrial = null; // { uuid, before: the IP args as they were, until, timer }
async function revertIp() {
  if (!netTrial) return;
  const { uuid, before, timer } = netTrial;
  clearTimeout(timer);
  try { await applyIp(uuid, before); } catch (err) { console.error('network:', err.message); } finally { netTrial = null; }
}
async function tryIp(uuid, family, opts) {
  if (!uuid) throw new Error('There is no connection to change.');
  const args = ipArgs(family, opts); // throws on bad input before anything is touched
  const cfg = await readIpConfig(uuid);
  const before = netTrial ? netTrial.before : [...ipArgsFrom(cfg, 4), ...ipArgsFrom(cfg, 6)];
  if (netTrial) clearTimeout(netTrial.timer);
  await applyIp(uuid, args);
  netTrial = { uuid, before, until: Date.now() + NET_TRY_MS };
  netTrial.timer = setTimeout(() => { revertIp().catch((err) => console.error('network:', err.message)); }, NET_TRY_MS);
  return null;
}
function keepNet() {
  if (!netTrial) throw new Error('The network settings already went back to how they were.');
  clearTimeout(netTrial.timer);
  netTrial = null;
}
async function network() {
  return { ...(await networkInfo()), trying: netTrial ? Math.max(0, netTrial.until - Date.now()) : null };
}
const on = (v) => v === true || v === 'true';
const NETWORK_ACTIONS = {
  wifi: ({ on: x }) => wifiRadio(on(x)),
  wifiConnect: ({ ssid, password }) => wifiConnect(String(ssid || ''), password),
  hiddenJoin: ({ ssid, password }) => wifiConnect(String(ssid || ''), password, { hidden: true }),
  wifiDisconnect: () => wifiDisconnect(),
  rescan: () => wifiRescan(),
  forget: ({ uuid }) => connForget(String(uuid || '')),
  autoconnect: ({ uuid, on: x }) => connAutoconnect(String(uuid || ''), on(x)),
  vpnConnect: ({ uuid }) => vpnUp(String(uuid || '')),
  vpnDisconnect: ({ uuid }) => vpnDown(String(uuid || '')),
  async vpnImport(_, { pickVpn }) { const file = pickVpn && (await pickVpn()); return file ? vpnImport(file) : null; },
  hotspot: ({ on: x, ssid, password }) => (x === false || x === 'false' ? hotspotOff() : hotspotOn(ssid, password)),
  proxy: ({ mode, host, port, ignore }) => setProxy({ mode, host, port: Number(port) || 0, ignore }),
  ip4: ({ uuid, method, address, prefix, gateway, dns }) => tryIp(String(uuid || ''), 4, { method, address, prefix: Number(prefix), gateway, dns }),
  ip6: ({ uuid, method, address, prefix, gateway, dns }) => tryIp(String(uuid || ''), 6, { method, address, prefix: Number(prefix), gateway, dns }),
  keep: () => { keepNet(); return 'Kept.'; },
  undo: async () => { await revertIp(); return null; },
};

// ---------- the pages ----------
const PAGES = {
  network: [network, NETWORK_ACTIONS],
  accounts: [accounts, ACCOUNT_ACTIONS], power: [power, { pref: ({ key, value }) => setPrefs({ [key]: value }) }], defaults: [defaults, DEFAULT_ACTIONS],
  display: [display, DISPLAY_ACTIONS], language: [language, LANGUAGE_ACTIONS], storage: [storage, STORAGE_ACTIONS], backup: [backup, BACKUP_ACTIONS],
  sound: [sound, SOUND_ACTIONS],
  disks: [disks, DISK_ACTIONS],
  devices: [bluetooth, BLUETOOTH_ACTIONS],
  printers: [printers, PRINTER_ACTIONS],
};
export async function osPage({ page, action, value } = {}, deps = {}) {
  if (process.platform !== 'linux' || !fs.existsSync(LIB)) return { supported: false };
  if (!Object.hasOwn(PAGES, page)) throw new Error('There is no such page.');
  const [state, actions] = PAGES[page];
  let result = null, error = null;
  if (action) {
    if (!Object.hasOwn(actions, action)) throw new Error('Unknown choice.');
    try { result = await actions[action](value || {}, deps); } catch (err) { error = err.message; }
  }
  if (action === 'kind' || action === 'reset') await listApps({ fresh: true });
  return { supported: true, page, live: isLiveSession(), ...(await state(deps)), result: typeof result === 'string' ? result : null, ...(result?.found ? { found: result.found } : {}), error };
}
