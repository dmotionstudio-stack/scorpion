// Voice copying: audio files read in a copy of your own voice (Settings → Voice). English only, and only for files: on the processor it
// takes about 1.5 seconds of work for a second of speech, too slow to talk with. The model is a one-time download; everything runs here.
//
// Whose voice: a voice is added only by reading a text aloud that Scorpion picks at that moment, with a sentence that gives permission
// (speech-text.js), and what was said is checked. So an old recording of someone else does not do (it is no proof of who is reading). Every file says it was made by AI.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitGraph } from './onnx-fit.js';
import { fileName } from './research.js';
import { readJson, writeJson } from './store.js';
import { speakable } from './voice.js';
import { AI_MARK, MAX_TEXT, looksReadable, passage, pcm16, readAloud, speechPieces, trimQuiet, wavHeader } from '../shared/speech-text.js';

const BASE = 'https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX/resolve/d21799bd0354adb85e348b8a0442a8405110a2cf/';
// Always these very files: [address, size, SHA-256].
export const FILES = [
  ['tokenizer.json', 3562272, '3f04e34bea22f9144d1a19151154095bc9ce0430bf421304f5797e716288a906'],
  ['tokenizer_config.json', 414, '0d637373c70a54c3c7202c0c12b40ff4f346c329960283f5a88031717d73c66f'],
  ['onnx/conditional_decoder_q4.onnx', 2179022, 'dccb7a6cea3472dc7f7d070eeb70ade18e6327fb4ec61a3d62cf211bfed90ea2'],
  ['onnx/conditional_decoder_q4.onnx_data', 246397384, 'b5c5317e0b79a1a19dd3d5e2b2091ea06b15716716ab801a54eaeb906c6971ec'],
  ['onnx/embed_tokens_q4.onnx', 2844, 'fd6ba1d22902e8f539d3dd6d7c1c44b98ebb4c84ebbb5e47fcb826ddcf667561'],
  ['onnx/embed_tokens_q4.onnx_data', 37286384, 'f54a51e234b509b64c3a03bb79e1149fba7e2eba6c2d9c222f18883379e1f5d8'],
  ['onnx/language_model_q4.onnx', 274572, 'b39d03d3f8b943b9e60c6fce3fb41191dbc1df4589f913291db1e214eef669b1'],
  ['onnx/language_model_q4.onnx_data', 204456572, '2c029dc0acf48752473d8c74c72b5ceaaad76b9886fe106eaf2022142d5b5d5e'],
  ['onnx/speech_encoder_q4.onnx', 1200346, '37956c20b67bed85a0da4bc83509d67b5969a1b257d1c546516a5236a17ad71e'],
  ['onnx/speech_encoder_q4.onnx_data', 229560112, '58956db217c6443e49c91bdd54d7cf76b4a243f225c748b7bf746459fc27bc7d'],
];
export const BYTES = FILES.reduce((n, [, b]) => n + b, 0);
const MIC_RATE = 16000;
const MAX_VOICES = 10;
const PASSAGE_MS = 10 * 60_000;

let modelDir = null;
let voicesDir = null;
let installing = null;
let job = null; // { stop } while a file is being made
let asked = null; // the text on the screen now: { id, lines, at }
export function initVoiceCopy(modelsDir, dataDir) {
  modelDir = path.join(modelsDir, 'voice-copy');
  voicesDir = path.join(dataDir, 'voice-copies');
}
const marker = () => path.join(modelDir, 'installed.json');
const installed = () => Boolean(modelDir) && fs.existsSync(marker());

export function listVoices() {
  if (!voicesDir || !fs.existsSync(voicesDir)) return [];
  return fs.readdirSync(voicesDir).filter((f) => /^[0-9a-f-]{36}\.json$/.test(f)).map((f) => readJson(path.join(voicesDir, f), null))
    .filter((v) => v?.id && v.name && fs.existsSync(wavOf(v.id))).sort((a, b) => a.at - b.at);
}
const wavOf = (id) => {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new Error('Unknown voice.');
  return path.join(voicesDir, `${id}.wav`);
};
export const voiceCopyStatus = () => ({ installed: installed(), installing: Boolean(installing), making: Boolean(job), bytes: BYTES, voices: listVoices(), maxText: MAX_TEXT });
export const voiceCopyReady = () => installed() && listVoices().length > 0;

