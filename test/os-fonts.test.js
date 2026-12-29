import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BODY_FONTS, TITLE_FONTS, cleanFonts } from '../src/renderer/fonts-core.js';
import { applyOsFonts, fontconfigXml } from '../src/main/os-fonts.js';

const root = new URL('../os/rootfs/usr/share/fonts/truetype/', import.meta.url);

test('every font that can be picked is in the image, with its license', () => {
  for (const name of new Set([...TITLE_FONTS, ...BODY_FONTS])) {
    if (name === 'Inter') continue; // Ubuntu's own package (packages.list)
    const at = new URL(name === 'Chakra Petch' ? 'chakra-petch/' : `${name.replace(/ /g, '').toLowerCase()}/`, root);
    const files = fs.readdirSync(at);
    assert.ok(files.some((f) => f.endsWith('.ttf')), name);
    assert.ok(files.includes('OFL.txt'), name);
  }
});

test('the chosen fonts are written for the whole session; anything unknown is the default', () => {
  assert.deepEqual(cleanFonts({ title: 'Comic', body: 'Exo 2' }), { title: 'Chakra Petch', body: 'Exo 2' });
  assert.match(fontconfigXml({ title: 'Orbitron', body: 'Nunito' }), /Scorpion Title<\/family><prefer><family>Orbitron/);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fonts-'));
  const calls = [];
  applyOsFonts({ body: 'Manrope' }, { home, run: (cmd, args) => calls.push([cmd, ...args]) });
  assert.match(fs.readFileSync(path.join(home, '.config/fontconfig/conf.d/50-scorpion.conf'), 'utf8'), /sans-serif<\/family><prefer><family>Manrope/);
  assert.deepEqual(calls[0], ['gsettings', 'set', 'org.gnome.desktop.interface', 'font-name', 'Manrope 11']);
  fs.rmSync(home, { recursive: true, force: true });
});
