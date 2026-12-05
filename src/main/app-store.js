// The apps store on Windows and macOS: Scorpion's Apps → Store, with each computer's own apps only.
//   Windows: winget (Microsoft's package manager, from the App Installer that Windows 10 and 11 ship with).
//   macOS:   Homebrew casks (brew install --cask): the Mac apps, installed into Applications.
// Scorpion itself never goes to the internet for the store: the package manager does (search, install, remove, update). The groups of
// popular apps are a list kept here, checked against both catalogs; every id is passed to the package manager as one argument, never
// through a shell. (Scorpion OS has its own store, on Flathub, in linux-control.js.)
import fs from 'node:fs';
import { execFile } from 'node:child_process';

// ---------- running a program ----------
// { code, out } for a program (stdout and stderr together); { code: -1, missing: true } when it is not installed. Never throws.
export function capture(cmd, args = [], { timeout = 60000, env } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...env } }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return resolve({ code: -1, missing: true, out: '' });
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: `${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim() });
    });
  });
}

// What went wrong, in a line: the last line of output that says something (spinner and progress lines are skipped).
export function lastError(out, fallback) {
  const lines = String(out).replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter((l) => l && !/^[-\\|/]+$/.test(l) && !/^[█▒\s\d.%KMGB/]+$/.test(l));
  return lines.at(-1) || fallback;
}

const WINGET_ID = /^[A-Za-z0-9][\w.+-]{0,127}$/;
const BREW_TOKEN = /^[a-z0-9][a-z0-9@._+-]{0,100}$/;

// ---------- the groups of popular apps ----------
export const WIN_SHELVES = [
  ['popular', 'Popular', [['Google.Chrome', 'Google Chrome', 'Fast web browser'], ['Mozilla.Firefox', 'Firefox', 'Private web browser'], ['VideoLAN.VLC', 'VLC media player', 'Plays almost any video or music'], ['Spotify.Spotify', 'Spotify', 'Music streaming'], ['Discord.Discord', 'Discord', 'Chat for communities and friends'], ['Zoom.Zoom', 'Zoom', 'Video meetings'], ['Microsoft.VisualStudioCode', 'Visual Studio Code', 'Code editor'], ['OBSProject.OBSStudio', 'OBS Studio', 'Record and stream video'], ['Notion.Notion', 'Notion', 'Notes, docs and projects'], ['SlackTechnologies.Slack', 'Slack', 'Team chat'], ['Telegram.TelegramDesktop', 'Telegram', 'Fast, private messaging'], ['Valve.Steam', 'Steam', 'Games and the game store']]],
  ['browsers', 'Browsers', [['Google.Chrome', 'Google Chrome', 'Fast web browser'], ['Mozilla.Firefox', 'Firefox', 'Private web browser'], ['Brave.Brave', 'Brave', 'Browser that blocks ads and trackers'], ['Opera.Opera', 'Opera', 'Web browser with a built-in sidebar'], ['Microsoft.Edge', 'Microsoft Edge', 'Web browser from Microsoft'], ['Vivaldi.Vivaldi', 'Vivaldi', 'Web browser you can customise']]],
  ['media', 'Music and video', [['VideoLAN.VLC', 'VLC media player', 'Plays almost any video or music'], ['OBSProject.OBSStudio', 'OBS Studio', 'Record and stream video'], ['Audacity.Audacity', 'Audacity', 'Record and edit audio'], ['HandBrake.HandBrake', 'HandBrake', 'Convert videos'], ['Spotify.Spotify', 'Spotify', 'Music streaming'], ['KDE.Kdenlive', 'Kdenlive', 'Video editor'], ['GIMP.GIMP.3', 'GIMP', 'Image editor'], ['Inkscape.Inkscape', 'Inkscape', 'Vector graphics'], ['BlenderFoundation.Blender', 'Blender', '3D creation']]],
  ['communication', 'Chat and calls', [['Discord.Discord', 'Discord', 'Chat for communities and friends'], ['Zoom.Zoom', 'Zoom', 'Video meetings'], ['SlackTechnologies.Slack', 'Slack', 'Team chat'], ['Telegram.TelegramDesktop', 'Telegram', 'Fast, private messaging'], ['Microsoft.Teams', 'Microsoft Teams', 'Meetings and chat'], ['OpenWhisperSystems.Signal', 'Signal', 'Private messaging'], ['Mozilla.Thunderbird', 'Thunderbird', 'Email']]],
  ['productivity', 'Work', [['Notion.Notion', 'Notion', 'Notes, docs and projects'], ['Obsidian.Obsidian', 'Obsidian', 'Notes kept in plain files'], ['TheDocumentFoundation.LibreOffice', 'LibreOffice', 'Free office suite'], ['Adobe.Acrobat.Reader.64-bit', 'Adobe Acrobat Reader', 'Read and sign PDFs'], ['Bitwarden.Bitwarden', 'Bitwarden', 'Password manager'], ['Dropbox.Dropbox', 'Dropbox', 'Files in the cloud'], ['Google.GoogleDrive', 'Google Drive', 'Files in the cloud']]],
  ['developer', 'Developer tools', [['Microsoft.VisualStudioCode', 'Visual Studio Code', 'Code editor'], ['Git.Git', 'Git', 'Version control'], ['GitHub.GitHubDesktop', 'GitHub Desktop', 'Work with GitHub'], ['Docker.DockerDesktop', 'Docker Desktop', 'Run apps in containers'], ['Postman.Postman', 'Postman', 'Try out web APIs'], ['JetBrains.IntelliJIDEA.Community', 'IntelliJ IDEA Community', 'Java and Kotlin editor'], ['Python.Python.3.12', 'Python 3.12', 'The Python language'], ['OpenJS.NodeJS.LTS', 'Node.js (LTS)', 'JavaScript runtime'], ['Microsoft.WindowsTerminal', 'Windows Terminal', 'Command line'], ['Notepad++.Notepad++', 'Notepad++', 'Text and code editor']]],
  ['utilities', 'Utilities', [['7zip.7zip', '7-Zip', 'Open zip, rar and more'], ['Microsoft.PowerToys', 'PowerToys', 'Tools for power users'], ['voidtools.Everything', 'Everything', 'Instant file search'], ['qBittorrent.qBittorrent', 'qBittorrent', 'Download torrents'], ['ShareX.ShareX', 'ShareX', 'Screenshots and screen recording'], ['Rufus.Rufus', 'Rufus', 'Make a USB installer'], ['WinDirStat.WinDirStat', 'WinDirStat', 'See what fills your disk'], ['CPUID.CPU-Z', 'CPU-Z', 'See your hardware']]],
  ['games', 'Games', [['Valve.Steam', 'Steam', 'Games and the game store'], ['EpicGames.EpicGamesLauncher', 'Epic Games Launcher', 'Games and free weekly titles'], ['GOG.Galaxy', 'GOG Galaxy', 'Games without copy protection'], ['Blizzard.BattleNet', 'Battle.net', 'Blizzard games'], ['Mojang.MinecraftLauncher', 'Minecraft Launcher', 'Minecraft']]],
];
export const MAC_SHELVES = [
  ['popular', 'Popular', ['google-chrome', 'firefox', 'vlc', 'spotify', 'discord', 'zoom', 'visual-studio-code', 'obs', 'notion', 'slack', 'telegram', 'steam']],
  ['browsers', 'Browsers', ['google-chrome', 'firefox', 'brave-browser', 'opera', 'microsoft-edge', 'vivaldi']],
  ['media', 'Music and video', ['vlc', 'obs', 'audacity', 'spotify', 'gimp', 'inkscape', 'blender', 'kdenlive']],
  ['communication', 'Chat and calls', ['discord', 'zoom', 'slack', 'telegram', 'whatsapp', 'microsoft-teams', 'signal']],
  ['productivity', 'Work', ['notion', 'obsidian', 'libreoffice', 'adobe-acrobat-reader', '1password', 'bitwarden', 'dropbox', 'google-drive', 'raycast']],
  ['developer', 'Developer tools', ['visual-studio-code', 'github', 'postman', 'intellij-idea-ce', 'iterm2', 'warp']],
  ['utilities', 'Utilities', ['rectangle', 'the-unarchiver', 'appcleaner', 'stats', 'keka', 'qbittorrent', 'transmission']],
  ['games', 'Games', ['steam', 'epic-games', 'battle-net', 'gog-galaxy', 'minecraft']],
];
const shelfList = (defs) => defs.map(([id, name]) => ({ id, name }));

// ---------- winget ----------
// winget's tables ("Name   Id   Version   Available") by the column positions of the header line; spinner lines before it are skipped.
export function parseWingetTable(text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const h = lines.findIndex((l) => /^Name\s+Id\s+Version/.test(l));
  if (h < 0 || !/^-{5,}/.test(lines[h + 1] || '')) return [];
  const head = lines[h];
  const idAt = head.indexOf('Id');
  const verAt = head.indexOf('Version');
  const extraAt = ['Available', 'Match', 'Source'].map((c) => head.indexOf(c)).filter((i) => i > verAt).sort((a, b) => a - b)[0] ?? -1;
  const rows = [];
  for (const l of lines.slice(h + 2)) {
    if (!l.trim()) break;
    if (/^\d+ (upgrades?|packages?) /i.test(l.trim())) break;
    const name = l.slice(0, idAt).trim();
    const id = l.slice(idAt, verAt).trim();
    if (!name || !WINGET_ID.test(id) || !id.includes('.')) continue; // (apps winget did not install have no usable id)
    rows.push({ name, id, version: l.slice(verAt, extraAt > 0 ? extraAt : undefined).trim(), extra: extraAt > 0 ? l.slice(extraAt).trim() : '' });
  }
  return rows;
}
// `winget show`: "Found NAME [ID]", then "Key: value" lines, and the description indented below "Description:".
export function parseWingetShow(text, id) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const found = /^Found (.+) \[([^\]]+)\]/.exec(lines.find((l) => l.startsWith('Found ')) || '');
  if (!found) throw new Error('winget has no page for that app.');
  const field = (key) => (lines.find((l) => l.startsWith(`${key}:`)) || '').slice(key.length + 1).trim();
  const d = lines.findIndex((l) => l.startsWith('Description:'));
  const description = [];
  if (d >= 0) {
    const first = lines[d].slice('Description:'.length).trim();
    if (first) description.push(first);
    const after = lines.slice(d + 1);
    for (let i = 0; i < after.length; i += 1) {
      const l = after[i];
      if (!l.trim()) { if (/^\s+\S/.test(after[i + 1] || '')) { description.push(''); continue; } break; } // a blank line inside the description
      if (!/^\s/.test(l)) break;
      description.push(l.trim());
    }
  }
  const home = field('Homepage');
  return {
    source: 'winget', id: found[2] || id, name: found[1].trim(), summary: '', description: description.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    developer: field('Publisher') || field('Author'), license: field('License'), version: field('Version'), categories: [], icon: '', screenshots: [],
    homepage: /^https:\/\//.test(home) ? home : '',
  };
}
// Parts of Windows that winget also lists: Edge, the App Installer (winget itself) and the runtimes other apps need. The Installed tab
// shows them, but without Remove: removing one breaks Windows or the apps that use it.
const WINDOWS_PARTS = /^Microsoft.(AppInstaller|DesktopAppInstaller|Edge|EdgeWebView2Runtime|DotNet..+|UI.Xaml..+|VCLibs..+|VCRedist..+|WindowsAppRuntime..+|DirectX)$/i;
export const isWindowsPart = (id) => WINDOWS_PARTS.test(String(id || ''));
const wingetApp = (r, installed = new Set()) => ({ source: 'winget', id: r.id, name: r.name, description: '', version: r.version, icon: '', installed: installed.has(r.id), removable: !isWindowsPart(r.id) });
const WINGET_ARGS = ['--accept-source-agreements', '--disable-interactivity'];

export function createWinget({ run = capture } = {}) {
  const cache = { at: 0, status: null };
  const idsOf = async () => new Set(parseWingetTable((await run('winget', ['list', '--source', 'winget', ...WINGET_ARGS], { timeout: 90000 })).out).map((r) => r.id));
  const need = (id) => { if (!WINGET_ID.test(String(id || ''))) throw new Error('Which app?'); return String(id); };
  const act = async (args, ok, fail) => {
    const r = await run('winget', args, { timeout: 30 * 60_000 });
    if (r.code !== 0 && !/already installed|No installed package|No applicable upgrade|No available upgrade/i.test(r.out)) throw new Error(lastError(r.out, fail));
    return ok;
  };
  return {
    kind: 'winget', name: 'winget', shelves: shelfList(WIN_SHELVES),
    async available() {
      if (cache.status && Date.now() - cache.at < 60_000) return cache.status;
      const r = await run('winget', ['--version'], { timeout: 20000 });
      cache.status = r.code === 0 && /^v?\d/.test(r.out)
        ? { ok: true }
        : { ok: false, message: 'The Store needs winget, which comes with the App Installer from the Microsoft Store (it is part of Windows 10 and 11).', setup: 'App Installer' };
      cache.at = Date.now();
      return cache.status;
    },
    async shelf(shelf = 'popular') {
      const def = WIN_SHELVES.find((s) => s[0] === shelf);
      if (!def) throw new Error('Unknown group of apps.');
      const have = await idsOf();
      return { shelf: def[0], page: 1, more: false, apps: def[2].map(([id, name, note]) => ({ source: 'winget', id, name, description: note, version: '', icon: '', installed: have.has(id) })) };
    },
    async search(query) {
      const q = String(query || '').trim();
      if (!q) return [];
      const r = await run('winget', ['search', q, '--source', 'winget', ...WINGET_ARGS], { timeout: 60000 });
      if (r.code !== 0 && !/No package found/i.test(r.out)) throw new Error(lastError(r.out, 'winget could not search just now.'));
      const have = await idsOf();
      return parseWingetTable(r.out).slice(0, 12).map((x) => wingetApp(x, have));
    },
    async detail(id) {
      const r = await run('winget', ['show', '--id', need(id), '-e', '--source', 'winget', ...WINGET_ARGS], { timeout: 60000 });
      const d = parseWingetShow(r.out, id);
      const def = WIN_SHELVES.flatMap((s) => s[2]).find((x) => x[0] === d.id);
      return { ...d, summary: def?.[2] || '', installed: (await idsOf()).has(d.id), removable: !isWindowsPart(d.id) };
    },
    async installed() {
      const r = await run('winget', ['list', '--source', 'winget', ...WINGET_ARGS], { timeout: 90000 });
      return parseWingetTable(r.out).map((x) => wingetApp(x, new Set([x.id]))).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    },
    async updates() {
      const r = await run('winget', ['upgrade', '--source', 'winget', ...WINGET_ARGS], { timeout: 120000 });
      return parseWingetTable(r.out).map((x) => ({ ...wingetApp(x, new Set([x.id])), version: x.extra || x.version }));
    },
    install: async (id) => act(['install', '--id', need(id), '-e', '--source', 'winget', '--silent', '--accept-package-agreements', ...WINGET_ARGS], `Installed ${id}.`, `winget could not install ${id}.`),
    // Not --silent: winget hands an uninstall straight to the app's own uninstaller, and a silent Windows Installer one cannot ask for
    // administrator rights ("Elevation prompt disabled for silent installs", error 1730), so an app installed for all users (VLC) could
    // never be removed. The default mode asks nothing but shows its progress, and Windows can ask for the rights it needs.
    remove: async (id) => { if (isWindowsPart(id)) throw new Error(`${id} is part of Windows: it can't be removed here.`); return act(['uninstall', '--id', need(id), '-e', '--disable-interactivity'], `Removed ${id}.`, `winget could not remove ${id}.`); },
    update: async (id) => act(id ? ['upgrade', '--id', need(id), '-e', '--silent', '--accept-package-agreements', ...WINGET_ARGS] : ['upgrade', '--all', '--silent', '--accept-package-agreements', ...WINGET_ARGS],
      id ? `Updated ${id}.` : 'Updated your apps.', 'winget could not update.'),
  };
}

