import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { createAppWindows, folderOf, folderPage } from '../src/main/app-windows.js';
import { canDrop, clickSelect, crumbsOf, parentOf, shownItems, titleOf } from '../src/renderer/folder-core.js';

function fakes() {
  const made = [];
  class Win {
    constructor(o) { this.o = o; this.on_ = {}; this.gone = false; this.webContents = { getURL: () => this.url, on() {}, setWindowOpenHandler() {}, send: (c) => (this.sent = c) }; made.push(this); }
    loadURL(u) { this.url = u; return Promise.resolve(); }
    on(e, f) { (this.on_[e] ||= []).push(f); }
    once() {} removeMenu() {} show() { this.shown = true; } focus() {} restore() {} isMinimized() { return false; }
    isDestroyed() { return this.gone; }
    getTitle() { return this.o.title; }
    destroy() { this.gone = true; for (const f of this.on_.closed || []) f(); }
  }
  const windows = createAppWindows({ BrowserWindow: Win, screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1280, height: 800 } }) }, preload: 'p' });
  return { windows, made };
}

test('each folder gets a window of its own, and the same one is brought forward again', () => {
  const { windows, made } = fakes();
  const a = windows.openFolder('/home/s/Downloads');
  windows.openFolder('/home/s/Documents');
  assert.equal(made.length, 2);
  assert.equal(windows.openFolder('/home/s/Downloads'), a);
  assert.equal(made.length, 2);
  windows.openFolder('/home/s/Downloads', { fresh: true });
  assert.equal(made.length, 3);
  a.destroy();
  assert.equal(windows.all().length, 2);
  assert.equal(folderOf(folderPage('/home/s/My files #1')), '/home/s/My files #1');
});

test('the Orb is one window, and closing all leaves none', () => {
  const { windows, made } = fakes();
  const orb = windows.openOrb();
  assert.equal(windows.openOrb(), orb);
  assert.equal(made.length, 1);
  assert.match(orb.url, /orb-app\.html$/);
  windows.close();
  assert.equal(windows.all().length, 0);
});

test('a folder window: path, sorting, selecting and dropping', () => {
  const places = { home: '/home/s', trash: '/home/s/.local/share/Trash/files' };
  assert.deepEqual(crumbsOf('/home/s/Documents/Work', places).map((c) => c.path), ['/home/s', '/home/s/Documents', '/home/s/Documents/Work']);
  assert.deepEqual(crumbsOf('/media/usb', places).map((c) => c.name), ['/', 'media', 'usb']);
  assert.equal(titleOf(places.trash, places), 'Recycle Bin');
  assert.equal(titleOf('/home/s', places), 'Home');
  assert.equal(parentOf('/home'), '/');
  assert.equal(parentOf('/'), '');
  const items = [{ name: 'b.txt', path: '/b', size: 1 }, { name: 'a.txt', path: '/a', size: 9 }, { name: 'z', path: '/z', dir: true }, { name: '.x', path: '/x', hidden: true }];
  assert.deepEqual(shownItems(items).map((i) => i.name), ['z', 'a.txt', 'b.txt']);
  assert.deepEqual(shownItems(items, { sort: 'size', query: 'txt' }).map((i) => i.name), ['a.txt', 'b.txt']);
  const paths = ['/1', '/2', '/3', '/4'];
  const one = clickSelect(paths, new Set(), '', '/2');
  assert.deepEqual([...clickSelect(paths, one.selected, one.anchor, '/4', { shift: true }).selected], ['/2', '/3', '/4']);
  assert.deepEqual([...clickSelect(paths, one.selected, one.anchor, '/4', { ctrl: true }).selected], ['/2', '/4']);
  assert.equal(canDrop(['/a/b'], '/a/b/c'), false);
  assert.equal(canDrop(['/a/b'], '/a'), false);
  assert.equal(canDrop(['/a/b'], '/d'), true);
});

test('the desktop, Start and the tail have the Orb and the folder windows', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const main = read('src/main/main.js');
  assert.match(main, /name: 'Orb', path: ORB_APP/);
  assert.match(main, /id === ORB_APP\) \{ appWindows\.openOrb\(\)/);
  assert.match(main, /!apps\.includes\(w\)/);
  for (const page of ['folder.html', 'orb-app.html']) for (const [, ref] of read(`src/renderer/${page}`).matchAll(/(?:src|href)="([\w.-]+)"/g)) assert.ok(fs.existsSync(new URL(`../src/renderer/${ref}`, import.meta.url)), ref);
});
