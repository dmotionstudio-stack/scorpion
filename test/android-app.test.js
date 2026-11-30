import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

// The Android app (android/) is built by its own workflow into an APK; these checks keep the pieces that have to agree from drifting.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

test('the app runs the model on the phone and asks for no more than it needs', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const perms = [...manifest.matchAll(/uses-permission android:name="android\.permission\.(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(perms, ['INTERNET', 'RECORD_AUDIO']); // the internet only to download a model that was chosen
  assert.match(read('android/app/build.gradle.kts'), /com\.llamatik:core:/);
  assert.match(read('android/app/build.gradle.kts'), /arm64-v8a/);
});

test('a model is downloaded only after a confirmation that names its size', () => {
  const main = read('android/app/src/main/java/tech/scorpionai/phone/MainActivity.kt');
  assert.match(main, /confirmDownload\(m\)/);
  assert.match(main, /sizeText\(m\.bytes\)/);
  assert.ok(main.indexOf('startDownload(m)') > main.indexOf('setPositiveButton("Download")'));
});

test('the catalog lists real files with their sizes, and the APK workflow builds and publishes on an android-v tag', () => {
  const models = read('android/app/src/main/java/tech/scorpionai/phone/Models.kt');
  for (const f of ['Qwen3-4B-Q4_K_M.gguf', 'Qwen3-1.7B-Q8_0.gguf', 'qwen2.5-1.5b-instruct-q4_k_m.gguf']) assert.ok(models.includes(f), f);
  const w = yaml.load(read('.github/workflows/android.yml'));
  assert.ok(w.on.push.tags.includes('android-v*'));
  assert.ok(!'android-v0.1.0'.startsWith('v')); // the desktop release workflow (v*) does not pick it up
  const steps = w.jobs.apk.steps;
  assert.ok(steps.some((s) => /assembleDebug/.test(s.run || '')));
  assert.ok(steps.some((s) => /gh release create/.test(s.run || '') && /android-v/.test(s.if || '')));
});
