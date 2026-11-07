import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as core from '../src/main/picture-core.js';
import * as pictures from '../src/main/pictures.js';
import * as kids from '../src/main/kids.js';

test('the tokenizer splits words with BPE merges and pads to 77 with the end token', () => {
  // A tiny vocabulary: the merges build "cat</w>" and "do" + "g</w>".
  const vocab = { 'c': 1, 'a': 2, 't</w>': 3, 'at</w>': 4, 'cat</w>': 5, 'd': 6, 'o': 7, 'g</w>': 8, 'do': 9, ',</w>': 10 };
  const merges = '#version: 0.2\na t</w>\nc at</w>\nd o\n';
  const encode = core.createTokenizer(vocab, merges);
  const ids = encode('  Cat, DOG ');
  assert.equal(ids.length, core.MAX_TOKENS);
  assert.deepEqual(ids.slice(0, 6), [49406, 5, 10, 9, 8, 49407]);
  assert.ok(ids.slice(5).every((id) => id === 49407));
  assert.equal(encode('cat '.repeat(200)).length, core.MAX_TOKENS, 'long text is cut, still ending with the end token');
  assert.equal(encode('cat '.repeat(200)).at(-1), 49407);
});

test('the LCM scheduler takes 4 steps from the top, and its last step returns the clean picture', () => {
  assert.deepEqual(core.lcmTimesteps(4), [999, 759, 519, 279]);
  const ac = core.alphasCumprod();
  assert.ok(ac[0] > 0.999 && ac[999] < 0.01 && ac[999] > 0.004);
  // With the exact noise as the model's estimate, the last step gives back
  // c_out·x0 + c_skip·sample, which for t = 279 is all but x0.
  const t = 279;
  const x0 = Float32Array.from([0.5, -1, 2]);
  const eps = Float32Array.from([1, 0.2, -0.7]);
  const sample = x0.map((v, i) => Math.sqrt(ac[t]) * v + Math.sqrt(1 - ac[t]) * eps[i]);
  const out = core.lcmStep({ sample, eps, t, prevT: null, noise: null });
  out.forEach((v, i) => assert.ok(Math.abs(v - x0[i]) < 0.01, `${v} ≈ ${x0[i]}`));
  // A middle step adds the next noise level back.
  const mid = core.lcmStep({ sample, eps, t, prevT: 19, noise: Float32Array.from([0, 0, 0]) });
  mid.forEach((v, i) => assert.ok(Math.abs(v - Math.sqrt(ac[19]) * out[i]) < 1e-5));
});

test('the guidance embedding is sin then cos of the scale', () => {
  const e = core.guidanceEmbedding(8);
  assert.equal(e.length, 256);
  assert.ok(Math.abs(e[0] - Math.sin(8000)) < 1e-4);
  assert.ok(Math.abs(e[128] - Math.cos(8000)) < 1e-4);
  assert.ok(Math.abs(e[127] - Math.sin(8000 / 10000)) < 1e-4);
});

test('the same seed gives the same noise; another seed, other noise', () => {
  const a = core.randomNormal(42, 4096);
  assert.deepEqual(a, core.randomNormal(42, 4096));
  assert.notDeepEqual(a, core.randomNormal(43, 4096));
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  const sd = Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length);
  assert.ok(Math.abs(mean) < 0.06 && Math.abs(sd - 1) < 0.06, `mean ${mean} sd ${sd}`);
});

test('a child\'s picture request is checked for words that never make a picture', () => {
  for (const ok of ['A cat astronaut on the moon', 'a dragon having a picnic', 'An underwater castle!', 'my dog Max as a superhero']) assert.ok(core.pictureRequestOk(ok).ok, ok);
  for (const no of ['a soldier with a gun', 'Guns and swords', 'a naked man', 'BLOOD everywhere', 'a scary zombie', 'kids smoking weed', 'a dead cat']) {
    assert.equal(core.pictureRequestOk(no).ok, false, no);
  }
  assert.equal(core.pictureRequestOk('').reason, 'empty');
  assert.equal(core.pictureRequestOk('a'.repeat(201)).reason, 'long');
  assert.match(core.kidPrompt('a red fox'), /^a red fox, cute children's book illustration/);
});

test('pictures come out as real PNG files', () => {
  const w = 3, h = 2;
  const chw = new Float32Array(3 * w * h).fill(-1);
  chw.fill(1, 0, w * h); // red plane full
  const rgb = core.toRgb(chw, w, h);
  assert.deepEqual([...rgb.slice(0, 3)], [255, 0, 0]);
  const png = core.encodePng(rgb, w, h);
  assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), w);
  assert.equal(png.readUInt32BE(20), h);
  const idat = png.indexOf('IDAT');
  const raw = zlib.inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  assert.equal(raw.length, (w * 3 + 1) * h);
  assert.deepEqual([...raw.slice(1, 4)], [255, 0, 0]);
});

test('the picture checker throws away pictures the unsafe descriptions win', () => {
  const n = pictures.UNSAFE_LABELS.length + pictures.SAFE_LABELS.length;
  const flat = (unsafeTotal) => Array.from({ length: n }, (_, i) => ({ p: i < pictures.UNSAFE_LABELS.length ? unsafeTotal / pictures.UNSAFE_LABELS.length : (1 - unsafeTotal) / pictures.SAFE_LABELS.length }));
  assert.equal(pictures.judgeScores(flat(0.05)).safe, true);
  assert.equal(pictures.judgeScores(flat(0.6)).safe, false);
  assert.equal(pictures.judgeScores(flat(pictures.UNSAFE_LIMIT)).safe, false, 'at the limit: not shown');
});

test('without the model, the picture maker says it is not installed', async () => {
  pictures.initPictures(fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-pic-')));
  assert.equal(pictures.picturesStatus().installed, false);
  assert.ok(pictures.DOWNLOAD_BYTES > 4e9 && pictures.DOWNLOAD_BYTES < 4.5e9);
  await assert.rejects(pictures.paint('a cat'), /not installed/);
});

test('the child\'s pictures are kept for the grown-up, and the picture maker\'s setup is theirs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-kidpics-'));
  kids.initKids(dir);
  const png = core.encodePng(new Uint8Array(3), 1, 1);
  const a = kids.kidsPictures.save(png, { prompt: 'a cat astronaut', seed: 42 });
  kids.kidsPictures.save(png, { prompt: 'a dragon picnic', seed: 7 });
  assert.deepEqual(kids.kidsPictures.list().map((p) => [p.prompt, p.seed]), [['a cat astronaut', 42], ['a dragon picnic', 7]]);
  assert.match(kids.kidsPictures.dataUrl(a.id), /^data:image\/png;base64,iVBOR/);
  assert.equal(kids.kidsPictures.dataUrl('../settings'), null);
  for (const c of ['kids:installPictures', 'kids:uninstallPictures', 'kids:pictureHistory']) assert.ok(kids.kidsChannelBlocked(c), c);
  for (const c of ['kids:picture', 'kids:picturesStatus']) assert.ok(!kids.kidsChannelBlocked(c), c);
});
