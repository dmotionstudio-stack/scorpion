// The store on Windows (winget) and macOS (Homebrew casks): what the package managers print becomes apps, each computer shows only its own
// apps, and the calls the Apps screen makes are answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseWingetTable, parseWingetShow, parseBrewSearch, parseBrewInfo, parseBrewOutdated, createWinget, createBrew, storeAction, lastError, WIN_SHELVES, MAC_SHELVES, findBrew, isWindowsPart } from '../src/main/app-store.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

// Real output of winget 1.29 (a spinner line comes first).
const SEARCH = `   -
   \\
Name                       Id                         Version    Match
-----------------------------------------------------------------------------
VLC media player           VideoLAN.VLC               3.0.24     Moniker: vlc
pympress                   Cimbali.pympress           1.8.6      Tag: vlc
Streamlink                 Streamlink.Streamlink      8.6.3-1    Tag: vlc
`;
const LIST = `Name                                                         Id                                Version         Available
----------------------------------------------------------------------------------------------------------------------------
App Installer                                                Microsoft.AppInstaller            1.29.380.0
ChatGPT                                                      OpenAI.ChatGPT                    26.1120.6357.0
Some old program                                             ARP\\Machine\\X64\\SomeOld          1.0
`;
const UPGRADE = `Name                                                         Id                                Version       Available
--------------------------------------------------------------------------------------------------------------------------
FilmCraft                                                    ArtCraft.FilmCraft                0.20.1        0.21.0
Node.js                                                      OpenJS.NodeJS.LTS                 26.13.0       26.14.0
2 upgrades available.
`;
const SHOW = `Found VLC media player [VideoLAN.VLC]
Version: 3.0.24
Publisher: VideoLAN
Publisher Url: https://www.videolan.org/
Description:
  VLC is a free and open source cross-platform multimedia player and framework
  that plays most multimedia files.

  Simple, fast and powerful
Homepage: https://www.videolan.org/vlc/
License: GPL-2.0
Tags:
  audio-player
`;

test("winget's tables become apps: the spinner is skipped, apps without a usable id are left out, the trailing count is ignored", () => {
  assert.deepEqual(parseWingetTable(SEARCH).map((r) => [r.name, r.id, r.version]), [['VLC media player', 'VideoLAN.VLC', '3.0.24'], ['pympress', 'Cimbali.pympress', '1.8.6'], ['Streamlink', 'Streamlink.Streamlink', '8.6.3-1']]);
  const list = parseWingetTable(LIST);
  assert.deepEqual(list.map((r) => r.id), ['Microsoft.AppInstaller', 'OpenAI.ChatGPT']); // the "ARP\\..." entry is not a winget app
  const up = parseWingetTable(UPGRADE);
  assert.deepEqual(up.map((r) => [r.id, r.version, r.extra]), [['ArtCraft.FilmCraft', '0.20.1', '0.21.0'], ['OpenJS.NodeJS.LTS', '26.13.0', '26.14.0']]);
  assert.deepEqual(parseWingetTable('No installed package found matching input criteria.'), []);
  assert.deepEqual(parseWingetTable(''), []);
});

test("winget's page for an app: name, maker, description, licence, and a homepage only over https", () => {
  const d = parseWingetShow(SHOW, 'VideoLAN.VLC');
  assert.equal(d.name, 'VLC media player');
  assert.equal(d.id, 'VideoLAN.VLC');
  assert.equal(d.developer, 'VideoLAN');
  assert.equal(d.license, 'GPL-2.0');
  assert.equal(d.homepage, 'https://www.videolan.org/vlc/');
  assert.match(d.description, /^VLC is a free and open source/);
  assert.match(d.description, /Simple, fast and powerful$/);
  assert.equal(parseWingetShow(SHOW.replace('Homepage: https://', 'Homepage: http://'), 'x.y').homepage, '');
  assert.throws(() => parseWingetShow('No package found matching input criteria.', 'x.y'), /no page/);
});

