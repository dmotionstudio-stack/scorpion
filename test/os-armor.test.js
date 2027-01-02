import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BUTTONS, EMBLEMS, buttonSvg, folderSvg } from '../src/renderer/scorpion-icons.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every folder kind and window button is drawn', () => {
  for (const kind of Object.keys(EMBLEMS)) assert.match(folderSvg(kind), /^<svg [^>]*viewBox="0 0 84 68"[\s\S]*<\/svg>$/, kind);
  assert.deepEqual(BUTTONS, ['iconify', 'max', 'max_toggled', 'close', 'menu']);
  for (const b of BUTTONS) assert.match(buttonSvg(b, { hover: true }), /^<svg [\s\S]*<\/svg>\n$/, b);
  assert.notEqual(buttonSvg('close'), buttonSvg('close', { hover: true }));
});

test('the image has the armored theme: icons chosen and compiled, fonts installed', () => {
  assert.match(read('os/rootfs/usr/share/glib-2.0/schemas/90_scorpion.gschema.override'), /icon-theme='Scorpion'/);
  assert.match(read('os/build-iso.sh'), /glib-compile-schemas \/usr\/share\/glib-2\.0\/schemas/);
  for (const pkg of ['fonts-inter', 'fonts-jetbrains-mono']) assert.match(read('os/config/packages.list'), new RegExp(`^${pkg}$`, 'm'));
  assert.match(read('os/rootfs/usr/share/icons/Scorpion/index.theme'), /^Inherits=Yaru-dark,Yaru/m);
});

test('the title font ships with its license', () => {
  const dir = 'os/rootfs/usr/share/fonts/truetype/chakra-petch';
  for (const f of ['ChakraPetch-Medium.ttf', 'ChakraPetch-SemiBold.ttf']) assert.ok(fs.statSync(new URL(`../${dir}/${f}`, import.meta.url)).size > 50_000, f);
  assert.match(read(`${dir}/OFL.txt`), /SIL Open Font License/);
});
