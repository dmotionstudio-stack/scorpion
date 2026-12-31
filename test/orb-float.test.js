import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { floatBounds, floatResized, cardBounds, floatWanted, cardShows, floatSize, FLOAT, CARD, CARD_STAYS_MS } from '../src/shared/orb-float.js';
import { createOrbFloat } from '../src/main/orb-float.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const AREA = { x: 0, y: 0, width: 1440, height: 850 };
const inside = (r, a = AREA) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('the orb starts bottom right, comes back where it was left, and is always whole on the screen', () => {
  const first = floatBounds(AREA);
  assert.equal(first.width, FLOAT.size);
  assert.ok(inside(first) && first.x > 1000 && first.y > 500);
  assert.deepEqual(floatBounds(AREA, { x: 40, y: 60, size: 150 }), { x: 40, y: 60, width: 150, height: 150 + FLOAT.label });
  assert.ok(inside(floatBounds(AREA, { x: 5000, y: -300, size: 9999 }))); // left on a screen that is gone
  assert.equal(floatSize('nonsense'), FLOAT.size);
});

test('the wheel changes the size between a small ball and a big one, on the screen', () => {
  let b = floatBounds(AREA);
  for (let i = 0; i < 40; i++) { b = floatResized(b, 1.08, AREA); assert.ok(inside(b)); }
  assert.equal(b.width, FLOAT.max);
  for (let i = 0; i < 40; i++) b = floatResized(b, 0.92, AREA);
  assert.equal(b.width, FLOAT.min);
});

test('the card sits beside the orb, never over it, on whichever side has room', () => {
  for (const x of [0, 200, 700, 1240]) for (const y of [0, 300, 620]) {
    const orb = floatBounds(AREA, { x, y, size: 200 });
    for (const h of [0, 120, 440, 5000]) {
      const c = cardBounds(orb, h, AREA);
      assert.ok(inside(c) && !hits(c, orb), JSON.stringify({ orb, c }));
      assert.ok(c.height <= CARD.maxHeight);
    }
  }
});

test('it floats while Scorpion is away, and on Scorpion OS while apps cover it', () => {
  assert.equal(floatWanted({ hidden: true }), true);
  assert.equal(floatWanted({ hidden: false }), false);
  for (const off of [{ lite: true }, { enabled: false }, { leaving: true }, { dismissed: true }]) assert.equal(floatWanted({ hidden: true, ...off }), false);
  assert.equal(floatWanted({ covers: true, appsOpen: true }), true);
  assert.equal(floatWanted({ covers: true, appsOpen: true, focused: true }), false); // the desktop itself is in use
  assert.equal(floatWanted({ covers: true, appsOpen: false }), false);
});

test('the card shows with words, stays a while, and always for a question', () => {
  assert.equal(cardShows({ state: 'listening' }), false);
  assert.equal(cardShows({ you: 'hi', state: 'thinking', quietFor: 1e6 }), true);
  assert.equal(cardShows({ reply: 'done', quietFor: CARD_STAYS_MS - 1 }), true);
  assert.equal(cardShows({ reply: 'done', quietFor: CARD_STAYS_MS }), false);
  assert.equal(cardShows({ ask: 'Should I?', quietFor: 1e6 }), true);
});

// The windows, with a stand-in for Electron.
function setup() {
  const all = [], modes = [], saved = [];
  class Win {
    constructor(o) { this.o = o; this.b = { x: o.x || 0, y: o.y || 0, width: o.width, height: o.height }; this.vis = false; this.dead = false; this.sent = []; this.webContents = { on() {}, isLoading: () => false, send: (c, m) => this.sent.push([c, m]) }; all.push(this); }
    loadURL() { return Promise.resolve(); } on() {} setVisibleOnAllWorkspaces() {} moveTop() {}
    isDestroyed() { return this.dead; } isVisible() { return this.vis; } showInactive() { this.vis = true; } hide() { this.vis = false; }
    getBounds() { return { ...this.b }; } setBounds(b) { this.b = { ...b }; } destroy() { this.dead = true; this.vis = false; }
  }
  const display = { workArea: AREA };
  const f = createOrbFloat({ BrowserWindow: Win, preload: 'p', getSaved: () => null, save: (p) => saved.push(p), onMode: (m) => modes.push(m),
    screen: { getPrimaryDisplay: () => display, getDisplayMatching: () => display, getDisplayNearestPoint: () => display } });
  return { f, all, modes, saved };
}

