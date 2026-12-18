import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFlavor, LITE_DEFAULTS } from '../src/main/flavor.js';
import { liteConfig, LITE_EXCLUDES } from '../scripts/make-lite-config.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('a normal copy is the full app; a lite copy says so in its package.json, and SCORPION_LITE overrides', () => {
  assert.equal(readFlavor({ env: {}, pkgPath: new URL('../package.json', import.meta.url) }), 'full');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lite-'));
  const file = path.join(dir, 'package.json');
  fs.writeFileSync(file, JSON.stringify({ scorpionFlavor: 'lite' }));
  assert.equal(readFlavor({ env: {}, pkgPath: file }), 'lite');
  assert.equal(readFlavor({ env: { SCORPION_LITE: '0' }, pkgPath: file }), 'full');
  assert.equal(readFlavor({ env: { SCORPION_LITE: '1' }, pkgPath: '/nowhere/package.json' }), 'lite');
  assert.equal(readFlavor({ env: {}, pkgPath: '/nowhere/package.json' }), 'full');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the lite build settings: own name and id, no camera or spreadsheet libraries, no updater, no Linux', () => {
  const c = liteConfig(pkg);
  assert.equal(c.productName, 'Scorpion Voice');
  assert.equal(c.appId, 'app.scorpion.voice');
  assert.notEqual(c.appId, pkg.build.appId);
  assert.equal(c.extraMetadata.scorpionFlavor, 'lite');
  assert.equal(c.directories.output, 'release-lite');
  assert.equal(c.publish, undefined);
  assert.equal(c.linux, undefined);
  for (const x of LITE_EXCLUDES) assert.ok(c.files.includes(x), x);
  assert.ok(c.files.includes('src/**/*'), 'the app itself is still packed');
  assert.ok(c.win.files.includes('!node_modules/@node-llama-cpp/win-x64-vulkan/**'));
  for (const x of LITE_EXCLUDES) { assert.ok(c.win.files.includes(x), 'win ' + x); assert.ok(c.mac.files.includes(x), 'mac ' + x); }
  assert.match(c.win.artifactName, /Scorpion-Voice-Setup/);
  assert.match(c.mac.artifactName, /Scorpion-Voice/);
  assert.equal(pkg.build.productName, 'Scorpion', 'the normal build is untouched');
});

test('a lite copy starts as the voice assistant, with the camera features off', () => {
  assert.equal(LITE_DEFAULTS.assistantMode, true);
  assert.equal(LITE_DEFAULTS.wakeWord, true);
  assert.equal(LITE_DEFAULTS.handsAlwaysOn, false);
  const main = read('../src/main/main.js');
  assert.match(main, /if \(LITE && !store\.getSettings\(\)\.liteInit\) store\.updateSettings\(LITE_DEFAULTS\)/);
  assert.match(main, /\(startOrb \|\| LITE\) && !asDesktop/);
  assert.match(main, /else if \(!LITE\) \{/);
  assert.match(read('../src/renderer/app.js'), /classList\.toggle\('lite', S\.lite === true\)/);
  assert.match(read('../src/renderer/styles.css'), /body\.lite #open-library/);
});

test('the lite workflow builds Windows and both Macs and publishes nothing', () => {
  const y = read('../.github/workflows/lite.yml');
  assert.match(y, /dist:lite:win/);
  assert.match(y, /macos-15-intel/);
  assert.match(y, /upload-artifact/);
  assert.doesNotMatch(y, /gh release|aws s3|tags:/);
  assert.match(pkg.scripts['dist:lite:win'], /--publish never/);
  assert.match(pkg.scripts['dist:lite:mac'], /--publish never/);
});
