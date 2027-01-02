import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPINE, SPINE_ICONS, spineLayout, spineOf } from '../src/renderer/os-settings-core.js';
import { GENERAL_SECTIONS, OS_SECTIONS, sectionsFor } from '../src/renderer/settings-nav.js';
import { footConfig, FOOT_COLORS } from '../src/main/linux-control.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('every Settings tab has a place on the tail, with an icon', () => {
  const placed = SPINE.flatMap((s) => s.sections);
  for (const [id] of sectionsFor(false, true, true)) assert.equal(placed.filter((x) => x === id).length, 1, id);
  for (const s of SPINE) assert.ok(SPINE_ICONS[s.id], s.id);
  assert.equal(spineOf('settings', 'desktop'), 'look');
  assert.equal(spineOf('models', null), 'scorpion');
  assert.deepEqual(sectionsFor(false, false, true).slice(0, OS_SECTIONS.length), OS_SECTIONS);
  assert.deepEqual(sectionsFor(false, false), sectionsFor(false, false, false));
  assert.ok(!sectionsFor(false, false).some(([id]) => id === 'network'), 'only on Scorpion OS');
});

test('the spine runs down and ends in a stinger inside its box', () => {
  const { nodes, sting, height, width } = spineLayout(SPINE.length);
  assert.equal(nodes.length, SPINE.length);
  for (let i = 1; i < nodes.length; i++) assert.ok(nodes[i].y - nodes[i - 1].y >= nodes[i].r + nodes[i - 1].r, 'segments do not overlap');
  for (const n of nodes) assert.ok(n.x - n.r >= 0 && n.x < width);
  assert.ok(sting.y < height);
});

test('the terminal is armored, also after Scorpion resizes it', () => {
  assert.ok(read('os/rootfs/etc/xdg/foot/foot.ini').includes(FOOT_COLORS), 'the image and the app use the same colours');
  assert.ok(footConfig(1.5).includes(FOOT_COLORS));
  for (const k of ['network', 'sound', 'display', 'devices']) assert.match(read('src/renderer/index.html'), new RegExp(`data-os-panel="${k}"`));
});

test('the terminal has its own prompt on Scorpion OS', () => {
  assert.match(read('os/build-iso.sh'), /\. \/etc\/scorpion\/bashrc/);
  assert.match(read('os/rootfs/etc/scorpion/bashrc'), /PROMPT_COMMAND=__scorpion_prompt/);
});

test('the app knows it is on Scorpion OS before the shell host has connected', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8'), /scorpionOs: desktop\.hosted\(\) \|\| OS_DESKTOP,/);
});

test('the desktop menu sits above the icons layer, or nothing on it can be clicked', () => {
  const html = fs.readFileSync(new URL('../src/renderer/sidemenu.css', import.meta.url), 'utf8');
  assert.match(html, /\.drawer \{ z-index: 1; position: fixed;/);
});

test('the desktop menu closes on a click outside, and desktop folders open in Scorpion\'s Files', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('src/renderer/dashboard.js'), /pointerdown[^\n]*!drawer\.contains\(e\.target\)\) show\(false\)/);
  assert.match(read('src/main/main.js'), /h\('files:open'[\s\S]{0,400}showFolder\(String\(p\)\)/);
});

test('Scorpion OS has no taskbar inside the orb, and the tail and tray go behind Scorpion\'s window', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('src/renderer/interact-taskbar.js'), /const visible = .*!S\.scorpionOs/);
  assert.match(read('src/main/main.js'), /send\('shell:behind'/);
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /event == "shell:behind"[\s\S]{0,120}set_behind/);
});

test('a right-click menu stays open after the button is let go', () => {
  const host = fs.readFileSync(new URL('../os/rootfs/usr/lib/scorpion-os/scorpion-shell', import.meta.url), 'utf8');
  assert.match(host, /button-release-event", self\.on_release/);
  assert.match(host, /if panel\.held:\s+panel\.waiting = pop/);
  assert.match(host, /popup_at_rect\([^\n]*, panel\.press\)/);
});

test('a fresh account gets the folders its desktop icons open', () => {
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /\['desktop', 'downloads', 'documents'\]\) fs\.mkdirSync\(app\.getPath\(n\)/);
});

