import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newLines, describeChange, createScreenCheck } from '../src/main/screen-check.js';

const win = (text, over = {}) => ({ hwnd: '1', title: 'Notes', text, ...over });
test('what is new on a window, whatever the text recognition does with spaces and marks', () => {
  assert.deepEqual(newLines(['File  Edit', 'Hello.'], ['File Edit', 'hello', 'Saved']), ['Saved']);
  assert.deepEqual(newLines(['Row', 'Row'], ['Row', 'Row', 'Row']), ['Row']); // one more of the same
  assert.deepEqual(newLines([], ['---']), []);
});

test('the change in words: new, gone, another window, or nothing', () => {
  assert.match(describeChange(win(['a']), win(['a', 'Saved'])), /New on it: Saved/);
  assert.match(describeChange(win(['a', 'Menu']), win(['a'])), /No longer on it: Menu/);
  assert.match(describeChange(win(['a']), win(['Do you want to save?'], { hwnd: '2', title: 'Notepad' })), /"Notepad" is in front\. It says: Do you want to save\?/);
  assert.match(describeChange(win(['a']), win(['a'])), /Nothing.*changed.*screen_read/);
  assert.match(describeChange(win(['a']), win(['a'], { title: 'Notes *' })), /title is now "Notes \*"/);
  assert.equal(describeChange(win([]), win([])), ''); // nothing could be read: no claim either way
  assert.equal(describeChange(null, win(['a'])), '');
  assert.ok(describeChange(win([]), win(['x'.repeat(5000)])).length < 600);
});

test('a look before and after; the next step starts from the last look, and trouble never stops the step', async () => {
  let shown = ['Name', 'OK']; let looks = 0; let at = 0;
  const wins = [{ hwnd: '1', title: 'Form', process: 'form', pid: 1, active: true }];
  const make = (over = {}) => createScreenCheck({ supported: true, listWindows: async () => wins, matchByName: (n, l) => ({ best: l.find((w) => w.title === n) }), lines: async () => { looks++; return shown.map((text) => ({ text })); }, wait: async () => {}, now: () => at, ...over });
  const c = make();
  const seen = await c.before('Form');
  shown = ['Name', 'OK', 'Thank you'];
  assert.match(await c.after(seen), /New on it: Thank you/);
  assert.equal(looks, 2);
  const second = await c.before('Form');
  assert.equal(looks, 2);
  assert.match(await c.after(second), /Nothing/);
  at = 61_000;
  await c.before('Form');
  assert.equal(looks, 4); // too long ago: looked again
  assert.equal(await c.before('Other'), null);
  const broken = make({ lines: async () => { throw new Error('no text recognition'); } });
  assert.equal(await broken.before('Form'), null);
  assert.equal(await broken.after(null), '');
  assert.equal(await make({ supported: false }).before('Form'), null);
  const s = await c.before('Form'); wins.length = 0;
  assert.match(await c.after(s), /is closed/);
});
