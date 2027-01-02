import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDisplays, screenChoice, screenKey, screenSteps, screenPlace, mainScreen, layoutScreens, DISPLAY_SCALES, DISPLAY_TRANSFORMS } from '../src/main/os-pages.js';
import { cleanPrefs, isPref } from '../src/main/os-prefs.js';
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

test('the kept choices are put back, one screen always stays on, and nothing is done twice', () => {
  const outs = parseDisplays(SAMPLE);
  const [a, b] = outs;
  assert.deepEqual(screenSteps(outs, () => null), []);
  assert.deepEqual(screenSteps(outs, screenChoice), [], 'already so');
  const want = { [a.name]: { on: false, mode: null, scale: 1, transform: 'normal' }, [b.name]: { on: true, mode: '2560x1440@59.951', scale: 2, transform: '90' } };
  assert.deepEqual(screenSteps(outs, (o) => want[o.name]), [
    ['--output', 'HDMI-A-1', '--on', '--mode', '2560x1440@59.951Hz', '--scale', '2'], ['--output', 'eDP-1', '--off']]);
  // The other screen was taken out, and this one had been off.
  assert.deepEqual(screenSteps([{ ...a, on: false }], (o) => want[o.name]), [['--output', 'eDP-1', '--on']]);
  // A resolution it does not have (another cable) is left alone.
  assert.deepEqual(screenSteps([a], () => ({ ...screenChoice(a), mode: '9999x9999@60' })), []);
  const screens = { [screenKey(a)]: screenChoice(a), [screenKey(b)]: screenChoice(b) };
  assert.ok(isPref('screens', screens));
  assert.deepEqual(cleanPrefs({ screens }).screens, screens);
  for (const bad of [null, [], { x: { on: true, mode: '1; reboot', scale: 1, transform: 'normal' } }, { x: { on: true, mode: null, scale: 7, transform: 'normal' } }]) assert.equal(isPref('screens', bad), false);
});

test('a change has to be kept, or it goes back', () => {
  const outputs = parseDisplays(SAMPLE);
  const html = PAGES.display({ brightness: null, canScreens: true, outputs, trying: 14200 });
  assert.match(html, /Keep this screen setting\?[\s\S]*data-left>15<[\s\S]*data-do="keep"[\s\S]*data-do="undo"/);
  assert.doesNotMatch(PAGES.display({ brightness: null, canScreens: true, outputs, trying: null }), /data-do="keep"/);
});

// Two screens, both on: for the arrangement picker and the to-scale diagram.
const TWO = [
  'eDP-1 "Main (eDP-1)"', '  Enabled: yes', '  Modes:', '    1920x1080 px, 60.000000 Hz (current)', '  Position: 0,0', '  Transform: normal', '  Scale: 1.000000',
  'HDMI-A-1 "Side (HDMI-A-1)"', '  Enabled: yes', '  Modes:', '    1920x1080 px, 60.000000 Hz (current)', '  Position: 1920,0', '  Transform: normal', '  Scale: 1.000000',
].join('\n');

test('a screen keeps its place, and can be put next to the main one', () => {
  const outs = parseDisplays(TWO);
  const [main, side] = outs;
  assert.deepEqual([main.x, main.y, side.x, side.y], [0, 0, 1920, 0], 'positions are read');
  assert.equal(screenPlace(side, main), 'right');
  assert.equal(screenPlace(parseDisplays(['X "X"', '  Enabled: yes', '  Modes:', '    800x600 px, 60.000000 Hz (current)', '  Position: 0,-600', '  Scale: 1.000000'].join('\n'))[0], main), 'above');
  // Moving the side screen below the main one is a single --pos step.
  const want = { [side.name]: { ...screenChoice(side), x: 0, y: 1080 } };
  assert.deepEqual(screenSteps(outs, (o) => want[o.name] || null), [['--output', 'HDMI-A-1', '--pos', '0,1080']]);
});

