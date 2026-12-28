import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as vc from '../src/main/voice-copy.js';
import { fitGraph } from '../src/main/onnx-fit.js';
import { TOOLS } from '../src/main/tools.js';
import { buildFunctions, LITE_TOOLS } from '../src/main/agent.js';
import { AI_MARK, CONSENT, looksReadable, passage, pcm16, readAloud, readWav, speechPieces, trimQuiet, wavHeader, wordsHeard } from '../src/shared/speech-text.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-voicecopy-'));
const out = path.join(dir, 'out');
vc.initVoiceCopy(path.join(dir, 'models'), dir);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const installed = () => { fs.mkdirSync(path.join(dir, 'models', 'voice-copy'), { recursive: true }); fs.writeFileSync(path.join(dir, 'models', 'voice-copy', 'installed.json'), '{}'); };
const tone = (seconds, level = 0.3) => Float32Array.from({ length: 16000 * seconds }, (_, i) => Math.sin(i / 9) * level);
const add = (name, over = {}, hear = null) => { const p = vc.newPassage(); return vc.addVoice({ passageId: p.id, name, pcm: tone(12), ...over }, hear || (async () => p.lines.join(' '))); };

test('the text to read starts with the permission and changes each time', () => {
  const seen = new Set();
  for (let i = 0; i < 30; i++) {
    const p = passage();
    assert.equal(p[0], CONSENT);
    assert.equal(new Set(p).size, 4);
    seen.add(p.slice(1).join());
  }
  assert.ok(seen.size > 10);
  assert.equal(new Set(passage(() => 0.999999)).size, 4);
});

test('reading aloud: a few misheard words are fine, another text or no permission is not', () => {
  const p = passage(() => 0);
  const all = p.join(' ');
  assert.ok(readAloud(p, all));
  assert.ok(readAloud(p, all.replace('Scorpion', 'scorpio').replace('river', 'liver').toUpperCase()));
  assert.ok(!readAloud(p, p.slice(1).join(' ')), 'without the permission');
  assert.ok(!readAloud(p, CONSENT), 'only the permission');
  assert.ok(!readAloud(p, 'Welcome back to the show, today we talk about the news and the weather.'));
  assert.equal(wordsHeard('one two three four', 'four three two one'), 0.25);
});

test('a voice is added only by reading the text aloud, and each text works once', async () => {
  await assert.rejects(vc.addVoice({ passageId: 'x', name: 'Me', pcm: tone(12) }, async () => ''), /no longer valid/);
  await assert.rejects(add(''), /name/);
  await assert.rejects(add('Me', { pcm: tone(3) }), /too short/);
  await assert.rejects(add('Me', { pcm: tone(12, 0.001) }), /too short|too quiet/);
  await assert.rejects(add('Me', { pcm: tone(121) }), /too long/);
  await assert.rejects(add('Me', {}, async () => 'something else entirely'), /did not hear the whole text/);
  assert.equal(vc.listVoices().length, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'voice-copies')), 'a refused recording is not kept');
  const p = vc.newPassage();
  const s = await vc.addVoice({ passageId: p.id, name: '  Me  ', pcm: tone(30) }, async () => p.lines.join(' '));
  assert.deepEqual(s.voices.map((v) => [v.name, v.seconds]), [['Me', 20]]);
  await assert.rejects(vc.addVoice({ passageId: p.id, name: 'Two', pcm: tone(12) }, async () => p.lines.join(' ')), /no longer valid/);
  await assert.rejects(add('me'), /already a voice/);
  assert.equal(vc.findVoice('ME').name, 'Me');
  assert.equal(vc.findVoice('').name, 'Me');
  for (const w of ['copied', 'my copied voice', "the user's own voice"]) assert.equal(vc.findVoice(w).name, 'Me');
  for (const w of ['Анна', '2', 'my boss']) assert.throws(() => vc.findVoice(w), /no voice called/);
  assert.throws(() => vc.findVoice('Obama'), /no voice called Obama.*Me/);
});

