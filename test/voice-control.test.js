import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseControl, parseOrders, spotOf, spokenKeys } from '../src/shared/voice-mouse.js';
import { createMouse, approveMouse, jxaPath, jxaScroll, path } from '../src/main/mouse-control.js';
import { clickRisk } from '../src/main/screen-control.js';
import { taskLabel, createControlOverlay } from '../src/main/control-overlay.js';
import { createRest } from '../src/shared/rest.js';
import { Speaker } from '../src/renderer/voice.js';

// Scorpion Voice: the mouse, typing and the screens by voice, each step shown, and silence while the computer (or the orb) sleeps.
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('plain spoken orders for the mouse are done at once', () => {
  const p = (t) => parseControl(t);
  assert.deepEqual(p('Scroll down.'), { do: 'mouse', action: 'scroll', direction: 'down', amount: 'normal' });
  assert.deepEqual(p('scroll up a little'), { do: 'mouse', action: 'scroll', direction: 'up', amount: 'little' });
  assert.deepEqual(p('Scroll to the bottom'), { do: 'mouse', action: 'scroll', direction: 'down', amount: 'end' });
  assert.deepEqual(p('scroll down three times'), { do: 'mouse', action: 'scroll', direction: 'down', amount: '3' });
  assert.deepEqual(p('Click.'), { do: 'mouse', action: 'click' });
  assert.deepEqual(p('Scorpion, double click here'), { do: 'mouse', action: 'double_click' });
  assert.deepEqual(p('right-click'), { do: 'mouse', action: 'right_click' });
  assert.deepEqual(p('click on the Save button'), { do: 'mouse', action: 'click', target: 'save' });
  assert.deepEqual(p('click in the middle of the screen'), { do: 'mouse', action: 'click', target: 'middle of the screen' });
  assert.deepEqual(p('Move the mouse to the top right corner'), { do: 'mouse', action: 'move', target: 'to the top right corner' });
  assert.deepEqual(p('move the cursor left a lot'), { do: 'mouse', action: 'move', direction: 'left', amount: 'lot' });
  assert.deepEqual(p('move the mouse down 200 pixels'), { do: 'mouse', action: 'move', direction: 'down', amount: '200' });
  assert.deepEqual(p('move the pointer a little to the right'), { do: 'mouse', action: 'move', direction: 'right', amount: 'little' });
});

test('typing, keys and windows by voice', () => {
  const p = (t) => parseControl(t);
  assert.deepEqual(p('Type Hello World.'), { do: 'type', text: 'Hello World' });
  assert.deepEqual(p('type Hello. How are you?'), { do: 'type', text: 'Hello. How are you?' });
  assert.deepEqual(p('Press Control S'), { do: 'keys', keys: 'ctrl+s' });
  assert.deepEqual(p('press enter'), { do: 'keys', keys: 'enter' });
  assert.deepEqual(p('hit command shift T'), { do: 'keys', keys: 'cmd+shift+t' });
  assert.deepEqual(p('press the page down key'), { do: 'keys', keys: 'pagedown' });
  assert.deepEqual(p('move this window to the other screen'), { do: 'place', where: 'other_screen' });
  assert.deepEqual(p('Move Chrome to the left side'), { do: 'place', where: 'left', window: 'chrome' });
  assert.equal(spokenKeys('the big button'), null);
});

test('what is not one plain order goes to the model', () => {
  for (const t of ['type a letter to my landlord about the heating', 'type hello in Notepad', 'type hello and press enter', 'click Save and then close it', 'click the first result', 'how do I scroll down in Excel', 'move the file to the other folder', 'move my document to the left', 'press the big red button', 'click', 'open Chrome'].filter((x) => x !== 'click')) assert.equal(parseControl(t), null, t);
  assert.equal(parseControl('scroll down', { lang: 'fr' }), null);
});

