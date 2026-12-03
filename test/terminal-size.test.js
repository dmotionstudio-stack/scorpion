import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { footConfig, writeFootSize, FOOT_MARK } from '../src/main/linux-control.js';

// The terminal (foot) started at 8 pt and ignored the interface size: its text was too small to read on a big screen.
const root = path.resolve(import.meta.dirname, '..');
const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'foot-'));

test('the terminal text and title bar grow with the interface size, within limits', () => {
  assert.match(footConfig(1), /font=monospace:size=11\n/);
  assert.match(footConfig(1.5), /font=monospace:size=16\.5\n/);
  assert.match(footConfig(1.5), /\nsize=39\nbutton-width=39\nborder-width=3\n/);
  assert.match(footConfig(2), /font=monospace:size=22\n/);
  assert.match(footConfig(0.2), /font=monospace:size=11\n/); // never smaller than the default
  assert.match(footConfig(9), /font=monospace:size=27\.5\n/); // nor absurdly big
  assert.match(footConfig('x'), /font=monospace:size=11\n/);
  assert.ok(footConfig(1.5).startsWith(FOOT_MARK));
});

test("Scorpion writes the terminal's file when there is none, updates its own, and never touches a person's own", () => {
  const h = home();
  const file = path.join(h, '.config', 'foot', 'foot.ini');
  assert.equal(writeFootSize(1.5, h), true);
  assert.match(fs.readFileSync(file, 'utf8'), /size=16\.5/);
  assert.equal(writeFootSize(2, h), true); // its own file follows the new size
  assert.match(fs.readFileSync(file, 'utf8'), /size=22/);
  fs.writeFileSync(file, '[main]\nfont=Fira Code:size=14\n'); // the person's own
  assert.equal(writeFootSize(1.5, h), false);
  assert.equal(fs.readFileSync(file, 'utf8'), '[main]\nfont=Fira Code:size=14\n');
  fs.rmSync(h, { recursive: true, force: true });
});

test('the image ships a terminal default bigger than the 8 pt one, and the interface size reaches the terminal', () => {
  const ini = fs.readFileSync(path.join(root, 'os/rootfs/etc/xdg/foot/foot.ini'), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10)); // (a Windows checkout has CRLF)
  assert.match(ini, /\[main\]\nfont=monospace:size=11\n/);
  assert.match(ini, /\[csd\]/);
  const src = fs.readFileSync(path.join(root, 'src/main/linux-control.js'), 'utf8');
  assert.match(src, /export async function textScale\(factor\) \{[\s\S]*?writeFootSize\(factor\)/);
});
