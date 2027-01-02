// Scorpion's system layer on Linux (Scorpion OS, or any Wayland desktop with
// the same tools): the counterpart of windows-control.js, with the same
// functions. Apps are the freedesktop .desktop entries; windows come from the
// Wayland foreign-toplevel protocol (lswt lists them, wlrctl acts on them);
// sound is PipeWire (wpctl), media keys MPRIS (playerctl), brightness
// brightnessctl, network NetworkManager (nmcli), battery the kernel's
// power_supply class, power and sign-out systemd-logind. Programs are run with
// argument lists, never through a shell.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { matchByName, isRunnable as winRunnable, copyPath, ACTIONS, actionRisk } from './windows-control.js';
import { parseToggle, linuxToggle } from './toggles.js';

export { matchByName, copyPath, ACTIONS, actionRisk };
export const supported = process.platform === 'linux';

let shellActive = false;
let folderOpener = null;
export function setShellActive(on) { shellActive = Boolean(on); }
export function setFolderOpener(fn) { folderOpener = fn; }

// PowerShell exists only on Windows; these are here so a stray call says so.
const noPs = () => Promise.reject(new Error('PowerShell is not available on Linux.'));
export const psQuote = (s) => String(s ?? '');
export const runPs = noPs;
export const runPsKept = noPs;
export function stopPsKept() {}

// A program's output (trimmed), with its arguments as a list.
export function run(cmd, args = [], { timeout = 15000, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout, maxBuffer: 16 * 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      if (err) reject(new Error(err.code === 'ENOENT' ? `${cmd} is not installed.` : String(stderr || err.message).trim().split('\n')[0] || `${cmd} failed`));
      else resolve(String(stdout).trim());
    });
    if (input !== undefined) child.stdin.end(input);
  });
}
// Started and left running (apps), not waited for.
function detach(cmd, args = [], { cwd } = {}) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: cwd && fs.existsSync(cwd) ? cwd : os.homedir(), env: process.env });
  child.on('error', () => {});
  child.unref();
  return child.pid;
}

// ---------- .desktop entries ----------
// The [Desktop Entry] group of a .desktop file as key → value (unlocalized
// keys only; escapes \s \n \t \\ undone).
export function parseDesktopEntry(text) {
  const out = {};
  let inEntry = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) { inEntry = line === '[Desktop Entry]'; continue; }
    if (!inEntry) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (key.includes('[')) continue;
    out[key] = line.slice(eq + 1).trim().replace(/\\([sntr\\])/g, (_, c) => ({ s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' })[c]);
  }
  return out;
}

// The Exec line as a list of arguments, without the field codes (%f, %U…).
export function parseExec(exec) {
  const args = [];
  let cur = '';
  let quoted = false;
  let has = false;
  const s = String(exec || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '\\' && i + 1 < s.length) { cur += s[++i]; continue; }
      if (c === '"') { quoted = false; continue; }
      cur += c;
    } else if (c === '"') { quoted = true; has = true; }
    else if (c === ' ' || c === '\t') { if (has || cur) args.push(cur); cur = ''; has = false; }
    else cur += c;
  }
  if (has || cur) args.push(cur);
  return args
    .filter((a) => !/^%[fFuUdDnNickvm]$/.test(a))
    .map((a) => a.replace(/%%/g, '%').replace(/%[fFuUdDnNickvm]/g, ''))
    .filter((a) => a !== '');
}

const desktops = () => String(process.env.XDG_CURRENT_DESKTOP || 'Scorpion').split(':').map((d) => d.toLowerCase());
// Whether an entry belongs in the app list here.
export function showsHere(entry, current = desktops()) {
  if (entry.Type && entry.Type !== 'Application') return false;
  if (entry.NoDisplay === 'true' || entry.Hidden === 'true' || !entry.Name || !entry.Exec) return false;
  const list = (v) => String(v || '').split(';').map((d) => d.trim().toLowerCase()).filter(Boolean);
  const only = list(entry.OnlyShowIn);
  if (only.length && !only.some((d) => current.includes(d))) return false;
  if (list(entry.NotShowIn).some((d) => current.includes(d))) return false;
  return true;
}

const dataDirs = () => {
  const home = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const sys = String(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean);
  return [home, ...sys, '/var/lib/snapd/desktop', '/var/lib/flatpak/exports/share', path.join(os.homedir(), '.local/share/flatpak/exports/share')];
};
// Every .desktop file by its id (applications/foo/bar.desktop is foo-bar.desktop);
// the first data folder wins, as the spec says.
export function desktopFiles() {
  const found = new Map();
  for (const base of dataDirs()) {
    const root = path.join(base, 'applications');
    const walk = (dir, prefix) => {
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.isDirectory()) walk(path.join(dir, e.name), `${prefix}${e.name}-`);
        else if (e.name.endsWith('.desktop') && !found.has(prefix + e.name)) found.set(prefix + e.name, path.join(dir, e.name));
      }
    };
    walk(root, '');
  }
  return found;
}

