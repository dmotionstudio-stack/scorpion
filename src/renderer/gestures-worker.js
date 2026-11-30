// The hand tracker's thread (gestures.js sends it camera frames). A classic worker: MediaPipe's loader uses importScripts, and the bundle
// itself comes with import(). Everything that costs time is here, so the page (and the orb on it) is never held up.
//
// What it does, and why:
//  1. It starts the model on the CPU, which works on every computer, and TIMES it. Then it tries the graphics chip (GPU) and times that.
//     The faster one is used. (On one computer the GPU path took 500 ms for a frame, the CPU 39 ms: with the GPU as the default the hand
//     was looked for twice a second, and "NO HANDS" was nearly all the guide ever said.)
//  2. Each frame is shrunk to 320x240 and, when the picture is dark where the hand is (sitting in front of a window, a dim room),
//     lifted with a gamma curve first. A webcam sets its exposure for the bright part of the picture and leaves the hand dark.
//  3. A model that fails, or turns out slow while it runs, is swapped for the other one.
//
// Messages in:  { init: { modelUrl, vendor } }         vendor: where the MediaPipe files are ('/vendor/mediapipe')
//               { frame: VideoFrame, t }                (closed here)
//               { use: 'CPU' | 'GPU' }                  switch the model
// Messages out: { ready: { delegate, cpuMs, gpuMs } } | { error }
//               { t, landmarks, labels, ms, gamma }     per frame; { t, error } when the model failed on it
const W = 320;
const H = 240;
let vendor = '/vendor/mediapipe';
let modelUrl = '';
let lib = null;
let fileset = null;
const models = { CPU: null, GPU: null };
let active = 'CPU';
let canvas = null;
let ctx = null;
let lastT = 0;
let gamma = 1; // smoothed
const lut = new Uint8ClampedArray(256);
let lutGamma = -1;

const options = (delegate) => ({
  baseOptions: { modelAssetPath: modelUrl, delegate },
  runningMode: 'VIDEO',
  numHands: 2,
  // MediaPipe's own defaults (a higher bar let a hand in dim light slip by unseen).
  minHandDetectionConfidence: 0.5,
  minHandPresenceConfidence: 0.5,
  // Lower: a hand already found keeps being followed frame to frame rather than searched for again, which is slower.
  minTrackingConfidence: 0.5,
});

async function make(delegate) {
  lib ??= await import(`${vendor}/vision_bundle.mjs`);
  fileset ??= await lib.FilesetResolver.forVisionTasks(`${vendor}/wasm`);
  return lib.HandLandmarker.createFromOptions(fileset, options(delegate));
}

// How long the model takes a frame of an ordinary picture, in ms (the middle of 8 runs, after 2 to warm up).
function time(model) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#707070';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#a08060';
  g.fillRect(100, 60, 120, 120);
  const runs = [];
  for (let i = 0; i < 10; i += 1) {
    const started = performance.now();
    lastT += 33;
    model.detectForVideo(canvas, lastT);
    runs.push(performance.now() - started);
  }
  return runs.slice(2).sort((a, b) => a - b)[3];
}

async function init(msg) {
  vendor = msg.vendor || vendor;
  modelUrl = msg.modelUrl;
  canvas = new OffscreenCanvas(W, H);
  ctx = canvas.getContext('2d', { willReadFrequently: true });
  lastT = 0;
  models.CPU = await make('CPU');
  const cpuMs = time(models.CPU);
  let gpuMs = null;
  try {
    models.GPU = await make('GPU');
    gpuMs = time(models.GPU);
  } catch {
    models.GPU = null; // some graphics drivers refuse the GPU path
  }
  // The GPU only when it is clearly the better one (the CPU path is the steady one).
  active = gpuMs != null && gpuMs < cpuMs * 0.6 ? 'GPU' : 'CPU';
  for (const k of ['CPU', 'GPU']) if (k !== active && models[k]) { models[k].close(); models[k] = null; }
  return { delegate: active, cpuMs: Math.round(cpuMs * 10) / 10, gpuMs: gpuMs == null ? null : Math.round(gpuMs * 10) / 10 };
}

// A gamma curve for the picture, from how dark the middle of the picture is next to how bright its brightest part is.
function wantedGamma(data) {
  const hist = new Uint32Array(64);
  let n = 0;
  for (let i = 0; i < data.length; i += 32) { // every 8th pixel
    hist[((data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) | 0) >> 2] += 1;
    n += 1;
  }
  const at = (share) => { let s = 0; for (let b = 0; b < 64; b += 1) { s += hist[b]; if (s >= n * share) return (b * 4 + 2) / 255; } return 1; };
  const p25 = at(0.25); const p50 = at(0.5); const p90 = at(0.9);
  if (p25 < 0.22 && p90 > 0.6) return 0.5; // a dark subject against a bright background (a window behind)
  if (p50 < 0.3) return 0.65; // a dim room
  return 1;
}
function applyGamma(img, g) {
  if (Math.abs(g - lutGamma) > 0.01) { for (let i = 0; i < 256; i += 1) lut[i] = Math.round(255 * (i / 255) ** g); lutGamma = g; }
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
}

function detect(frame, t) {
  ctx.drawImage(frame, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  gamma += (wantedGamma(img.data) - gamma) * 0.15; // changes slowly: no flicker in the picture
  if (gamma < 0.97) { applyGamma(img, gamma); ctx.putImageData(img, 0, 0); }
  const started = performance.now();
  lastT = Math.max(lastT + 1, Math.round(t)); // MediaPipe needs each time to be later than the last
  const r = models[active].detectForVideo(canvas, lastT);
  return { t, landmarks: r.landmarks, labels: r.handedness.map((h) => h[0]?.categoryName ?? '?'), ms: performance.now() - started, gamma: Math.round(gamma * 100) / 100 };
}

self.onmessage = async ({ data }) => {
  if (data.init) {
    try { self.postMessage({ ready: await init(data.init) }); } catch (err) { self.postMessage({ error: String(err?.message || err) }); }
    return;
  }
  if (data.use) {
    try {
      if (!models[data.use]) models[data.use] = await make(data.use);
      active = data.use;
      for (const k of ['CPU', 'GPU']) if (k !== active && models[k]) { models[k].close(); models[k] = null; }
      self.postMessage({ ready: { delegate: active, switched: true } });
    } catch (err) { self.postMessage({ error: String(err?.message || err) }); }
    return;
  }
  if (data.frame) {
    try {
      self.postMessage(detect(data.frame, data.t));
    } catch (err) {
      self.postMessage({ t: data.t, landmarks: [], labels: [], error: String(err?.message || err) });
    } finally {
      data.frame.close();
    }
  }
};
