// The store's page for one app, its Windows programs tab, the Store button on Home, and the voice tools that add programs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseFlathubDetail, parseWinetricksApps, parseWinetricksLog, installWindowsProgram, openWindowsProgram, runWindowsFile } from '../src/main/linux-control.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

test("an app's page: plain text only, pictures only from Flathub (the one closest to 750 px), a homepage only over https", () => {
  const json = {
    name: ' VLC ', summary: 'The player', developer_name: 'VideoLAN', project_license: 'GPL-2.0+', categories: ['AudioVideo', 'Player'],
    description: '<p>Plays <b>everything</b> &amp; more.</p><ul><li>DVDs</li><li>Streams</li></ul><script>alert(1)</script>',
    icon: 'https://dl.flathub.org/media/x/icon.png', releases: [{ version: '3.0.21' }],
    urls: { homepage: 'http://insecure.example' },
    screenshots: [
      { sizes: [{ width: '1000', src: 'https://dl.flathub.org/a_1000.png' }, { width: '752', src: 'https://dl.flathub.org/a_752.png' }, { width: '112', src: 'https://dl.flathub.org/a_112.png' }] },
      { sizes: [{ width: '752', src: 'https://evil.example/b.png' }] },
    ],
  };
  const d = parseFlathubDetail('org.videolan.VLC', json, true);
  assert.equal(d.name, 'VLC');
  assert.equal(d.installed, true);
  assert.equal(d.version, '3.0.21');
  assert.deepEqual(d.screenshots, ['https://dl.flathub.org/a_752.png']);
  assert.equal(d.homepage, '');
  assert.ok(!/<|>/.test(d.description.replace('• ', '')), d.description);
  assert.match(d.description, /Plays everything & more\./);
  assert.match(d.description, /• DVDs/);
  assert.equal(parseFlathubDetail('x.y', { urls: { homepage: 'https://vlc.example' }, icon: 'https://evil.example/i.png' }).homepage, 'https://vlc.example');
  assert.equal(parseFlathubDetail('x.y', { icon: 'https://evil.example/i.png' }).icon, '');
  assert.throws(() => parseFlathubDetail('x.y', null), /no page/);
});

test("winetricks' list of programs becomes programs, and its log says which are installed", () => {
  const out = [
    'Using winetricks 20240105 - sha256sum: abc with wine-9.0',
    '7zip                 7-Zip 9.20 (Igor Pavlov, 2010) [downloadable]',
    'notepadplusplus      Notepad++ (Don Ho, 2023) [downloadable]',
    'foobar2000           foobar2000 audio player',
    '',
  ].join('\n');
  const apps = parseWinetricksApps(out);
  assert.deepEqual(apps.map((a) => a.id), ['7zip', 'notepadplusplus', 'foobar2000']); // the header line is not a program
  assert.deepEqual(apps[0], { source: 'windows', id: '7zip', name: '7-Zip 9.20', description: 'Igor Pavlov' });
  assert.equal(apps[2].name, 'foobar2000 audio player');
  const done = parseWinetricksLog('7zip\nvcrun2022\nnot a verb line\n');
  assert.ok(done.has('7zip') && done.has('vcrun2022') && !done.has('not a verb line'));
});

test('only safe names and paths are passed on: a program id from the list, a menu entry inside the Wine menu, an .exe or .msi that exists', async () => {
  await assert.rejects(installWindowsProgram('../../etc/passwd'), /Pick a program/);
  await assert.rejects(installWindowsProgram(''), /Pick a program/);
  assert.throws(() => openWindowsProgram('../../../../etc/passwd'), /not installed/);
  assert.throws(() => openWindowsProgram('x.sh'), /not installed/);
  assert.throws(() => runWindowsFile('/etc/passwd'), /\.exe or \.msi/);
  assert.throws(() => runWindowsFile('/tmp/missing.exe'), /\.exe or \.msi/);
});

test('the store has a Windows tab, an app page, and a Store button on Home; Apps can open straight on a tab', () => {
  const ui = read('src/renderer/desktop-ui.js');
  assert.match(ui, /\['windows', 'Windows'\]/);
  assert.match(ui, /async function openDetail\(id\)/);
  assert.match(ui, /async function showApps\(tab\)/);
  for (const a of ['winlist', 'wininstalled', 'wininstall', 'winopen', 'winrun', 'detail']) assert.ok(ui.includes(`action: '${a}'`), a);
  const main = read('src/main/main.js');
  for (const a of ['winlist', 'wininstalled', 'wininstall', 'winopen', 'winrun', 'detail']) assert.ok(main.includes(`action === '${a}'`), a);
  assert.match(read('src/renderer/home-ui.js'), /key: 'store', name: 'Store'/);
  assert.match(read('src/renderer/styles.css'), /\.store-shots img/);
});

test("Scorpion can find and add a Windows program by voice, and asks first (the same ask as for Linux apps)", () => {
  const tools = read('src/main/tools.js');
  assert.match(tools, /find_windows_programs: \{/);
  assert.match(tools, /install_windows_program: \{\n\s+access: 'system', requires: 'linux', noWorkspace: true, changes: true,\n\s+approve: \(\) => 'always',/);
  assert.match(read('src/main/agent.js'), /find_windows_programs and install_windows_program/);
});
