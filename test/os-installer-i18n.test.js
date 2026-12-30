import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The languages Scorpion OS's installer ships (besides English, the source).
const LANGS = ['es', 'fr', 'de'];
const brand = new URL('../os/rootfs/etc/calamares/branding/scorpion/', import.meta.url);

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// The slideshow strings the installer shows, as marked translatable in show.qml.
function slideshowStrings() {
  const qml = fs.readFileSync(new URL('show.qml', brand), 'utf8');
  return [...qml.matchAll(/qsTr\("((?:[^"\\]|\\.)*)"\)/g)].map((m) => m[1]);
}

// One language's .ts file as a map from English source to its translation.
function translations(lang, context = 'show') {
  const ts = fs.readFileSync(new URL(`lang/calamares-scorpion_${lang}.ts`, brand), 'utf8');
  // A qsTr context is the QML file's base name.
  const block = [...ts.matchAll(/<context>\s*<name>([^<]+)<\/name>([\s\S]*?)<\/context>/g)].find((c) => c[1] === context);
  assert.ok(block, `${lang}: no "${context}" context`);
  const out = {};
  for (const [, body] of block[2].matchAll(/<message>([\s\S]*?)<\/message>/g)) {
    const src = /<source>([\s\S]*?)<\/source>/.exec(body);
    const tr = /<translation[^>]*>([\s\S]*?)<\/translation>/.exec(body);
    if (src) out[decode(src[1])] = tr ? decode(tr[1]) : '';
  }
  return out;
}

test('the installer slideshow marks its strings translatable', () => {
  const strings = slideshowStrings();
  assert.equal(strings.length, 24, 'show.qml should wrap each slide\'s heading and words in qsTr()');
});

test('every shipped language translates every slideshow string, and none has drifted', () => {
  const strings = slideshowStrings();
  for (const lang of LANGS) {
    const map = translations(lang);
    for (const s of strings) {
      assert.ok(s in map, `${lang}: no translation for slide "${s}" — the source drifted from show.qml`);
      assert.ok(map[s].trim(), `${lang}: slide "${s}" is left untranslated`);
    }
    // No stale entries the slideshow no longer shows.
    for (const s of Object.keys(map)) assert.ok(strings.includes(s), `${lang}: "${s}" is not a current slide`);
  }
});

test('the build compiles the .ts to .qm Calamares loads, and ships no .ts', () => {
  const sh = fs.readFileSync(new URL('../os/build-iso.sh', import.meta.url), 'utf8');
  assert.match(sh, /lrelease/, 'build-iso.sh should compile the branding .ts files');
  assert.match(sh, /calamares-scorpion_\*\.qm|-qm/, 'build-iso.sh should produce the .qm files');
  assert.match(sh, /rm -f "\$BRAND_LANG"\/calamares-scorpion_\*\.ts/, 'build-iso.sh should drop the .ts sources from the image');
});

test('the lrelease tool is installed where the ISO is built', () => {
  const wf = fs.readFileSync(new URL('../.github/workflows/scorpion-os.yml', import.meta.url), 'utf8');
  assert.match(wf, /qttools5-dev-tools/, 'the OS workflow should install lrelease (qttools5-dev-tools)');
  const readme = fs.readFileSync(new URL('../os/README.md', import.meta.url), 'utf8');
  assert.match(readme, /qttools5-dev-tools/, 'the build instructions should list qttools5-dev-tools');
});

test('the step bar\'s text is translated, with its two numbers kept', () => {
  const qml = fs.readFileSync(new URL('calamares-sidebar.qml', brand), 'utf8');
  assert.match(qml, /qsTr\("Step %1 of %2"\)/);
  for (const lang of LANGS) assert.match(translations(lang, 'calamares-sidebar')['Step %1 of %2'], /%1.*%2/, lang);
});
