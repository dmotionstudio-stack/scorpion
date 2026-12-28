// Speech in a copied voice: Chatterbox Turbo (Resemble AI, MIT) on ONNX Runtime, on the processor. One process for one job, started by
// voice-copy.js: a run of the model holds up its whole thread for seconds, which would freeze Scorpion, and it needs about 1.4 GB of
// memory, all given back when the process ends. Stop simply ends it.
//
// How it speaks: the recording becomes a description of the voice (speech_encoder); a small language model writes speech tokens, 25 for a
// second, for the text (embed_tokens + language_model); the decoder turns those into sound (conditional_decoder).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ort from 'onnxruntime-node';
import { pcm16, readWav, resample, trimQuiet, wavHeader } from '../shared/speech-text.js';

const RATE = 24000, START = 6561, STOP = 6562, SILENCE = 4299;
const PENALTY = 1.2;
const send = (msg) => new Promise((resolve) => { process.send(msg, () => resolve()); });
const ints = (list, dims) => new ort.Tensor('int64', BigInt64Array.from(list, BigInt), dims);

async function open(dir) {
  const options = { executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))), logSeverityLevel: 3 };
  const s = {};
  for (const n of ['speech_encoder', 'embed_tokens', 'language_model', 'conditional_decoder']) s[n] = await ort.InferenceSession.create(path.join(dir, `${n}_q4.onnx`), options);
  const { PreTrainedTokenizer } = await import('@huggingface/transformers');
  const json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  s.tokenizer = new PreTrainedTokenizer(json('tokenizer.json'), json('tokenizer_config.json'));
  return s;
}

// seed 0: always the likeliest sound (steady, and the same each time). Another seed varies a little: the second try, when the first
// did not come to an end.
function chooser(seed) {
  let state = seed;
  const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  return (scores, said) => {
    for (const id of said) scores[id] = scores[id] < 0 ? scores[id] * PENALTY : scores[id] / PENALTY;
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
    if (!seed) return best;
    const near = [];
    for (let i = 0; i < scores.length; i++) if (scores[i] > scores[best] - 4) near.push([i, Math.exp((scores[i] - scores[best]) / 0.8)]);
    let r = random() * near.reduce((n, [, p]) => n + p, 0);
    for (const [i, p] of near) if ((r -= p) <= 0) return i;
    return best;
  };
}

async function tokensFor(s, voice, text, seed) {
  const pick = chooser(seed);
  const embed = async (ids) => (await s.embed_tokens.run({ input_ids: ints(ids, [1, ids.length]) }))[s.embed_tokens.outputNames[0]];
  const ids = Array.from(s.tokenizer(text).input_ids.data, Number);
  const words = await embed(ids);
  const width = voice.cond.dims[2];
  let length = voice.cond.dims[1] + ids.length;
  const first = new Float32Array(length * width);
  first.set(voice.cond.data); first.set(words.data, voice.cond.data.length);
  let input = new ort.Tensor('float32', first, [1, length, width]);
  let places = Array.from({ length }, (_, i) => i);
  const lm = s.language_model;
  const memory = lm.inputNames.filter((n) => n.startsWith('past_key_values'));
  let past = Object.fromEntries(memory.map((n) => [n, new ort.Tensor('float32', new Float32Array(0), [1, 16, 0, 64])]));
  const said = new Set([START]);
  const out = [];
  const limit = Math.min(1000, 60 + text.length * 4); // normal speech is about 2 tokens a letter
  for (let i = 0; i < limit; i++) {
    const r = await lm.run({ inputs_embeds: input, attention_mask: ints(new Array(length).fill(1), [1, length]), position_ids: ints(places, [1, places.length]), ...past });
    const scores = r[lm.outputNames[0]];
    const id = pick(Float32Array.from(scores.data.subarray(scores.data.length - scores.dims[2])), said);
    if (id === STOP) return { tokens: out, ended: true };
    out.push(id); said.add(id);
    past = Object.fromEntries(memory.map((n, k) => [n, r[lm.outputNames[k + 1]]]));
    places = [length]; length++;
    input = await embed([id]);
  }
  return { tokens: out, ended: false };
}

async function speak(s, voice, text) {
  let r = await tokensFor(s, voice, text, 0);
  if (!r.ended) { const again = await tokensFor(s, voice, text, 7); if (again.ended || again.tokens.length < r.tokens.length) r = again; }
  const all = [...voice.prompt, ...r.tokens.filter((t) => t < START), SILENCE, SILENCE, SILENCE];
  const d = s.conditional_decoder;
  const wave = (await d.run({ speech_tokens: ints(all, [1, all.length]), speaker_embeddings: voice.speaker, speaker_features: voice.features }))[d.outputNames[0]];
  const audio = Float32Array.from(trimQuiet(wave.data, RATE, 0.004));
  let peak = 0;
  for (const v of audio) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.95) for (let i = 0; i < audio.length; i++) audio[i] *= 0.95 / peak; // never cut off at the top
  return audio;
}

// job: { dir (the model), voice (a WAV of the person), pieces: [{ text, pause }], out (the file to write), mark }. Without pieces it only
// loads the model and the voice: the check after the download.
async function run({ dir, voice: file, pieces = [], out, mark }) {
  const s = await open(dir);
  if (!file) return { ok: true };
  const { sampleRate, audio } = readWav(fs.readFileSync(file));
  const sound = resample(audio, sampleRate, RATE);
  const e = await s.speech_encoder.run({ audio_values: new ort.Tensor('float32', sound, [1, sound.length]) });
  const [cond, prompt, speaker, features] = s.speech_encoder.outputNames.map((n) => e[n]);
  const voice = { cond, prompt: Array.from(prompt.data, Number), speaker, features };
  const fd = fs.openSync(out, 'w');
  try {
    let at = fs.writeSync(fd, wavHeader(0, RATE, mark)), samples = 0;
    for (const [i, p] of pieces.entries()) {
      const a = await speak(s, voice, p.text);
      const bytes = Buffer.concat([pcm16(a), Buffer.alloc(Math.round(p.pause * RATE) * 2)]);
      at += fs.writeSync(fd, bytes, 0, bytes.length, at);
      samples += bytes.length / 2;
      await send({ type: 'progress', done: i + 1, total: pieces.length, seconds: samples / RATE });
    }
    const head = wavHeader(samples, RATE, mark);
    fs.writeSync(fd, head, 0, head.length, 0);
    return { seconds: samples / RATE };
  } finally { fs.closeSync(fd); }
}

process.on('disconnect', () => process.exit(0)); // Scorpion closed
process.once('message', async (job) => {
  try { await send({ type: 'done', value: await run(job) }); } catch (err) { await send({ type: 'error', message: err?.message || String(err) }); }
  process.exit(0);
});