test('it opens when Scorpion answers, never takes the keyboard, and closes when Scorpion is back', () => {
  const { f, all, modes } = setup();
  assert.equal(f.report({ on: true }), false); // not away: nothing to show
  f.set(true, { hidden: true });
  f.set(true, { hidden: true });
  assert.deepEqual(modes, [{ on: true, hidden: true }]); // told once
  assert.equal(all.length, 0); // waits for the voice
  f.report({ on: true, state: 'standby' });
  const [orb, card] = all;
  assert.ok(orb.vis && !card.vis);
  for (const w of all) assert.ok(w.o.focusable === false && w.o.alwaysOnTop && w.o.skipTaskbar && w.o.webPreferences.sandbox && w.o.webPreferences.contextIsolation);
  f.card(200);
  assert.ok(card.vis && !hits(card.b, orb.b));
  f.move({ dx: -600, dy: -200 });
  assert.ok(!hits(card.b, orb.b)); // the card comes along
  f.card(0);
  assert.ok(!card.vis);
  f.set(false);
  assert.ok(orb.dead && card.dead);
  assert.deepEqual(modes.at(-1), { on: false, hidden: false });
  f.stop();
});

test('without a voice, or locked, nothing floats; hidden with its cross, opening Scorpion is still told', () => {
  const { f, all, modes } = setup();
  f.set(true, { hidden: true });
  f.report({ on: false });
  assert.equal(all.length, 0);
  f.set(false, { hidden: true });
  f.set(false, { hidden: false });
  assert.deepEqual(modes.slice(1), [{ on: false, hidden: true }, { on: false, hidden: false }]);
});

test('out of sight the microphone opens by itself only for the wake word', () => {
  const sys = read('src/renderer/orb-system.js');
  assert.match(sys, /S\.settings\.wakeWord \|\| \(voiceOnly\(\) && !IX\.quiet\)/);
  assert.match(read('src/renderer/app.js'), /\(!IX\.quiet \|\| S\.settings\.wakeWord\)/);
  assert.match(sys, /!IX\.open \|\| IX\.floating \|\| S\.settings\.orbApps === false\) return;/); // apps never open inside a hidden window
});

test('the page may load the 3D library, and Scorpion OS keeps both windows on top', () => {
  const html = read('src/renderer/orb-float.html');
  const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1];
  assert.ok(html.includes(`'sha256-${crypto.createHash('sha256').update(map).digest('base64')}'`));
  const rc = read('os/rootfs/usr/share/scorpion/labwc/rc.xml');
  assert.match(rc, /<windowRule title="Scorpion voice\*"[^>]*ignoreFocusRequest="yes">\s*<action name="ToggleAlwaysOnTop" \/>/);
  assert.match(read('src/main/orb-float.js'), /const TITLE = 'Scorpion voice';/);
  assert.match(read('src/main/flavor.js'), /orbFloat: false/); // Scorpion Voice is a floating orb already
});

test("on Scorpion OS's desktop the orb is there unless Scorpion's window is in use", () => {
  assert.equal(floatWanted({ desktop: true, hidden: true }), true);
  assert.equal(floatWanted({ desktop: true, focused: true }), false);
  assert.equal(floatWanted({ desktop: true, hidden: true, dismissed: true }), true, 'it has no hide button there');
  assert.equal(floatWanted({ desktop: true, hidden: true, enabled: false }), false);
  assert.equal(cardShows({ panel: true }), true);
  assert.equal(floatWanted({ desktop: true, hidden: true, installing: true }), false, 'nothing floats over the installer');
});

