import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { autoStopDue, autoStopMinutes, AUTO_STOP_MINUTES } from '../src/shared/auto-stop.js';
import { cleanGlow, createListenGlow } from '../src/main/listen-glow.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits for it to happen instead of a fixed time: a busy build computer can stall for longer than any short wait.
const until = async (f) => { for (let i = 0; i < 500 && !f(); i++) await sleep(10); };

test('auto stop: off by default, and only after that many minutes without being talked to', () => {
  const at = (o) => autoStopDue({ minutes: 5, lastUse: 0, now: 5 * 60000, ...o });
  assert.equal(at({}), true);
  assert.equal(at({ now: 5 * 60000 - 1 }), false);
  assert.equal(at({ minutes: 0, now: 1e12 }), false);
  assert.equal(at({ minutes: undefined, now: 1e12 }), false);
  assert.equal(at({ muted: true }), false);
  for (const state of ['thinking', 'speaking', 'acting', 'waiting']) assert.equal(at({ state }), false, state);
  assert.equal(at({ state: 'listening' }), true, 'an open microphone that hears nothing is not use');
  assert.equal(autoStopMinutes('10'), 10);
  assert.equal(autoStopMinutes(-3), 0);
  assert.match(read('../src/main/store.js'), /autoStopMin: 0,/);
  const html = read('../src/renderer/index.html');
  const values = [...html.match(/<select id="auto-stop"[\s\S]*?<\/select>/)[0].matchAll(/value="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(values, AUTO_STOP_MINUTES);
});

test('what the page sends for the glow is checked', () => {
  assert.deepEqual(cleanGlow({ on: true, level: 4, color: '#F0A830' }), { on: true, level: 1, color: '#F0A830' });
  assert.deepEqual(cleanGlow({ on: 'yes', level: 'x', color: 'red;}' }), { on: false, level: 0, color: null });
  assert.deepEqual(cleanGlow(null), { on: false, level: 0, color: null });
});

test('the glow lets clicks through, takes no focus, and goes away by itself when the orb goes quiet', async () => {
  const log = [];
  class Win {
    constructor(o) { this.o = o; this.visible = false; this.webContents = { on() {}, setWindowOpenHandler() {}, executeJavaScript: async () => {} }; log.push(this); }
    isDestroyed() { return false; } isVisible() { return this.visible; } showInactive() { this.visible = true; } hide() { this.visible = false; }
    setAlwaysOnTop() {} setIgnoreMouseEvents(v) { this.through = v; } setBounds(b) { this.b = b; } async loadURL() {} destroy() {}
  }
  const screen = { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 10, height: 10 } }), getDisplayMatching: () => ({ bounds: { x: 10, y: 0, width: 20, height: 20 } }) };
  const g = createListenGlow({ BrowserWindow: Win, screen, near: () => ({ x: 12, y: 1, width: 1, height: 1 }), staleMs: 40, fadeMs: 10 });
  await g.update({ on: true, level: 0.5 });
  const w = log[0];
  assert.equal(w.visible, true);
  assert.equal(w.through, true);
  assert.equal(w.o.focusable, false);
  assert.equal(w.b.x, 10, 'on the screen the orb is on');
  await until(() => !w.visible);
  assert.equal(w.visible, false);
  await g.update({ on: true });
  await g.update({ on: false });
  await until(() => !w.visible);
  assert.equal(w.visible, false);
  assert.equal(log.length, 1, 'one window, kept');
  g.close();
});

test('the small orb shows thinking and working differently', () => {
  const css = read('../src/renderer/styles.css');
  assert.match(css, /\[data-state="thinking"\] \.ix-stage::before \{ background: conic-gradient/);
  assert.match(css, /\[data-state="acting"\] \.ix-stage::before,.*border: min\(4px, 1\.82vw\) dashed/);
  assert.match(css, /orb-autostop\.lite-compact \.ix-stage::after \{ content: .*tap to wake/);
});