test('a new install starts on the desktop, Start closes on an outside click, and windows snap and restore', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const main = read('src/main/main.js');
  assert.match(main, /const startsOnDesktop = \(\) => OS_DESKTOP && !lock\.lockEnabled\(\);/);
  // The AI window opens at 72% of the room the first time, then at the size it was last left (saved?.width).
  assert.match(main, /width: saved\?\.width \?\? \(room \? Math\.round\(room\.width \* 0\.72\)/);
  const host = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(host, /for name in \(\*BESIDE_RAIL, "start", "search"\):/); // the AI bar closes on an outside click too
  assert.match(host, /for name in \(\*BESIDE_RAIL, "start"\):/); // close_beside_rail still closes the start menu
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'), /<snapping>\s*<range>24<\/range>\s*<topMaximize>yes<\/topMaximize>/);
});

test('small screens: the search box clears the clock, Start fits above the tail, and the licence text wraps', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const size = /SEARCH_WIDTH, SEARCH_HEIGHT = (\d+), (\d+)/.exec(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'));
  assert.ok((1024 + Number(size[1])) / 2 <= 1024 - 342, 'the search box reaches the clock');
  assert.match(read('src/renderer/start.css'), /max-height: var\(--room, none\)/);
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /setProperty\('--room'/);
  // The installer shows this without wrapping: the lines are broken here.
  for (const line of read('os/rootfs/etc/calamares/branding/scorpion/disclaimer.html').split(/<br>|\r?\n/)) assert.ok(line.replace(/<[^>]+>/g, '').trim().length <= 100, `too long: ${line}`);
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'), /identifier="\*calamares\*"[^>]*>\s*<action name="ToggleFullscreen"/);
});

test('a fresh account gets its own Downloads and Documents, and windows stop above the bottom bar', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/main/main.js'), /app\.setPath\(name, own\)/);
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'), /<margin bottom="96" \/>/);
});

test('an enlarged interface keeps maximized windows above its larger bottom bar', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const shell = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  const margin = /<margin bottom="(\d+)" \/>/.exec(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'))[1];
  assert.match(shell, new RegExp(`^BAR_ROOM = ${margin}$`, 'm'));
  assert.match(shell, /extra = px\(BAR_ROOM\) - BAR_ROOM\s+GtkLayerShell\.set_exclusive_zone\(self, extra\)/);
  assert.match(shell, /host\.room\.rescale\(\)/);
});

test('the clock box opens under the mouse without taking the keyboard, and a click keeps it', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const shell = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(shell, /opened = bool\(msg\.get\("open"\) and msg\.get\("keyboard"\)\)/);
  assert.match(shell, /scorpionPanel\.left\(\)/);
  assert.match(read('src/renderer/tray.js'), /keyboard: open && pinned/);
});

test('window buttons are a normal size', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const dir = 'os/rootfs/usr/share/themes/Scorpion/openbox-3';
  assert.match(read(`${dir}/close-active.svg`), /scale\(1\.45\)/);
  // labwc 0.7.1 draws them as high as the title bar less the padding above and below.
  const px = (k) => Number(new RegExp(`^${k}: (\\d+)`, 'm').exec(read(`${dir}/themerc`))[1]);
  assert.equal(px('titlebar\\.height') - 2 * px('padding\\.height'), 26);
});

test('the bottom margin for windows leaves the tail, the search box and the clock where they were', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /set_exclusive_zone\(self, exclusive or -1\)/);
});