test("on Scorpion OS's desktop the assistant is a bar at the bottom centre that stays put", async () => {
  const { barBounds, cardAbove } = await import('../src/shared/orb-float.js');
  const b = barBounds(AREA);
  assert.equal(b.x + b.width / 2, AREA.x + AREA.width / 2);
  assert.equal(b.y + b.height, AREA.y + AREA.height);
  assert.equal(barBounds(AREA, 96).y, b.y - 96);
  const c = cardAbove(b, 200, AREA);
  assert.ok(c.y + c.height <= b.y + 10 && c.y >= AREA.y);
  const away = barBounds(AREA, 0, true); // collapsed: only the handle, still at the bottom centre
  assert.equal(away.y + away.height, AREA.y + AREA.height);
  assert.ok(away.height < b.height && away.width < b.width);
});

test("the bar goes back to the bottom after it is shut and opened, wherever the window manager put it", () => {
  let orb;
  class Win {
    constructor(o) { this.b = { x: 0, y: 0, width: o.width, height: o.height }; this.vis = false; this.webContents = { on() {}, isLoading: () => false, send() {} }; orb ||= this; }
    loadURL() { return Promise.resolve(); } on() {} setVisibleOnAllWorkspaces() {} moveTop() {} focus() {} isFocused() { return false; }
    isDestroyed() { return false; } isVisible() { return this.vis; } showInactive() { this.vis = true; } hide() { this.vis = false; }
    getBounds() { return { ...this.b }; } setBounds(b) { this.b = { ...b }; } destroy() {}
  }
  const bounds = { x: 0, y: 0, width: 1280, height: 800 };
  const display = { bounds, workArea: bounds };
  const f = createOrbFloat({ BrowserWindow: Win, preload: 'p', desktop: true, getSaved: () => null, save() {}, onMode() {},
    screen: { getPrimaryDisplay: () => display, getDisplayMatching: () => display, getDisplayNearestPoint: () => display } });
  f.set(true, { hidden: true });
  f.report({ on: true, state: 'standby' });
  const docked = orb.getBounds();
  assert.equal(docked.y + docked.height, 800);
  f.collapse(true);
  orb.b = { ...orb.b, y: 350 }; // put in the middle of the screen
  f.collapse(false);
  assert.deepEqual(orb.getBounds(), docked);
  f.stop();
});

test('on a big screen the bar and its window grow with the interface size, and stay at the bottom', () => {
  let orb;
  class Win {
    constructor(o) { this.b = { x: 0, y: 0, width: o.width, height: o.height }; this.vis = false; this.webContents = { on() {}, isLoading: () => false, send() {} }; orb ||= this; }
    loadURL() { return Promise.resolve(); } on() {} setVisibleOnAllWorkspaces() {} moveTop() {} focus() {} isFocused() { return false; }
    isDestroyed() { return false; } isVisible() { return this.vis; } showInactive() { this.vis = true; } hide() { this.vis = false; }
    getBounds() { return { ...this.b }; } setBounds(b) { this.b = { ...b }; } destroy() {}
  }
  const bounds = { x: 0, y: 0, width: 1920, height: 1200 };
  const display = { bounds, workArea: bounds };
  const f = createOrbFloat({ BrowserWindow: Win, preload: 'p', desktop: true, zoom: () => 1.5, getSaved: () => null, save() {}, onMode() {},
    screen: { getPrimaryDisplay: () => display, getDisplayMatching: () => display, getDisplayNearestPoint: () => display } });
  f.set(true, { hidden: true });
  f.report({ on: true, state: 'standby' });
  assert.deepEqual(orb.getBounds(), { x: 555, y: 1062, width: 810, height: 138 });
  f.stop();
});