test('several plain orders in one breath are done one after the other, without the model', () => {
  assert.deepEqual(parseOrders('Open Notepad and type Hello World.'), [{ do: 'open', name: 'Notepad' }, { do: 'type', text: 'Hello World' }]);
  assert.deepEqual(parseOrders('In Practice Window, click Save, then right-click Share, then scroll down'), [
    { do: 'mouse', action: 'click', target: 'save', window: 'Practice' }, { do: 'mouse', action: 'right_click', target: 'share', window: 'Practice' }, { do: 'mouse', action: 'scroll', direction: 'down', amount: 'normal', window: 'Practice' }]);
  assert.deepEqual(parseOrders('type hello and press enter'), [{ do: 'type', text: 'hello' }, { do: 'keys', keys: 'enter' }]);
  assert.deepEqual(parseOrders('scroll down in Chrome'), [{ do: 'mouse', action: 'scroll', direction: 'down', amount: 'normal', window: 'Chrome' }]);
  assert.deepEqual(parseOrders('type salt and pepper'), [{ do: 'type', text: 'salt and pepper' }]);
  assert.equal(parseOrders('click in the middle of the screen').length, 1);
  for (const t of ['open Chrome', 'open Notepad and write a poem about rain', 'click Save and tell me what happened', 'open my report file and scroll down', 'type hello in Notepad', 'what is the weather', 'move the file to the other folder']) assert.equal(parseOrders(t), null, t);
  assert.equal(parseOrders('scroll down', { lang: 'es' }), null);
});

test('places on the screen', () => {
  assert.deepEqual(spotOf('the center of the screen'), { nx: 0.5, ny: 0.5 });
  assert.deepEqual(spotOf('upper left corner'), { nx: 0.06, ny: 0.06 });
  assert.deepEqual(spotOf('30% 60%'), { nx: 0.3, ny: 0.6 });
  assert.deepEqual(spotOf(''), { here: true });
  assert.deepEqual(spotOf('the other screen'), { other: true });
  assert.equal(spotOf('Save'), null);
  assert.equal(spotOf('200% 10%'), null);
});

function hand({ at = { x: 500, y: 400 }, under = 'Document', own = [], two = false, mac = false } = {}) {
  const log = [], osa = [], shown = [];
  const one = { x: 0, y: 0, width: 1000, height: 800, work: { x: 0, y: 20, width: 1000, height: 760 } };
  const screens = () => (two ? [one, { x: 1000, y: 0, width: 2000, height: 1000, work: { x: 1000, y: 20, width: 2000, height: 960 } }] : [one]);
  const screen = {
    clickRisk, locate: async () => ({ x: 100, y: 50 }), frontApp: async () => ({ title: 'Notepad', pid: 9 }), frontCenter: async () => ({ x: 300, y: 300 }),
    clickControl: async (name, o) => { log.push(['control', name, o.button, o.double]); return { clicked: `Button | ${name}`, front: { title: 'Notepad' }, at: { x: 1, y: 2 } }; },
  };
  const m = createMouse({ screens, cursor: () => at, own: () => own, shown: (c) => shown.push(c.type), mac, call: async (...a) => { log.push(a); return ''; }, osa: async (a) => { osa.push(a); return 'ok'; }, screen, underPoint: mac ? null : async () => under, wait: async () => {} });
  return { m, log, osa, shown };
}

test('the mouse on Windows: click, move, scroll, drag, and each is shown', async () => {
  const h = hand();
  assert.equal(await h.m.act({ action: 'double_click' }), 'Double-clicked.');
  assert.deepEqual(h.log.at(-1), ['click', 500, 400, 0, 2]);
  await h.m.act({ action: 'move', target: 'top left' });
  assert.deepEqual(h.log.at(-1), ['move', 60, 48]);
  await h.m.act({ action: 'move', direction: 'right', amount: '5000' });
  assert.deepEqual(h.log.at(-1), ['move', 998, 400], 'never off the screen');
  await h.m.act({ action: 'scroll', direction: 'down' });
  assert.deepEqual(h.log.at(-1), ['wheel', 500, 400, -5, 0]);
  await h.m.act({ action: 'scroll', direction: 'right', amount: 'little' });
  assert.deepEqual(h.log.at(-1), ['hwheel', 500, 400, 2]);
  await h.m.act({ action: 'drag', target: 'Photo', to: 'center' });
  const names = h.log.map((x) => x[0]);
  assert.ok(names.lastIndexOf('down') < names.lastIndexOf('up'));
  assert.deepEqual(h.log.at(-1), ['up', 500, 400]);
  assert.deepEqual([...new Set(h.shown)], ['click', 'move', 'wheel', 'down']);
  await assert.rejects(h.m.act({ action: 'move', target: 'the other screen' }), /Only one screen/);
  const two = hand({ two: true });
  await two.m.act({ action: 'move', target: 'the other screen' });
  assert.deepEqual(two.log.at(-1), ['move', 2000, 500]);
  await two.m.place('other_screen');
  assert.deepEqual(two.log.at(-1), ['key', 39, 28]);
});

