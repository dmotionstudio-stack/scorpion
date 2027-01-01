import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDisplays, DISPLAY_SCALES, DISPLAY_TRANSFORMS } from '../src/main/os-pages.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS's native Display page reads and sets screens with wlr-randr (os/config/packages.list).
// The shipped wlr-randr (0.3.0) has no --json, so we parse its plain-text listing.
const SAMPLE = [
  'eDP-1 "AU Optronics Unknown (eDP-1)"',
  '  Make: AU Optronics',
  '  Model: Unknown',
  '  Serial: (null)',
  '  Enabled: yes',
  '  Modes:',
  '    1920x1080 px, 60.012000 Hz (preferred, current)',
  '    1920x1080 px, 60.012000 Hz',
  '    1280x720 px, 60.000000 Hz',
  '  Position: 0,0',
  '  Transform: normal',
  '  Scale: 1.000000',
  'HDMI-A-1 "Dell U2720Q (HDMI-A-1)"',
  '  Make: Dell',
  '  Model: U2720Q',
  '  Serial: (null)',
  '  Enabled: no',
  '  Modes:',
  '    2560x1440 px, 59.951000 Hz',
  '  Position: 1920,0',
  '  Transform: 90',
  '  Scale: 1.500000',
].join('\n');

test('wlr-randr text becomes tidy screen records', () => {
  const out = parseDisplays(SAMPLE);
  assert.equal(out.length, 2);
  const [a, b] = out;
  assert.deepEqual([a.name, a.label, a.on, a.scale, a.transform], ['eDP-1', 'AU Optronics', true, 1, 'normal']);
  assert.deepEqual([a.w, a.h, a.refresh], [1920, 1080, 60.012], 'the current mode');
  assert.equal(a.modes.length, 2, 'the duplicate 1920x1080 is merged');
  assert.deepEqual([a.modes[0].w, a.modes[0].h], [1920, 1080], 'biggest first');
  assert.deepEqual([b.on, b.scale, b.transform, b.label], [false, 1.5, '90', 'Dell U2720Q']);
  assert.deepEqual([b.w, b.h], [0, 0], 'an off screen has no current mode');
});

test('bad input is safe', () => {
  for (const x of ['', 'not json', '{}', '[1,2]', JSON.stringify([{}])]) assert.ok(Array.isArray(parseDisplays(x)));
  assert.equal(parseDisplays('nope').length, 0);
  assert.ok(DISPLAY_SCALES.includes(1.5) && DISPLAY_TRANSFORMS.includes('90'));
});

test('the page draws per-screen controls, safely', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const outputs = parseDisplays(SAMPLE);
  outputs[0].label = bad; // an attacker-named monitor
  const html = PAGES.display({ brightness: { level: 65 }, canScreens: true, outputs });
  assert.ok(!html.includes('<img src=x'), 'label escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  assert.match(html, /data-do="brightness"/);
  assert.match(html, /data-do="mode"/);
  assert.match(html, /data-do="scale"/);
  assert.match(html, /data-do="rotate"/);
  assert.match(html, /data-do="screen"/, 'two screens -> a use-this-screen switch');
  assert.match(html, /1920 \u00d7 1080 \u00b7 60 Hz/, 'a readable resolution option');
  // The off screen offers no resolution/scale controls, only the switch.
  assert.equal((html.match(/data-do="mode"/g) || []).length, 1, 'only the on screen has a resolution picker');
});