test('making a file: never over another one, one at a time, nothing left behind', async () => {
  await assert.rejects(vc.makeSpeech({ text: 'Hi', folder: out }), /not installed/);
  installed();
  let task;
  const run = (t, onProgress) => { task = t; fs.writeFileSync(t.out, 'sound'); onProgress?.({ done: 1, total: 1 }); return { done: Promise.resolve({ seconds: 2 }), stop() {} }; };
  const one = await vc.makeSpeech({ text: '# Hello\n\nSee **scorpionai.tech** or [this](https://x.y).\n```\nrm -rf\n```', name: 'a/b: c', folder: out }, { run });
  assert.equal(path.basename(one.file), 'a b c.wav');
  assert.equal(task.mark, AI_MARK);
  assert.equal(task.pieces.map((p) => p.text).join(' | '), 'Hello | See scorpionai dot tech or this.');
  assert.equal(path.basename((await vc.makeSpeech({ text: 'Hello', name: 'a/b: c', folder: out }, { run })).file), 'a b c (2).wav');
  await assert.rejects(vc.makeSpeech({ text: '  ', folder: out }, { run }), /no text/);
  await assert.rejects(vc.makeSpeech({ text: 'x '.repeat(11000), folder: out }, { run }), /too long/);
  await assert.rejects(vc.makeSpeech({ text: 'Привет, как дела', folder: out }, { run }), /English only/);
  await assert.rejects(vc.makeSpeech({ text: 'Hi', voice: 'Nobody', folder: out }, { run }), /no voice called/);

  // Stop, from the button and from the chat.
  const slow = (t) => { fs.writeFileSync(t.out, 'half'); let end; return { done: new Promise((_, no) => { end = no; }), stop() { end(new Error('killed')); } }; };
  const going = vc.makeSpeech({ text: 'Hi', folder: out }, { run: slow });
  await assert.rejects(vc.makeSpeech({ text: 'Hi', folder: out }, { run }), /already making/);
  vc.stopSpeech();
  await assert.rejects(going, /Stopped/);
  const c = new AbortController();
  const chat = vc.makeSpeech({ text: 'Hi', folder: out }, { run: slow, signal: c.signal });
  c.abort();
  await assert.rejects(chat, /Stopped/);
  await assert.rejects(vc.makeSpeech({ text: 'Hi', folder: out }, { run: () => ({ done: Promise.reject(new Error('no memory')), stop() {} }) }), /no memory/);
  assert.deepEqual(fs.readdirSync(out).sort(), ['a b c (2).wav', 'a b c.wav']);
  assert.equal(vc.voiceCopyStatus().making, false);
});

test('uninstalling keeps the voices; deleting one takes its recording', () => {
  vc.uninstallVoiceCopy();
  assert.equal(vc.voiceCopyStatus().installed, false);
  const [v] = vc.listVoices();
  assert.throws(() => vc.removeVoice('../../settings'), /Unknown voice/);
  assert.equal(vc.removeVoice(v.id).voices.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'voice-copies')), []);
});

test('the download: a damaged file is refused, and nothing counts before it has loaded', async () => {
  for (const [f, size, sum] of vc.FILES) { assert.match(sum, /^[0-9a-f]{64}$/); assert.ok(size > 0, f); }
  const bad = async () => ({ ok: true, body: (async function* () { yield Buffer.from('not it'); })() });
  await assert.rejects(vc.installVoiceCopy(null, { fetchImpl: bad }), /did not arrive whole/);
  await assert.rejects(vc.installVoiceCopy(null, { fetchImpl: async () => ({ ok: false, status: 503 }) }), /503/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'models', 'voice-copy')), []);
  assert.equal(vc.voiceCopyStatus().installed, false);
});

test('a long text becomes pieces the model can say, with nothing lost', () => {
  assert.deepEqual(speechPieces('Pay $3.50 at 3:30 p.m. today. Then go!').map((p) => p.text), ['Pay $3.50 at 3:30 p.m. today. Then go!']);
  const text = `${'This is a sentence of a fair length, with a comma in it. '.repeat(20)}\n\n${'word '.repeat(200)}`;
  const pieces = speechPieces(text);
  assert.ok(pieces.every((p) => p.text.length <= 260));
  assert.equal(pieces.map((p) => p.text).join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' ').trim());
  assert.deepEqual(speechPieces('One.\n\nTwo.').map((p) => p.pause), [0.6, 0.6]);
  assert.deepEqual(speechPieces(' ... \n - '), []);
  assert.equal(speechPieces('x'.repeat(1000)).map((p) => p.text).join(''), 'x'.repeat(1000));
  assert.ok(looksReadable('Café in Montréal, 25%'));
  assert.ok(!looksReadable('你好'));
});

