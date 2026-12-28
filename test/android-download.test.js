import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// The Android app (its own repository, scorpion_mobile) is copied to our Cloudflare bucket after each release, and the site offers it at /android.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

const store = {
  'android/latest.json': JSON.stringify({ version: '0.1.3', file: 'Scorpion-Android-0.1.3.apk', bytes: 1160000000, sha256: 'a'.repeat(64), date: '2026-11-30T12:00:00Z' }),
};
const env = { DOWNLOADS: { get: async (k) => (k in store ? { text: async () => store[k] } : null) } };
const call = async (p, e = env) => {
  const { GET } = await import('../website/api/android.js');
  return GET(new Request(`https://x.test${p}`), e);
};

test('/android/download sends the newest APK to the bucket address that the Worker streams (with resume), and /android/latest.json describes it', async () => {
  process.env.DOWNLOAD_BASE_URL = 'r2://scorpion-downloads';
  const dl = await call('/android/download');
  assert.equal(dl.status, 302);
  assert.equal(dl.headers.get('Location'), 'r2://scorpion-downloads/android/0.1.3/Scorpion-Android-0.1.3.apk');
  const info = await (await call('/android/latest.json')).json();
  assert.deepEqual(Object.keys(info).sort(), ['bytes', 'date', 'file', 'sha256', 'version']);
  assert.equal(info.version, '0.1.3');
});

test('a release with a small download (the app without the model) offers it too, and an older one does not', async () => {
  process.env.DOWNLOAD_BASE_URL = 'r2://scorpion-downloads';
  assert.equal((await call('/android/download-small')).status, 404);
  const release = (small) => ({ DOWNLOADS: { get: async () => ({ text: async () => JSON.stringify({ version: '0.1.15', file: 'Scorpion-Android-0.1.15.apk', bytes: 1300000000, sha256: 'a'.repeat(64), small }) }) } });
  const both = release({ file: 'Scorpion-Android-small-0.1.15.apk', bytes: 200000000, sha256: 'b'.repeat(64) });
  assert.equal((await call('/android/download-small', both)).headers.get('Location'), 'r2://scorpion-downloads/android/0.1.15/Scorpion-Android-small-0.1.15.apk');
  assert.equal((await call('/android/download', both)).headers.get('Location'), 'r2://scorpion-downloads/android/0.1.15/Scorpion-Android-0.1.15.apk');
  assert.deepEqual((await (await call('/android/latest.json', both)).json()).small, { file: 'Scorpion-Android-small-0.1.15.apk', bytes: 200000000, sha256: 'b'.repeat(64) });
  const odd = release({ file: '../secret.apk', bytes: 1 });
  assert.equal((await call('/android/download-small', odd)).status, 404);
  assert.equal('small' in (await (await call('/android/latest.json', odd)).json()), false);
});

test('nothing is offered until the app has been published, and a file name from the bucket is never trusted blindly', async () => {
  assert.equal((await call('/android/download', { DOWNLOADS: { get: async () => null } })).status, 404);
  const bad = { DOWNLOADS: { get: async () => ({ text: async () => JSON.stringify({ version: '0.1.3', file: '../secret.apk', bytes: 1, sha256: '' }) }) } };
  assert.equal((await call('/android/download', bad)).status, 404);
  const badVersion = { DOWNLOADS: { get: async () => ({ text: async () => JSON.stringify({ version: '../../x', file: 'Scorpion-Android-0.1.3.apk' }) }) } };
  assert.equal((await call('/android/latest.json', badVersion)).status, 404);
});

test('the Worker serves both Android addresses, and the page and the Download page link to the app', () => {
  const worker = read('website/worker.js');
  assert.match(worker, /'\/android\/download': android/);
  assert.match(worker, /'\/android\/download-small': android/);
  assert.match(worker, /'\/android\/latest\.json': android/);
  assert.match(read('website/android.html'), /data-android-download/);
  assert.match(read('website/download.html'), /href="android\.html"/);
});
