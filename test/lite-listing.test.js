import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// The store sells the Lite image to Complete and Lifetime. Held back until a Lite image exists in the bucket.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('the store lists the Lite image for Complete and Lifetime', async () => {
  const { EXTRA_FILES, EDITIONS, OS_VERSION } = await import('../website/data/catalog.js');
  assert.equal(EXTRA_FILES['os-lite'].file(), `scorpion-os-${OS_VERSION}-lite-amd64.iso`);
  for (const id of ['complete', 'lifetime']) assert.ok(EDITIONS.find((e) => e.id === id).extras.includes('os-lite'), id);
  assert.ok(!EDITIONS.find((e) => e.id === 'standard').extras.includes('os-lite'));
  assert.match(read('website/api/download.js'), /key === 'os-lite' \? 'os'/); // in the OS folder of the bucket
});