test('popouts close on a click elsewhere, every app has three window buttons, and windows snap to quarters', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/renderer/tray.js'), /window\.scorpionPanel = \{ close/);
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /\["tray"\]\.connect\("focus-out-event"/);
  assert.match(read('os/rootfs/usr/share/glib-2.0/schemas/90_scorpion.gschema.override'), /button-layout='appmenu:minimize,maximize,close'/);
  const rc = read('os/rootfs/usr/share/scorpion/labwc/rc.xml');
  for (const r of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) assert.match(rc, new RegExp(`SnapToRegion" region="${r}"`));
});

test('the splash stays centred when the screen changes size, the pointer starts in the middle, and no rail flashes before the tail', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('os/rootfs/usr/share/plymouth/themes/scorpion/scorpion.script'), /fun refresh\(\) \{\s+place\(\);/);
  const shell = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(shell, /Panel\(self, "tail\.html"/);
  assert.doesNotMatch(shell, /Panel\(self, "edge\.html"/);
  assert.match(shell, /"wlrctl", "pointer", "move"/);
});

test('the clock box is level with the Start button, and extended it is above the apps', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/renderer/tray.js'), /bottom: Math\.round\(20 \* k\)/);
  const shell = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.match(shell, /TRAY_WIDTH, TRAY_HEIGHT, TRAY_BOTTOM = 330, 72, 20/);
  assert.match(shell, /OVERLAY if tray\.raised else self\.shell_layer\(\)/);
});

test('Windows 11 keys work on Scorpion OS, and none is bound twice', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const keys = [...read('os/rootfs/usr/share/scorpion/labwc/rc.xml').matchAll(/<keybind key="([^"]+)"/g)].map((m) => m[1]);
  for (const k of ['W-d', 'W-e', 'W-i', 'W-a', 'W-n', 'W-l', 'W-S-s', 'C-S-Escape', 'W-C-Left', 'A-F4']) assert.ok(keys.includes(k), k);
  assert.equal(new Set(keys).size, keys.length);
  assert.match(read('src/main/main.js'), /startsWith\('--panel='\)/);
});

