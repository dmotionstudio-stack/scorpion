import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('../src/renderer/index.html');
const app = read('../src/renderer/app.js');
const css = read('../src/renderer/conversation.css');

test('everything you ask with is in the one message box; the top bar has the chat\'s name', () => {
  assert.ok(html.indexOf('themes.css') < html.indexOf('conversation.css'), 'the look comes after the themes');
  const box = html.slice(html.indexOf('<div class="composer-box">'), html.indexOf('</form>', html.indexOf('<div class="composer-box">')));
  for (const id of ['input', 'mode-trigger', 'model-picker', 'thinking-picker', 'mic', 'send', 'stop']) {
    assert.match(box, new RegExp(`id="${id}"`), id);
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} is there once`);
  }
  assert.match(box, /id="send"[^>]*aria-label="Send"/);
  assert.match(html, /<h1 class="chat-title" id="chat-title">/);
});

test('the message box grows with what is typed, and lines up with the conversation', () => {
  assert.match(css, /\.composer \.composer-box textarea \{ flex: none; \}/);
  assert.match(css, /\.messages > \.msg \{ margin-left: auto; margin-right: auto; \}/);
});

test('chats are grouped by calendar day', () => {
  const src = app.slice(app.indexOf('function chatWhen('), app.indexOf('function renderThreads('));
  const chatWhen = new Function(`${src}; return chatWhen;`)();
  const now = new Date(2026, 11, 28, 0, 30).getTime();
  assert.equal(chatWhen(new Date(2026, 11, 28, 0, 5).getTime(), now), 'Today');
  assert.equal(chatWhen(new Date(2026, 11, 27, 23, 50).getTime(), now), 'Yesterday');
  assert.equal(chatWhen(new Date(2026, 11, 22).getTime(), now), 'The last 7 days');
  assert.equal(chatWhen(new Date(2026, 11, 21).getTime(), now), 'Older');
  assert.equal(chatWhen(undefined, now), 'Older');
});

test('the Clean theme is known everywhere a theme is', () => {
  assert.match(app, /id: 'clean'/);
  assert.match(read('../src/main/main.js'), /clean: '#ffffff'/);
  assert.match(read('../src/renderer/themes.css'), /html\[data-theme="clean"\] \{/);
  assert.match(read('../src/renderer/tokens.css'), /html\[data-theme="clean"\]/);
});
