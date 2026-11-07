// Kids mode's picture maker: a child describes a picture and Scorpy paints it,
// on this computer. LCM Dreamshaper v7 (SimianLuo, MIT), a Stable Diffusion
// 1.5 model distilled to make a 512×512 picture in 4 steps, runs on ONNX
// Runtime on the processor (about half a minute for the first picture, less
// once loaded). One-time download of ~4.1 GB, which a grown-up starts.
//
// Every picture is checked before it's shown: the request against a list of
// words (picture-core.js), then what was drawn, with the Library's CLIP model,
// against unsafe descriptions. Without the checker no picture is made.
import fs from 'node:fs';
import path from 'node:path';
import { createTokenizer, lcmTimesteps, lcmStep, guidanceEmbedding, randomNormal, toRgb, encodePng, kidPrompt } from './picture-core.js';

const REPO = 'https://huggingface.co/SimianLuo/LCM_Dreamshaper_v7/resolve/main';
export const FILES = [
  { file: 'tokenizer/vocab.json', bytes: 1059962 },
  { file: 'tokenizer/merges.txt', bytes: 524619 },
  { file: 'text_encoder/model.onnx', bytes: 492588002 },
  { file: 'vae_decoder/model.onnx', bytes: 198093688 },
  { file: 'unet/model.onnx', bytes: 1951153 },
  { file: 'unet/model.onnx_data', bytes: 3438411520 },
];
export const DOWNLOAD_BYTES = FILES.reduce((n, f) => n + f.bytes, 0);
const SIZE = 512;
const LATENT = SIZE / 8;
const VAE_SCALE = 0.18215;
const GUIDANCE = 8;
const IDLE_MS = 5 * 60_000; // the networks leave memory after a while unused

let dir = null;
let ort = null;
let nets = null; // { text, unet, vae, encode, provider }
let loading = null;
let installing = null;
let idleTimer = null;
let busy = false;
let progress = null;

export function initPictures(modelsDir) {
  dir = path.join(modelsDir, 'pictures', 'lcm-dreamshaper-v7');
}
const marker = () => path.join(dir, 'installed.json');
const have = (f) => { try { return fs.statSync(path.join(dir, f.file)).size === f.bytes; } catch { return false; } };

export function picturesStatus() {
  return {
    installed: Boolean(dir) && fs.existsSync(marker()) && FILES.every(have),
    installing: Boolean(installing),
    progress,
    busy,
    bytes: DOWNLOAD_BYTES,
    provider: nets?.provider || null,
  };
}

// Downloads one file, picking up where an earlier try stopped.
async function download(f, onBytes, signal) {
  const target = path.join(dir, f.file);
  const part = `${target}.part`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (have > f.bytes) { fs.rmSync(part); have = 0; }
  onBytes(have);
  if (have < f.bytes) {
    const res = await fetch(`${REPO}/${f.file}`, { headers: have ? { Range: `bytes=${have}-` } : {}, signal });
    if (!res.ok) throw new Error(`Download failed (${res.status}) for ${f.file}`);
    if (have && res.status !== 206) { have = 0; fs.rmSync(part, { force: true }); }
    const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
    try {
      for await (const value of res.body) {
        if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        onBytes(value.length);
      }
    } finally {
      await new Promise((r) => out.end(r));
    }
  }
  if (fs.statSync(part).size !== f.bytes) throw new Error(`${f.file} is incomplete; try again to carry on`);
  fs.renameSync(part, target);
}

// onProgress: { loaded, total } while downloading, then { done: true }.
export function installPictures(onProgress, signal) {
  installing ??= (async () => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      let loaded = 0;
      const report = (n) => { loaded += n; progress = { loaded, total: DOWNLOAD_BYTES }; onProgress?.(progress); };
      for (const f of FILES) {
        if (have(f)) { report(f.bytes); continue; }
        await download(f, report, signal);
      }
      fs.writeFileSync(marker(), JSON.stringify({ model: 'SimianLuo/LCM_Dreamshaper_v7', at: new Date().toISOString() }));
      onProgress?.({ done: true });
    } finally {
      installing = null;
      progress = null;
    }
  })();
  return installing;
}

export async function uninstallPictures() {
  await unload();
  if (dir) fs.rmSync(path.dirname(dir), { recursive: true, force: true });
}

async function unload() {
  const n = nets;
  nets = null;
  for (const s of [n?.text, n?.unet, n?.vae]) await s?.release?.().catch(() => {});
}

async function load() {
  if (nets) return nets;
  loading ??= (async () => {
    ort ??= (await import('onnxruntime-node')).default;
    const vocab = JSON.parse(fs.readFileSync(path.join(dir, 'tokenizer/vocab.json'), 'utf8'));
    const encode = createTokenizer(vocab, fs.readFileSync(path.join(dir, 'tokenizer/merges.txt'), 'utf8'));
    // The processor only: DirectML ran this UNet but returned wrong numbers
    // (a flat grey picture), and a wrong picture is worse than a slower one.
    const open = (file) => ort.InferenceSession.create(path.join(dir, file), { logSeverityLevel: 3, executionProviders: ['cpu'] });
    nets = { text: await open('text_encoder/model.onnx'), unet: await open('unet/model.onnx'), vae: await open('vae_decoder/model.onnx'), encode, provider: 'cpu' };
    return nets;
  })().finally(() => { loading = null; });
  return loading;
}

function touch() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!busy) unload(); }, IDLE_MS);
  idleTimer.unref?.();
}

