import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPINE, SPINE_ICONS, spineLayout, spineOf } from '../src/renderer/os-settings-core.js';
import { GENERAL_SECTIONS, OS_SECTIONS, sectionsFor } from '../src/renderer/settings-nav.js';
import { footConfig, FOOT_COLORS } from '../src/main/linux-control.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('every Settings tab has a place on the tail, with an icon', () => {
  const placed = SPINE.flatMap((s) => s.sections);
  for (const [id] of [...OS_SECTIONS, ...GENERAL_SECTIONS]) assert.equal(placed.filter((x) => x === id).length, 1, id);
  for (const s of SPINE) assert.ok(SPINE_ICONS[s.id], s.id);
  assert.equal(spineOf('settings', 'desktop'), 'look');
  assert.equal(spineOf('models', null), 'scorpion');
  assert.deepEqual(sectionsFor(false, false, true).slice(0, 4), OS_SECTIONS);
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
  assert.match(main, /width: room \? Math\.round\(room\.width \* 0\.72\)/);
  const host = read('os/rootfs/usr/lib/scorpion-os/scorpion-shell');
  assert.equal(host.match(/for name in \(\*BESIDE_RAIL, "start"\):/g).length, 2);
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'), /<snapping>\s*<range>24<\/range>\s*<topMaximize>yes<\/topMaximize>/);
});

test('small screens: the bar clears the clock, Start fits above the tail, and the licence text wraps', async () => {
  const { barBounds } = await import('../src/shared/orb-float.js');
  for (const [width, height] of [[1024, 768], [1280, 720], [1366, 768], [1920, 1080], [3840, 2160]]) {
    const b = barBounds({ x: 0, y: 0, width, height });
    assert.ok(b.x + b.width <= width - 342, `${width}: the bar reaches the clock`);
    assert.ok(b.width >= 320 && b.width <= 540);
  }
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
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

test('window buttons are a normal size', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const dir = 'os/rootfs/usr/share/themes/Scorpion/openbox-3';
  assert.match(read(`${dir}/close-active.svg`), /scale\(1\.45\)/);
  assert.match(read(`${dir}/themerc`), /padding\.height: 8/);
});

test('the bottom margin for windows leaves the tail, the bar and the clock where they were', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /set_exclusive_zone\(self, exclusive or -1\)/);
  assert.match(read('src/main/orb-float.js'), /barBounds\(scaled\(screen\.getPrimaryDisplay\(\)\.bounds, 1 \/ k\(\)\), lift\(\), collapsed\)/);
});

test('popouts close on a click elsewhere, every app has three window buttons, and windows snap to quarters', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/renderer/tray.js'), /window\.scorpionPanel = \{ close/);
  assert.match(read('os/rootfs/usr/lib/scorpion-os/scorpion-shell'), /\["tray"\]\.connect\("focus-out-event"/);
  assert.match(read('src/main/orb-float.js'), /card\.on\('blur', away\)/);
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
  assert.deepEqual(['settings', 'models', 'library', 'files', 'home', 'chat', 'orb', 'toString'].map(pageOf), ['settings', 'settings', 'library', 'files', null, null, null, null]);
  assert.equal(pageOf('settings', 'orb'), 'orb'); // the Orb's menu is its own
  assert.equal(pageOf('settings', 'voice'), 'settings');
  assert.deepEqual(['desktop', 'layout'].map((s) => pageOf('settings', s)), ['sidemenu', 'sidemenu']);
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/main/main.js'), /OS_DESKTOP && pageOf\(view, detail\?\.section\)/);
  assert.match(read('src/renderer/app.js'), /if \(PAGE\) \{ \/\/ one page in its own window/);
});

test('the side menu keeps only choices it knows, and its choice to be open is saved', async () => {
  const { DEFAULTS, cleanSideMenu, widthOf } = await import('../src/renderer/sidemenu-core.js');
  assert.deepEqual(cleanSideMenu(null), DEFAULTS);
  const c = cleanSideMenu({ layout: 'list', size: 'huge', seeThrough: 500, color: 'red', items: ['chat', 'app:firefox', 'nope', 'chat'], names: { 'app:firefox': 'Firefox' } });
  assert.deepEqual([c.layout, c.size, c.seeThrough, c.color, widthOf(c)], ['list', 'large', 70, DEFAULTS.color, 420]);
  assert.deepEqual([c.items, c.names], [['chat', 'app:firefox'], { 'app:firefox': 'Firefox' }]);
  const store = fs.readFileSync(new URL('../src/main/store.js', import.meta.url), 'utf8');
  assert.match(store, /dashboardOpen: true/);
  assert.match(store, /sidemenu: null/);
});