test('the mouse never clicks something risky unasked, and never Scorpion itself', async () => {
  const h = hand({ under: 'Delete' });
  await assert.rejects(h.m.act({ action: 'click' }), (e) => e.risk === 'Delete');
  await assert.rejects(h.m.act({ action: 'click', target: 'Send' }), (e) => e.risk === 'Send');
  assert.deepEqual(h.log, [], 'nothing was clicked');
  await h.m.act({ action: 'click', confirmed: true });
  assert.equal(h.log.at(-1)[0], 'click');
  await assert.rejects(hand({ under: null }).m.act({ action: 'click' }), (e) => Boolean(e.risk), 'what can not be read counts as risky');
  await assert.rejects(hand({ under: 'Recycle Bin' }).m.act({ action: 'drag', target: 'center', to: 'bottom' }), (e) => e.risk === 'Recycle Bin');
  const orb = hand({ own: [{ x: 400, y: 300, width: 200, height: 200 }] });
  await assert.rejects(orb.m.act({ action: 'click', confirmed: true }), /Scorpion itself/);
  await orb.m.act({ action: 'scroll', direction: 'down' });
  assert.deepEqual(orb.log.at(-1), ['wheel', 300, 300, -5, 0], 'the app behind the orb scrolls');
  assert.equal(approveMouse({ action: 'click', target: 'Delete' }, false), 'always');
  assert.equal(approveMouse({ action: 'click', target: 'center' }, false), true);
  assert.equal(approveMouse({ action: 'click', target: 'center' }, true), 'always', 'a Mac can not read what is under a spot');
  assert.equal(approveMouse({ action: 'drag', target: 'Photo', to: 'Trash' }, true), 'always');
  assert.equal(approveMouse({ action: 'scroll' }, true), true);
  // a short name that only partly matches a risky control
  assert.match(read('../src/main/screen-control.js'), /'RISK\\t' \+ \$pick\[0\]\.name/);
  assert.match(read('../src/main/mac-screen.js'), /return \{ risky: hit\.name \}/);
});

test('the mouse on a Mac: scripts with numbers only', async () => {
  const h = hand({ mac: true });
  await h.m.act({ action: 'scroll', direction: 'up' });
  assert.match(h.osa.at(-1)[3], /kCGScrollEventUnitLine, 2, 15, 0\)/);
  await h.m.act({ action: 'right_click' });
  assert.match(h.osa.at(-1)[3], /kCGEventRightMouseDown/);
  await h.m.place('left', 'Notes');
  assert.deepEqual(h.osa.at(-1).slice(4), ['9', '0', '20', '500', '760']);
  for (const s of [jxaScroll(1, 2, 3, 0), jxaPath(path({ x: 0, y: 0 }, { x: 9, y: 9 }), { drag: { x: 0, y: 0 } })]) assert.doesNotThrow(() => new Function(s));
  assert.match(jxaPath([{ x: 1, y: 1 }], { drag: { x: 0, y: 0 } }), /LeftMouseDown[\s\S]*LeftMouseDragged[\s\S]*LeftMouseUp/);
  assert.doesNotMatch(jxaScroll('1;evil', 2, 3, 0), /evil/);
});