// What an app can be removed with: 'flathub' (an app from the store: its .desktop file is in a Flatpak exports folder) or 'windows' (a program
// added with Wine). Everything else came with the system and is not offered for removal here.
export function removableKind(file, id) {
  const f = String(file).split(path.sep).join('/');
  if (/\/flatpak\/exports\/share\/applications\//.test(f) && /^[\w.+-]+\.desktop$/.test(id)) return 'flathub';
  if (/\/\.local\/share\/applications\/wine\//.test(f)) return 'windows';
  return null;
}

// ---------- apps ----------
let appCache = { at: 0, apps: [] };
export async function listApps({ fresh = false } = {}) {
  if (!fresh && Date.now() - appCache.at < 5 * 60_000 && appCache.apps.length) return appCache.apps;
  const apps = [];
  for (const [id, file] of desktopFiles()) {
    let entry;
    try { entry = parseDesktopEntry(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (!showsHere(entry)) continue;
    if (/^scorpion/i.test(id)) continue; // Scorpion itself
    apps.push({ id, name: entry.Name, icon: entry.Icon || null, exec: entry.Exec, wmClass: entry.StartupWMClass || null, removable: removableKind(file, id) });
  }
  apps.sort((a, b) => a.name.localeCompare(b.name));
  appCache = { at: Date.now(), apps };
  return apps;
}
const appById = async (id) => (await listApps()).find((a) => a.id === id) || null;

export async function openApp(name) {
  const apps = await listApps();
  const { best, others } = matchByName(name, apps);
  if (!best) throw new Error(`No installed app matches "${name}". Use list_apps to see what is installed.`);
  await launchApp(best);
  return { opened: best.name, others: others.map((a) => a.name) };
}

export function appKind(id) {
  if (String(id).endsWith('.desktop')) return 'desktop';
  if (String(id).startsWith('/')) return 'path';
  return 'command';
}

// An app by its .desktop id, a program's path, or a command name.
export async function launchApp(app) {
  const kind = appKind(app.id);
  if (kind === 'path') {
    if (app.id.endsWith('.desktop')) return launchEntry(parseDesktopEntry(fs.readFileSync(app.id, 'utf8')));
    detach(app.id, [], { cwd: path.dirname(app.id) });
    return 'ok';
  }
  if (kind === 'desktop') {
    const file = desktopFiles().get(app.id);
    if (!file) throw new Error(`${app.name || app.id} is not installed.`);
    return launchEntry(parseDesktopEntry(fs.readFileSync(file, 'utf8')));
  }
  detach(app.id);
  return 'ok';
}
function launchEntry(entry) {
  const argv = parseExec(entry.Exec);
  if (!argv.length) throw new Error(`${entry.Name || 'That app'} has no program to start.`);
  if (entry.Terminal === 'true') argv.unshift('x-terminal-emulator', '-e');
  detach(argv[0], argv.slice(1), { cwd: entry.Path });
  return 'ok';
}

// ---------- icons ----------
const ICON_THEMES = ['Yaru', 'Papirus', 'Adwaita', 'hicolor', 'breeze', 'gnome'];
const ICON_SIZES = ['scalable', '256x256', '128x128', '96x96', '64x64', '48x48', '32x32'];
// The file for an icon name, from the usual themes (largest first) or pixmaps.
export function iconPath(name) {
  if (!name) return null;
  if (name.startsWith('/')) return fs.existsSync(name) ? name : null;
  const bases = [...dataDirs().map((d) => path.join(d, 'icons')), path.join(os.homedir(), '.icons')];
  for (const base of bases) {
    for (const theme of ICON_THEMES) {
      for (const size of ICON_SIZES) {
        for (const ext of ['svg', 'png']) {
          const p = path.join(base, theme, size, 'apps', `${name}.${ext}`);
          if (fs.existsSync(p)) return p;
        }
      }
    }
  }
  for (const ext of ['svg', 'png']) {
    const p = path.join('/usr/share/pixmaps', `${name}.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const iconCache = new Map();
// An icon as a data URL (what Scorpion's screens show).
export function iconData(name) {
  if (iconCache.has(name)) return iconCache.get(name);
  let url = null;
  const p = iconPath(name);
  if (p) {
    try {
      const buf = fs.readFileSync(p);
      if (buf.length < 512 * 1024) url = `data:${p.endsWith('.svg') ? 'image/svg+xml' : 'image/png'};base64,${buf.toString('base64')}`;
    } catch { /* unreadable */ }
  }
  iconCache.set(name, url);
  return url;
}
// Every app's icon by its id (the Apps screen and pinned apps).
export async function appIcons() {
  const out = {};
  for (const a of await listApps()) { const url = iconData(a.icon); if (url) out[a.id] = url; }
  return out;
}
// A window's or program's icon: its app's (by .desktop id or app id).
export async function iconForApp(id) {
  if (!id) return null;
  const app = await appForAppId(id);
  return app ? iconData(app.icon) : iconData(id);
}

// ---------- windows ----------
// The window list from lswt's JSON (versions 1 and 2): title, app id and state.
export function parseToplevels(json) {
  let data;
  try { data = JSON.parse(json); } catch { return []; }
  const list = Array.isArray(data) ? data : data?.toplevels || [];
  return list.map((t) => {
    const state = Array.isArray(t.state) ? t.state : [];
    const flag = (k) => t[k] === true || state.includes(k);
    return { title: String(t.title ?? ''), appId: String(t['app-id'] ?? t.app_id ?? t.appId ?? ''), active: flag('activated'), minimized: flag('minimized'), id: t.identifier ?? null };
  }).filter((t) => t.title || t.appId);
}
// A window's handle: its app id and title (Wayland has no shared window ids).
export const handleOf = (t) => Buffer.from(JSON.stringify([t.appId, t.title])).toString('base64url');
export function fromHandle(h) {
  try { const [appId, title] = JSON.parse(Buffer.from(String(h), 'base64url').toString('utf8')); return { appId, title }; } catch { return null; }
}

// The app behind a window's app id ("firefox", "org.gnome.TextEditor").
async function appForAppId(appId) {
  const apps = await listApps();
  const want = String(appId).toLowerCase();
  return apps.find((a) => a.id.toLowerCase() === `${want}.desktop`)
    || apps.find((a) => (a.wmClass || '').toLowerCase() === want)
    || apps.find((a) => a.id.toLowerCase().endsWith(`_${want}.desktop`) || a.id.toLowerCase().endsWith(`-${want}.desktop`))
    || apps.find((a) => parseExec(a.exec)[0]?.split('/').pop().toLowerCase() === want)
    || null;
}

export async function listWindows() {
  const tops = parseToplevels(await run('lswt', ['-j']));
  const wins = [];
  for (const t of tops) {
    if (/^Scorpion (taskbar$|voice)/.test(t.title)) continue; // the shell's own: not windows to switch to
    const app = await appForAppId(t.appId);
    // key: the compositor's lasting identifier (lswt 2), when there is one.
    wins.push({ hwnd: handleOf(t), key: t.id ? `id:${t.id}` : undefined, pid: 0, process: app?.name || t.appId, title: t.title || app?.name || t.appId, active: t.active, minimized: t.minimized, exe: app?.id || t.appId || null, appId: t.appId });
  }
  return wins;
}

// wlrctl picks a window by app id and title.
const matchArgs = ({ appId, title }) => [...(appId ? [`app_id:${appId}`] : []), ...(title ? [`title:${title}`] : [])];
async function toplevel(action, w) {
  const args = matchArgs(w);
  if (!args.length) throw new Error('Unknown window');
  await run('wlrctl', ['toplevel', action, ...args]);
}

async function findWindow(target) {
  const wins = await listWindows();
  const { best, others } = matchByName(target, wins, (w) => `${w.title} ${w.process}`);
  if (!best) throw new Error(`No open window matches "${target}". Open windows: ${wins.map((w) => w.title).slice(0, 15).join(' | ') || 'none'}`);
  return { win: best, others };
}

const WLR_ACTION = { focus: 'focus', minimize: 'minimize', maximize: 'maximize', restore: 'focus' };
export async function windowAction(target, action = 'focus') {
  if (!WLR_ACTION[action]) throw new Error('action must be focus, minimize, maximize or restore');
  const { win } = await findWindow(target);
  await toplevel(WLR_ACTION[action], fromHandle(win.hwnd));
  return win;
}
// Closes a window the way its X button does: the app can still ask to save.
export async function closeApp(target) {
  const { win } = await findWindow(target);
  await toplevel('close', fromHandle(win.hwnd));
  return { ...win, asked: true };
}
export async function windowByHandle(hwnd, action) {
  const w = fromHandle(hwnd);
  if (!w) throw new Error('Unknown window');
  if (action === 'focus' || action === 'minimize' || action === 'maximize' || action === 'close') return toplevel(action, w);
  throw new Error('Unknown window action');
}

// End task: force-quit the program behind a window (unsaved work is lost).
// Wayland doesn't say which process owns a window, so the app's program is
// found by name among this user's processes. Scorpion and the session's own
// parts are never ended.
const KEEP_RUNNING = new Set(['labwc', 'scorpion', 'systemd', 'pipewire', 'wireplumber', 'dbus-daemon', 'xwayland', 'lightdm', 'mako', 'polkit-gnome-authentication-agent-1']);
export async function endTaskTarget(hwnd, { ownPids = [] } = {}) {
  const w = fromHandle(hwnd);
  const app = w && (await appForAppId(w.appId));
  const prog = (app ? parseExec(app.exec)[0] : w?.appId || '').split('/').pop();
  if (!prog) throw new Error("Couldn't find that app's program.");
  if (KEEP_RUNNING.has(prog.toLowerCase())) throw new Error(`${prog} is part of the system and can't be ended here.`);
  const out = await run('pgrep', ['-u', String(os.userInfo().uid), '-x', prog.slice(0, 15)]).catch(() => '');
  const pids = out.split('\n').map(Number).filter((p) => p && !ownPids.includes(p));
  if (!pids.length) throw new Error(`${prog} isn't running as its own program.`);
  return { pid: pids[0], pids, name: prog };
}
export async function endTask(hwnd, opts) {
  const { pids, name } = await endTaskTarget(hwnd, opts);
  for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch { /* already gone */ } }
  return name;
}

// ---------- files and folders ----------
const RUNNABLE = new Set(['.sh', '.run', '.bin', '.appimage', '.desktop', '.py', '.pl', '.deb', '.rpm', '.snap', '.flatpakref']);
export const isRunnable = (p) => winRunnable(p) || RUNNABLE.has(path.extname(String(p)).toLowerCase());

export async function openPath(p, { reveal = false } = {}) {
  if (!fs.existsSync(p)) throw new Error(`${p} does not exist`);
  const isDir = fs.statSync(p).isDirectory();
  if (shellActive && folderOpener && (isDir || reveal)) return folderOpener(isDir ? p : path.dirname(p), isDir ? null : p);
  detach('xdg-open', [reveal && !isDir ? path.dirname(p) : p]);
  return p;
}
// To the Trash (restorable), never a permanent delete.
export async function recyclePath(p) {
  if (!fs.existsSync(p)) throw new Error(`${p} does not exist`);
  const dir = fs.statSync(p).isDirectory();
  await run('gio', ['trash', '--', p], { timeout: 120000 });
  return { recycled: p, folder: dir };
}

// ---------- settings ----------
// Scorpion OS's settings are small dedicated tools, one per area.
export const SETTINGS_PAGES = {
  home: ['nm-connection-editor'], network: ['nm-connection-editor'], wifi: ['nm-connection-editor'], vpn: ['nm-connection-editor'],
  sound: ['pavucontrol'], microphone: ['pavucontrol'], bluetooth: ['blueman-manager'], display: ['wdisplays'], nightlight: ['wdisplays'],
  printers: ['system-config-printer'], apps: ['gnome-software'], update: ['update-manager'], storage: ['gnome-disks'],
  about: ['gnome-system-monitor'], power: ['gnome-system-monitor', '--show-resources-tab'],
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function openSettings(page = 'home') {
  const key = norm(page);
  const hit = SETTINGS_PAGES[key] ? key : Object.keys(SETTINGS_PAGES).find((k) => k.startsWith(key) || key.startsWith(k));
  if (!hit) throw new Error(`Settings page "${page}" isn't available on this system. Pages: ${Object.keys(SETTINGS_PAGES).join(', ')}`);
  const [cmd, ...args] = SETTINGS_PAGES[hit];
  detach(cmd, args);
  return Promise.resolve(hit);
}

// ---------- system controls ----------
// Restart and shut down wait 30 seconds, so they can still be cancelled.
let pendingPower = null;
const SINK = '@DEFAULT_AUDIO_SINK@';
export async function systemControl(action, amount) {
  if (!ACTIONS.includes(action)) throw new Error(`Unknown action. Use one of: ${ACTIONS.join(', ')}`);
  const toggle = parseToggle(action);
  if (toggle) return linuxToggle(toggle.setting, toggle.on, { run, openSettings });
  switch (action) {
    case 'volume_up': case 'volume_down': {
      const step = Math.max(1, Math.min(100, Math.round(Number(amount) || 10)));
      await run('wpctl', ['set-volume', '-l', '1.0', SINK, `${step}%${action === 'volume_up' ? '+' : '-'}`]);
      return `Volume ${action === 'volume_up' ? 'up' : 'down'} ${step}%.`;
    }
    case 'set_volume': {
      const level = Math.max(0, Math.min(100, Math.round(Number(amount) || 0)));
      await run('wpctl', ['set-volume', SINK, (level / 100).toFixed(2)]);
      return `Volume set to ${level}%.`;
    }
    case 'mute': await run('wpctl', ['set-mute', SINK, 'toggle']); return 'Done (mute).';
    case 'play_pause': await run('playerctl', ['play-pause']); return 'Done (play pause).';
    case 'next_track': await run('playerctl', ['next']); return 'Done (next track).';
    case 'previous_track': await run('playerctl', ['previous']); return 'Done (previous track).';
    case 'brightness': {
      const level = Math.max(5, Math.min(100, Math.round(Number(amount) || 50)));
      await run('brightnessctl', ['set', `${level}%`]).catch(() => { throw new Error("This screen's brightness can't be changed from here (usual for desktop monitors)."); });
      return `Brightness set to ${level}%.`;
    }
    case 'dark_mode': case 'light_mode': {
      const dark = action === 'dark_mode';
      await run('gsettings', ['set', 'org.gnome.desktop.interface', 'color-scheme', dark ? 'prefer-dark' : 'default']);
      await run('gsettings', ['set', 'org.gnome.desktop.interface', 'gtk-theme', dark ? 'Yaru-dark' : 'Yaru']).catch(() => {});
      return `Now in ${dark ? 'dark' : 'light'} mode.`;
    }
    case 'screenshot': {
      const dir = path.join(os.homedir(), 'Pictures', 'Screenshots');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `Scorpion ${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.png`);
      await run('grim', [file]);
      return `Screenshot saved: ${file}`;
    }
    // Scorpion OS's lock restarts itself if it stops without being unlocked (os/.../scorpion-lock).
    case 'lock': detach(fs.existsSync('/usr/lib/scorpion-os/scorpion-lock') ? '/usr/lib/scorpion-os/scorpion-lock' : 'swaylock', fs.existsSync('/usr/lib/scorpion-os/scorpion-lock') ? [] : ['-f']); return 'Locked.'; // themed by /etc/swaylock/config
    case 'sleep': await run('systemctl', ['suspend']); return 'Going to sleep.';
    case 'restart': case 'shutdown': {
      clearTimeout(pendingPower);
      pendingPower = setTimeout(() => { pendingPower = null; powerNow(action).catch(() => {}); }, 30_000);
      return `${action === 'restart' ? 'Restarting' : 'Shutting down'} in 30 seconds. Say "cancel the ${action}" to stop it.`;
    }
    case 'cancel_shutdown': clearTimeout(pendingPower); pendingPower = null; return 'Cancelled.';
    case 'empty_recycle_bin': await run('gio', ['trash', '--empty']); return 'Trash emptied.';
    default: throw new Error('Unknown action');
  }
}
// The power menu: right away.
export function powerNow(action) {
  if (action === 'restart') return run('systemctl', ['reboot']);
  if (action === 'shutdown') return run('systemctl', ['poweroff']);
  throw new Error('Unknown power action');
}
export const signOut = () => run('loginctl', ['terminate-session', process.env.XDG_SESSION_ID || 'self']).catch(() => run('labwc', ['--exit']));
// The taskbar's volume button and wheel.
export function volumeStep(action) {
  if (action === 'up' || action === 'down') return systemControl(action === 'up' ? 'volume_up' : 'volume_down', 2);
  return systemControl('mute');
}

// ---------- status and system info ----------
// Battery from the kernel's power_supply class: "87" and "Charging".
export function parseBattery(capacity, status) {
  const pct = Number.parseInt(capacity, 10);
  return Number.isFinite(pct) ? { battery: pct, charging: /^(charging|full)$/i.test(String(status).trim()) } : { battery: null, charging: false };
}
function readBattery() {
  const base = '/sys/class/power_supply';
  let names = [];
  try { names = fs.readdirSync(base); } catch { return { battery: null, charging: false }; }
  for (const n of names) {
    const dir = path.join(base, n);
    try {
      if (fs.readFileSync(path.join(dir, 'type'), 'utf8').trim() !== 'Battery') continue;
      return parseBattery(fs.readFileSync(path.join(dir, 'capacity'), 'utf8'), fs.readFileSync(path.join(dir, 'status'), 'utf8'));
    } catch { /* not a readable battery */ }
  }
  return { battery: null, charging: false };
}
// nmcli -t -f NAME,TYPE,DEVICE connection show --active: the first real one.
export function parseActiveConnection(out) {
  for (const line of String(out).split('\n')) {
    const [name, type] = line.split(/(?<!\\):/).map((s) => s.replace(/\\:/g, ':'));
    if (name && type && !/loopback|bridge/.test(type)) return name;
  }
  return null;
}
export async function trayStatus() {
  const network = parseActiveConnection(await run('nmcli', ['-t', '-f', 'NAME,TYPE,DEVICE', 'connection', 'show', '--active']).catch(() => ''));
  return { ...readBattery(), network };
}

export async function systemInfo() {
  const rel = (() => { try { return fs.readFileSync('/etc/os-release', 'utf8'); } catch { return ''; } })();
  const pretty = /^PRETTY_NAME="?([^"\n]*)"?/m.exec(rel)?.[1] || `${os.type()} ${os.release()}`;
  const df = await run('df', ['-B1', '--output=target,avail,size', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'squashfs', '-x', 'overlay', '-x', 'efivarfs']).catch(() => '');
  const disks = df.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length === 3)
    .map(([target, avail, size]) => `${target} ${Math.round(avail / 1e9)} GB free of ${Math.round(size / 1e9)} GB`);
  const ps = await run('ps', ['-eo', 'comm,rss', '--sort=-rss', '--no-headers']).catch(() => '');
  const bat = readBattery();
  return {
    os: `${pretty} (Linux ${os.release()})`, uptimeHours: Math.round(os.uptime() / 360) / 10,
    cpu: os.cpus()[0]?.model || 'unknown', cpuLoad: Math.round((os.loadavg()[0] / Math.max(1, os.cpus().length)) * 100),
    ramGB: Math.round(os.totalmem() / 1e8) / 10, ramFreeGB: Math.round(os.freemem() / 1e8) / 10,
    disks,
    battery: bat.battery == null ? 'none' : `${bat.battery}% ${bat.charging ? 'charging' : 'on battery'}`,
    network: Object.entries(os.networkInterfaces()).flatMap(([n, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => `${n}: ${a.address}`)),
    topApps: ps.split('\n').slice(0, 6).map((l) => l.trim().split(/\s+/)).filter((c) => c.length === 2).map(([c, kb]) => `${c} ${Math.round(kb / 1024)} MB`),
  };
}

// ---------- defaults, names and recent files ----------
// The app the system opens for a kind of link ("http": the browser, "mailto": mail).
export async function defaultApp(proto) {
  const id = proto === 'http'
    ? await run('xdg-settings', ['get', 'default-web-browser']).catch(() => '')
    : await run('xdg-mime', ['query', 'default', `x-scheme-handler/${proto}`]).catch(() => '');
  if (!id) return null;
  const app = await appById(id.trim());
  return app ? { id: app.id, name: app.name } : { id: id.trim(), name: id.trim().replace(/\.desktop$/, '') };
}
// A program's own name: its app's name, or the file's.
export async function programName(p) {
  const app = String(p).endsWith('.desktop') ? await appById(path.basename(p)) : null;
  return app?.name || path.basename(String(p)).replace(/\.(desktop|AppImage)$/i, '');
}

// Files opened recently, from the freedesktop list (recently-used.xbel).
export function parseRecentXbel(xml) {
  const out = [];
  const re = /<bookmark\b[^>]*\bhref="([^"]+)"[^>]*\bmodified="([^"]+)"/g;
  const re2 = /<bookmark\b[^>]*\bmodified="([^"]+)"[^>]*\bhref="([^"]+)"/g;
  const add = (href, modified) => {
    if (!href.startsWith('file://')) return;
    let p;
    try { p = decodeURIComponent(new URL(href).pathname); } catch { return; }
    out.push({ path: p, at: Date.parse(modified) || 0 });
  };
  let m;
  while ((m = re.exec(xml))) add(m[1], m[2]);
  while ((m = re2.exec(xml))) add(m[2], m[1]);
  return out.sort((a, b) => b.at - a.at);
}
export async function recentOpened(limit = 30) {
  let xml = '';
  try { xml = fs.readFileSync(path.join(os.homedir(), '.local/share/recently-used.xbel'), 'utf8'); } catch { return []; }
  const seen = new Set();
  return parseRecentXbel(xml).filter((r) => !seen.has(r.path) && seen.add(r.path) && fs.existsSync(r.path))
    .slice(0, limit).map((r) => ({ ...r, dir: fs.statSync(r.path).isDirectory() }));
}

// ---------- the session (Scorpion as the desktop) ----------
// On Scorpion OS the session itself is Scorpion's (scorpion-session), so the
// Windows switches here have nothing to do.
export const getUserShell = async () => (process.env.XDG_SESSION_DESKTOP === 'scorpion' ? 'scorpion-session' : null);
export async function setUserShell() { throw new Error('On Linux, pick the Scorpion session at the sign-in screen instead.'); }
export const explorerRunning = async () => true;
export async function startExplorer() {}
export async function getWorkArea() { return null; }
export async function setWorkArea() {}
export async function setAppBar() { return false; }
export async function removeAppBar() { return false; }
// Scorpion OS: the shell host shows the chosen picture behind everything (wallpaper.html).
export async function setDesktopBackground() { return true; }
export function setWindowsTaskbar() { return Promise.resolve(); }

// Programs that start with the session (XDG autostart), which a desktop
// normally starts at sign-in; the session's own helpers start from labwc.
export async function runStartupApps() {
  const dirs = [path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart'), ...String(process.env.XDG_CONFIG_DIRS || '/etc/xdg').split(':').map((d) => path.join(d, 'autostart'))];
  const done = new Set();
  let n = 0;
  for (const dir of dirs) {
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.desktop')); } catch { continue; }
    for (const f of files) {
      if (done.has(f)) continue; // the user's own copy overrides the system's
      done.add(f);
      let e;
      try { e = parseDesktopEntry(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
      if (/scorpion/i.test(f) || e['X-GNOME-Autostart-enabled'] === 'false' || !showsHere({ ...e, NoDisplay: 'false' })) continue;
      if (e.TryExec && !(await run('which', [e.TryExec]).then(() => true, () => false))) continue;
      try { launchEntry(e); n++; } catch { /* broken entry */ }
    }
  }
  return n;
}

// The rail's bell: the last notifications again (the session's mako).
export const showNotifications = () => run('makoctl', ['restore']).catch(() => {});

// ---------- Wi-Fi (NetworkManager) ----------
// nmcli's terse output separates fields with ":" and escapes the ones inside.
const nmFields = (line) => line.split(/(?<!\\):/).map((f) => f.replace(/\\:/g, ':'));
// nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list: one entry per
// network name, the strongest signal kept, the one in use marked.
export function parseWifiList(out) {
  const best = new Map();
  for (const line of String(out).split('\n')) {
    if (!line.trim()) continue;
    const [inUse, ssid, signal, security] = nmFields(line);
    if (!ssid || !ssid.trim()) continue; // hidden networks
    const net = { ssid, signal: Number(signal) || 0, secure: Boolean(security && security !== '--'), security: security && security !== '--' ? security : 'open', connected: inUse === '*' };
    const had = best.get(ssid);
    if (!had || net.connected || (!had.connected && net.signal > had.signal)) best.set(ssid, net);
  }
  return [...best.values()].sort((a, b) => b.connected - a.connected || b.signal - a.signal);
}
export async function wifiList() {
  return parseWifiList(await run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'auto'], { timeout: 30000 }));
}
// Joins a network; the password goes to nmcli only, never into logs or replies.
export async function wifiConnect(ssid, password, { hidden = false } = {}) {
  if (!ssid) throw new Error('Which network?');
  await run('nmcli', ['device', 'wifi', 'connect', String(ssid), ...(password ? ['password', String(password)] : []), ...(hidden ? ['hidden', 'yes'] : [])], { timeout: 60000 }).catch((err) => {
    // nmcli's words for a wrong or missing password ("Secrets were required…").
    if (/secrets|password|psk|802-1x/i.test(err.message)) throw new Error(password ? `That password for ${ssid} didn't work. Check it and try again.` : `${ssid} needs a password.`);
    throw err;
  });
  return `Connected to ${ssid}.`;
}
export async function wifiDisconnect() {
  const dev = String(await run('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE', 'device'])).split('\n').map(nmFields).find(([, type, state]) => type === 'wifi' && state === 'connected');
  if (!dev) return 'Wi-Fi is not connected.';
  await run('nmcli', ['device', 'disconnect', dev[0]]);
  return 'Disconnected from Wi-Fi.';
}
export async function wifiRadio(on) {
  await run('nmcli', ['radio', 'wifi', on ? 'on' : 'off']);
  return `Wi-Fi turned ${on ? 'on' : 'off'}.`;
}

// ---------- the native Network page (NetworkManager, nmcli) ----------
// Everything the Network page does is here. It replaces the old hand-off to
// nm-connection-editor: saved networks, manual IPv4/IPv6 and DNS, VPNs, a
// hotspot and a system proxy, all through nmcli. Live paths (a real VPN or
// hotspot) are covered by the parsers and argument builders below, which the
// tests exercise without any hardware.

// nmcli -t -f NAME,UUID,TYPE,DEVICE,ACTIVE,AUTOCONNECT connection show: every saved connection.
export function parseConnections(out) {
  return String(out).split('\n').filter((l) => l.trim()).map(nmFields)
    .map(([name, uuid, type, device, active, autoconnect]) => ({
      name: name || '', uuid: uuid || '', type: String(type || ''),
      device: device && device !== '--' ? device : null,
      active: active === 'yes', autoconnect: autoconnect === 'yes',
    }))
    .filter((c) => c.uuid);
}
// What kind of connection a NetworkManager type string is.
export function connKind(type) {
  const t = String(type || '');
  if (/wireless/.test(t)) return 'wifi';
  if (/ethernet/.test(t)) return 'wired';
  if (/^vpn$|wireguard|openvpn|tun/.test(t)) return 'vpn';
  return 'other';
}
export const wifiConnections = (list) => list.filter((c) => connKind(c.type) === 'wifi');
export const vpnConnections = (list) => list.filter((c) => connKind(c.type) === 'vpn')
  .map((c) => ({ ...c, vtype: /wireguard/.test(c.type) ? 'WireGuard' : 'VPN' }));

// nmcli -t -f ipv4.method,ipv4.addresses,… connection show <uuid>: the saved IP setup.
export function parseIpConfig(out) {
  const get = {};
  for (const line of String(out).split('\n')) { const i = line.indexOf(':'); if (i > 0) get[line.slice(0, i)] = line.slice(i + 1); }
  const list = (s) => String(s || '').split(/[,;]/).map((x) => x.trim()).filter((x) => x && x !== '--');
  const clean = (s) => { const v = String(s || '').trim(); return v === '--' ? '' : v; };
  const addr = (s) => { const [a, p] = (list(s)[0] || '').split('/'); return { a: a || '', p: p || '' }; };
  const a4 = addr(get['ipv4.addresses']); const a6 = addr(get['ipv6.addresses']);
  return {
    method4: clean(get['ipv4.method']) || 'auto', address4: a4.a, prefix4: a4.p, gateway4: clean(get['ipv4.gateway']), dns4: list(get['ipv4.dns']).join(', '),
    method6: clean(get['ipv6.method']) || 'auto', address6: a6.a, prefix6: a6.p, gateway6: clean(get['ipv6.gateway']), dns6: list(get['ipv6.dns']).join(', '),
  };
}
// nmcli -t -f IP4.ADDRESS,IP4.GATEWAY,IP4.DNS connection show <uuid>: the address in use now.
export function parseActiveIp(out) {
  const get = {};
  for (const line of String(out).split('\n')) { const i = line.indexOf(':'); if (i > 0) { const k = line.slice(0, i); get[k] = get[k] ? `${get[k]}\n${line.slice(i + 1)}` : line.slice(i + 1); } }
  const strip = (s) => (s && s !== '--' ? s : '');
  const ip = strip((get['IP4.ADDRESS[1]'] || '').split('/')[0]);
  const dns = Object.keys(get).filter((k) => /^IP4\.DNS/.test(k)).map((k) => get[k]).filter((x) => x && x !== '--').join(', ');
  return { ip, gateway: strip(get['IP4.GATEWAY']), dns };
}

// Whether a string is an IPv4 / IPv6 address (loose, enough to catch typos before nmcli sees them).
export function validIp4(s) { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim()); return Boolean(m) && m.slice(1).every((o) => Number(o) <= 255); }
export function validIp6(s) { const t = String(s).trim(); return /^[0-9a-fA-F:]+$/.test(t) && t.includes(':') && !/:::/.test(t) && (t.match(/:/g) || []).length <= 7; }
// The `nmcli connection modify` arguments for an IPv4 (family 4) or IPv6 (6) setup. Throws on bad input.
export function ipArgs(family, { method, address, prefix, gateway = '', dns = '' } = {}) {
  const f = family === 6 ? 'ipv6' : 'ipv4';
  const valid = family === 6 ? validIp6 : validIp4;
  if (method !== 'manual') {
    const m = method === 'disabled' ? 'disabled' : method === 'ignore' ? 'ignore' : 'auto';
    return [`${f}.method`, m, `${f}.addresses`, '', `${f}.gateway`, '', `${f}.dns`, ''];
  }
  const a = String(address || '').trim();
  if (!valid(a)) throw new Error('Type a valid IP address.');
  const p = Number(prefix);
  const max = family === 6 ? 128 : 32;
  if (!Number.isInteger(p) || p < 1 || p > max) throw new Error(`The prefix has to be a number between 1 and ${max}.`);
  const gw = String(gateway || '').trim();
  if (gw && !valid(gw)) throw new Error('The gateway is not a valid address.');
  const dnsList = String(dns || '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  if (dnsList.some((d) => !validIp4(d) && !validIp6(d))) throw new Error('A DNS server is not a valid address.');
  return [`${f}.method`, 'manual', `${f}.addresses`, `${a}/${p}`, `${f}.gateway`, gw, `${f}.dns`, dnsList.join(' ')];
}

// The system proxy, kept in a systemd user-environment file that the session reads at sign-in.
const proxyFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'environment.d', '40-scorpion-proxy.conf');
export function parseProxyEnv(text) {
  const get = (k) => new RegExp(`^${k}=(.*)$`, 'mi').exec(String(text || ''))?.[1]?.trim() || '';
  const m = /^https?:\/\/([^:/\s]+)(?::(\d+))?/.exec(get('http_proxy') || get('https_proxy'));
  return { mode: m ? 'manual' : 'none', host: m ? m[1] : '', port: m ? (m[2] ? Number(m[2]) : 80) : 0, ignore: get('no_proxy') };
}
export function proxyEnvText({ mode, host = '', port = 0, ignore = '' } = {}) {
  const h = String(host || '').trim();
  if (mode !== 'manual' || !h || /[\s/]/.test(h)) return '';
  const p = Number(port) > 0 && Number(port) <= 65535 ? Math.round(Number(port)) : 8080;
  const url = `http://${h}:${p}`;
  const no = String(ignore || '').trim();
  return `${[`http_proxy=${url}`, `https_proxy=${url}`, `HTTP_PROXY=${url}`, `HTTPS_PROXY=${url}`, ...(no ? [`no_proxy=${no}`, `NO_PROXY=${no}`] : [])].join('\n')}\n`;
}

// Everything the Network page shows, gathered from nmcli (errors on any one part leave it empty, never the whole page).
export async function networkInfo() {
  const [radio, conns, devOut] = await Promise.all([
    run('nmcli', ['-t', '-f', 'WIFI', 'radio']).catch(() => ''),
    run('nmcli', ['-t', '-f', 'NAME,UUID,TYPE,DEVICE,ACTIVE,AUTOCONNECT', 'connection', 'show']).then(parseConnections).catch(() => []),
    run('nmcli', ['-t', '-f', 'DEVICE,TYPE', 'device']).catch(() => ''),
  ]);
  const devs = String(devOut).split('\n').map(nmFields).filter((c) => c[0] && c[0] !== '--');
  const wifiAdapter = devs.some(([, type]) => type === 'wifi');
  const wifiOn = /enabled/i.test(radio);
  const wifiConn = conns.find((c) => c.active && connKind(c.type) === 'wifi');
  const wifi = {
    adapter: wifiAdapter, on: wifiOn,
    networks: wifiAdapter && wifiOn ? await wifiList().catch(() => []) : null,
    connected: wifiConn ? wifiConn.name : null,
    known: wifiConnections(conns).map((c) => c.name),
  };
  const active = conns.find((c) => c.active && connKind(c.type) === 'wired') || wifiConn || null;
  let ip = null; let summary = { ip: '', gateway: '', dns: '' };
  if (active) {
    const [cfgOut, runOut] = await Promise.all([
      run('nmcli', ['-t', '-f', 'ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,ipv6.method,ipv6.addresses,ipv6.gateway,ipv6.dns', 'connection', 'show', active.uuid]).catch(() => ''),
      run('nmcli', ['-t', '-f', 'IP4.ADDRESS,IP4.GATEWAY,IP4.DNS', 'connection', 'show', active.uuid]).catch(() => ''),
    ]);
    ip = parseIpConfig(cfgOut);
    summary = parseActiveIp(runOut);
  }
  const hotspotConn = conns.find((c) => c.name === 'Hotspot');
  const hotspot = { on: Boolean(hotspotConn && hotspotConn.active), ssid: os.hostname() };
  if (hotspotConn) {
    const m = /:(.+)$/.exec(String(await run('nmcli', ['-t', '-f', '802-11-wireless.ssid', 'connection', 'show', hotspotConn.uuid]).catch(() => '')).trim());
    if (m && m[1]) hotspot.ssid = m[1];
  }
  let proxy = { mode: 'none', host: '', port: 0, ignore: '' };
  try { proxy = parseProxyEnv(fs.readFileSync(proxyFile(), 'utf8')); } catch { /* none set */ }
  return {
    wifi,
    active: active ? { uuid: active.uuid, name: active.name, kind: connKind(active.type), ...summary } : null,
    ip,
    saved: conns.filter((c) => ['wifi', 'wired'].includes(connKind(c.type))).map((c) => ({ uuid: c.uuid, name: c.name, kind: connKind(c.type), autoconnect: c.autoconnect, active: c.active })),
    vpn: vpnConnections(conns).map((c) => ({ uuid: c.uuid, name: c.name, vtype: c.vtype, active: c.active })),
    hotspot, proxy,
  };
}

export async function wifiRescan() { await run('nmcli', ['device', 'wifi', 'rescan'], { timeout: 20000 }).catch(() => {}); return null; }
export async function connForget(uuid) { if (!uuid) throw new Error('Which network?'); await run('nmcli', ['connection', 'delete', String(uuid)]); return 'Forgotten.'; }
export async function connAutoconnect(uuid, on) { await run('nmcli', ['connection', 'modify', String(uuid), 'connection.autoconnect', on ? 'yes' : 'no']); return null; }
export async function vpnUp(uuid) { await run('nmcli', ['connection', 'up', String(uuid)], { timeout: 60000 }); return 'VPN connected.'; }
export async function vpnDown(uuid) { await run('nmcli', ['connection', 'down', String(uuid)]); return 'VPN disconnected.'; }
export async function vpnImport(file) {
  const type = /\.(conf|wg)$/i.test(String(file)) ? 'wireguard' : 'openvpn';
  await run('nmcli', ['connection', 'import', 'type', type, 'file', String(file)], { timeout: 60000 }).catch((err) => {
    throw new Error(/unknown|fail|error|no such/i.test(err.message) ? "That file couldn't be imported as a VPN. Use an OpenVPN (.ovpn) or WireGuard (.conf) file." : err.message);
  });
  return 'VPN added.';
}
// Shares this computer's connection over Wi-Fi (nmcli picks the Wi-Fi device).
export async function hotspotOn(ssid, password) {
  const pw = String(password || '');
  if (pw && pw.length < 8) throw new Error('A hotspot password needs at least 8 characters.');
  await run('nmcli', ['device', 'wifi', 'hotspot', ...(ssid ? ['ssid', String(ssid)] : []), ...(pw ? ['password', pw] : [])], { timeout: 30000 });
  return 'Hotspot on. Others can join it with the name and password.';
}
export async function hotspotOff() { await run('nmcli', ['connection', 'down', 'Hotspot']).catch(() => {}); return 'Hotspot off.'; }
export async function setProxy(cfg) {
  const text = proxyEnvText(cfg);
  const file = proxyFile();
  if (text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.new`, text); fs.renameSync(`${file}.new`, file); }
  else try { fs.unlinkSync(file); } catch { /* already none */ }
  return 'Saved. Apps use the proxy the next time you sign in.';
}
// The saved IPv4 (family 4) or IPv6 (6) setup as ipArgs, for putting a change back.
export const ipArgsFrom = (cfg, family) => (family === 6
  ? ipArgs(6, { method: cfg.method6 === 'manual' ? 'manual' : cfg.method6 === 'disabled' ? 'disabled' : 'auto', address: cfg.address6, prefix: cfg.prefix6, gateway: cfg.gateway6, dns: cfg.dns6 })
  : ipArgs(4, { method: cfg.method4 === 'manual' ? 'manual' : 'auto', address: cfg.address4, prefix: cfg.prefix4, gateway: cfg.gateway4, dns: cfg.dns4 }));
export async function readIpConfig(uuid) {
  return parseIpConfig(await run('nmcli', ['-t', '-f', 'ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns,ipv6.method,ipv6.addresses,ipv6.gateway,ipv6.dns', 'connection', 'show', String(uuid)]).catch(() => ''));
}
// Applies an IP setup and brings the connection up (the page tries it first and puts it back if it isn't kept).
export async function applyIp(uuid, args) {
  await run('nmcli', ['connection', 'modify', String(uuid), ...args]);
  await run('nmcli', ['connection', 'up', String(uuid)], { timeout: 45000 });
}

// ---------- Bluetooth (BlueZ) ----------
// bluetoothctl lines like "Device 00:1A:7D:DA:71:13 WH-1000XM4" (also with
// "[NEW]" or colour codes in front, during a scan).
export function parseBtDevices(out) {
  const seen = new Map();
  for (const raw of String(out).split('\n')) {
    const line = raw.replace(/\u001b\[[0-9;]*m/g, '');
    const m = /Device ((?:[0-9A-F]{2}:){5}[0-9A-F]{2}) (.+)$/i.exec(line);
    if (!m || /RSSI|TxPower|ManufacturerData|ServiceData|UUIDs|Connected:|Paired:/.test(m[2])) continue;
    const mac = m[1].toUpperCase();
    const name = m[2].trim();
    if (!seen.has(mac) || seen.get(mac).name === mac.replace(/:/g, '-')) seen.set(mac, { mac, name });
  }
  return [...seen.values()];
}
const BT_MAC = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/i;
export async function bluetoothList({ scan = false } = {}) {
  await run('bluetoothctl', ['power', 'on']).catch(() => {});
  const known = parseBtDevices(await run('bluetoothctl', ['devices']).catch(() => ''));
  const found = scan ? parseBtDevices(await run('bluetoothctl', ['--timeout', '10', 'scan', 'on'], { timeout: 20000 }).catch((e) => e.message || '')) : [];
  const paired = new Set(parseBtDevices(await run('bluetoothctl', ['devices', 'Paired']).catch(() => '')).map((d) => d.mac));
  const connected = new Set(parseBtDevices(await run('bluetoothctl', ['devices', 'Connected']).catch(() => '')).map((d) => d.mac));
  const all = new Map([...found, ...known].map((d) => [d.mac, d]));
  return [...all.values()].map((d) => ({ ...d, paired: paired.has(d.mac), connected: connected.has(d.mac) }));
}
async function btDevice(device) {
  if (BT_MAC.test(String(device))) return { mac: String(device).toUpperCase(), name: String(device) };
  const list = await bluetoothList({ scan: true });
  const { best } = matchByName(device, list);
  if (!best) throw new Error(`No Bluetooth device called "${device}" is in range. Put it in pairing mode and try again. Seen: ${list.map((d) => d.name).join(', ') || 'none'}`);
  return best;
}
// Pairs (if needed), trusts and connects: headphones, speakers, keyboards, mice.
export async function bluetoothConnect(device) {
  const d = await btDevice(device);
  await run('bluetoothctl', ['power', 'on']).catch(() => {});
  await run('bluetoothctl', ['--timeout', '20', 'pair', d.mac], { timeout: 30000 }).catch((e) => { if (!/AlreadyExists|already/i.test(e.message)) throw e; });
  await run('bluetoothctl', ['trust', d.mac]).catch(() => {});
  await run('bluetoothctl', ['--timeout', '15', 'connect', d.mac], { timeout: 25000 });
  return `Connected to ${d.name}.`;
}
export async function bluetoothDisconnect(device) {
  const d = await btDevice(device);
  await run('bluetoothctl', ['disconnect', d.mac]);
  return `Disconnected ${d.name}.`;
}
export async function bluetoothPower(on) {
  await run('bluetoothctl', ['power', on ? 'on' : 'off']);
  return `Bluetooth turned ${on ? 'on' : 'off'}.`;
}

// ---------- installing apps (Flatpak from Flathub, or Ubuntu's packages) ----------
// flatpak search --columns=application,name,description: tab separated.
export function parseFlatpakSearch(out) {
  return String(out).split('\n').map((l) => l.split('\t')).filter((c) => c.length >= 2 && /\./.test(c[0]))
    .map(([id, name, description = '']) => ({ source: 'flathub', id: id.trim(), name: name.trim(), description: description.trim() }));
}
// apt-cache search --names-only: "name - summary".
export function parseAptSearch(out) {
  return String(out).split('\n').map((l) => /^(\S+) - (.+)$/.exec(l.trim())).filter(Boolean)
    .map(([, id, description]) => ({ source: 'apt', id, name: id, description }));
}
const hasFlatpak = () => run('flatpak', ['--version']).then(() => true, () => false);
export async function findApps(query) {
  const q = String(query || '').trim();
  if (!q) throw new Error('What app?');
  const flat = (await hasFlatpak()) ? parseFlatpakSearch(await run('flatpak', ['search', '--columns=application,name,description', q], { timeout: 30000 }).catch(() => '')) : [];
  const apt = parseAptSearch(await run('apt-cache', ['search', '--names-only', q]).catch(() => ''));
  return [...flat.slice(0, 8), ...apt.slice(0, 8)];
}
// Flathub apps install for this user (no password); Ubuntu packages through
// pkexec (the system asks for the password).
export async function installApp({ source, id }) {
  if (!id || !/^[\w.+-]+$/.test(id)) throw new Error('Pick an app from find_apps first.');
  if (source === 'flathub') {
    await run('flatpak', ['remote-add', '--user', '--if-not-exists', 'flathub', 'https://dl.flathub.org/repo/flathub.flatpakrepo']).catch(() => {});
    await run('flatpak', ['install', '--user', '-y', '--noninteractive', 'flathub', id], { timeout: 30 * 60_000 });
  } else {
    await run('pkexec', ['apt-get', 'install', '-y', id], { timeout: 30 * 60_000 });
  }
  appCache = { at: 0, apps: [] };
  return `Installed ${id}.`;
}
// Apps → Get more apps: Flathub only (desktop apps, installed for this user
// without a password). Flathub's catalog is fetched first when it's missing
// or a day old (a fresh system has none, and search finds nothing without it).
const appstreamDir = () => path.join(os.homedir(), '.local/share/flatpak/appstream/flathub');
let fetching = null; // one download at a time (opening Apps and a search share it)
function freshCatalog() {
  let age = Infinity;
  try { age = Date.now() - fs.statSync(appstreamDir()).mtimeMs; } catch { /* none yet */ }
  if (age < 24 * 3600_000) return Promise.resolve();
  fetching ??= (async () => {
    await run('flatpak', ['remote-add', '--user', '--if-not-exists', 'flathub', 'https://dl.flathub.org/repo/flathub.flatpakrepo']).catch(() => {});
    await run('flatpak', ['update', '--user', '--appstream', 'flathub'], { timeout: 5 * 60_000 });
  })().finally(() => { fetching = null; });
  return fetching;
}
export const prepareCatalog = () => (hasFlatpak().then((ok) => ok && freshCatalog()));
export async function flathubSearch(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (!(await hasFlatpak())) throw new Error('Flatpak is not installed, so apps from Flathub can\'t be added here.');
  await freshCatalog().catch(() => { throw new Error('Flathub can\'t be reached. Check the internet connection.'); });
  const installed = new Set(String(await run('flatpak', ['list', '--app', '--columns=application']).catch(() => '')).split('\n').map((s) => s.trim()));
  return parseFlatpakSearch(await run('flatpak', ['search', '--columns=application,name,description', q], { timeout: 60000 }).catch(() => ''))
    .slice(0, 12).map((a) => ({ ...a, installed: installed.has(a.id) }));
}
export async function removeApp({ source, id }) {
  if (!id || !/^[\w.+-]+$/.test(id)) throw new Error('Which app?');
  if (source === 'flathub') await run('flatpak', ['uninstall', '--user', '-y', '--noninteractive', id], { timeout: 10 * 60_000 });
  else await run('pkexec', ['apt-get', 'remove', '-y', id], { timeout: 10 * 60_000 });
  appCache = { at: 0, apps: [] };
  return `Removed ${id}.`;
}

// ---------- the apps store: browse Flathub (popular, categories), what is installed, updates ----------
// Flathub's own catalog (https://flathub.org/api/v2): a list per collection or category, each app with its name, one-line
// summary and icon. Only the person opening the store reaches it (it needs the internet); installing is the same as above.
const FLATHUB_API = 'https://flathub.org/api/v2';
export const STORE_SHELVES = [
  { id: 'popular', name: 'Popular', path: 'collection/popular' },
  { id: 'new', name: 'New and updated', path: 'collection/recently-updated' },
  { id: 'AudioVideo', name: 'Audio and video', path: 'collection/category/AudioVideo' },
  { id: 'Development', name: 'Development', path: 'collection/category/Development' },
  { id: 'Education', name: 'Education', path: 'collection/category/Education' },
  { id: 'Game', name: 'Games', path: 'collection/category/Game' },
  { id: 'Graphics', name: 'Graphics', path: 'collection/category/Graphics' },
  { id: 'Network', name: 'Internet', path: 'collection/category/Network' },
  { id: 'Office', name: 'Office', path: 'collection/category/Office' },
  { id: 'Science', name: 'Science', path: 'collection/category/Science' },
  { id: 'System', name: 'System', path: 'collection/category/System' },
  { id: 'Utility', name: 'Utilities', path: 'collection/category/Utility' },
];
// A Flathub list answer: {hits: [{app_id, name, summary, icon}]}. Only apps with a usable id and name; installed ones are marked.
export function parseFlathubHits(json, installed = new Set()) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  return hits.filter((h) => h && typeof h.app_id === 'string' && /^[\w.+-]+$/.test(h.app_id) && typeof h.name === 'string' && h.name.trim())
    .map((h) => ({
      source: 'flathub', id: h.app_id, name: h.name.trim(), description: String(h.summary || '').trim(),
      // Icons are only shown from Flathub's own server.
      icon: typeof h.icon === 'string' && h.icon.startsWith('https://dl.flathub.org/') ? h.icon : '',
      installed: installed.has(h.app_id),
    }));
}
// flatpak list --app --columns=application,name,version: what this user has from Flathub.
export function parseFlatpakList(out) {
  return String(out).split('\n').map((l) => l.split('\t')).filter((c) => c[0] && /\./.test(c[0]))
    .map(([id, name, version = '']) => ({ source: 'flathub', id: id.trim(), name: (name || id).trim(), version: version.trim(), installed: true }));
}
const installedIds = async () => new Set(parseFlatpakList(await run('flatpak', ['list', '--app', '--columns=application,name,version']).catch(() => '')).map((a) => a.id));
export async function flathubShelf(shelf = 'popular', page = 1) {
  const s = STORE_SHELVES.find((x) => x.id === shelf);
  if (!s) throw new Error('Unknown group of apps.');
  const n = Math.max(1, Math.min(20, Number(page) || 1));
  let json;
  try {
    const res = await fetch(`${FLATHUB_API}/${s.path}?page=${n}&per_page=24`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    json = await res.json();
  } catch { throw new Error('Flathub can\'t be reached. Check the internet connection.'); }
  return { shelf: s.id, page: n, apps: parseFlathubHits(json, await installedIds()), more: Number(json?.totalPages) > n };
}
export async function installedApps() {
  if (!(await hasFlatpak())) throw new Error('Flatpak is not installed, so apps from Flathub can\'t be listed here.');
  return parseFlatpakList(await run('flatpak', ['list', '--app', '--user', '--columns=application,name,version']).catch(() => ''))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
// Apps with a new version, from Flathub (the catalog is refreshed first).
export async function appUpdatesList() {
  if (!(await hasFlatpak())) throw new Error('Flatpak is not installed, so apps from Flathub can\'t be updated here.');
  await run('flatpak', ['update', '--user', '--appstream', 'flathub'], { timeout: 5 * 60_000 }).catch(() => { throw new Error('Flathub can\'t be reached. Check the internet connection.'); });
  return parseFlatpakUpdates(await run('flatpak', ['remote-ls', '--updates', '--user', '--columns=application,name'], { timeout: 120000 }).catch(() => ''));
}
// One app, or all of them when no id is given.
export async function updateApps(id) {
  if (id && !/^[\w.+-]+$/.test(id)) throw new Error('Which app?');
  await run('flatpak', ['update', '--user', '-y', '--noninteractive', ...(id ? [id] : [])], { timeout: 30 * 60_000 });
  appCache = { at: 0, apps: [] };
  return id ? `Updated ${id}.` : 'Updated your apps.';
}
export function openFlatpak(id) {
  if (!id || !/^[\w.+-]+$/.test(id)) throw new Error('Which app?');
  detach('flatpak', ['run', id]);
  return `Opening ${id}.`;
}

// ---------- one app's page (screenshots, description, licence) ----------
// Flathub's appstream entry for an app (https://flathub.org/api/v2/appstream/<id>): text only, no HTML is passed on, and pictures only from
// Flathub's own server (the page's security policy allows nothing else).
const FLATHUB_MEDIA = 'https://dl.flathub.org/';
const plainText = (html) => String(html || '')
  .replace(/<\/(p|li|ul|ol)>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
// The picture of each screenshot closest to 750 px wide (big enough to read, small enough to load quickly).
const screenshotUrl = (s) => {
  const sizes = (Array.isArray(s?.sizes) ? s.sizes : []).filter((z) => typeof z?.src === 'string' && z.src.startsWith(FLATHUB_MEDIA));
  sizes.sort((a, b) => Math.abs(Number(a.width) - 750) - Math.abs(Number(b.width) - 750));
  return sizes[0]?.src || '';
};
export function parseFlathubDetail(id, json, installed = false) {
  if (!json || typeof json !== 'object') throw new Error('Flathub has no page for that app.');
  const home = json.urls?.homepage;
  return {
    source: 'flathub', id, installed,
    name: String(json.name || id).trim(),
    summary: String(json.summary || '').trim(),
    description: plainText(json.description),
    developer: String(json.developer_name || '').trim(),
    license: String(json.project_license || '').trim(),
    categories: (Array.isArray(json.categories) ? json.categories : []).filter((c) => typeof c === 'string').slice(0, 6),
    version: String(json.releases?.[0]?.version || '').trim(),
    icon: typeof json.icon === 'string' && json.icon.startsWith(FLATHUB_MEDIA) ? json.icon : '',
    screenshots: (Array.isArray(json.screenshots) ? json.screenshots : []).map(screenshotUrl).filter(Boolean).slice(0, 6),
    homepage: typeof home === 'string' && /^https:\/\//.test(home) ? home : '',
  };
}
export async function flathubDetail(id) {
  if (!id || !/^[\w.+-]+$/.test(id)) throw new Error('Which app?');
  let json;
  try {
    const res = await fetch(`${FLATHUB_API}/appstream/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
    if (res.status === 404) throw new Error('Flathub has no page for that app.');
    if (!res.ok) throw new Error('unreachable');
    json = await res.json();
  } catch (err) { throw new Error(/no page/.test(err.message) ? err.message : 'Flathub can\'t be reached. Check the internet connection.'); }
  return parseFlathubDetail(id, json, (await installedIds()).has(id));
}

// ---------- Windows programs in the store (Wine and winetricks, through scorpion-windows) ----------
// `winetricks apps list`: one program a line, "7zip   7-Zip 9.20 (Igor Pavlov, 2010) [downloadable]". The names winetricks installs by,
// each download checked by winetricks itself.
export function parseWinetricksApps(out) {
  return String(out).split('\n').map((l) => /^([a-z0-9][a-z0-9_.+-]*)\s+(.+)$/.exec(l.trim())).filter(Boolean).map(([, id, rest]) => {
    const text = rest.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
    const by = /\(([^)]*)\)\s*$/.exec(text);
    const name = (by ? text.slice(0, by.index) : text).trim() || id;
    return { source: 'windows', id, name, description: by ? by[1].replace(/,?\s*\d{4}$/, '').trim() : '' };
  });
}
// winetricks writes the name of everything it added to winetricks.log in the Windows folder.
export function parseWinetricksLog(text) {
  return new Set(String(text).split('\n').map((l) => l.trim()).filter((l) => /^[a-z0-9][a-z0-9_.+-]*$/.test(l)));
}
const winePrefix = () => process.env.WINEPREFIX || path.join(os.homedir(), '.wine');
let winApps = null; // the list does not change while Scorpion runs
export async function windowsPrograms() {
  if (!(await run('winetricks', ['--version']).then(() => true, () => false))) throw new Error('Windows support is not installed on this system (winetricks).');
  winApps ??= parseWinetricksApps(await run('winetricks', ['apps', 'list'], { timeout: 60000 }));
  let log = '';
  try { log = fs.readFileSync(path.join(winePrefix(), 'winetricks.log'), 'utf8'); } catch { /* nothing added yet */ }
  const done = parseWinetricksLog(log);
  return winApps.map((a) => ({ ...a, installed: done.has(a.id) }));
}
// Only a name from winetricks' own list is ever passed on.
export async function installWindowsProgram(id) {
  if (!id || !/^[a-z0-9][a-z0-9_.+-]*$/.test(id)) throw new Error('Pick a program from the list first.');
  const app = (await windowsPrograms()).find((a) => a.id === id);
  if (!app) throw new Error(`${id} is not in the list of Windows programs.`);
  await run('scorpion-windows', ['--add', id], { timeout: 40 * 60_000 });
  appCache = { at: 0, apps: [] };
  return `Installed ${app.name}.`;
}
// The Windows programs added so far: their menu entries in ~/.local/share/applications/wine/Programs.
const WINE_MENU = () => path.join(os.homedir(), '.local/share/applications/wine/Programs');
export function installedWindowsPrograms() {
  const root = WINE_MENU();
  const out = [];
  const walk = (dir) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) walk(file);
      else if (e.name.endsWith('.desktop')) {
        const entry = parseDesktopEntry(fs.readFileSync(file, 'utf8'));
        if (entry.Name && entry.NoDisplay !== 'true') out.push({ source: 'windows', id: path.relative(root, file), name: entry.Name, description: '', installed: true });
      }
    }
  };
  walk(root);
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
export function openWindowsProgram(id) {
  const root = WINE_MENU();
  const file = path.resolve(root, String(id || ''));
  if (path.relative(root, file).startsWith('..') || !file.endsWith('.desktop') || !fs.existsSync(file)) throw new Error('That Windows program is not installed.');
  launchEntry(parseDesktopEntry(fs.readFileSync(file, 'utf8')));
  return `Opening ${String(id).replace(/\.desktop$/, '')}.`;
}
// A Windows program's own installer (.exe or .msi), opened the way a double-click does.
export function runWindowsFile(file) {
  const p = path.resolve(String(file || ''));
  if (!/\.(exe|msi)$/i.test(p) || !fs.existsSync(p)) throw new Error('Choose a Windows program (.exe or .msi).');
  detach('scorpion-windows', [p], { cwd: path.dirname(p) });
  return `Opening ${path.basename(p)}. A Windows program from the internet can do anything on this computer: only run ones you trust.`;
}