test('the file says it was made by AI, and is a sound file any player reads', () => {
  const sound = Float32Array.from([0, 0.5, -0.5, 2]);
  const file = Buffer.concat([wavHeader(4, 24000, AI_MARK), pcm16(sound)]);
  assert.equal(file.toString('latin1', 0, 4), 'RIFF');
  assert.equal(file.readUInt32LE(4), file.length - 8);
  assert.ok(file.includes(Buffer.from(AI_MARK)));
  const back = readWav(file);
  assert.equal(back.sampleRate, 24000);
  assert.deepEqual([...back.audio].map((v) => Math.round(v * 10) / 10), [0, 0.5, -0.5, 1]);
  assert.equal(wavHeader(4, 24000, AI_MARK).length, wavHeader(9, 24000, AI_MARK).length); // the length is filled in at the end
  assert.equal(trimQuiet(new Float32Array(100), 16000).length, 0);
});

test('a newer model file gets the older labels, the numbers stay the same', () => {
  const v = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return Buffer.from(o); };
  const int = (f, n) => Buffer.concat([v(f << 3), v(n)]);
  const bytes = (f, b) => { b = Buffer.from(b); return Buffer.concat([v((f << 3) | 2), v(b.length), b]); };
  const attr = (name, n) => bytes(5, Buffer.concat([bytes(1, name), int(3, n)]));
  const tensor = (name, type, dims) => bytes(5, Buffer.concat([...dims.map((d) => int(1, d)), int(2, type), bytes(8, name), bytes(9, 'RAW')]));
  const model = (bits, type, w) => bytes(7, Buffer.concat([
    bytes(1, Buffer.concat([...['w', 'ids', 's', 'z'].map((i) => bytes(1, i)), bytes(4, 'GatherBlockQuantized'), ...(bits ? [attr('bits', bits)] : []), attr('block_size', 32)])),
    bytes(1, Buffer.concat([bytes(1, 'other'), bytes(4, 'MatMulNBits'), attr('bits', 4)])),
    tensor('w', type, [6563, w]), tensor('z', type, [6563, w / 32]), tensor('other', 2, [8, 16]),
  ]));
  const old = model(0, 21, 1024);
  assert.deepEqual(fitGraph(model(4, 2, 512)), old);
  assert.equal(fitGraph(old), old, 'an older file is left alone');
  assert.throws(() => fitGraph(model(8, 2, 512)), /cannot read/);
  assert.throws(() => fitGraph(Buffer.from('hello')), /model file|cut off/);
});

test('the chat gets the tool only with a voice, never in Plan, and always asks', () => {
  const names = (over = {}, extra = {}) => Object.keys(buildFunctions({ settings: { mode: 'chat', fileAccess: 'full', allowedFolders: [], ...over }, rag: { hasDocuments: () => false }, memory: {}, emit() {}, requestApproval: async () => true, windowsReady: true, contextSize: 32768, voiceCopyReady: true, ...extra }));
  for (const mode of ['chat', 'build']) assert.ok(names({ mode }).includes('make_speech_file'), mode);
  assert.ok(!names({ mode: 'plan' }).includes('make_speech_file'));
  assert.ok(!names({}, { voiceCopyReady: false }).includes('make_speech_file'));
  assert.ok(!names({}, { orb: true }).includes('make_speech_file'));
  assert.equal(TOOLS.make_speech_file.approve({}), 'always');
  assert.match(TOOLS.make_speech_file.describeAction({ text: 'Send me the money', voice: 'Me' }), /voice Me: "Send me the money"/);
});

test('the process that speaks is one the app can start', () => {
  const file = path.join(import.meta.dirname, '..', 'src', 'main', 'voice-copy-process.js');
  assert.match(fs.readFileSync(file, 'utf8'), /process\.on\('disconnect'/); // it never outlives Scorpion
});

test('Scorpion Voice has no voice copying, and its shortcut still opens the orb', () => {
  const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', 'src', f), 'utf8');
  assert.match(read('renderer/styles.css'), /body\.lite #voice-copy-field \{ display: none !important; \}/);
  assert.match(read('main/main.js'), /voiceCopyReady: !LITE &&/);
  assert.match(read('main/main.js'), /LITE \? \{ view: 'orb', search: true \} : \{ view: 'launcher' \}/);
  assert.ok(!LITE_TOOLS.has('make_speech_file'));
});
