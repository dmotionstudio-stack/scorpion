import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unfinished, createPusher, MAX_IDLE_PUSHES, MAX_PUSHES } from '../src/main/unfinished.js';
import { runRemoteTurn } from '../src/main/remote.js';

const call = { type: 'functionCall', name: 'browser_open', params: {}, result: 'ok' };

test('a reply that only announces the next step is not the end (the real replies of the chat that kept stopping)', () => {
  for (const t of [
    'I see the Downloads page. Let me navigate there to find the Windows installer link.',
    'The page loaded but I need to scroll down to see the actual download section with links. Let me scroll down.',
    'The page seems to be loading the same content. Let me try scrolling down again or reading more of the page to find the actual download links section.',
    "I'm getting rate-limited by the search engine. Let me try downloading directly from a known reliable mirror - the official CDN that some users use:",
    'Je vais ouvrir la page de téléchargement.', 'Voy a descargar el instalador.', 'Mwen pral telechaje li kounye a.', 'Next, I will run the installer.',
  ]) assert.equal(unfinished([call, t]), 'announced', t);
  // before any tool: only when it is a step, not an answer
  assert.equal(unfinished(["I'll install Stremio on your PC. Let me start by checking what's already installed."]), 'announced');
  assert.equal(unfinished(['Once upon a time a scorpion crossed the desert. I will always remember it.']), null);
  assert.equal(unfinished([call, '']), 'silent');
});

test('a finished answer, a question and an offer are left alone', () => {
  for (const t of [
    'Stremio 4.4.181 is installed. You can open it from the Start menu.', 'It is installed. Let me know if you need anything else.',
    'Which one do you want me to install?', "Done! I'll be here if you need me.", 'Should I open it now?', "If you want, I'll open it.",
    'I could not install it: Windows refused permission.', 'C’est fait. Dites-moi si vous voulez l’ouvrir.', '',
  ]) assert.equal(unfinished([call, t || 'Done.']), null, t);
  assert.equal(unfinished([]), null);
  assert.equal(unfinished(['Here is the code:\n```js\nlet me = 1;\n```']), null);
});

test('it is sent on a few times, not for ever; a tool call starts the count again', () => {
  const p = createPusher();
  const idle = ['Let me open the page.'];
  for (let i = 0; i < MAX_IDLE_PUSHES; i++) assert.match(p.next(idle), /not finished/);
  assert.equal(p.next(idle), null);
  assert.match(p.next([call, 'Let me click Download.'], 1), /not finished/);
  let n = 1 + MAX_IDLE_PUSHES;
  while (p.next([call, 'Let me click it.'], 1)) n++;
  assert.equal(n, MAX_PUSHES);
});

test('another model source goes on too, until the task is done', async () => {
  const sse = (delta) => new Response(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  const tool = (name) => ({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: '{}' } }] });
  const replies = [tool('find'), { content: 'Found it. Let me install it now.' }, tool('install'), { content: 'Stremio is installed.' }];
  const sent = [];
  const done = [];
  const fn = (name) => ({ description: name, params: { type: 'object', properties: {} }, async handler() { done.push(name); return 'ok'; } });
  const history = await runRemoteTurn({
    provider: { baseUrl: 'http://x/v1', model: 'm' }, history: null, systemPrompt: 's', text: 'install stremio on this pc', functions: { find: fn('find'), install: fn('install') },
    onText() {}, onThought() {}, fetchImpl: async (_u, o) => { sent.push(JSON.parse(o.body).messages); return sse(replies.shift()); },
  });
  assert.deepEqual(done, ['find', 'install']);
  assert.match(sent[2].at(-1).content, /not finished/);
  assert.equal(history.at(-1).response.filter((x) => typeof x === 'string').at(-1), 'Stremio is installed.');
});