// Removing an app from the apps list: a store app with flatpak, a Windows program with Wine's own uninstaller (the program's uninstall
// window opens, as it does on Windows). Nothing that came with the system is removed here.
export async function uninstallApp(id) {
  const app = (await listApps({ fresh: true })).find((a) => a.id === id);
  if (!app) throw new Error('That app is not installed.');
  if (app.removable === 'flathub') {
    await removeApp({ source: 'flathub', id: String(id).replace(/\.desktop$/, '') });
    return `Removed ${app.name}.`;
  }
  if (app.removable === 'windows') return uninstallWindowsProgram(app.name);
  throw new Error(`${app.name} came with Scorpion OS and is not removed here.`);
}
// `wine uninstaller --list`: one program a line, "{key}|||Display Name".
export function parseWineUninstallList(out) {
  return String(out).split('\n').map((l) => l.trim().split('|||')).filter((p) => p.length >= 2 && p[0] && p[1]).map(([key, name]) => ({ key, name: name.trim() }));
}
export function matchUninstallEntry(list, name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  return list.find((e) => e.name.toLowerCase() === n) || list.find((e) => e.name.toLowerCase().includes(n) || n.includes(e.name.toLowerCase())) || null;
}
export async function uninstallWindowsProgram(name) {
  const env = { ...process.env, WINEDEBUG: '-all' };
  let list = [];
  try { list = parseWineUninstallList(await run('wine', ['uninstaller', '--list'], { timeout: 60000 })); } catch { /* the window below still works */ }
  const hit = matchUninstallEntry(list, name);
  if (hit) {
    const child = spawn('wine', ['uninstaller', '--remove', hit.key], { detached: true, stdio: 'ignore', cwd: os.homedir(), env });
    child.on('error', () => {});
    child.unref();
    appCache = { at: 0, apps: [] };
    return `The uninstaller of ${hit.name} is opening.`;
  }
  const child = spawn('wine', ['uninstaller'], { detached: true, stdio: 'ignore', cwd: os.homedir(), env });
  child.on('error', () => {});
  child.unref();
  return 'Choose the program in the list that opens, then Remove.';
}

