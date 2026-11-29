import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HandTracker } from '../src/renderer/gestures.js';

// "The guide keeps saying no hand with my hand in front of the camera." On the computer this was found on, the model took 500 ms a frame
// on the graphics chip and 39 ms on the CPU, the picture was a dark person against a bright window, and a model that failed looked the
// same as an empty view. The tracker was rebuilt: the worker times both ways and keeps the faster, lifts a dark picture, and a model that
// fails or is far too slow is swapped; the camera box says what is going on.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10)); // (a Windows checkout has CRLF)

function tracker(delegate = 'GPU') {
  const t = new HandTracker({}, {}, { onFrame: () => {} });
  t.running = true;
  t.preview = false;
  t.delegate = delegate;
  t.startedAt = performance.now();
  const sent = [];
  t.worker = { postMessage: (m) => sent.push(m) };
  return { t, sent };
}

test('a model that fails on several frames in a row is swapped for the CPU, once, and a failed frame is not "no hand"', () => {
  const { t, sent } = tracker();
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'GL context lost' });
  assert.equal(sent.length, 0); // four failures: still trying
  assert.equal(t.seen, 0); // failed frames are not frames "with no hand"
  t.result({ t: 5, landmarks: [], labels: [], error: 'GL context lost' });
  assert.deepEqual(sent, [{ use: 'CPU' }]);
  assert.equal(t.switching, true);
  t.message({ ready: { delegate: 'CPU', switched: true } });
  assert.equal(t.delegate, 'CPU');
  assert.equal(t.switching, false);
  assert.equal(t.health().healed, true);
  assert.match(t.health().lastError, /failed on every frame/);
  for (let i = 0; i < 6; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' }); // already there: nothing more to switch to
  assert.equal(sent.length, 1);
});

test('one good frame between failures starts the count again', () => {
  const { t, sent } = tracker();
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  t.result({ t: 9, landmarks: [], labels: [], ms: 8 });
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  assert.equal(sent.length, 0);
});

test('a model that is far too slow to follow a hand is swapped for the CPU; a merely slowish one is left alone', () => {
  const slow = tracker();
  for (let i = 0; i < 19; i += 1) slow.t.result({ t: i, landmarks: [], labels: [], ms: 500 });
  assert.equal(slow.sent.length, 0);
  slow.t.result({ t: 20, landmarks: [], labels: [], ms: 500 });
  assert.deepEqual(slow.sent, [{ use: 'CPU' }]);
  const fine = tracker();
  for (let i = 0; i < 100; i += 1) fine.t.result({ t: i, landmarks: [], labels: [], ms: 90 });
  assert.equal(fine.sent.length, 0);
  const gap = tracker(); // slow frames must be in a row
  for (let i = 0; i < 60; i += 1) gap.t.result({ t: i, landmarks: [], labels: [], ms: i % 5 === 0 ? 300 : 20 });
  assert.equal(gap.sent.length, 0);
  const cpu = tracker('CPU'); // already on the CPU: nowhere else to go
  for (let i = 0; i < 60; i += 1) cpu.t.result({ t: i, landmarks: [], labels: [], ms: 500 });
  assert.equal(cpu.sent.length, 0);
});

test('hands seen, and what the tracker says about itself', () => {
  const { t } = tracker('CPU');
  t.bench = { cpuMs: 21, gpuMs: 16 };
  const hand = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.001, y: 0.5, z: 0 }));
  t.result({ t: 1, landmarks: [hand], labels: ['Right'], ms: 10, gamma: 0.58 });
  const h = t.health();
  assert.equal(h.everSeen, true);
  assert.equal(h.gamma, 0.58);
  assert.deepEqual(h.bench, { cpuMs: 21, gpuMs: 16 });
  assert.equal(h.delegate, 'CPU');
});

test('the worker times the CPU and the GPU and keeps the faster, lifts a dark picture, and uses MediaPipe\'s default thresholds', () => {
  const worker = read('src/renderer/gestures-worker.js');
  assert.match(worker, /models\.CPU = await make\('CPU'\)/); // the CPU first: it works everywhere
  assert.match(worker, /gpuMs < cpuMs \* 0\.6/); // the GPU only when clearly better
  assert.match(worker, /function wantedGamma/);
  assert.match(worker, /new OffscreenCanvas\(W, H\)/);
  assert.match(worker, /minHandDetectionConfidence: 0\.5/);
  assert.match(worker, /minHandPresenceConfidence: 0\.5/);
  assert.match(worker, /data\.use/); // switching
  const page = read('src/renderer/gestures.js');
  assert.match(page, /minHandDetectionConfidence: 0\.5/);
  assert.match(page, /\{ init: \{ modelUrl: this\.modelUrl, vendor: this\.vendor \} \}/);
  const app = read('src/renderer/app.js');
  assert.match(app, /\$\{trackerNote\(\)\}/);
  assert.match(app, /switched to CPU/);
});

test('the dark-picture lift: dark subject against a bright background, dim room, and a normal picture (the worker\'s own functions)', () => {
  // The worker file is a script (self.onmessage): run its functions here with the few globals they need.
  const src = read('src/renderer/gestures-worker.js');
  const grab = (name) => new RegExp(`function ${name}[\\s\\S]*?\\n}\\n`).exec(src)[0];
  const make = new Function('return {' + 'wantedGamma: (' + grab('wantedGamma').replace('function wantedGamma', 'function') + '), applyGamma: null}')();
  const px = (levels) => { const d = new Uint8ClampedArray(levels.length * 4 * 8); levels.forEach((v, i) => { for (let k = 0; k < 8; k += 1) { const o = (i * 8 + k) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255; } }); return d; };
  const repeat = (v, n) => Array(n).fill(v);
  const backlit = px([...repeat(30, 50), ...repeat(240, 50)]); // half dark, half a bright window
  const dim = px(repeat(60, 100));
  const normal = px([...repeat(110, 40), ...repeat(150, 40), ...repeat(200, 20)]);
  assert.equal(make.wantedGamma(backlit), 0.5);
  assert.equal(make.wantedGamma(dim), 0.65);
  assert.equal(make.wantedGamma(normal), 1);
});
