import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zoneFor, timeIn, dateTime, parseDay, convertUnits } from '../src/main/quick-answers.js';
import { controlLabel, inputLabel, createControlOverlay } from '../src/main/control-overlay.js';
import { TOOLS } from '../src/main/tools.js';
import { ORB_TOOLS, QUICK_TOOLS } from '../src/main/agent.js';

// 0.1.96: exact answers worked out at once (time, dates, units), the screen showing when the PC is controlled, and Copy / Edit on
// your own messages.
const NOW = new Date('2026-12-05T11:30:00Z');

test('date_time: the time anywhere, from a city or a zone', () => {
  assert.equal(zoneFor('Paris'), 'Europe/Paris');
  assert.equal(zoneFor('new york'), 'America/New_York');
  assert.equal(zoneFor('in Tokyo'), 'Asia/Tokyo');
  assert.equal(zoneFor('Asia/Kolkata'), 'Asia/Kolkata');
  assert.equal(zoneFor('Atlantis'), null);
  assert.equal(timeIn('Paris', NOW), '12:30 PM on Saturday, December 5, 2026 (Europe/Paris, UTC+1)');
  assert.match(timeIn('New York', NOW), /^6:30 AM on Saturday, December 5, 2026 \(America\/New_York, UTC-5\)$/);
  assert.throws(() => timeIn('Atlantis', NOW), /don't know the time zone of "Atlantis"/);
});

test('date_time: days between dates, a date plus days, a weekday', () => {
  assert.equal(dateTime({ from: '2026-12-05', to: '2026-12-25' }, NOW), 'From Saturday, December 5, 2026 to Friday, December 25, 2026: 20 days (2 weeks and 6 days).');
  assert.equal(dateTime({ date: '2026-12-05', add_days: 100 }, NOW), 'Saturday, December 5, 2026 plus 100 days is Monday, March 15, 2027.');
  assert.equal(dateTime({ date: '2027-01-01' }, NOW), 'Friday, January 1, 2027.');
  assert.match(dateTime({ from: '2027-03-27', to: '2027-03-29' }, NOW), /: 2 days\.$/, 'a clock change in between never shifts a day');
  assert.equal(parseDay('tomorrow', new Date(2026, 11, 5)) - parseDay('today', new Date(2026, 11, 5)), 86400000);
  assert.throws(() => parseDay('2026-02-30'), /isn't a date I can read/);
});

test('convert_units: exact, and refuses a mismatch', () => {
  assert.equal(convertUnits({ value: 5, from: 'mi', to: 'km' }), '5 mi is 8.04672 km');
  assert.equal(convertUnits({ value: 100, from: 'F', to: 'C' }), '100 °F is 37.78 °C');
  assert.equal(convertUnits({ value: 0, from: 'celsius', to: 'K' }), '0 °C is 273.15 K');
  assert.equal(convertUnits({ value: 70, from: 'kg', to: 'pounds' }), '70 kg is 154.3235835 pounds');
  assert.equal(convertUnits({ value: 1, from: 'GiB', to: 'MB' }), '1 GiB is 1073.741824 MB');
  assert.equal(convertUnits({ value: 2, from: 'cups', to: 'ml' }), '2 cups is 473.176473 ml');
  assert.throws(() => convertUnits({ value: 1, from: 'kg', to: 'km' }), /mass[\s\S]*length/);
  assert.throws(() => convertUnits({ value: 1, from: 'C', to: 'kg' }), /only a temperature/);
  assert.throws(() => convertUnits({ value: 1, from: 'furlong', to: 'm' }), /don't know the unit "furlong"/);
});

test('the quick tools are offered everywhere (Chat, Plan, Build and the orb) and the model is told to use them', () => {
  for (const name of ['date_time', 'convert_units']) {
    assert.equal(TOOLS[name].access, 'read');
    assert.ok(TOOLS[name].noWorkspace);
    assert.ok(ORB_TOOLS.has(name) && QUICK_TOOLS.has(name), name);
  }
  assert.ok(QUICK_TOOLS.has('calculator'));
  assert.match(TOOLS.date_time.run({ place: 'London' }), /Europe\/London/);
  assert.match(TOOLS.convert_units.run({ value: 1, from: 'km', to: 'm' }), /1 km is 1000 m/);
  const agent = fs.readFileSync(new URL('../src/main/agent.js', import.meta.url), 'utf8');
  assert.match(agent, /if \(mode === 'chat' && !QUICK_TOOLS\.has\(name\)/);
  assert.match(agent, /EXACT ANSWERS: for the time \(here or anywhere\) or dates use date_time, for unit conversions convert_units, for any arithmetic calculator/);
});

test("the screen says what controls the PC: Scorpion's tools, remote control, the hands", () => {
  assert.equal(controlLabel('open_app', { name: 'Notepad' }), 'opening Notepad');
  assert.equal(controlLabel('close_app', { window: 'Chrome' }), 'closing Chrome');
  assert.equal(controlLabel('switch_window', { window: 'Word' }), 'switching to Word');
  assert.equal(controlLabel('system_control', { action: 'volume_up', amount: 10 }), 'volume up 10');
  assert.equal(controlLabel('open_path', { path: 'C:\\Users\\me\\notes.txt' }), 'opening notes.txt');
  assert.equal(controlLabel('read_file', { path: 'a' }), null, 'reading is not controlling');
  assert.equal(inputLabel({ type: 'click', button: 'left', count: 1 }), 'clicking');
  assert.equal(inputLabel({ type: 'click', button: 'right' }), 'right-clicking');
  assert.equal(inputLabel({ type: 'click', count: 2 }), 'double-clicking');
  assert.equal(inputLabel({ click: 'double' }), 'double-clicking');
  assert.equal(inputLabel({ type: 'key', name: 'Enter' }), 'pressing Enter');
  assert.equal(inputLabel({ type: 'text', text: 'hi' }), 'typing');
  assert.equal(inputLabel({ type: 'move' }), 'moving the pointer');
});

test('the overlay lets clicks through, shows the label and the ripple, and stays off when the setting is off', async () => {
  const made = [];
  class FakeWindow {
    constructor(o) { this.o = o; this.js = []; this.visible = false; made.push(this); this.webContents = { on() {}, setWindowOpenHandler() {}, executeJavaScript: async (s) => { this.js.push(s); } }; }
    setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {} setIgnoreMouseEvents(v) { this.through = v; } setBounds() {}
    loadURL() { return Promise.resolve(); } isDestroyed() { return false; } isVisible() { return this.visible; } showInactive() { this.visible = true; } hide() { this.visible = false; } destroy() {}
  }
  const screen = { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) };
  let on = true;
  const o = createControlOverlay({ BrowserWindow: FakeWindow, screen, enabled: () => on, hideAfterMs: 10 });
  o.tool('open_app', { name: 'Notepad' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(made.length, 1);
  assert.equal(made[0].through, true, 'every click goes through it');
  assert.equal(made[0].o.focusable, false);
  assert.equal(made[0].o.transparent, true);
  assert.match(made[0].js.at(-1), /window\.ev\(\{"text":"Scorpion: opening Notepad","hold":4000\}\)/);
  o.input({ type: 'click', button: 'right', x: 0.5, y: 0.25 }, { who: 'Remote control', nx: 0.5, ny: 0.25 });
  await new Promise((r) => setTimeout(r, 20));
  assert.match(made[0].js.at(-1), /"text":"Remote control: right-clicking","nx":0\.5,"ny":0\.25,"click":"right"/);
  const n = made[0].js.length;
  o.input({ move: { x: 0.5, y: 0.5 } }, { who: 'Your hand', moves: false });
  o.tool('read_file', { path: 'x' });
  on = false;
  o.tool('open_app', { name: 'Paint' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(made[0].js.length, n, "your own hand's moves, reading, and a setting turned off show nothing");
  o.close();

  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(ev\.type === 'tool'\) controlOverlay\(\)\.tool\(ev\.name, ev\.args\);/);
  assert.match(main, /const input = \{ handle: \(c\) => \{ controlOverlay\(\)\.input\(c, \{ who: 'Remote control', nx: c\.x, ny: c\.y \}\); return raw\.handle\(c\); \} \};/);
  assert.match(main, /controlOverlay\(\)\.input\(cmd, \{ who: 'Your hand', moves: false/);
  assert.match(fs.readFileSync(new URL('../src/main/store.js', import.meta.url), 'utf8'), /showControl: true,/);
});

test('your messages have Copy and Edit', () => {
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.match(app, /data-copy-msg="\$\{i\}"[^`]*>Copy<\/button><button[^`]*data-edit-msg="\$\{i\}"[^`]*>Edit<\/button>/);
  assert.match(app, /if \(copy\) \{ navigator\.clipboard\.writeText\(text\)/);
  assert.match(app, /box\.value = text;\s*box\.focus\(\);/, 'Edit puts it in the message box');
  assert.match(fs.readFileSync(new URL('../src/renderer/styles.css', import.meta.url), 'utf8'), /\.msg\.user:hover \.msg-tools/);
});

test('messages sent while Scorpion answers are queued, shown, removable, and sent in turn (0.1.97)', () => {
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /if \(S\.running\.has\(thread\.id\)\) \{ if \(orb\) stopFillers\(\); return; \}/, 'no longer ignored');
  assert.match(app, /S\.queue\.set\(thread\.id, \[\.\.\.queued\(thread\.id\), \{ text, spoken, orb \}\]\);/);
  assert.match(app, /S\.running\.delete\(ev\.threadId\);\s*setTimeout\(\(\) => sendNextQueued\(ev\.threadId\), 0\);/, 'the next goes when an answer ends');
  assert.match(app, /queued\(S\.thread\.id\)\.map\(\(m, i\) => `<div class="msg user queued">/, 'shown under the chat');
  assert.match(app, /data-unqueue="\$\{i\}"/, 'each can be removed');
  assert.match(app, /sendMessage\(next\.text, \{ spoken: next\.spoken, orb: next\.orb, fromQueue: true \}\)/);
  assert.match(app, /if \(!fromQueue\) \{ \$\('#input'\)\.value = '';/, 'what you are typing meanwhile stays');
  assert.match(app, /api\.send\(\{ threadId, text: next\.text \}\)/, 'a chat you left still gets its queued messages');
});
