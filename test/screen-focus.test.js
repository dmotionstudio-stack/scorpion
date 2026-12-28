import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFocus, namesOf, ours, isAssistant } from '../src/main/screen-focus.js';
import { createScreenCheck } from '../src/main/screen-check.js';

const w = (hwnd, title, process, over = {}) => ({ hwnd: String(hwnd), title, process, pid: Number(hwnd) * 10, active: false, minimized: false, ...over });
const scorpion = (o) => w(1, 'Scorpion', 'Scorpion', o), claude = (o) => w(2, 'My project - Claude', 'claude', o);
const notepad = (o) => w(3, 'notes.txt - Notepad', 'Notepad', o), chrome = (o) => w(4, 'News - Google Chrome', 'chrome', o);
const front = (...l) => l.map((x, i) => ({ ...x, active: i === 0 }));

test('the request says which app; what lies behind Scorpion is never taken just because it is there', () => {
  const f = createFocus();
  const wins = front(scorpion(), claude(), chrome(), notepad());
  f.begin('write hello in Notepad and save it');
  assert.equal(f.pick(wins).hwnd, '3');
  f.begin('scroll down');
  assert.equal(f.pick(wins).hwnd, '4', 'Claude is skipped');
  f.begin("open the news and don't switch to Claude or notepad");
  assert.equal(f.pick(wins).hwnd, '4');
  f.begin('copy the title from Chrome to Notepad');
  assert.equal(f.pick(wins).hwnd, '4', 'the first one named');
  f.begin('press send in Claude');
  assert.equal(f.pick(wins).hwnd, '2');
  f.begin('click ok');
  assert.throws(() => f.pick(front(scorpion(), claude())), /can't tell which app/);
  assert.throws(() => f.pick(front(scorpion())), /No other app is open/);
});

test('the task stays in its app whatever comes to the front', () => {
  const f = createFocus();
  f.begin('fill in the form');
  let wins = front(notepad(), claude(), chrome());
  f.set(f.pick(wins), wins);
  assert.equal(f.pick(front(claude(), scorpion(), notepad())).hwnd, '3');
  assert.equal(f.pick(front(chrome(), notepad())).hwnd, '3');
  // Its title changed, and the model still uses the old one.
  const saved = { ...notepad(), title: 'final.txt - Notepad' };
  assert.equal(f.pick(front(claude(), saved), 'notes.txt - Notepad').hwnd, '3');
  // A new window of the same app that comes to the front is part of it; one that was already open is not.
  const page = { ...notepad(), hwnd: '9', title: 'Untitled - Notepad' };
  assert.equal(f.pick(front(page, notepad())).hwnd, '9');
  // Closed: said, never replaced by another app.
  assert.throws(() => f.pick(front(claude(), chrome())), /is closed/);
});

test('another app only when a step names it, and another assistant only when the user does', () => {
  const f = createFocus();
  f.begin('write a summary in Notepad');
  const wins = front(scorpion(), claude(), notepad(), chrome());
  f.set(f.pick(wins), wins);
  assert.equal(f.pick(wins, 'chrome').hwnd, '4');
  assert.throws(() => f.pick(wins, 'Claude'), /another assistant.*Notepad/);
  assert.throws(() => f.pick(wins, 'Scorpion'), /Scorpion itself.*Notepad/);
  assert.throws(() => f.pick(wins, 'Photoshop'), /No open window matches.*Notepad/);
  // A title that mentions the app does not beat the app.
  const about = w(7, 'How to use Notepad - Google Chrome', 'chrome');
  f.begin('');
  assert.equal(f.pick(front(about, notepad()), 'Notepad').hwnd, '3');
});

test('the next request: the app in front, or the one used before when Scorpion is in front', () => {
  let at = 0;
  const f = createFocus({ now: () => at });
  f.begin('type hi in Notepad');
  const wins = front(scorpion(), claude(), chrome(), notepad());
  f.set(f.pick(wins), wins);
  f.begin('now save it');
  assert.equal(f.pick(wins).hwnd, '3');
  assert.equal(f.pick(front(chrome(), notepad())).hwnd, '4', 'the person went to another app');
  at = 11 * 60_000;
  assert.equal(f.pick(wins).hwnd, '4', 'too long ago');
});

test('after opening an app the next step waits for its window', () => {
  let at = 0;
  const f = createFocus({ now: () => at });
  f.begin('open notepad and write hello');
  const had = front(scorpion(), claude(), chrome());
  f.expect('Notepad', had);
  assert.deepEqual(f.opened(had), { wait: true });
  const now = front(claude(), scorpion(), notepad());
  assert.equal(f.opened(now).win.hwnd, '3');
  at = 20_000;
  assert.deepEqual(f.opened(had), { late: 'Notepad' });
  f.set(notepad(), now);
  assert.equal(f.opened(now), null);
});

test('Store apps share one program and are still told apart', () => {
  const f = createFocus();
  const calc = w(5, 'Calculator', 'Store app', { pid: 77 }), settings = w(6, 'Settings', 'Store app', { pid: 77 });
  f.begin('add 2 and 2 in calculator');
  const wins = front(settings, calc);
  f.set(f.pick(wins), wins);
  assert.equal(f.pick(wins).hwnd, '5');
  assert.deepEqual(namesOf(calc), ['calculator']);
  assert.ok(ours(scorpion()) && ours(w(8, 'x', 'Scorpion Voice')) && !ours(claude()));
  assert.ok(isAssistant(claude()) && !isAssistant(w(9, 'Claude Monet - Google Chrome', 'chrome')));
});

test('what another app says is not told as the result of a step, unless the step opened it', async () => {
  let wins = front(notepad(), claude());
  const read = [];
  const c = createScreenCheck({ supported: true, listWindows: async () => wins, which: async () => wins.find((x) => x.hwnd === '3'), lines: async (h) => { read.push(h); return [{ text: `words of ${h}` }]; }, wait: async () => {} });
  let seen = await c.before();
  wins = front(claude(), notepad());
  assert.match(await c.after(seen), /Claude" came to the front, but it is not part of the task.*goes back to "notes/);
  assert.ok(!read.includes('2'), 'the other app is not even read');
  seen = await c.before();
  wins = front(chrome(), notepad(), claude());
  assert.match(await c.after(seen), /Chrome" opened in front of it.*give window "News/);
  seen = await c.before();
  wins = front(claude());
  const closed = await c.after(seen);
  assert.match(closed, /is closed.*only if the task needs it/);
  assert.ok(!read.includes('2'));
});

test('keys and clicks check the window once more, and a dialog counts as its app', () => {
  const s = fs.readFileSync(new URL('../src/main/screen-control.js', import.meta.url), 'utf8');
  assert.equal(s.split('${STAY(front)}').length - 1, 3); // click, type, keys
  const cs = fs.readFileSync(new URL('../src/main/win-helper.cs', import.meta.url), 'utf8');
  assert.match(cs, /GetAncestor\(GetForegroundWindow\(\), 3\)/);
  assert.match(fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8'), /screenControl\.beginTask\(displayText\)/);
});

test('"plus" is a plus, not the key that types =', async () => {
  const { parseKeys } = await import('../src/main/screen-control.js');
  assert.equal(parseKeys('plus').key, 0x6b); // the number pad's: the same sign on every keyboard, and Ctrl with it still zooms
  assert.equal(parseKeys('ctrl+minus').key, 0x6d);
});