// ---------- troubleshooting ----------
// What to look at for a kind of problem: the state of the parts involved and
// their recent warnings, for the agent to explain (nothing is changed).
const DIAGNOSE = {
  sound: [['Audio devices', 'wpctl', ['status']], ['Sound cards', 'aplay', ['-l']], ['Sound service warnings', 'journalctl', ['--user', '-b', '-u', 'pipewire', '-u', 'wireplumber', '-p', 'warning', '-n', '25', '--no-pager']]],
  network: [['Network state', 'nmcli', ['general', 'status']], ['Devices', 'nmcli', ['device']], ['DNS', 'resolvectl', ['status']], ['Reach the internet', 'ping', ['-c', '1', '-W', '3', '1.1.1.1']], ['Look up a name', 'getent', ['hosts', 'ubuntu.com']], ['Network warnings', 'journalctl', ['-b', '-u', 'NetworkManager', '-p', 'warning', '-n', '25', '--no-pager']]],
  wifi: [['Wi-Fi radio', 'nmcli', ['radio']], ['Blocked radios', 'rfkill', ['list']], ['Devices', 'nmcli', ['device']], ['Wi-Fi hardware', 'lspci', ['-k']], ['Network warnings', 'journalctl', ['-b', '-u', 'NetworkManager', '-u', 'wpa_supplicant', '-p', 'warning', '-n', '25', '--no-pager']]],
  bluetooth: [['Bluetooth adapter', 'bluetoothctl', ['show']], ['Blocked radios', 'rfkill', ['list']], ['Bluetooth warnings', 'journalctl', ['-b', '-u', 'bluetooth', '-p', 'warning', '-n', '25', '--no-pager']]],
  graphics: [['Graphics hardware and drivers', 'lspci', ['-k']], ['Driver suggestions', 'ubuntu-drivers', ['devices']], ['Graphics warnings', 'journalctl', ['-b', '-k', '-p', 'warning', '-g', 'drm|gpu|nvidia|amdgpu|i915', '-n', '25', '--no-pager']]],
  battery: [['Battery', 'upower', ['-i', '/org/freedesktop/UPower/devices/DisplayDevice']], ['Power profile', 'powerprofilesctl', ['get']]],
  storage: [['Disks', 'df', ['-h', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'squashfs', '-x', 'overlay']], ['Partitions', 'lsblk', ['-o', 'NAME,SIZE,FSTYPE,MOUNTPOINTS']]],
  general: [['Failed services', 'systemctl', ['--failed', '--no-legend']], ['Errors since start-up', 'journalctl', ['-b', '-p', '3', '-n', '40', '--no-pager']], ['Memory', 'free', ['-h']], ['Disk', 'df', ['-h', '/']]],
};
export const DIAGNOSE_TOPICS = Object.keys(DIAGNOSE);
// From lspci -k, only the devices a topic is about (graphics or network).
export const onlyDevices = (out, re) => String(out).split(/\n(?=\S)/).filter((b) => re.test(b.split('\n')[0])).join('\n');
export async function diagnose(topic = 'general') {
  const checks = DIAGNOSE[topic] || DIAGNOSE.general;
  const parts = [];
  for (const [title, cmd, args] of checks) {
    let out = await run(cmd, args, { timeout: 20000 }).catch((e) => `(${e.message})`);
    if (cmd === 'lspci') out = onlyDevices(out, topic === 'graphics' ? /VGA|3D|Display/ : /Network|Ethernet|Wireless/);
    parts.push(`## ${title}\n${String(out).trim().slice(0, 2500) || '(nothing)'}`);
  }
  return parts.join('\n\n');
}