// ---------- the model ----------
export function installVoiceCopy(onProgress, { fetchImpl = fetch, check = () => work({ dir: modelDir }).done } = {}) {
  installing ??= (async () => {
    fs.mkdirSync(modelDir, { recursive: true });
    let loaded = 0;
    for (const [address, size, sum] of FILES) {
      const file = path.join(modelDir, path.basename(address));
      if (fs.existsSync(file)) { loaded += size; continue; } // whole and checked: a part has another name
      const res = await fetchImpl(BASE + address);
      if (!res.ok) throw new Error(`The server answered ${res.status}. Try again later.`);
      const part = `${file}.part`;
      const out = fs.createWriteStream(part);
      const hash = crypto.createHash('sha256');
      let got = 0;
      try {
        const failed = new Promise((_, reject) => out.once('error', reject)); // the disk is full
        failed.catch(() => {});
        for await (const c of res.body) {
          hash.update(c);
          got += c.length;
          if (got > size) break;
          if (!out.write(c)) await Promise.race([new Promise((r) => out.once('drain', r)), failed]);
          onProgress?.({ loaded: loaded + got, total: BYTES });
        }
        await Promise.race([new Promise((r) => out.end(r)), failed]);
        if (got !== size || hash.digest('hex') !== sum) throw new Error('A file did not arrive whole. Try again: what is already here is kept.');
        if (file.endsWith('.onnx')) fs.writeFileSync(part, fitGraph(fs.readFileSync(part)));
        fs.renameSync(part, file);
      } catch (err) {
        out.destroy();
        fs.rmSync(part, { force: true });
        throw err;
      }
      loaded += size;
    }
    await check(); // counted as installed only once it has loaded
    writeJson(marker(), { model: 'chatterbox-turbo q4', at: new Date().toISOString() });
    onProgress?.({ done: true });
  })().finally(() => { installing = null; });
  return installing.then(voiceCopyStatus);
}
// The voices people added stay: they are theirs, and each can be deleted.
export function uninstallVoiceCopy() {
  if (installing) throw new Error('It is being downloaded.');
  stopSpeech();
  if (modelDir) fs.rmSync(modelDir, { recursive: true, force: true });
  return voiceCopyStatus();
}

// ---------- the voices ----------
export function newPassage() {
  asked = { id: crypto.randomUUID(), lines: passage((n = crypto.randomInt(1_000_000)) => n / 1_000_000), at: Date.now() };
  return { id: asked.id, lines: asked.lines };
}
// pcm: what the microphone heard (16 kHz). hear(pcm) → the words in it.
export async function addVoice({ passageId, name, pcm }, hear) {
  const text = asked;
  if (!text || text.id !== passageId || Date.now() - text.at > PASSAGE_MS) throw new Error('That text is no longer valid. Start again with a new one.');
  const label = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!label) throw new Error('Give the voice a name.');
  const had = listVoices();
  if (had.length >= MAX_VOICES) throw new Error(`There are ${MAX_VOICES} voices already. Delete one first.`);
  if (had.some((v) => v.name.toLowerCase() === label.toLowerCase())) throw new Error(`There is already a voice called ${label}.`);
  const all = pcm instanceof Float32Array ? pcm : new Float32Array(pcm || []);
  if (all.length > MIC_RATE * 120) throw new Error('That recording is too long.');
  const said = trimQuiet(all, MIC_RATE);
  if (said.length < MIC_RATE * 8) throw new Error('That was too short. Read the whole text aloud.');
  let power = 0, loudest = 0;
  for (const v of said) { power += v * v; loudest = Math.max(loudest, Math.abs(v)); }
  if (Math.sqrt(power / said.length) < 0.008) throw new Error('That was too quiet. Come closer to the microphone and read it again.');
  if (!readAloud(text.lines, await hear(said))) throw new Error('I did not hear the whole text. Read every line aloud, clearly, in a quiet room.');
  asked = null; // each text is good for one voice
  // The first 20 seconds are enough for the model; as loud as it goes without being cut off.
  const keep = Float32Array.from(said.subarray(0, MIC_RATE * 20), (v) => v * Math.min(4, 0.9 / loudest));
  const voice = { id: crypto.randomUUID(), name: label, at: Date.now(), seconds: Math.round(keep.length / MIC_RATE) };
  fs.mkdirSync(voicesDir, { recursive: true });
  fs.writeFileSync(wavOf(voice.id), Buffer.concat([wavHeader(keep.length, MIC_RATE), pcm16(keep)]));
  writeJson(path.join(voicesDir, `${voice.id}.json`), voice);
  return voiceCopyStatus();
}
export function removeVoice(id) {
  fs.rmSync(wavOf(id), { force: true });
  fs.rmSync(path.join(voicesDir, `${id}.json`), { force: true });
  return voiceCopyStatus();
}
// By its id or name; with one voice, or no name, the first.
export function findVoice(which) {
  const all = listVoices();
  const w = String(which || '').trim().toLowerCase();
  if (!all.length) throw new Error('No voice has been added yet. The user can add their own in Settings → General → Voice and hands.');
  // A chat model says "copied" or "my own voice" when the user named none.
  const none = w.split(/[^a-z]+/).every((x) => /^(|my|the|your|user|users|s|own|copied|copy|cloned|default|first|voice)$/.test(x)) && /^[\x00-\x7f]*$/.test(w) && !/\d/.test(w);
  const v = all.find((x) => x.id === w || x.name.toLowerCase() === w) || (none ? all[0] : null);
  if (!v) throw new Error(`There is no voice called ${which}. There is: ${all.map((x) => x.name).join(', ')}.`);
  return v;
}

