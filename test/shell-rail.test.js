import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import * as shell from '../src/main/shell.js';

// The rail floating on the normal Windows desktop, with stand-in windows: what is made, shown, hidden and where.
const made = [];
class FakeWindow extends EventEmitter {
  constructor(opts) {
    super();
    this.opts = opts; this.visible = false; this.bounds = null; this.sent = []; this.destroyed = false;
    this.webContents = Object.assign(new EventEmitter(), { send: (ch, arg) => this.sent.push([ch, arg]) });
    made.push(this);
  }
  loadURL(u) { this.url = u; setImmediate(() => { this.webContents.emit('did-finish-load'); this.emit('ready-to-show'); }); }
  setAlwaysOnTop() {} setBounds(b) { this.bounds = b; } showInactive() { this.visible = true; } show() { this.visible = true; }
  hide() { this.visible = false; } focus() {} blur() {} moveTop() {} setIgnoreMouseEvents() {} isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit('closed'); }
}
let cursor = { x: 500, y: 400 };
const screen = {
  getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1600, height: 900 }, workArea: { x: 0, y: 0, width: 1600, height: 852 } }),
  getCursorScreenPoint: () => cursor, on() {}, removeListener() {},
};
shell.initShell({ BrowserWindow: FakeWindow, screen, preload: 'p', dataDir: '.', getMainWindow: () => null, showView() {}, getLayout: () => 'orbit', perf: () => 'full' });
const tick = () => new Promise((r) => setTimeout(r, 30));
const opts = { skip: process.platform !== 'win32' && 'the floating rail is Windows only' };

test('nothing floats on the screen while Scorpion is away (no rail asked for): no window at all is made, and there is no wheel window any more', opts, async () => {
  shell.setAway(true); // railAway isn't given: nothing at all is made
  await tick();
  assert.equal(made.length, 0);
  assert.equal(shell.openWheel, undefined, 'the intent wheel is gone');
  shell.setAway(false);
  assert.equal(made.length, 0);
});

test('minimized, the rail floats and hides until the pointer reaches the edge', opts, async () => {
  shell.initShell({ BrowserWindow: FakeWindow, screen, preload: 'p', dataDir: '.', getMainWindow: () => null, showView() {}, getLayout: () => 'orbit', perf: () => 'full', autoHide: () => true, railAway: () => true });
  cursor = { x: 800, y: 400 };
  shell.setAway(true);
  await new Promise((r) => setTimeout(r, 300));
  const rail = made.filter((w) => w.url.endsWith('edge.html')).at(-1);
  assert.ok(rail && rail.visible, 'the rail is up');
  assert.deepEqual(rail.bounds, { x: 1600 - 76, y: 0, width: 76, height: 852 }); // above the Windows taskbar
  assert.deepEqual(rail.sent.at(-1), ['shell:rail', { hidden: true }]);
  cursor = { x: 1599, y: 400 };
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(rail.sent.at(-1), ['shell:rail', { hidden: false }]);
  shell.setAway(false);
  assert.ok(rail.destroyed, 'back: the rail goes');
});

test('the taskbar on any edge: its strip and the room it keeps', () => {
  const base = { x: 0, y: 0, width: 1600, height: 900 };
  assert.deepEqual(shell.railRect(base, 'left', 76), { x: 0, y: 0, width: 76, height: 900 });
  assert.deepEqual(shell.railRect(base, 'right', 76), { x: 1524, y: 0, width: 76, height: 900 });
  assert.deepEqual(shell.railRect(base, 'top', 64), { x: 0, y: 0, width: 1600, height: 64 });
  assert.deepEqual(shell.railRect(base, 'bottom', 64), { x: 0, y: 836, width: 1600, height: 64 });
});

test('the rail on the left: it floats there', opts, async () => {
  shell.initShell({ BrowserWindow: FakeWindow, screen, preload: 'p', dataDir: '.', getMainWindow: () => null, showView() {}, getLayout: () => 'orbit', perf: () => 'full', autoHide: () => true, railAway: () => true, edge: () => 'left' });
  cursor = { x: 800, y: 400 };
  shell.setAway(true);
  await new Promise((r) => setTimeout(r, 300));
  const rail = made.filter((w) => w.url.endsWith('edge.html')).at(-1);
  assert.deepEqual(rail.bounds, { x: 0, y: 0, width: 76, height: 852 });
  assert.equal(shell.railEdge(), 'left');
  assert.deepEqual(shell.taskbarInsets(), { top: 0, right: 0, bottom: 0, left: 0 }); // hiding, it keeps no room
  cursor = { x: 0, y: 400 };
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(rail.sent.at(-1), ['shell:rail', { hidden: false }]);
  shell.setAway(false);
});

test('dragging the taskbar\'s inner edge makes it thicker or thinner, within limits', opts, async () => {
  let kept = null;
  shell.initShell({ BrowserWindow: FakeWindow, screen, preload: 'p', dataDir: '.', getMainWindow: () => null, showView() {}, getLayout: () => 'orbit', perf: () => 'full', autoHide: () => true, railAway: () => true, edge: () => 'right', railSize: () => kept });
  cursor = { x: 800, y: 400 };
  shell.setAway(true);
  await new Promise((r) => setTimeout(r, 300));
  const rail = made.filter((w) => w.url.endsWith('edge.html')).at(-1);
  assert.deepEqual(shell.resizeRail({ phase: 'move', x: 1600 - 120, y: 400 }), { key: 'rail-side', size: 120 });
  assert.deepEqual(rail.bounds, { x: 1480, y: 0, width: 120, height: 852 }); // it follows the pointer
  assert.equal(shell.resizeRail({ phase: 'move', x: 1000, y: 400 }).size, 170); // no thicker than this
  assert.equal(shell.resizeRail({ phase: 'move', x: 1590, y: 400 }).size, 56); // nor thinner
  const end = shell.resizeRail({ phase: 'end', x: 1600 - 100, y: 400 });
  assert.deepEqual(end, { key: 'rail-side', size: 100 });
  kept = end.size; // kept in the settings
  assert.equal(shell.railThickness('right'), 100);
  shell.setAway(false);
});

test('where the shell is expected (Scorpion OS), no rail of our own flashes up while it connects', () => {
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  const src = fs.readFileSync(new URL('../src/main/shell.js', import.meta.url), 'utf8');
  assert.match(main, /hostExpected: \(\) => OS_DESKTOP/);
  assert.match(src, /if \(hostMode \|\| deps\.hostExpected\?\.\(\)\) return;/);
});