// ---------- drivers ----------
export const driverSuggestions = () => run('ubuntu-drivers', ['devices'], { timeout: 60000 }).catch((e) => `(${e.message})`);
export async function installDrivers() {
  await run('pkexec', ['ubuntu-drivers', 'install'], { timeout: 60 * 60_000 });
  return 'Recommended drivers installed. Restart the computer to use them.';
}

// ---------- snapshots (Scorpion OS on Btrfs: os/ provides scorpion-snapshot) ----------
// A snapshot before a system change, so it can be undone; skipped where the
// system can't take them.
const SNAPSHOT = '/usr/bin/scorpion-snapshot';
export const snapshotsAvailable = () => fs.existsSync(SNAPSHOT);
export async function snapshot(reason) {
  if (!snapshotsAvailable()) return null;
  return run('sudo', ['-n', SNAPSHOT, 'create', String(reason).slice(0, 120)], { timeout: 120000 }).catch(() => null);
}
export async function snapshots() {
  if (!snapshotsAvailable()) throw new Error('This system has no snapshots (it needs Scorpion OS installed on Btrfs).');
  return run(SNAPSHOT, ['list']);
}
// The snapshots as a list for Settings → This computer: [{ id, date, reason }].
export async function snapshotList() {
  if (!snapshotsAvailable()) return null;
  const out = await run('sudo', ['-n', SNAPSHOT, 'list', '--json'], { timeout: 60000 });
  try { return JSON.parse(out || '[]'); } catch { return []; }
}
export async function undoSnapshot(id) {
  if (!snapshotsAvailable()) throw new Error('This system has no snapshots.');
  await run('sudo', ['-n', SNAPSHOT, 'undo', String(id)], { timeout: 120000 });
  return `The computer goes back to snapshot ${id} at the next restart.`;
}