// ---------- the files ----------
// The process that runs the model (voice-copy-process.js): Electron's own binary as plain Node, and on Linux the Node Scorpion ships.
function runtime() {
  const own = process.platform === 'linux' && process.resourcesPath && path.join(process.resourcesPath, 'node', 'node');
  if (own && fs.existsSync(own)) return { command: own, env: {} };
  return { command: process.execPath, env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {} };
}
function work(task, onProgress) {
  const { command, env } = runtime();
  const base = { ...process.env };
  delete base.ELECTRON_RUN_AS_NODE;
  const child = spawn(command, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'voice-copy-process.js')], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...base, ...env }, windowsHide: true });
  let trouble = '';
  child.stderr.on('data', (d) => { trouble = (trouble + d).slice(-2000); });
  const done = new Promise((resolve, reject) => {
    let answer = null;
    child.on('message', (m) => { if (m.type === 'progress') onProgress?.(m); else answer = m; });
    child.on('error', reject);
    child.on('close', () => {
      if (answer?.type === 'done') resolve(answer.value);
      else {
        if (trouble) console.error('voice copy:', trouble);
        reject(new Error(answer ? `The voice model could not do this: ${String(answer.message).slice(0, 200)}` : 'The voice model stopped. This computer may be short of memory: close some programs and try again.'));
      }
    });
    child.send(task, () => {});
  });
  return { done, stop: () => child.kill() };
}

export const stopSpeech = () => { job?.stop(); };

// text → a WAV file in folder. Never replaces a file. onProgress({ done, total, seconds }).
export async function makeSpeech({ text, voice, name, folder }, { signal, onProgress, run = work } = {}) {
  if (!installed()) throw new Error('Voice copying is not installed. The user can install it once in Settings → General → Voice and hands.');
  if (job) throw new Error('Scorpion is already making an audio file. Wait until it is ready.');
  const who = findVoice(voice);
  // Code is left out and markdown is read as plain words, line by line (a line's end is a pause); scorpionai.tech is "scorpionai dot tech".
  const words = String(text || '').replace(/```[\s\S]*?(```|$)/g, '\n').split('\n').map((l) => speakable(l)).join('\n').replace(/([A-Za-z]{2,})\.([a-z]{2,})/g, '$1 dot $2').trim();
  if (!words) throw new Error('There is no text to read.');
  if (words.length > MAX_TEXT) throw new Error(`That text is too long: ${words.length.toLocaleString('en-US')} letters, at most ${MAX_TEXT.toLocaleString('en-US')}. Make it in parts.`);
  if (!looksReadable(words)) throw new Error('A copied voice reads English only for now.');
  const pieces = speechPieces(words);
  if (!pieces.length) throw new Error('There is no text to read.');
  signal?.throwIfAborted();
  fs.mkdirSync(folder, { recursive: true });
  const part = path.join(folder, `.scorpion-${crypto.randomUUID()}.part`);
  let stopped = false;
  const w = run({ dir: modelDir, voice: wavOf(who.id), pieces, out: part, mark: AI_MARK }, onProgress);
  const stop = () => { stopped = true; w.stop(); };
  job = { stop };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const r = await w.done;
    if (stopped) throw new Error('Stopped.');
    const base = fileName(name || words.split(/\s+/).slice(0, 6).join(' '));
    for (let n = 1; n < 1000; n++) {
      const file = path.join(folder, `${base}${n > 1 ? ` (${n})` : ''}.wav`);
      try { fs.copyFileSync(part, file, fs.constants.COPYFILE_EXCL); } catch (err) { if (err.code === 'EEXIST') continue; throw err; }
      return { file, seconds: r.seconds, voice: who.name };
    }
    throw new Error('Too many files with that name.');
  } catch (err) {
    throw stopped ? new Error('Stopped. No file was made.') : err;
  } finally {
    job = null;
    signal?.removeEventListener('abort', stop);
    fs.rmSync(part, { force: true });
  }
}