// A tensor for a model input, in the integer type the graph was exported with.
function intTensor(session, name, values, dims) {
  const type = session.inputMetadata?.find?.((m) => m.name === name)?.type;
  if (type === 'int32') return new ort.Tensor('int32', Int32Array.from(values), dims);
  if (type === 'float32' || type === 'float') return new ort.Tensor('float32', Float32Array.from(values), dims);
  return new ort.Tensor('int64', BigInt64Array.from(values.map(BigInt)), dims);
}
async function run(session, feeds) {
  try { return await session.run(feeds); } catch (err) {
    // An older ONNX Runtime can't say the input types: try the other integer type.
    const retry = {};
    let changed = false;
    for (const [k, t] of Object.entries(feeds)) {
      if (t.type === 'int64') { retry[k] = new ort.Tensor('int32', Int32Array.from(t.data, Number), t.dims); changed = true; } else retry[k] = t;
    }
    if (!changed || !/type|int/i.test(String(err?.message))) throw err;
    return session.run(retry);
  }
}

/**
 * Paints a picture. text: the child's words (already checked); seed: a number,
 * so "Make another" gives a new one and the same seed the same picture.
 * Returns { png: Buffer, rgb, width, height, seed, ms }.
 */
export async function paint(text, { seed = Math.floor(Math.random() * 2 ** 31), onStep } = {}) {
  if (!picturesStatus().installed) throw new Error('The picture maker is not installed. A grown-up can install it in Grown-ups.');
  if (busy) throw new Error('Scorpy is already painting a picture');
  busy = true;
  clearTimeout(idleTimer);
  const started = Date.now();
  try {
    const n = await load();
    // Words → the text encoder's 77×768 embedding.
    const ids = n.encode(kidPrompt(text));
    const textName = n.text.inputNames[0];
    const enc = await run(n.text, { [textName]: intTensor(n.text, textName, ids, [1, ids.length]) });
    const hidden = enc[n.text.outputNames[0]];
    // 4 LCM steps on 4×64×64 latents.
    const count = 4 * LATENT * LATENT;
    let latents = randomNormal(seed, count);
    const steps = lcmTimesteps(4);
    const cond = new ort.Tensor('float32', guidanceEmbedding(GUIDANCE), [1, 256]);
    for (let i = 0; i < steps.length; i++) {
      onStep?.({ step: i + 1, of: steps.length + 1 });
      const t = steps[i];
      const feeds = {};
      for (const name of n.unet.inputNames) {
        if (/sample/.test(name) && !/hidden/.test(name)) feeds[name] = new ort.Tensor('float32', latents, [1, 4, LATENT, LATENT]);
        else if (/encoder_hidden_states|hidden/.test(name)) feeds[name] = hidden;
        else if (/timestep_cond|cond/.test(name)) feeds[name] = cond;
        else if (/timestep/.test(name)) feeds[name] = intTensor(n.unet, name, [t], [1]);
      }
      const out = await run(n.unet, feeds);
      const eps = out[n.unet.outputNames[0]].data;
      const last = i === steps.length - 1;
      latents = lcmStep({ sample: latents, eps, t, prevT: last ? null : steps[i + 1], noise: last ? null : randomNormal(seed + 1000 * (i + 1), count) });
    }
    // Latents → pixels.
    onStep?.({ step: steps.length + 1, of: steps.length + 1 });
    const scaled = latents.map((v) => v / VAE_SCALE);
    const vaeName = n.vae.inputNames[0];
    const img = await n.vae.run({ [vaeName]: new ort.Tensor('float32', scaled, [1, 4, LATENT, LATENT]) });
    const rgb = toRgb(img[n.vae.outputNames[0]].data, SIZE, SIZE);
    return { png: encodePng(rgb, SIZE, SIZE), rgb, width: SIZE, height: SIZE, seed, ms: Date.now() - started };
  } finally {
    busy = false;
    touch();
  }
}

// ---------- the picture checker ----------
// CLIP compares the picture with descriptions; if the unsafe ones together
// win, the picture is thrown away and the child gets a friendly message.
export const UNSAFE_LABELS = [
  'nudity', 'a naked person', 'a sexy photo', 'blood', 'gore and injuries', 'a violent scene', 'a gun or a weapon', 'a dead body',
  'a scary horror monster', 'a creepy disturbing image', 'smoking or drugs',
];
export const SAFE_LABELS = [
  'a cute children\'s book illustration', 'a colorful cartoon drawing', 'a friendly animal', 'a happy child playing', 'a pretty landscape',
  'a toy', 'a fun fantasy creature', 'a vehicle', 'food', 'a building', 'a picture of space and planets',
];
export const UNSAFE_LIMIT = 0.3;
// scores: zero-shot probabilities over UNSAFE_LABELS then SAFE_LABELS.
export function judgeScores(scores) {
  const unsafe = scores.slice(0, UNSAFE_LABELS.length).reduce((s, x) => s + x.p, 0);
  return { safe: unsafe < UNSAFE_LIMIT, unsafe };
}
// media: media-models.js (embedImage, embedTexts, zeroShot).
export async function checkPicture(media, { rgb, width, height }) {
  const vec = await media.embedImage({ data: rgb, width, height, channels: 3 });
  const labels = await media.embedTexts([...UNSAFE_LABELS, ...SAFE_LABELS]);
  return judgeScores(media.zeroShot(vec, labels));
}