// ---------- levels for the on-screen display ----------
// wpctl get-volume: "Volume: 0.45" or "Volume: 0.45 [MUTED]".
export function parseVolume(out) {
  const m = /Volume:\s*([\d.]+)/.exec(String(out));
  return m ? { level: Math.round(Number(m[1]) * 100), muted: /\[MUTED\]/.test(out) } : null;
}
// brightnessctl -m: "intel_backlight,backlight,48000,50%,96000".
export function parseBrightness(out) {
  const m = /,(\d+)%,/.exec(String(out));
  return m ? { level: Number(m[1]) } : null;
}
export async function levelOf(kind) {
  if (kind === 'brightness') return parseBrightness(await run('brightnessctl', ['-m']).catch(() => ''));
  return parseVolume(await run('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']).catch(() => ''));
}

// ---------- the live system and its installer ----------
// Running from the ISO or a USB stick (casper), not an installed system.
export function parseLiveCmdline(cmdline) { return /(^|\s)boot=casper(\s|$)/.test(String(cmdline)); }
let live = null;
export function isLiveSession() {
  if (live === null) { try { live = parseLiveCmdline(fs.readFileSync('/proc/cmdline', 'utf8')); } catch { live = false; } }
  return live;
}
export function startInstaller() {
  if (!isLiveSession()) throw new Error('Scorpion OS is already installed on this computer.');
  detach('scorpion-install');
  return 'The installer is opening.';
}

