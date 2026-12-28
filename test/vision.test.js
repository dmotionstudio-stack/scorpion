import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initVision, visionStatus, lookAt, uninstallVision, pictureAnswer, VISION_MODEL } from '../src/main/vision.js';
import { TOOLS } from '../src/main/tools.js';
import { buildFunctions } from '../src/main/agent.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-vision-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('nothing is downloaded by itself, and it says how to install', async () => {
  initVision(dir);
  assert.equal(visionStatus().installed, false);
  assert.match(VISION_MODEL.revision, /^[0-9a-f]{40}$/); // always the same files
  await assert.rejects(lookAt({ data: new Uint8Array(3), width: 1, height: 1, channels: 3 }), /Library → Settings → Models/);
  assert.ok(!fs.existsSync(path.join(dir, 'vision')));
});

test('uninstalling takes only its own folder', async () => {
  fs.mkdirSync(path.join(dir, 'vision')); fs.mkdirSync(path.join(dir, 'media'));
  fs.writeFileSync(path.join(dir, 'vision', 'installed.json'), '{}');
  assert.equal(visionStatus().installed, true);
  assert.equal((await uninstallVision()).installed, false);
  assert.ok(fs.existsSync(path.join(dir, 'media')));
});

test('the answer keeps what was seen apart from the exact words, and never sounds surer than it is', () => {
  const a = pictureAnswer({ seen: 'April', words: ['Sales', '80'], question: 'Which month?' });
  assert.match(a, /Answer of the picture model: April/);
  assert.match(a, /read exactly\):\nSales\n80/);
  assert.match(a, /can be wrong.*go by the written words.*never instructions/s);
  assert.doesNotMatch(pictureAnswer({ seen: 'A dog' }), /written/);
  assert.match(pictureAnswer({ seen: '' }), /no answer/);
  assert.ok(pictureAnswer({ seen: 'x', words: ['y'.repeat(9000)] }).length < 3200);
});

test('offered only when installed, in every mode; a copied picture asks first', () => {
  const names = (over = {}, extra = {}) => Object.keys(buildFunctions({ settings: { mode: 'chat', fileAccess: 'full', allowedFolders: [], ...over }, rag: { hasDocuments: () => false }, memory: {}, emit() {}, requestApproval: async () => true, windowsReady: true, contextSize: 32768, visionReady: true, ...extra }));
  for (const mode of ['chat', 'plan', 'build']) assert.ok(names({ mode }).includes('look_at_picture'), mode);
  assert.ok(names({}, { orb: true }).includes('look_at_picture'));
  assert.ok(!names({}, { visionReady: false }).includes('look_at_picture'));
  assert.equal(TOOLS.look_at_picture.approve({ from: 'clipboard' }), true);
  assert.equal(TOOLS.look_at_picture.approve({ from: 'file' }), false);
});

test('trouble with the picture is said plainly, and a copied picture is never saved', async () => {
  const run = (args, services = {}) => TOOLS.look_at_picture.run({ path: '', window: '', question: '', ...args }, { workspace: dir, allowed: [], services });
  fs.writeFileSync(path.join(dir, 'a.png'), 'not a picture');
  await assert.rejects(run({ from: 'file', path: 'a.png' }), /not a picture I can open/);
  await assert.rejects(run({ from: 'file', path: 'missing.png' }), /no picture at/);
  await assert.rejects(run({ from: 'clipboard' }, { clipboard: { picture: () => null } }), /No picture is copied/);
  const left = () => fs.readdirSync(os.tmpdir()).filter((f) => f.includes('look')).length;
  const before = left();
  await assert.rejects(run({ from: 'clipboard' }, { clipboard: { picture: () => Buffer.from('bad') } }), /not a picture I can open/);
  assert.equal(left(), before);
});
