import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { SCRIPT, parseMacKeys, macKeysRisk, explain } from '../src/main/mac-screen.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('Mac shortcuts are parsed exactly, and anything unknown is refused instead of guessed', () => {
  assert.deepEqual(parseMacKeys('cmd+s'), { using: ['command down'], char: 's', label: 'Cmd+S' });
  assert.deepEqual(parseMacKeys('Command + Shift + T'), { using: ['command down', 'shift down'], char: 't', label: 'Command+Shift+T' });
  assert.equal(parseMacKeys('enter').code, 36);
  assert.equal(parseMacKeys('option+left').code, 123);
  assert.equal(parseMacKeys('cmd+plus').char, '+');
  for (const bad of ['', 'cmd+', 'cmd', 'blah', 'cmd+qq', 's+cmd', 'constructor', 'constructor+a']) assert.throws(() => parseMacKeys(bad), bad);
});

test('Mac shortcuts that quit, close, delete or sign out need their own yes', () => {
  for (const k of ['cmd+q', 'cmd+w', 'cmd+shift+w', 'shift+cmd+q', 'ctrl+cmd+q', 'cmd+delete', 'cmd+backspace', 'cmd+shift+delete', 'cmd+option+esc', 'cmd+d', 'delete', 'del']) assert.equal(macKeysRisk(k), true, k);
  for (const k of ['cmd+s', 'cmd+c', 'cmd+tab', 'enter', 'backspace', 'pagedown', 'cmd+shift+t', 'nonsense']) assert.equal(macKeysRisk(k), false, k);
});

// A pretend app for the script: elements answer the way System Events does (a list of children answers for all of them at once).
function el(p, kids = []) {
  const o = { uiElements: Object.assign([...kids], Object.fromEntries(['role', 'name', 'description', 'subrole', 'value'].map((k) => [k, () => kids.map((c) => c.p[k] ?? null)]))), p, log: [] };
  for (const k of ['role', 'name', 'description', 'subrole', 'value']) o[k] = () => p[k] ?? null;
  o.position = () => [100, 200]; o.size = () => [40, 20];
  o.actions = { byName: (n) => ({ perform: () => { if (p.noPress) throw new Error('no'); o.log.push(n); } }) };
  o.attributes = { byName: (n) => ({ set value(v) { o.log.push(`${n}=${v}`); } }) };
  return o;
}
const listOf = (items) => Object.assign([...items], { name: () => items.map((i) => i.name()) });
function mac({ win, focused = 'AXTextArea', secure = false, noCheck = false, clip = 'old', pid = 7 }) {
  const log = [];
  const item = (name) => { const e = el({ role: 'AXMenuItem', name }); return e; };
  const quit = item('Quit Notes');
  const saveAs = item('Save As\u2026');
  const top = (name, items) => Object.assign(el({ role: 'AXMenuBarItem', name }), { menus: [{ menuItems: listOf(items) }] });
  const bar = listOf([top('Apple', [item('Restart\u2026')]), top('Notes', [quit]), top('File', [saveAs])]);
  const proc = {
    unixId: () => pid, name: () => 'Notes', windows: [win], menuBars: [{ menuBarItems: bar }],
    attributes: { byName: (n) => ({ value: () => { if (n === 'AXFocusedWindow') return win; if (noCheck) throw new Error('no'); return { subrole: () => focused }; } }) },
  };
  const se = { applicationProcesses: { whose: () => [proc] }, keystroke: (t, o) => log.push(o?.using ? `${o.using.join('+')}+${t}` : t), keyCode: (c) => log.push(c) };
  const nil = { isNil: () => true };
  const str = (s) => ({ s, isNil: () => false });
  const pb = { stringForType: () => (clip === null ? nil : str(clip)), types: { count: 1 }, get clearContents() { log.push('clear'); return 1; }, setStringForType: (s) => log.push(`copy:${s.s}`) };
  const $ = Object.assign(str, { IsSecureEventInputEnabled: () => { if (noCheck) throw new Error('no'); return secure; }, NSPasteboard: { generalPasteboard: pb } });
  const ctx = vm.createContext({ $, ObjC: { import() {}, bindFunction() {} }, delay() {}, Application: () => se });
  vm.runInContext(SCRIPT, ctx);
  return { log, saveAs, quit, run: (a) => JSON.parse(ctx.run([JSON.stringify(a)])) };
}
const save = el({ role: 'AXButton', name: 'Save' });
const share = el({ role: 'AXButton', name: '', description: 'Share' });
const row = el({ role: 'AXStaticText', value: 'Shopping list' });
const body = el({ role: 'AXTextArea', name: '' });
const win = el({ role: 'AXWindow', name: 'My notes' }, [
  el({ role: 'AXToolbar' }, [save, share]),
  el({ role: 'AXTable' }, [el({ role: 'AXRow' }, [el({ role: 'AXCell' }, [row])])]),
  el({ role: 'AXStaticText', value: 'just a label' }),
  el({ role: 'AXTextField', subrole: 'AXSecureTextField', name: 'Password' }),
  body,
]);