// ---------- quick settings (the rail's panel) ----------
// wpctl status: the Audio block's "Sinks:" lines, like
// " │  *   46. Built-in Audio Analog Stereo [vol: 0.40]" (* = the default).
export function parseSinks(out) {
  const sinks = [];
  let audio = false, inSinks = false;
  for (const raw of String(out).split('\n')) {
    const line = raw.replace(/[│├└─]/g, ' ');
    if (/^\S/.test(raw)) { audio = /^Audio\b/.test(raw.trim()); inSinks = false; continue; }
    if (!audio) continue;
    if (/^\s*\w[\w ]*:\s*$/.test(line)) { inSinks = /^\s*Sinks:\s*$/.test(line); continue; }
    if (!inSinks) continue;
    const m = /^\s*(\*)?\s*(\d+)\.\s+(.+?)\s*(?:\[vol:[^\]]*\])?\s*$/.exec(line);
    if (m) sinks.push({ id: Number(m[2]), name: m[3], active: Boolean(m[1]) });
  }
  return sinks;
}
// bluetoothctl show: is there an adapter, and is it on?
export function parseBtShow(out) {
  const s = String(out);
  if (!/^Controller /m.test(s)) return { adapter: false, on: false };
  return { adapter: true, on: /Powered:\s*yes/i.test(s) };
}
// nmcli -t -f TYPE,STATE,CONNECTION device: Wi-Fi hardware, and what's connected.
export function parseNmDevices(out) {
  const devs = String(out).split('\n').filter(Boolean).map(nmFields);
  const up = (type) => devs.find(([t, state]) => t === type && state === 'connected')?.[2] || null;
  return { wifiAdapter: devs.some(([t]) => t === 'wifi'), wifi: up('wifi'), wired: up('ethernet') };
}
// upower -i: "time to empty: 3.2 hours" → "3 h 12 min".
export function parseBatteryTime(out) {
  const m = /time to (empty|full):\s*([\d.]+)\s*(hours?|minutes?)/i.exec(String(out));
  if (!m) return null;
  const mins = Math.round(Number(m[2]) * (/^hour/i.test(m[3]) ? 60 : 1));
  const text = mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}` : `${mins} min`;
  return m[1].toLowerCase() === 'empty' ? `${text} left` : `Full in ${text}`;
}
// nmcli -t -f NAME,TYPE connection show: the saved Wi-Fi networks' names.
export const parseSavedWifi = (out) => String(out).split('\n').map(nmFields).filter(([, type]) => /wireless/.test(type || '')).map(([name]) => name);
const POWER_PROFILES = ['power-saver', 'balanced', 'performance'];
// The power mode straight from power-profiles-daemon over D-Bus
// (powerprofilesctl is a Python program and takes seconds to start).
const PPD = ['--system', 'net.hadess.PowerProfiles', '/net/hadess/PowerProfiles', 'net.hadess.PowerProfiles', 'ActiveProfile'];
// busctl get-property: 's "balanced"'.
export const parseBusString = (out) => /^s\s+"([^"]*)"/.exec(String(out).trim())?.[1] ?? null;
const powerProfile = () => run('busctl', ['get-property', ...PPD], { timeout: 3000 }).then(parseBusString, () => null);

// Without an adapter (or its service) bluetoothctl waits for ever, so the
// kernel is asked first, and bluetoothctl gets a few seconds at most.
const hasBtAdapter = () => { try { return fs.readdirSync('/sys/class/bluetooth').length > 0; } catch { return false; } };
async function bluetoothState() {
  if (!hasBtAdapter()) return { adapter: false, on: false };
  const show = parseBtShow(await run('bluetoothctl', ['show'], { timeout: 4000 }).catch(() => ''));
  if (!show.adapter) return show;
  const list = (args) => run('bluetoothctl', args, { timeout: 4000 }).then(parseBtDevices, () => []);
  const [paired, connected] = await Promise.all([list(['devices', 'Paired']), list(['devices', 'Connected'])]);
  const on = new Set(connected.map((d) => d.mac));
  return { ...show, devices: paired.map((d) => ({ ...d, paired: true, connected: on.has(d.mac) })) };
}

// Everything the panel shows. Scanning (Wi-Fi networks, new Bluetooth
// devices) takes seconds, so it happens only when asked.
export async function quickState({ wifiScan = false, btScan = false } = {}) {
  const [devices, radio, bt, volume, sinks, bright, upower, profile] = await Promise.all([
    run('nmcli', ['-t', '-f', 'TYPE,STATE,CONNECTION', 'device']).then(parseNmDevices, () => ({ wifiAdapter: false, wifi: null, wired: null })),
    run('nmcli', ['-t', '-f', 'WIFI', 'radio']).catch(() => ''),
    btScan && hasBtAdapter() ? bluetoothList({ scan: true }).then((devices) => ({ adapter: true, on: true, devices }), () => bluetoothState()) : bluetoothState(),
    levelOf('volume'),
    run('wpctl', ['status']).then(parseSinks, () => []),
    levelOf('brightness'),
    run('sh', ['-c', 'upower -i "$(upower -e | grep -m1 BAT)"']).catch(() => ''),
    powerProfile(),
  ]);
  const wifiOn = /enabled/i.test(radio);
  return {
    supported: true,
    wifi: { adapter: devices.wifiAdapter, on: wifiOn, connected: devices.wifi, wired: devices.wired, networks: wifiScan && devices.wifiAdapter && wifiOn ? await wifiList().catch(() => []) : null,
      // Saved networks connect without asking for the password again.
      known: wifiScan ? await run('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show']).then(parseSavedWifi, () => []) : [] },
    bluetooth: bt,
    sound: { level: volume?.level ?? null, muted: Boolean(volume?.muted), outputs: sinks },
    brightness: bright,
    battery: { ...readBattery(), time: parseBatteryTime(upower), profile: POWER_PROFILES.includes(profile) ? profile : null },
  };
}

// One change from the panel; the panel then shows quickState again.
export async function quickAction(action, value = {}) {
  switch (action) {
    case 'wifi': return wifiRadio(Boolean(value.on));
    case 'wifiConnect': return wifiConnect(value.ssid, value.password);
    case 'wifiDisconnect': return wifiDisconnect();
    case 'bluetooth': return bluetoothPower(Boolean(value.on));
    case 'btConnect': return bluetoothConnect(String(value.mac));
    case 'btDisconnect': return bluetoothDisconnect(String(value.mac));
    case 'volume': { // moving the slider also unmutes
      await run('wpctl', ['set-mute', SINK, '0']).catch(() => {});
      return systemControl('set_volume', value.level);
    }
    case 'mute': return systemControl('mute');
    case 'output': {
      const id = Number(value.id);
      if (!Number.isInteger(id)) throw new Error('Which output?');
      await run('wpctl', ['set-default', String(id)]);
      return 'Sound output changed.';
    }
    case 'brightness': return systemControl('brightness', value.level);
    case 'profile': {
      if (!POWER_PROFILES.includes(value.profile)) throw new Error('Unknown power mode');
      await run('busctl', ['set-property', ...PPD, 's', value.profile]);
      return 'Power mode changed.';
    }
    case 'settings': return openSettings(value.page || 'home');
    default: throw new Error('Unknown quick setting');
  }
}

// ---------- system updates (os/rootfs/usr/lib/scorpion-os/scorpion-update) ----------
const UPDATER = '/usr/lib/scorpion-os/scorpion-update';
export const updatesAvailable = () => fs.existsSync(UPDATER) && !isLiveSession();
// scorpion-update check: "name<TAB>installed<TAB>new" per line.
export function parseUpdates(out) {
  return String(out).split('\n').map((l) => l.split('\t')).filter((c) => c.length === 3 && c[0])
    .map(([name, from, to]) => ({ name, from, to }));
}
// flatpak remote-ls --updates --columns=application,name: apps from Flathub with an update.
export function parseFlatpakUpdates(out) {
  return String(out).split('\n').map((l) => l.split('\t')).filter((c) => c[0] && /\./.test(c[0]))
    .map(([id, name]) => ({ name: (name || id).trim(), id: id.trim() }));
}
// What installs by itself (Settings → This computer): "off", "security" or "all" (os/rootfs/usr/lib/scorpion-os/scorpion-update auto).
export const AUTO_LEVELS = ['off', 'security', 'all'];
export async function autoUpdateLevel() {
  if (!updatesAvailable()) return null;
  const out = String(await run('sudo', ['-n', UPDATER, 'auto', 'get'], { timeout: 15000 }).catch(() => '')).trim();
  return AUTO_LEVELS.includes(out) ? out : 'security';
}
export async function setAutoUpdateLevel(level) {
  if (!updatesAvailable()) throw new Error('Updates are managed this way only on an installed Scorpion OS.');
  if (!AUTO_LEVELS.includes(level)) throw new Error('Choose off, security or all.');
  await run('sudo', ['-n', UPDATER, 'auto', level], { timeout: 15000 });
  return level;
}
// The system asks for a restart (a kernel or a core library changed).
export const restartRequired = () => fs.existsSync('/var/run/reboot-required');
// apt refuses a repository whose files are dated later than the computer's clock ("not valid yet"): the clock is behind.
export const isClockError = (message) => /clock is wrong|not valid yet|invalid for another/i.test(String(message));
export const CLOCK_HELP = "This computer's clock is wrong (behind), so the update servers are refused. Settings → Date and time → Sync now sets it from the internet.";
// scorpion-update check; if the clock is the problem, it is put right (the internet's time) and the check is tried once more.
async function checkSystemUpdates() {
  try {
    return parseUpdates(await run('sudo', ['-n', UPDATER, 'check'], { timeout: 15 * 60000 }));
  } catch (err) {
    if (!isClockError(err.message)) throw err;
    await run('sudo', ['-n', UPDATER, 'clock'], { timeout: 120000 }).catch(() => {});
    try {
      return parseUpdates(await run('sudo', ['-n', UPDATER, 'check'], { timeout: 15 * 60000 }));
    } catch (again) {
      throw new Error(isClockError(again.message) ? CLOCK_HELP : again.message);
    }
  }
}
export async function checkUpdates() {
  if (!updatesAvailable()) throw new Error('Updates are managed this way only on an installed Scorpion OS.');
  const [system, apps] = await Promise.all([
    checkSystemUpdates(),
    run('flatpak', ['remote-ls', '--updates', '--user', '--columns=application,name'], { timeout: 120000 }).then(parseFlatpakUpdates, () => []),
  ]);
  return { system, apps };
}
// Installs everything; onProgress(percent, text) as it goes.
export function installUpdates(onProgress = () => {}) {
  if (!updatesAvailable()) return Promise.reject(new Error('Updates are managed this way only on an installed Scorpion OS.'));
  return new Promise((resolve, reject) => {
    const child = spawn('sudo', ['-n', UPDATER, 'install'], { env: process.env });
    let err = '';
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const [kind, pct, text] = line.split('\t');
        if (kind === 'progress') onProgress(Math.min(90, Number(pct) * 0.9), text || '');
      }
    });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', async (code) => {
      if (code !== 0) { reject(new Error(err.trim().split('\n').pop() || 'The updates could not be installed.')); return; }
      onProgress(92, 'Updating apps');
      await run('flatpak', ['update', '-y', '--user', '--noninteractive'], { timeout: 30 * 60000 }).catch(() => {});
      onProgress(100, 'Done');
      resolve(fs.existsSync('/var/run/reboot-required'));
    });
  });
}

// ---------- accessibility (the welcome and Settings → General) ----------
// Bigger text for the system's own apps (GTK), the Orca screen reader, and
// wvkbd, an on-screen keyboard for this kind of session (wlroots).
// The terminal (foot) is not a GTK app and starts at 8 pt, which is tiny on a big screen: its text and title bar follow the interface size
// through ~/.config/foot/foot.ini, written only while that file is Scorpion's own (it starts with FOOT_MARK) or missing, so a person's own
// settings are never overwritten. Terminals already open keep their size; a new one (or a restarted Foot Server) takes the new one.
export const FOOT_MARK = '# Written by Scorpion to follow the interface size (Settings > Look). Delete this line to keep your own settings.';
const trimmed = (n) => String(Math.round(n * 10) / 10);
// The armored terminal, the same as the image's /etc/xdg/foot/foot.ini.
export const FOOT_COLORS = `[cursor]
color=141006 f5c518

