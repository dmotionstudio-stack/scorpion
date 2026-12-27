import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLines, pickText } from '../src/main/screen-text.js';
import { psError } from '../src/main/windows-control.js';
import { ORB_TOOLS, LITE_TOOLS, SCREEN_TOOLS, buildFunctions, buildSystemPrompt } from '../src/main/agent.js';
import { TOOLS } from '../src/main/tools.js';
import { intentsFor, matchSpoken } from '../src/shared/intents.js';
import { initStore } from '../src/main/store.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
initStore(fs.mkdtempSync(path.join(os.tmpdir(), 'screen-use-')));
const SCREEN = process.platform === 'win32' || process.platform === 'darwin';

test('words read from a window keep their places', () => {
  const lines = parseLines('L\t-20 40 50 20 Sign\t40 42 30 18 in\nnoise\nL\t10 100 40 20 Help\nL\tbroken');
  assert.deepEqual(lines.map((l) => l.text), ['Sign in', 'Help']);
  assert.deepEqual(lines[0].words[0], { text: 'Sign', x: -20, y: 40, w: 50, h: 20 });
});

test('a word to click: the exact line wins, whole words only, and two of the same are never guessed', () => {
  const lines = parseLines(['L\t0 0 40 10 Save\t50 0 40 10 your\t100 0 40 10 work', 'L\t0 50 40 10 Save', 'L\t0 90 40 10 Saved\t50 90 40 10 items', 'L\t0 120 40 10 Open', 'L\t0 150 40 10 Open'].join('\n'));
  assert.deepEqual([pickText(lines, 'save').hit.x, pickText(lines, 'save').hit.y], [20, 55]);
  assert.equal(pickText(lines, 'Saved').hit.line, 'Saved items');
  assert.equal(pickText(lines, 'your work').hit.x, 95);
  assert.deepEqual(pickText(lines, 'open').many, ['Open', 'Open']);
  assert.deepEqual(pickText(lines, 'sav'), {});
  assert.deepEqual(pickText(lines, '...'), {});
});

test('what PowerShell says went wrong reaches the model', () => {
  const xml = '#< CLIXML\r\n<Objs Version="1.1.0.1"><S S="Error">No text field is active. Click &quot;Name&quot; first._x000D__x000A_</S><S S="Error">At line:37 char:30_x000D__x000A_</S></Objs>';
  assert.equal(psError(xml), 'No text field is active. Click "Name" first.');
  assert.equal(psError('', 'Command failed: powershell.exe -EncodedCommand AAAA'), 'PowerShell failed');
  assert.equal(psError('Access is denied.\r\nmore'), 'Access is denied.');
});

test("Scorpion's orb can use the screen and show the Preview; Scorpion Voice keeps its own list", () => {
  for (const n of SCREEN_TOOLS) { assert.ok(TOOLS[n], n); assert.ok(ORB_TOOLS.has(n), n); assert.ok(LITE_TOOLS.has(n), n); }
  assert.ok(ORB_TOOLS.has('open_preview') && !LITE_TOOLS.has('open_preview'));
});

const offered = (mode, orb) => Object.keys(buildFunctions({ settings: { mode, fileAccess: 'full', online: false }, agent: null, rag: { hasDocuments: () => false }, streamedText: () => '', requestApproval: async () => true, requestFolderAccess: async () => null, emit() {}, orb, windowsReady: true, contextSize: 65536, services: {} }));
test('the screen tools and the Preview are offered in every mode, but Plan only looks', { skip: !SCREEN }, () => {
  for (const mode of ['chat', 'build']) for (const orb of [false, true]) for (const n of [...SCREEN_TOOLS, 'switch_window', 'open_preview']) assert.ok(offered(mode, orb).includes(n), `${n} in ${mode}${orb ? ' (orb)' : ''}`);
  const plan = offered('plan', false);
  assert.ok(plan.includes('screen_read') && plan.includes('open_preview'));
  for (const n of ['screen_click', 'screen_type', 'screen_keys', 'screen_mouse']) assert.ok(!plan.includes(n), `${n} changes things: not in Plan`);
});

test('the model is told that it can see and use the screen', { skip: !SCREEN }, () => {
  const prompt = (mode, more = {}) => buildSystemPrompt({ mode, fileAccess: 'full' }, { docNames: [], ...more });
  for (const p of [prompt('chat'), prompt('build', { contextSize: 65536 }), prompt('build', { contextSize: 8192 }), prompt('chat', { orb: true, spoken: true })]) { assert.match(p, /THE SCREEN: /); assert.match(p, /screen_read/); }
  assert.doesNotMatch(prompt('plan'), /THE SCREEN: /);
});

test('"switch to preview" and the modes are switched by the person\'s own words', () => {
  const list = intentsFor('win32');
  const said = (t) => matchSpoken(t, list)?.id ?? null;
  assert.equal(said('switch to preview'), 'preview');
  assert.equal(said('Open the preview'), 'preview');
  assert.equal(said('switch to preview mode'), 'preview');
  assert.equal(said('switch to build mode'), 'mode-build');
  assert.equal(said('chat mode'), 'mode-chat');
  assert.equal(said('switch to plan mode'), 'mode-plan');
  assert.equal(said('open chat'), 'chat', 'the chats are still the chats');
  const orb = read('../src/renderer/orb-system.js');
  assert.ok(orb.indexOf("i.id.startsWith('mode-')") < orb.indexOf('if (voiceOnly()) return false; // everything said'), 'before what is said goes to the model');
});

test('typing never presses a button by accident, and a click never lands on what covers the window', () => {
  const s = read('../src/main/screen-control.js'), t = read('../src/main/screen-text.js');
  assert.match(s, /No text field is active\. Click the field first/);
  assert.match(s, /\$\{HITS\(front\.hwnd, hit\.x, hit\.y\)\}/);
  assert.match(t, /Something covers that spot, so I did not click/);
  assert.match(s, /if \(!asked && clickRisk\(/, 'risky words need their own yes, as risky buttons do');
  assert.doesNotMatch(t, /\.Save\([^)]*\.(png|bmp|jpg)|WriteAllBytes/, 'the picture of the screen is never saved');
});