test('Homebrew: search tokens, cask info and outdated casks are read; odd names are left out', () => {
  assert.deepEqual(parseBrewSearch('==> Casks\nvlc\nvlc-webplugin\nbad name\n\n'), ['vlc', 'vlc-webplugin']);
  const info = parseBrewInfo(JSON.stringify({ casks: [
    { token: 'vlc', name: ['VLC media player'], desc: 'Multimedia player', homepage: 'https://www.videolan.org/vlc/', version: '3.0.24', installed: '3.0.24' },
    { token: 'google-chrome', name: [], desc: null, homepage: 'http://x', version: '1', installed: null },
    { token: 'Bad Token', name: ['x'] },
  ] }));
  assert.deepEqual(info.map((a) => [a.id, a.name, a.installed, a.homepage]), [['vlc', 'VLC media player', true, 'https://www.videolan.org/vlc/'], ['google-chrome', 'Google Chrome', false, '']]);
  assert.deepEqual(parseBrewInfo('not json'), []);
  assert.deepEqual(parseBrewOutdated('{"casks":[{"name":"vlc","installed_versions":["3.0.23"],"current_version":"3.0.24"}]}'), [{ token: 'vlc', version: '3.0.24' }]);
  assert.deepEqual(parseBrewOutdated('oops'), []);
});

test("each computer's store shows only its own apps: Windows ids (publisher.app) and Mac tokens never mix", () => {
  const winIds = WIN_SHELVES.flatMap((s) => s[2].map((a) => a[0]));
  const macIds = MAC_SHELVES.flatMap((s) => s[2]);
  assert.ok(winIds.length > 30 && macIds.length > 30);
  assert.ok(winIds.every((id) => /^[A-Za-z0-9][\w.+-]*\.[\w.+-]+$/.test(id)), 'Windows ids look like Publisher.App');
  assert.ok(macIds.every((t) => /^[a-z0-9][a-z0-9@._+-]*$/.test(t) && !t.includes('.')), 'Mac tokens are lower-case words');
  assert.equal(WIN_SHELVES[0][0], 'popular');
  assert.equal(MAC_SHELVES[0][0], 'popular');
  assert.equal(new Set(WIN_SHELVES.map((s) => s[0])).size, WIN_SHELVES.length);
  assert.equal(findBrew((p) => p === '/opt/homebrew/bin/brew'), '/opt/homebrew/bin/brew');
  assert.equal(findBrew(() => false), null);
});

test('the Windows store: a group, a search, installing and removing pass the id as one argument, with the right flags', async () => {
  const calls = [];
  const run = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === '--version') return { code: 0, out: 'v1.29.380' };
    if (args[0] === 'list') return { code: 0, out: LIST };
    if (args[0] === 'search') return { code: 0, out: SEARCH };
    if (args[0] === 'upgrade' && args[1] === '--source') return { code: 0, out: UPGRADE };
    return { code: 0, out: 'Successfully installed' };
  };
  const w = createWinget({ run });
  assert.deepEqual(await w.available(), { ok: true });
  const shelf = await w.shelf('popular');
  assert.equal(shelf.apps[0].id, 'Google.Chrome');
  assert.equal(shelf.apps.find((a) => a.id === 'Microsoft.VisualStudioCode').installed, false);
  const found = await w.search('vlc');
  assert.equal(found[0].name, 'VLC media player');
  await w.install('VideoLAN.VLC');
  const install = calls.find((c) => c[1] === 'install');
  assert.deepEqual(install.slice(0, 4), ['winget', 'install', '--id', 'VideoLAN.VLC']);
  assert.ok(install.includes('-e') && install.includes('--silent') && install.includes('--accept-package-agreements'));
  await w.remove('VideoLAN.VLC');
  const uninstall = calls.find((c) => c[1] === 'uninstall');
  assert.ok(uninstall.includes('VideoLAN.VLC') && uninstall.includes('--disable-interactivity'));
  // Found on Windows: a silent uninstall can't ask for administrator rights (error 1730), so VLC could not be removed.
  assert.ok(!uninstall.includes('--silent'), 'the uninstaller may ask Windows for administrator rights');
  assert.equal((await w.updates()).length, 2);
  await assert.rejects(w.install('x; rm -rf /'), /Which app/);
  await assert.rejects(w.install(''), /Which app/);
  await assert.rejects(w.shelf('nope'), /Unknown group/);
});

test('an install that fails says why in a line; an app that is already installed is not an error', async () => {
  const w = createWinget({ run: async (cmd, args) => (args[0] === '--version' ? { code: 0, out: 'v1.2' } : { code: 1, out: 'Installer failed with exit code: 1603\n' }) });
  await assert.rejects(w.install('Some.App'), /Installer failed with exit code: 1603/);
  const same = createWinget({ run: async (cmd, args) => (args[0] === '--version' ? { code: 0, out: 'v1.2' } : { code: 1, out: 'Found an existing package already installed.' }) });
  assert.match(await same.install('Some.App'), /Installed/);
  assert.equal(lastError('  -\n  \\\nreal problem here\n', 'x'), 'real problem here');
  assert.equal(lastError('', 'fallback'), 'fallback');
});

