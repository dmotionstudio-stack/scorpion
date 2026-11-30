import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFit, writeFit, fitKeyFor } from '../src/main/engine-fit.js';

// The first load on a computer finds by trying how many layers fit its graphics card; the result is kept and used from then on.
test('a learned split is kept beside the model, read back, and is different for another card or setting', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fit-'));
  const model = path.join(dir, 'm.gguf');
  const hw = { gpu: 'vulkan', dedicatedVram: 4 * 2 ** 30 };
  const key = fitKeyFor(model, 100, hw, 16384, 2, 16);
  assert.equal(readFit(model, key), null);
  writeFit(model, key, 8);
  assert.equal(readFit(model, key), 8);
  assert.notEqual(key, fitKeyFor(model, 100, { ...hw, dedicatedVram: 8 * 2 ** 30 }, 16384, 2, 16)); // a bigger card is learned again
  assert.notEqual(key, fitKeyFor(model, 100, hw, 8192, 2, 16));
  assert.equal(readFit(model, fitKeyFor(model, 100, hw, 8192, 2, 16)), null);
  fs.writeFileSync(path.join(dir, '.scorpion-fit.json'), 'not json');
  assert.equal(readFit(model, key), null); // a damaged file is ignored
  writeFit(model, key, 0); // and replaced
  assert.equal(readFit(model, key), 0);
});

test('face tracking slows to once a second while the window is hidden', () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, '../src/renderer/facecam.js'), 'utf8');
  assert.match(src, /document\.hidden \? Math\.min\(fps, 1\) : fps/);
});
