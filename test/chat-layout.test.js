import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// With the Preview (or Plan) open beside the chat, the conversation was squeezed to a sliver and its text wrapped a letter to a line: the
// message column's side padding was a percentage, and a percentage of padding is a percentage of the row it sits in (the chat AND its panels).
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
const rule = (css, selector) => {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `${selector} not found`);
  return css.slice(at, css.indexOf('}', at) + 1);
};

test('the message column centres itself by its own width, not by a percentage of the row with the panels', () => {
  const css = read('src/renderer/styles.css');
  assert.ok(!/%/.test(rule(css, '.messages')), 'padding of .messages must not be a percentage');
  const kids = rule(css, '.messages > *');
  assert.match(kids, /max-width: 820px/);
  assert.match(kids, /margin-left: auto; margin-right: auto/);
});

test('the composer lines up with the chat column when panels are beside the chat (panel-resize sets --side-w)', () => {
  const css = read('src/renderer/styles.css');
  assert.match(css, /\n\.composer \{[^}]*--side-w/); // (there is another, unrelated .composer rule: look at the one with the padding)
  assert.match(css, /body\.sidebar-hidden \.composer \{[^}]*--side-w/);
  const js = read('src/renderer/panel-resize.js');
  assert.match(js, /setProperty\('--side-w', `\$\{L\.stacked \? 0 : L\.dock \+ L\.plan\}px`\)/);
});