test("a computer without winget or Homebrew says what is missing instead of failing", async () => {
  const none = createWinget({ run: async () => ({ code: -1, missing: true, out: '' }) });
  const s = await none.available();
  assert.equal(s.ok, false);
  assert.match(s.message, /winget/);
  const noBrew = createBrew({ find: () => null });
  const b = await noBrew.available();
  assert.equal(b.ok, false);
  assert.match(b.message, /Homebrew/);
  assert.equal(b.setup, 'Homebrew');
  const prep = await storeAction(noBrew, { action: 'prepare' });
  assert.deepEqual([prep.supported, prep.ready, prep.kind, prep.storeName], [true, false, 'brew', 'Homebrew']);
  await assert.rejects(storeAction(noBrew, { action: 'shelf', shelf: 'popular' }), /Homebrew/);
  assert.deepEqual(await storeAction(null, { action: 'prepare' }), { supported: false, results: [] });
});

test('the Mac store runs brew with the cask flags, one token each', async () => {
  const calls = [];
  const brew = createBrew({
    find: () => '/opt/homebrew/bin/brew',
    run: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args[0] === 'info') return { code: 0, out: JSON.stringify({ casks: args.slice(3).map((t) => ({ token: t, name: [t.toUpperCase()], desc: 'd', version: '1', installed: t === 'vlc' ? '1' : null })) }) };
      if (args[0] === 'search') return { code: 0, out: '==> Casks\nvlc\nvlc-x\n' };
      if (args[0] === 'list') return { code: 0, out: 'vlc\n' };
      if (args[0] === 'outdated') return { code: 0, out: '{"casks":[{"name":"vlc","current_version":"2"}]}' };
      return { code: 0, out: '' };
    },
  });
  const shelf = await brew.shelf('popular');
  assert.equal(shelf.apps[0].id, 'google-chrome');
  assert.equal(shelf.apps.find((a) => a.id === 'vlc').installed, true);
  assert.deepEqual(calls[0].slice(0, 4), ['/opt/homebrew/bin/brew', 'info', '--cask', '--json=v2']);
  assert.deepEqual((await brew.search('vlc')).map((a) => a.id), ['vlc', 'vlc-x']);
  await brew.install('vlc');
  assert.deepEqual(calls.find((c) => c[1] === 'install'), ['/opt/homebrew/bin/brew', 'install', '--cask', 'vlc']);
  await brew.remove('vlc');
  assert.deepEqual(calls.find((c) => c[1] === 'uninstall'), ['/opt/homebrew/bin/brew', 'uninstall', '--cask', 'vlc']);
  assert.deepEqual((await brew.updates()).map((a) => [a.id, a.version]), [['vlc', '2']]);
  await brew.update();
  assert.deepEqual(calls.at(-1), ['/opt/homebrew/bin/brew', 'upgrade', '--cask']);
  await assert.rejects(brew.install('Bad Token; ls'), /Which app/);
});

test('the Apps screen calls are answered: prepare, a group, installed, open', async () => {
  const w = createWinget({ run: async (cmd, args) => (args[0] === 'list' ? { code: 0, out: LIST } : { code: 0, out: 'v1.29' }) });
  const prep = await storeAction(w, { action: 'prepare' });
  assert.deepEqual([prep.supported, prep.ready, prep.kind, prep.storeName, prep.live], [true, true, 'winget', 'winget', false]);
  assert.deepEqual(prep.tabs, ['mine', 'store', 'installed', 'updates']); // no Windows-programs tab: those are Scorpion OS's
  const s = await storeAction(w, { action: 'shelf', shelf: 'browsers' });
  assert.equal(s.shelf, 'browsers');
  assert.ok(s.shelves.some((x) => x.id === 'games'));
  assert.deepEqual((await storeAction(w, { action: 'installed' })).apps.map((a) => a.id), ['Microsoft.AppInstaller', 'OpenAI.ChatGPT']);
  const opened = [];
  const r = await storeAction(w, { action: 'open', id: 'OpenAI.ChatGPT' }, { openApp: async (n) => opened.push(n) });
  assert.deepEqual(opened, ['ChatGPT']);
  assert.match(r.message, /Opening ChatGPT/);
  await assert.rejects(storeAction(w, { action: 'open', id: 'Not.Installed' }, { openApp: async () => {} }), /not installed/);
});

