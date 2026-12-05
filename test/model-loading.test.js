import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Switching models while chatting (0.1.95): the chat says the model is loading until it is ready, even with the "Please wait" window
// put away, and a message sent meanwhile waits for the new model instead of going to the one being replaced.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const app = read('src/renderer/app.js');
const main = read('src/main/main.js');

test('the chat shows "Loading <model>…" above the message box until the model is ready', () => {
  const src = app.slice(app.indexOf('function modelLoadingText'), app.indexOf('function renderModelLoading'));
  const modelLoadingText = new Function(`${src}; return modelLoadingText;`)();
  assert.equal(modelLoadingText(null), '');
  assert.equal(modelLoadingText({ loading: false, name: 'Qwen' }), '');
  assert.match(modelLoadingText({ loading: true, name: 'Qwen 3 8B' }), /^Loading Qwen 3 8B… You can keep typing: your message is answered once it is ready\.$/);
  assert.match(modelLoadingText({ loading: true, name: 'Qwen', progress: 0.42 }), /^Loading Qwen… 42% /);
  assert.doesNotMatch(modelLoadingText({ loading: true, name: 'Qwen', progress: 1 }), /%/);

  assert.match(read('src/renderer/index.html'), /<div class="composer-box">\s*<div class="model-loading-note hidden" id="model-loading-note" role="status"/);
  assert.match(app, /renderWait\(st\);\s*renderModelLoading\(st\);/, 'every model status updates it');
  assert.match(app, /S\.modelStatus = \{ loading: true, name: modelName\(value\) \};\s*renderModelLoading\(S\.modelStatus\);/, 'at once when a model is picked');
  assert.match(app, /\$\('#ix-model'\)\.textContent = S\.modelStatus\?\.loading \? `· loading /, 'the orb and the humanoid say it too');
});

test('a message sent while a model loads waits for it, and says so', () => {
  assert.match(main, /function loadChat\(\) \{\s*const promise = loadChatNow\(\);[\s\S]*?chatLoading = entry;/);
  assert.match(main, /if \(!voicePath && !source\.remote && chatLoading\) \{ status\('Loading the new model… your message is answered once it is ready\.'\); await chatLoading\.promise\.catch\(\(\) => \{\}\); \}/);
  // It waits before the chat takes a lane, so the load (queued behind running chats) is never held up by it.
  assert.ok(main.indexOf('await chatLoading.promise') < main.indexOf('running.set(threadId, controller)'));
});
