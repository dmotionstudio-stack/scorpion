// Uninstalling apps from the store's side (store apps and Windows programs, never what came with the system), and the restart notice after
// a system update.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { removableKind, parseWineUninstallList, matchUninstallEntry, uninstallApp } from '../src/main/linux-control.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

test('only store apps and Windows programs are offered for removal, never what came with the system', () => {
  assert.equal(removableKind('/home/a/.local/share/flatpak/exports/share/applications/org.videolan.VLC.desktop', 'org.videolan.VLC.desktop'), 'flathub');
  assert.equal(removableKind('/var/lib/flatpak/exports/share/applications/org.gimp.GIMP.desktop', 'org.gimp.GIMP.desktop'), 'flathub');
  assert.equal(removableKind('/home/a/.local/share/applications/wine/Programs/7-Zip/7-Zip File Manager.desktop', 'wine-Programs-7-Zip-7-Zip File Manager.desktop'), 'windows');
  assert.equal(removableKind('/usr/share/applications/firefox.desktop', 'firefox.desktop'), null);
  assert.equal(removableKind('/usr/share/applications/org.gnome.Calculator.desktop', 'org.gnome.Calculator.desktop'), null);
  assert.equal(removableKind('/home/a/.local/share/flatpak/exports/share/applications/bad id.desktop', 'bad id.desktop'), null); // an odd name is not passed on
});

test("Wine's uninstall list is read, and a menu name finds its program (exactly, then by part of the name)", () => {
  const list = parseWineUninstallList('{23170F69-40C1-2702-0920-000001000000}|||7-Zip 9.20\nnot a line\nNotepad++|||Notepad++ (64-bit x64)\n|||nothing\n');
  assert.deepEqual(list.map((e) => e.name), ['7-Zip 9.20', 'Notepad++ (64-bit x64)']);
  assert.equal(matchUninstallEntry(list, '7-Zip 9.20').key, '{23170F69-40C1-2702-0920-000001000000}');
  assert.equal(matchUninstallEntry(list, 'Notepad++').key, 'Notepad++');
  assert.equal(matchUninstallEntry(list, 'foobar2000'), null);
  assert.equal(matchUninstallEntry(list, ''), null);
});

test('an app that is not installed, or a system app, is not removed', async () => {
  await assert.rejects(uninstallApp('definitely-not-an-app.desktop'), /not installed/);
});

test('the Apps screen has Uninstall in its right-click menu and Remove in the Windows tab; the main process does the removing', () => {
  const ui = read('src/renderer/desktop-ui.js');
  assert.match(ui, /if \(app\.removable\) items\.push\(\[`Uninstall \$\{app\.name\}…`/);
  assert.match(ui, /data-winrm=/);
  assert.match(ui, /action: 'uninstall', id: app\.id/);
  assert.match(ui, /action: 'winremove'/);
  const main = read('src/main/main.js');
  assert.match(main, /action === 'uninstall' \|\| action === 'winremove'/);
  assert.match(main, /removable: a\.removable \|\| null/);
  assert.match(read('src/renderer/styles.css'), /\.ctx-menu \{/);
});

test('after an update is installed a notice offers Restart now (it asks first) or Later, wherever Scorpion is open', () => {
  const html = read('src/renderer/index.html');
  assert.match(html, /id="restart-banner"[^>]*hidden/);
  assert.match(html, /id="restart-now"/);
  assert.match(html, /id="restart-later"/);
  const js = read('src/renderer/settings-system.js');
  assert.match(js, /\$\('#restart-banner'\)\.hidden = !need \|\| later;/);
  assert.match(js, /if \(!confirm\('Restart now\?/);
  assert.match(js, /\$\('#restart-now'\)\.onclick = restart;/);
  assert.match(js, /\$\('#restart-later'\)\.onclick = \(\) => \{ later = true; renderUpdates\(\); \};/);
  assert.match(js, /if \(need && !wasRestart\) later = false;/); // a new update asks again
});