test('the Mac screen is read: buttons, list items, fields and menus, never a password field', () => {
  const r = mac({ win }).run({ what: 'read' });
  assert.equal(r.title, 'My notes');
  assert.deepEqual(r.rows, ['Button | Save', 'Button | Share', 'Item | Shopping list', 'Edit | (unnamed)', 'Menu | Notes', 'Menu | File']);
});

test('clicking on a Mac: by name, menus by their exact name, never a guess, never in another app', () => {
  const m = mac({ win });
  const click = (name, more) => m.run({ what: 'click', name, pid: 7, plain: true, ...more });
  assert.equal(click('save').clicked, 'Button | Save');
  assert.deepEqual(save.log, ['AXPress']);
  assert.deepEqual(click('shopping').at, [120, 210], 'a list item is clicked with the mouse, in its middle');
  assert.equal(click('Save as').clicked, 'MenuItem | Save As\u2026');
  assert.deepEqual(m.saveAs.log, ['AXPress']);
  assert.equal(click('Notes').clicked, 'Menu | Notes');
  assert.equal(click('Quit').error, 'none', 'part of a menu item is not enough');
  assert.equal(click('Restart').error, 'none', 'the Apple menu is left out');
  assert.equal(click('sha', {}).clicked, 'Button | Share');
  assert.equal(click('s').error, 'many');
  assert.equal(click('Save', { pid: 8 }).error, 'moved');
  assert.deepEqual(m.quit.log, []);
  assert.throws(() => explain({ error: 'many', names: ['Button | A'] }, { name: 'a' }), /Several controls match "a": Button \| A/);
});

test('typing on a Mac: keys, pasting for other letters, and never into a password', () => {
  const type = (text, o) => { const m = mac({ win, ...o }); return [m.run({ what: 'type', text, pid: 7 }), m.log]; };
  assert.deepEqual(type('Hi "you"\nnext\tone'), [{ ok: true }, ['Hi "you"', 36, 'next', 48, 'one']]);
  assert.deepEqual(type('caf\u00e9'), [{ ok: true }, ['clear', 'copy:caf\u00e9', 'command down+v', 'clear', 'copy:old']], 'what was copied before comes back');
  assert.deepEqual(type('caf\u00e9', { clip: null }), [{ error: 'clipboard' }, []], 'a copied picture is never lost');
  assert.deepEqual(type('x', { secure: true }), [{ error: 'password' }, []]);
  assert.deepEqual(type('x', { focused: 'AXSecureTextField' }), [{ error: 'password' }, []]);
  assert.deepEqual(type('x', { noCheck: true }), [{ error: 'unsure' }, []], 'when it cannot tell, it types nothing');
  assert.deepEqual(type('x', { pid: 9 }), [{ error: 'moved' }, []]);
  const m = mac({ win });
  m.run({ what: 'keys', key: parseMacKeys('cmd+s'), pid: 7 });
  assert.deepEqual(m.log, ['command down+s']);
});

test('a real Mac takes the script, and can tell whether a password field is active', { skip: process.platform !== 'darwin' }, () => {
  const out = execFileSync('osascript', ['-l', 'JavaScript', '-e', `${SCRIPT}\nfunction run(argv) { return password(null) + ' ' + JSON.parse(argv[0]).text; }`, JSON.stringify({ text: '-e caf\u00e9 "x"' })], { encoding: 'utf8', timeout: 60000 });
  assert.match(out, /^(yes|no) -e caf\u00e9 "x"\n$/);
});

test('Scorpion Voice offers the screen on Windows and on a Mac alike', () => {
  const screen = read('../src/main/screen-control.js');
  assert.match(screen, /supported = process\.platform === 'win32' \|\| MAC/);
  for (const f of ['read()', 'click(name, front', 'type(s, front)', 'press(k, at)']) assert.ok(screen.includes(`macScreen.${f}`), f);
  assert.doesNotMatch(read('../src/renderer/welcome.js'), /shortcuts \(Windows\)/);
  assert.match(read('../src/main/agent.js'), /this is a Mac: shell commands, brew/);
  assert.match(read('../resources/entitlements.mac.plist'), /automation\.apple-events/);
});
