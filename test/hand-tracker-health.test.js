import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HandTracker } from '../src/renderer/gestures.js';

// "The guide keeps saying no hand with my hand in front of the camera": a model that failed on every frame looked the same as a frame
// with no hand, and a graphics path that loads but sees nothing was never left. Now both are noticed, the CPU is tried once, and the
// camera box says what the tracker is doing.
const root = path.resolve(import.meta.dirname, '..');

function tracker() {
  const t = new HandTracker({}, {}, { onFrame: () => {} });
  t.running = true;
  t.preview = false;
  t.delegate = 'GPU';
  t.modelUrl = 'scorpion://app/model.task';
  t.startedAt = performance.now();
  const sent = [];
  t.worker = { postMessage: (m) => sent.push(m), onmessage: () => {} };
  return { t, sent };
}

test('a model that fails on several frames in a row is switched to the CPU, once, and not counted as "no hand"', async () => {
  const { t, sent } = tracker();
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'GL context lost' });
  assert.equal(sent.length, 0); // four failures: still trying
  assert.equal(t.everSeen, false);
  assert.equal(t.seen, 0); // failed frames are not frames "with no hand"
  t.result({ t: 5, landmarks: [], labels: [], error: 'GL context lost' });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].load, { modelUrl: 'scorpion://app/model.task', delegate: 'CPU' });
  assert.equal(t.healing, true);
  t.worker.onmessage({ data: { loaded: 'CPU' } });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(t.delegate, 'CPU');
  assert.equal(t.healing, false);
  assert.equal(t.health().healed, true);
  assert.match(t.health().lastError, /GL context lost/);
  // not again
  for (let i = 0; i < 6; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  assert.equal(sent.length, 1);
});

test('one good frame between failures starts the count again', () => {
  const { t, sent } = tracker();
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  t.result({ t: 9, landmarks: [], labels: [], ms: 8 });
  for (let i = 0; i < 4; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  assert.equal(sent.length, 0);
});

test('on the graphics path, a long stretch with the camera running and no hand seen tries the CPU once; a hand seen earlier does not', () => {
  const a = tracker();
  for (let i = 0; i < 499; i += 1) a.t.handle([], [], i);
  assert.equal(a.sent.length, 0);
  a.t.handle([], [], 500);
  assert.equal(a.sent.length, 1);
  assert.equal(a.sent[0].load.delegate, 'CPU');
  const b = tracker();
  const hand = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.001, y: 0.5, z: 0 }));
  b.t.handle([hand], ['Right'], 1);
  assert.equal(b.t.everSeen, true);
  for (let i = 0; i < 800; i += 1) b.t.handle([], [], i + 2);
  assert.equal(b.sent.length, 0); // it saw a hand: it works, the hand just left
});

test('already on the CPU: nothing to switch to', () => {
  const { t, sent } = tracker();
  t.delegate = 'CPU';
  for (let i = 0; i < 600; i += 1) t.handle([], [], i);
  for (let i = 0; i < 6; i += 1) t.result({ t: i, landmarks: [], labels: [], error: 'x' });
  assert.equal(sent.length, 0);
});

test('the detection threshold is MediaPipe\'s own default, in the worker and on the page; the camera box says what the tracker does', () => {
  for (const f of ['src/renderer/gestures.js', 'src/renderer/gestures-worker.js']) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    assert.match(text, /minHandDetectionConfidence: 0\.5/, f);
    assert.match(text, /minHandPresenceConfidence: 0\.5/, f);
  }
  const app = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');
  assert.match(app, /\$\{trackerNote\(\)\}/);
  assert.match(app, /switched to CPU/);
});