test('Scorpion OS opens pages in windows of their own', async () => {
  const { pageOf } = await import('../src/renderer/pages-core.js');
  assert.deepEqual(['settings', 'models', 'library', 'files', 'home', 'chat', 'orb', 'toString'].map(pageOf), ['settings', null, 'library', 'files', null, null, null, null]);
  assert.deepEqual(['voice', 'chat', 'privacy', 'orb', 'engine'].map((s) => pageOf('settings', s)), [null, null, null, null, null]); // in Scorpion AI itself
  assert.deepEqual(['network', 'look', 'system'].map((s) => pageOf('settings', s)), ['settings', 'settings', 'settings']);
  assert.deepEqual(['desktop', 'layout'].map((s) => pageOf('settings', s)), ['sidemenu', 'sidemenu']);
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/main/main.js'), /OS_DESKTOP && pageOf\(view, detail\?\.section\)/);
  assert.match(read('src/renderer/app.js'), /if \(PAGE\) \{ \/\/ one page in its own window/);
});

test('the side menu keeps only choices it knows, and its choice to be open is saved', async () => {
  const { DEFAULTS, cleanSideMenu, widthOf } = await import('../src/renderer/sidemenu-core.js');
  assert.deepEqual(cleanSideMenu(null), DEFAULTS);
  const c = cleanSideMenu({ layout: 'list', size: 'huge', seeThrough: 500, color: 'red', items: ['files', 'app:firefox', 'nope', 'files'], names: { 'app:firefox': 'Firefox' } });
  assert.deepEqual([c.layout, c.size, c.seeThrough, c.color, widthOf(c)], ['list', 'large', 70, DEFAULTS.color, 420]);
  assert.deepEqual([c.items, c.names], [['files', 'app:firefox'], { 'app:firefox': 'Firefox' }]);
  assert.deepEqual(cleanSideMenu({ items: ['chat', 'talk', 'agents'] }).items, DEFAULTS.items); // from before Scorpion AI was an app apart
  assert.deepEqual(cleanSideMenu({ items: [] }).items, []);
  const store = fs.readFileSync(new URL('../src/main/store.js', import.meta.url), 'utf8');
  assert.match(store, /dashboardOpen: true/);
  assert.match(store, /sidemenu: null/);
});

test('Scorpion AI is an app apart: its own menu, and nothing of it in the computer\'s menus but its entry', async () => {
  const { AI_GROUPS, aiEntryOf } = await import('../src/renderer/pages-core.js');
  const { TOOLS } = await import('../src/renderer/sidemenu-core.js');
  const html = read('src/renderer/index.html');
  const entries = [...html.matchAll(/data-ai="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(entries, ['chat', 'voice', 'orb', 'humanoid', 'agents', 'knowledge', 'models', 'settings', 'new']);
  for (const id of Object.keys(AI_GROUPS)) assert.ok(entries.includes(id), id);
  assert.deepEqual(['skills', 'docs', 'connections', 'chat', 'settings'].map(aiEntryOf), ['agents', 'knowledge', 'models', 'chat', 'settings']);
  assert.deepEqual(TOOLS.filter(([, , , to]) => to.view && ['chat', 'orb', 'agents', 'memory', 'models', 'ai'].includes(to.view)).map(([id]) => id), ['ai']);
  const start = read('src/renderer/start.html');
  assert.doesNotMatch(start, /data-view="(chat|talk|agents|memory|models|orb)"|ask Scorpion/);
  assert.match(start, /data-view="ai">Scorpion AI</);
  const rc = read('os/rootfs/usr/share/scorpion/labwc/rc.xml');
  // Scorpion AI opens as an ordinary window now (no forced-maximize rule); it reopens at the size you last left it.
  assert.match(rc, /Scorpion AI's window: an ordinary window/);
  assert.doesNotMatch(rc, /title="Scorpion AI"/);
  assert.match(read('src/main/main.js'), /OS_DESKTOP \? 'Scorpion AI' : 'Scorpion'/);
});

test('every entry of the side menu opens something the app knows', async () => {
  const { TOOLS } = await import('../src/renderer/sidemenu-core.js');
  const { findIntent } = await import('../src/shared/intents.js');
  const { PAGE_TITLES } = await import('../src/renderer/pages-core.js');
  for (const [id, , , to] of TOOLS) assert.ok(to.app || (to.intent ? findIntent(to.intent) : to.view === 'ai' || PAGE_TITLES[to.view]), id);
});

test('the search finds settings by everyday words, and files by a part of their name', async () => {
  const { searchSettings } = await import('../src/renderer/start-core.js');
  assert.deepEqual(['wifi', 'wallpaper', 'blue', 'volume', 'zzz', 'a'].map((q) => searchSettings(q)[0]?.section), ['network', 'desktop', 'devices', 'sound', undefined, undefined]);
  for (const s of ['wifi', 'volume', 'clock', 'update'].flatMap(searchSettings)) assert.ok(s.section === 'clock' || sectionsFor(false, false, true).some(([id]) => id === s.section), s.section); // 'clock': its card on the System tab (app.js)
  const os = await import('node:os');
  const path = await import('node:path');
  const { findNames } = await import('../src/main/find-names.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'find-'));
  try {
    for (const d of ['Documents/Taxes', '.cache', 'node_modules']) fs.mkdirSync(path.join(home, d), { recursive: true });
    for (const f of ['Documents/Taxes/tax 2026.pdf', '.cache/tax', 'node_modules/tax.js', 'other.txt']) fs.writeFileSync(path.join(home, f), '');
    assert.deepEqual((await findNames(home, 'TAX')).map((x) => [x.name, x.dir]), [['Taxes', true], ['tax 2026.pdf', false]]);
    assert.deepEqual(await findNames(home, 't'), []);
    assert.equal((await findNames(home, 'ta', { limit: 1 })).length, 1);
  } finally { fs.rmSync(home, { recursive: true }); }
});