// ---------- Homebrew casks ----------
export const findBrew = (exists = fs.existsSync) => ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find((p) => exists(p)) || null;
// `brew search --casks x`: a token a line (a "==> Casks" heading may come first).
export function parseBrewSearch(out) {
  return String(out).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('==>') && BREW_TOKEN.test(l));
}
const prettyToken = (t) => t.split(/[-_@]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
// `brew info --cask --json=v2 ...`: {"casks": [{token, name: [..], desc, homepage, version, installed}]}.
export function parseBrewInfo(text) {
  let json;
  try { json = JSON.parse(text); } catch { return []; }
  return (Array.isArray(json?.casks) ? json.casks : []).filter((c) => c && BREW_TOKEN.test(String(c.token || ''))).map((c) => ({
    source: 'brew', id: c.token, name: String(c.name?.[0] || prettyToken(c.token)).trim(), description: String(c.desc || '').trim(),
    version: String(c.version || '').trim(), homepage: /^https:\/\//.test(String(c.homepage || '')) ? c.homepage : '', icon: '', installed: Boolean(c.installed),
  }));
}
// `brew outdated --cask --json=v2`: {"casks": [{name (the token), installed_versions, current_version}]}.
export function parseBrewOutdated(text) {
  let json;
  try { json = JSON.parse(text); } catch { return []; }
  return (Array.isArray(json?.casks) ? json.casks : []).filter((c) => c && BREW_TOKEN.test(String(c.name || ''))).map((c) => ({ token: c.name, version: String(c.current_version || '') }));
}

export function createBrew({ run = capture, find = findBrew } = {}) {
  const BREW_ENV = { HOMEBREW_NO_AUTO_UPDATE: '1', HOMEBREW_NO_INSTALL_CLEANUP: '1', HOMEBREW_NO_ENV_HINTS: '1' };
  const need = (t) => { if (!BREW_TOKEN.test(String(t || ''))) throw new Error('Which app?'); return String(t); };
  const brew = (args, opts = {}) => { const b = find(); if (!b) throw new Error('Homebrew is not installed.'); return run(b, args, { env: BREW_ENV, ...opts }); };
  const info = async (tokens) => (tokens.length ? parseBrewInfo((await brew(['info', '--cask', '--json=v2', ...tokens.map(need)], { timeout: 120000 })).out) : []);
  const act = async (args, ok, fail) => {
    const r = await brew(args, { timeout: 30 * 60_000 });
    if (r.code !== 0) throw new Error(lastError(r.out, fail));
    return ok;
  };
  return {
    kind: 'brew', name: 'Homebrew', shelves: shelfList(MAC_SHELVES),
    async available() {
      return find() ? { ok: true } : { ok: false, message: 'The Store needs Homebrew, the package manager that installs Mac apps. It is not installed on this Mac yet.', setup: 'Homebrew' };
    },
    async shelf(shelf = 'popular') {
      const def = MAC_SHELVES.find((s) => s[0] === shelf);
      if (!def) throw new Error('Unknown group of apps.');
      return { shelf: def[0], page: 1, more: false, apps: await info(def[2]) };
    },
    async search(query) {
      const q = String(query || '').trim();
      if (!q) return [];
      const found = parseBrewSearch((await brew(['search', '--casks', q], { timeout: 90000 })).out).slice(0, 12);
      return info(found);
    },
    async detail(id) {
      const app = (await info([need(id)]))[0];
      if (!app) throw new Error('Homebrew has no page for that app.');
      return { ...app, summary: app.description, description: '', developer: '', license: '', categories: [], screenshots: [] };
    },
    async installed() {
      const r = await brew(['list', '--cask'], { timeout: 60000 });
      const tokens = String(r.out).split('\n').map((t) => t.trim()).filter((t) => BREW_TOKEN.test(t));
      return (await info(tokens)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    },
    async updates() {
      const r = await brew(['outdated', '--cask', '--json=v2'], { timeout: 180000 });
      const list = parseBrewOutdated(r.out);
      const named = new Map((await info(list.map((c) => c.token))).map((a) => [a.id, a]));
      return list.map((c) => ({ source: 'brew', id: c.token, name: named.get(c.token)?.name || prettyToken(c.token), description: '', version: c.version, icon: '', installed: true }));
    },
    install: async (id) => act(['install', '--cask', need(id)], `Installed ${id}.`, `Homebrew could not install ${id}.`),
    remove: async (id) => act(['uninstall', '--cask', need(id)], `Removed ${id}.`, `Homebrew could not remove ${id}.`),
    update: async (id) => act(id ? ['upgrade', '--cask', need(id)] : ['upgrade', '--cask'], id ? `Updated ${id}.` : 'Updated your apps.', 'Homebrew could not update.'),
  };
}

// ---------- the Apps screen's calls (the same ones Scorpion OS answers, sys:apps) ----------
// backend: createWinget() or createBrew(); openApp(name): the computer's own way of opening an app by name.
export async function storeAction(backend, { action, query, id, shelf, page } = {}, { openApp, setup } = {}) {
  if (!backend) return { supported: false, results: [] };
  const status = await backend.available();
  if (action === 'prepare') {
    return { supported: true, live: false, kind: backend.kind, storeName: backend.name, tabs: ['mine', 'store', 'installed', 'updates'], ready: status.ok, message: status.message || '', setup: status.setup || null };
  }
  // The package manager is missing: the button in the Store asks for it to be set up (the App Installer's page, or Homebrew's own installer).
  if (action === 'setup') return { supported: true, message: status.ok ? 'It is already set up.' : await setup?.() };
  if (!status.ok) throw new Error(status.message);
  switch (action) {
    case 'shelf': return { supported: true, live: false, shelves: backend.shelves, ...(await backend.shelf(shelf, page)) };
    case 'installed': return { supported: true, live: false, apps: await backend.installed() };
    case 'updates': return { supported: true, live: false, apps: await backend.updates() };
    case 'update': return { supported: true, message: await backend.update(id ? String(id) : undefined) };
    case 'install': await backend.install(String(id)); return { supported: true, installed: id };
    case 'remove': await backend.remove(String(id)); return { supported: true, removed: id };
    case 'detail': return { supported: true, live: false, app: await backend.detail(String(id)) };
    case 'open': {
      const app = (await backend.installed()).find((a) => a.id === String(id));
      if (!app) throw new Error('That app is not installed.');
      await openApp?.(app.name);
      return { supported: true, message: `Opening ${app.name}.` };
    }
    default: return { supported: true, live: false, results: await backend.search(query) };
  }
}