[colors]
background=0f0e09
foreground=f7f2df
regular0=1d1a10
regular1=ff7a7f
regular2=9fd36b
regular3=f5c518
regular4=7fb4ff
regular5=d79cff
regular6=6fd6c9
regular7=d8d2bd
bright0=8d8773
bright1=ff9ea2
bright2=b9e68a
bright3=ffd95a
bright4=a6ccff
bright5=e6bdff
bright6=97e6dc
bright7=ffffff
`;
export function footConfig(factor) {
  const f = Math.max(1, Math.min(2.5, Number(factor) || 1));
  const px = (n) => Math.round(n * f);
  return `${FOOT_MARK}\n[main]\nfont=monospace:size=${trimmed(11 * f)}\n\n[csd]\nsize=${px(26)}\nbutton-width=${px(26)}\nborder-width=${px(2)}\n\n${FOOT_COLORS}`;
}
export function writeFootSize(factor, home = os.homedir()) {
  const file = path.join(home, '.config', 'foot', 'foot.ini');
  let current = null;
  try { current = fs.readFileSync(file, 'utf8'); } catch { /* none yet */ }
  if (current !== null && !current.startsWith(FOOT_MARK)) return false; // the person's own file
  const text = footConfig(factor);
  if (current === text) return true;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}
export async function textScale(factor) {
  await run('gsettings', ['set', 'org.gnome.desktop.interface', 'text-scaling-factor', String(factor)]).catch(() => {});
  try { writeFootSize(factor); } catch { /* a read-only home: the terminal keeps its size */ }
}
export async function screenReader(on) {
  await run('gsettings', ['set', 'org.gnome.desktop.a11y.applications', 'screen-reader-enabled', on ? 'true' : 'false']).catch(() => {});
  if (!on) { await run('pkill', ['-x', 'orca']).catch(() => {}); return; }
  if (!fs.existsSync('/usr/bin/orca')) throw new Error('The screen reader (Orca) is not installed.');
  await run('pgrep', ['-x', 'orca']).catch(() => detach('orca', ['--replace']));
}
export async function onScreenKeyboard(on) {
  if (!on) { await run('pkill', ['-x', 'wvkbd-mobintl']).catch(() => {}); return; }
  if (!fs.existsSync('/usr/bin/wvkbd-mobintl')) throw new Error('The on-screen keyboard (wvkbd) is not installed.');
  await run('pgrep', ['-x', 'wvkbd-mobintl']).catch(() => detach('wvkbd-mobintl', []));
}
