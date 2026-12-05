import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speakable, cleanTranscript, voiceStatus } from '../src/main/voice.js';
import { nextCut } from '../src/renderer/voice.js';

test('replies are read without Markdown or code', () => {
  assert.equal(speakable('## Result\n**Total:** `5,150` — see [the docs](https://x.y).'), 'Result Total: 5,150 — see the docs.');
  assert.equal(speakable('Run this:\n```js\nconsole.log(1)\n```\nDone.'), 'Run this: (code shown on screen) Done.');
  assert.equal(speakable('<think>hmm</think>Hello'), 'Hello');
  assert.equal(speakable('- one\n- two'), 'one two');
});

test('silence and noise transcripts count as nothing', () => {
  assert.equal(cleanTranscript(' [BLANK_AUDIO] '), '');
  assert.equal(cleanTranscript('(music)'), '');
  assert.equal(cleanTranscript(' ... '), '');
  assert.equal(cleanTranscript(' What time is it? '), 'What time is it?');
});

test('streamed replies are spoken in whole sentences', () => {
  const first = 'Hello there, this is the first sentence. And a second';
  assert.equal(first.slice(0, nextCut(first)), 'Hello there, this is the first sentence. ');
  assert.equal(nextCut('1. Item'), -1); // too short to speak alone
  assert.equal(nextCut('Code: ```js\nconst a = 1.5;\n'), -1); // wait for the block to close
  assert.equal(nextCut('Para one\n\nPara two'), 'Para one\n\n'.length);
});

test('voice is reported as not installed before the download', () => {
  const s = voiceStatus();
  assert.equal(s.installed, false);
  assert.ok(s.voices.some((v) => v.id === 'af_heart'));
  for (const id of ['en', 'fr', 'ht', 'es']) assert.ok(s.languages.some((l) => l.id === id), id);
  assert.equal(s.languages.find((l) => l.id === 'fr').voiceReady, false); // French voice is its own download
});

test('silent recordings are not sent to Whisper', async () => {
  const { loudness, transcribe } = await import('../src/main/voice.js');
  assert.equal(loudness(new Float32Array(16000)), 0);
  assert.ok(loudness(Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 5) * 0.1)) > 0.05);
  // Voice must be installed before anything is transcribed.
  await assert.rejects(() => transcribe(new Float32Array(16000)), /not installed/);
});

test('languages: old setting names still work, and every language has a voice plan', async () => {
  const { languageOf, LANGUAGES } = await import('../src/main/voice.js');
  assert.equal(languageOf('english').id, 'en');
  assert.equal(languageOf('french').id, 'fr');
  assert.equal(languageOf('nonsense').id, 'en');
  assert.equal(languageOf('ht').native, 'Kreyòl ayisyen');
  for (const l of LANGUAGES) assert.ok(['kokoro', 'system'].includes(l.speech) || /^[a-z]{3}$/.test(l.speech), l.id);
});

test('the first piece of a reply is cut early so speech starts sooner', () => {
  const t = 'Bonjour, je vais bien merci, et vous aujourd hui';
  assert.equal(nextCut(t), -1);
  assert.equal(t.slice(0, nextCut(t, true)), 'Bonjour, je vais bien merci, ');
});

test('the faster voice: offered once the voice is installed, and only counted when it has fully downloaded and loaded', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { initVoice, voiceStatus, fastReady, FAST_VOICE_BYTES } = await import('../src/main/voice.js');
  const models = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-fastvoice-'));
  const dir = path.join(models, 'voice');
  const k = path.join(dir, 'onnx-community', 'Kokoro-82M-v1.0-ONNX');
  fs.mkdirSync(path.join(k, 'onnx'), { recursive: true });
  initVoice(models);
  assert.equal(fastReady(), false);
  assert.equal(voiceStatus().fast, false);
  assert.equal(voiceStatus().fastBytes, FAST_VOICE_BYTES);
  // a model file with no marker is a download that may have been cut off: not used
  fs.writeFileSync(path.join(k, 'onnx', 'model.onnx'), 'partial');
  assert.equal(fastReady(), false);
  fs.writeFileSync(path.join(dir, 'fast-voice.json'), '{}');
  assert.equal(fastReady(), true);
  // the marker without the file is not enough either
  fs.rmSync(path.join(k, 'onnx', 'model.onnx'));
  assert.equal(fastReady(), false);
});

test('Stop answers what you had said: the recorder tells whether it heard you, and the Talk/Stop button sends it (0.1.94)', async () => {
  const { Recorder } = await import('../src/renderer/voice.js');
  let node = null;
  const fakeNode = () => ({ connect() {}, frequency: {}, Q: {} });
  globalThis.AudioContext = class { createMediaStreamSource() { return fakeNode(); } createBiquadFilter() { return fakeNode(); } createScriptProcessor() { node = fakeNode(); return node; } close() { return Promise.resolve(); } };
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [{ muted: false }], getTracks: () => [{ stop() {} }] }) } }, configurable: true });
  const frame = (amp) => ({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(amp) } });
  const r = new Recorder();
  await r.start({ vad: true, voiceFocus: false, onEnd() {} });
  for (let i = 0; i < 4; i += 1) node.onaudioprocess(frame(0.001)); // the room
  assert.equal(r.heard, false);
  node.onaudioprocess(frame(0.2)); // you start talking
  assert.equal(r.heard, true);
  assert.ok(r.stop().length > 0);
  await r.start({ vad: true, voiceFocus: false, onEnd() {} });
  assert.equal(r.heard, false, 'each turn starts unheard');
  r.stop();

  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('#ix-talk'\)\.onclick = \(\) => \(V\.talk \? endTalk\(\) : startTalk\(\)\)/, "the orb's and the humanoid's Stop");
  assert.match(app, /if \(V\.talk\) \{ endTalk\(\); return; \}/, "the chat's conversation button");
  const end = app.slice(app.indexOf('function endTalk()'), app.indexOf('function endTalk()') + 1200);
  assert.match(end, /const said = recorder\.active && recorder\.heard;/);
  assert.match(end, /if \(!said && !\(V\.transcribing && V\.onText\)\) \{ stopTalk\(\); return; \}/, 'nothing said: it just stops');
  assert.match(end, /V\.onText = answer;/, 'a transcript on its way is answered, not dropped');
  assert.match(end, /if \(said\) heard\(recorder\.stop\(\), null\);/);
  assert.match(end, /V\.wakeTurn = true; sendMessage\(text, \{ spoken: true, orb: IX\.open \}\)/, 'the answer is spoken');
});