test('screens are placed side by side: turned, resized, three of them, and never at a negative place', () => {
  const screen = (name, more = {}) => ({ name, label: name, on: true, w: 1920, h: 1080, refresh: 60, scale: 1, transform: 'normal', x: 0, y: 0, ...more });
  const main = screen('A');
  const place = (outs, sides, m = main) => layoutScreens(outs, m, (o) => sides[o.name]);
  assert.deepEqual(place([main, screen('B')], { B: 'left' }), { A: { x: 1920, y: 0 }, B: { x: 0, y: 0 } }, 'the main one moves over instead');
  const up = screen('B', { transform: '90' });
  assert.deepEqual(place([main, up], { B: 'left' }), { A: { x: 1080, y: 0 }, B: { x: 0, y: 0 } }, 'upright: 1080 wide');
  assert.deepEqual(place([main, up], { B: 'above' }), { A: { x: 0, y: 1920 }, B: { x: 0, y: 0 } });
  assert.deepEqual(place([main, screen('B'), screen('C')], { B: 'right', C: 'right' }), { A: { x: 0, y: 0 }, B: { x: 1920, y: 0 }, C: { x: 3840, y: 0 } });
  const big = screen('A', { scale: 2 });
  assert.deepEqual(place([big, screen('B')], { B: 'right' }, big).B, { x: 960, y: 0 }, 'no gap beside a screen at 200%');
  assert.deepEqual(place([screen('O', { on: false, w: 0, h: 0 }), main, screen('B')], { B: 'right' }), { A: { x: 0, y: 0 }, B: { x: 1920, y: 0 } }, 'an off screen takes no room');
  assert.equal(mainScreen([screen('O', { on: false }), screen('L', { x: 0 }), screen('M', { x: 1920 })], { [screenKey(screen('M'))]: { side: 'main' } }).name, 'M', 'the kept main screen, not the one in the corner');
  assert.equal(mainScreen([screen('O', { on: false }), main]).name, 'A');
  // The side is kept, and the page names the main screen.
  const kept = { [screenKey(main)]: { ...screenChoice(main), side: 'main' }, 'B B': { ...screenChoice(up), side: 'left' } };
  assert.ok(isPref('screens', kept));
  assert.equal(isPref('screens', { x: { ...screenChoice(main), side: 'under' } }), false);
  const html = PAGES.display({ brightness: null, canScreens: true, main: 'A', outputs: [{ ...main, x: 1080, modes: [] }, { ...up, modes: [] }] });
  assert.match(html, /Position of B[\s\S]*selected>Left of A/);
});

test('the Display page shows night light and, with two screens, the arrangement', () => {
  const html = PAGES.display({ brightness: null, canScreens: true, outputs: parseDisplays(TWO), nightlight: { on: true, warmth: 70, schedule: 'custom', from: '20:00', to: '06:00' } });
  assert.match(html, /Night light/);
  assert.match(html, /data-do="nightlight"/);
  assert.match(html, /data-as="warmth"/);
  assert.match(html, /In the evening/, 'the evening schedule option');
  assert.match(html, /Arrangement/);
  assert.match(html, /data-do="arrange"/);
  assert.match(html, /Right of/, 'the side screen reads as right of the main one');
  assert.ok(!/undefined|NaN|\[object/.test(html));
  // Off, the warmth and schedule rows are hidden; one screen means no arrangement.
  assert.doesNotMatch(PAGES.display({ brightness: null, canScreens: true, outputs: parseDisplays(TWO), nightlight: { on: false, warmth: 50, schedule: 'always', from: '20:00', to: '06:00' } }), /data-as="warmth"/);
  assert.doesNotMatch(PAGES.display({ brightness: null, canScreens: true, outputs: parseDisplays(SAMPLE) }), /data-do="arrange"/);
});

test('night light settings are checked', () => {
  const ok = { on: true, warmth: 60, schedule: 'custom', from: '20:00', to: '06:00' };
  assert.ok(isPref('nightlight', ok));
  assert.equal(cleanPrefs({ nightlight: ok }).nightlight.warmth, 60);
  assert.equal(cleanPrefs({ nightlight: { bad: 1 } }).nightlight.on, false, 'a bad value falls back to the default');
  for (const bad of [null, {}, { on: true, warmth: 200, schedule: 'always', from: '20:00', to: '06:00' },
    { on: true, warmth: 50, schedule: 'nope', from: '20:00', to: '06:00' },
    { on: true, warmth: 50, schedule: 'custom', from: '25:00', to: '06:00' }]) assert.equal(isPref('nightlight', bad), false);
});