test('each step of a task is shown while it happens', async () => {
  assert.equal(taskLabel('screen_click', { name: 'Save', window: 'Word' }), 'clicking Save in Word');
  assert.equal(taskLabel('screen_type', { text: 'hello' }), 'typing "hello"');
  assert.equal(taskLabel('screen_mouse', { action: 'scroll', direction: 'down' }), 'scrolling down');
  assert.equal(taskLabel('screen_mouse', { action: 'move', target: 'center' }), 'moving the mouse to center');
  assert.equal(taskLabel('open_app', { name: 'Notepad' }), 'opening Notepad');
  assert.equal(taskLabel('calculator', {}), null);
  const js = [], keys = [];
  class FakeWindow {
    constructor() { this.webContents = { on() {}, setWindowOpenHandler() {}, executeJavaScript: async (s) => { js.push(s); } }; }
    setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {} setIgnoreMouseEvents() {} setBounds() {} loadURL() { return Promise.resolve(); }
    isDestroyed() { return this.gone; } isVisible() { return true; } showInactive() {} hide() {} destroy() { this.gone = true; }
  }
  const screen = { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 100, height: 100 } }) };
  const o = createControlOverlay({ BrowserWindow: FakeWindow, screen, stopKey: 'KEY', onTask: (on) => keys.push(on) });
  const last = async () => { await new Promise((r) => setTimeout(r, 5)); return JSON.parse(js.at(-1).slice('window.task('.length, -1)); };
  o.task.step('1', 'calculator', {});
  assert.deepEqual(keys, [], 'a task that only answers shows nothing');
  o.task.step('1', 'open_app', { name: 'Notepad' });
  o.task.result('1', true);
  o.task.plan([{ title: 'Open Notepad', status: 'done' }, { title: 'Write', status: 'todo' }]);
  o.task.step('2', 'screen_type', { text: 'hi' });
  o.task.asking('2', true);
  let t = await last();
  assert.equal(t.title, 'Step 2 of 2: Write');
  assert.deepEqual(t.steps, [{ text: 'Opening Notepad', state: 'done' }, { text: 'Typing "hi"', state: 'ask' }]);
  assert.equal(t.foot, 'KEY stops it');
  o.task.asking('2', false);
  o.task.end({ stopped: true });
  t = await last();
  assert.equal(t.title, 'Stopped');
  assert.equal(t.steps[1].state, 'bad');
  assert.deepEqual(keys, [true, false], 'the stop key is only held while the task runs');
  o.close();
});

test('resting: asleep, locked and screen off overlap, and it wakes when the last one ends', () => {
  const seen = [];
  const r = createRest((on) => seen.push(on));
  r.begin('screen'); r.begin('locked'); r.begin('asleep');
  r.end('asleep');
  assert.equal(r.on, true, 'a Mac that wakes for a moment in the night stays quiet: it is still locked');
  r.end('screen');
  r.end('locked');
  r.begin('screen'); r.begin('locked'); r.end('locked');
  assert.deepEqual(seen, [true, false, true, false], 'signing in ends them all');
});

test('asleep, nothing is spoken, and a reply that went by is not picked up in the middle', async () => {
  const said = [];
  let quiet = false;
  const s = new Speaker(async (t) => { said.push(t.trim()); return null; });
  s.quiet = () => quiet;
  quiet = true;
  s.feed('This is the first sentence of a long answer. ');
  quiet = false;
  s.feed('And this is the second sentence of the answer. ');
  s.flush();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(said, []);
  s.say('Awake again.');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(said, ['Awake again.']);
});

test('sleep and spoken orders are wired up on both systems', () => {
  const main = read('../src/main/main.js'), app = read('../src/renderer/app.js'), orb = read('../src/renderer/orb-system.js');
  for (const e of ['suspend', 'resume', 'lock-screen', 'unlock-screen']) assert.ok(main.includes(`powerMonitor.on('${e}'`), e);
  assert.match(main, /NSWorkspaceScreensDidSleepNotification/);
  assert.match(main, /if \(LITE\) watchRest\(\);/);
  assert.match(main, /\n  setUpMouse\(\);/, "the mouse is set up in Scorpion as well as in Voice");
  assert.match(app, /if \(V\.starting \|\| quietNow\(\)\) return;/, 'the microphone does not open while asleep');
  assert.match(app, /if \(quietNow\(\) \|\| V\.onText !== onText\) recorder\.stop\(\);/, 'nor stay open when sleep came while it was opening');
  assert.match(orb, /function quieten\(\) \{[\s\S]*?ctx\.hush\?\.\(\);/);
  const mute = orb.slice(orb.indexOf('function toggleMute'), orb.indexOf('function quieten'));
  assert.doesNotMatch(mute, /ix-talk/, 'going to sleep does not send what was just said');
  assert.match(orb, /!O\.muted && !O\.resting/);
});