test('the main process hands the store calls to the right package manager on each system, and the Apps screen speaks of the store it has', () => {
  const main = read('src/main/main.js');
  assert.match(main, /import \* as appStore from '\.\/app-store\.js'/);
  assert.match(main, /process\.platform === 'win32' \? appStore\.createWinget\(\) : process\.platform === 'darwin' \? appStore\.createBrew\(\) : null/);
  assert.match(main, /if \(process\.platform !== 'linux'\) return appStore\.storeAction\(/);
  const ui = read('src/renderer/desktop-ui.js');
  assert.match(ui, /A\.storeName = r\.storeName \|\| 'Flathub'/);
  assert.match(ui, /A\.tabs = r\.tabs/);
  assert.match(read('src/renderer/home-ui.js'), /key: 'store', name: 'Store'/);
  assert.ok(!/navigator\.userAgent\.includes\('Linux'\) \? \[\{ key: 'store'/.test(read('src/renderer/home-ui.js')), 'the Store tile is on every system');
});

// Found on Windows: Open right after Install did nothing, because the list of installed apps is kept for 5 minutes. And the Apps
// screen told Windows users to "choose Search Flathub".
test("Open finds an app installed a moment ago, and the hint names this computer's store", () => {
  for (const f of ['src/main/windows-control.js', 'src/main/mac-control.js']) {
    const src = read(f);
    assert.match(src, /if \(!best\) \(\{ best, others \} = matchByName\(name, await listApps\(\{ fresh: true \}\)\)\);/, f);
  }
  const ui = read('src/renderer/desktop-ui.js');
  assert.ok(!ui.includes('choose Search Flathub.'), 'not Flathub on Windows or Mac');
  assert.match(ui, /choose Search \$\{A\.storeName\}\./);
});

// Found on Windows (5 December 2026): Installed offered Remove for Edge and the runtimes other apps need.
test("parts of Windows are listed but can't be removed, on the Installed tab or by asking", async () => {
  for (const id of ['Microsoft.Edge', 'Microsoft.AppInstaller', 'Microsoft.VCRedist.2015+.x64', 'Microsoft.VCLibs.Desktop.14', 'Microsoft.UI.Xaml.2.8', 'Microsoft.WindowsAppRuntime.1.8', 'Microsoft.DotNet.Native.Runtime']) assert.equal(isWindowsPart(id), true, id);
  for (const id of ['VideoLAN.VLC', 'Microsoft.WindowsTerminal', 'Microsoft.Outlook', 'Microsoft.EdgeDev.Tools', '']) assert.equal(isWindowsPart(id), false, id);
  const calls = [];
  const w = createWinget({ run: async (cmd, args) => { calls.push([cmd, ...args]); return { code: 0, out: args[0] === 'list' ? LIST : '' }; } });
  await assert.rejects(w.remove('Microsoft.Edge'), /part of Windows/);
  assert.ok(!calls.some((c) => c[1] === 'uninstall'), 'winget was not asked');
  const ui = read('src/renderer/desktop-ui.js');
  assert.match(ui, /a\.removable === false \? '<span class="muted small">Part of Windows<\/span>'/);
  assert.match(read('src/main/app-store.js'), /removable: !isWindowsPart\(r\.id\)/);
});

test("the Installed note fits this computer's store, and Windows users are told where its permission prompt is", () => {
  const ui = read('src/renderer/desktop-ui.js');
  assert.match(ui, /if \(A\.storeName === 'winget'\) return "Apps winget knows on this computer/);
  assert.match(ui, /head\.innerHTML = `<p class="muted small">\$\{installedNote\(\)\}<\/p>`/);
  assert.match(ui, /a shield on the taskbar\), click it and choose Yes\./);
  for (const what of ['toast(`Installing ${app.name}', 'toast(`Removing ${app?.name']) {
    const line = ui.split('\n').find((l) => l.includes(what));
    assert.ok(line?.includes('askHint()'), what);
  }
});

// Found on Windows: when Open failed, no message showed. toast(text, 'error') took 'error' as the number of milliseconds.
test("an error notice stays up (toast(text, 'error') is not a zero-millisecond notice)", () => {
  const app = read('src/renderer/app.js');
  assert.match(app, /const error = ms === 'error';\n {2}if \(typeof ms !== 'number' \|\| !\(ms > 0\)\) ms = error \? 8000 : 4000;/);
  assert.match(read('src/renderer/styles.css'), /\.toast\.toast-error \{/);
});
