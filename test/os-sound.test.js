import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAudioNodes, parseSinkInputs, parseCards } from '../src/main/os-pages.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS's native Sound page replaces the pavucontrol "Advanced" hand-off. The default output/input and the
// device lists come from wpctl; the per-app streams and card profiles come from pactl. We can't drive real audio
// here, so we parse fake CLI output (like the Display text parser) and check the page draws its controls safely.
// Needs real hardware: the live microphone meter (renderer Web Audio) and the actual wpctl/pactl calls.

const WPCTL = [
  "PipeWire 'pipewire-0' [1.0.5, tester@scorpion-vm, cookie:123]",
  ' └─ Clients:',
  '        33. WirePlumber                         [1.0.5, tester@scorpion-vm, pid:1022]',
  '',
  'Audio',
  ' ├─ Devices:',
  ' │      42. Built-in Audio                      [alsa]',
  ' │',
  ' ├─ Sinks:',
  ' │  *   46. Built-in Audio Analog Stereo        [vol: 0.40]',
  ' │      47. USB Headset                         [vol: 1.00 MUTED]',
  ' │',
  ' ├─ Sources:',
  ' │  *   48. Built-in Audio Analog Stereo        [vol: 0.85]',
  ' │      49. USB Headset Mono                    [vol: 1.00]',
  ' │',
  ' └─ Streams:',
  '',
  'Video',
  ' ├─ Sinks:',
  ' │      70. Not audio                           [vol: 1.00]',
].join('\n');

const SINK_INPUTS = [
  'Sink Input #42',
  '\tDriver: PipeWire',
  '\tClient: 40',
  '\tSink: 46',
  '\tMute: no',
  '\tVolume: front-left: 26214 /  40% / -24.08 dB,   front-right: 26214 /  40% / -24.08 dB',
  '\t        balance 0.00',
  '\tProperties:',
  '\t\tapplication.name = "Firefox"',
  '\t\tmedia.name = "YouTube"',
  '\t\tnode.name = "Firefox"',
  '',
  'Sink Input #43',
  '\tMute: yes',
  '\tVolume: mono: 65536 / 100% / 0.00 dB',
  '\tProperties:',
  '\t\tmedia.name = "Ringtone"',
  '\t\tnode.name = "bell"',
].join('\n');

const CARDS = [
  'Card #50',
  '\tName: alsa_card.pci-0000_00_1f.3',
  '\tDriver: alsa',
  '\tProfiles:',
  '\t\toutput:analog-stereo: Analog Stereo Output (sinks: 1, sources: 0, priority: 6500, available: yes)',
  '\t\toutput:analog-stereo+input:analog-stereo: Analog Stereo Duplex (sinks: 1, sources: 1, priority: 6600, available: yes)',
  '\t\tinput:analog-stereo: Analog Stereo Input (sinks: 0, sources: 1, priority: 2, available: no)',
  '\t\toff: Off (sinks: 0, sources: 0, priority: 0, available: yes)',
  '\tActive Profile: output:analog-stereo+input:analog-stereo',
  '\tPorts:',
  '\t\tanalog-output-speaker: Speakers (type: Speaker, priority: 10000, latency offset: 0 usec, availability unknown)',
  '\tProperties:',
  '\t\talsa.card = "0"',
  '\t\tdevice.description = "Built-in Audio"',
].join('\n');

test('wpctl status yields the output and input device lists', () => {
  const { sinks, sources } = parseAudioNodes(WPCTL);
  assert.deepEqual(sinks, [
    { id: 46, name: 'Built-in Audio Analog Stereo', active: true },
    { id: 47, name: 'USB Headset', active: false },
  ]);
  assert.deepEqual(sources, [
    { id: 48, name: 'Built-in Audio Analog Stereo', active: true },
    { id: 49, name: 'USB Headset Mono', active: false },
  ]);
  // The Video block's sink is not an audio output.
  assert.ok(!sinks.some((s) => s.id === 70));
});

test('per-app streams come from pactl list sink-inputs', () => {
  assert.deepEqual(parseSinkInputs(SINK_INPUTS), [
    { index: 42, level: 40, muted: false, name: 'Firefox' },
    { index: 43, level: 100, muted: true, name: 'Ringtone' }, // no application.name -> media.name
  ]);
});

test('card profiles come from pactl list cards, unavailable ones dropped', () => {
  const cards = parseCards(CARDS);
  assert.equal(cards.length, 1);
  const [c] = cards;
  assert.equal(c.card, 'alsa_card.pci-0000_00_1f.3');
  assert.equal(c.label, 'Built-in Audio');
  assert.equal(c.active, 'output:analog-stereo+input:analog-stereo');
  assert.deepEqual(c.profiles.map((p) => p.id), ['output:analog-stereo', 'output:analog-stereo+input:analog-stereo', 'off']);
  assert.equal(c.profiles.find((p) => p.id === 'off').name, 'Off');
  // A Ports entry that looks like a profile line is not mistaken for one.
  assert.ok(!c.profiles.some((p) => p.id === 'analog-output-speaker'));
});

test('bad input is safe', () => {
  for (const x of ['', 'not a tree', '{}', 'Audio\n no colon']) {
    const { sinks, sources } = parseAudioNodes(x);
    assert.ok(Array.isArray(sinks) && Array.isArray(sources));
  }
  assert.deepEqual(parseSinkInputs(''), []);
  assert.deepEqual(parseCards(''), []);
  assert.deepEqual(parseCards('Card #1\n\tName: x\n\tProfiles:\n'), [], 'a card with no profiles is left out');
});

const STATE = {
  sink: { level: 40, muted: false },
  source: { level: 85, muted: false },
  outputs: parseAudioNodes(WPCTL).sinks,
  inputs: parseAudioNodes(WPCTL).sources,
  apps: parseSinkInputs(SINK_INPUTS),
  cards: parseCards(CARDS),
};

test('the Sound page draws every control, safely', () => {
  const html = PAGES.sound(STATE, { micTest: false });
  for (const act of ['volume', 'mute', 'inputVolume', 'inputMute', 'output', 'input', 'appVolume', 'appMute', 'profile']) {
    assert.match(html, new RegExp(`data-do="${act}"`), act);
  }
  assert.match(html, /data-mictest/, 'a microphone-test toggle');
  assert.match(html, /Test your microphone/);
  assert.match(html, /Analog Stereo Duplex/, 'a readable profile option');
  assert.match(html, /Firefox/);
  assert.match(html, /Use this/, 'the non-default devices can be chosen');
  assert.equal((html.match(/data-do="output"/g) || []).length, 1, 'only the idle output gets a Use this');
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  assert.ok(!/undefined|NaN|\[object/.test(html));
});

test('the meter appears only while the test is on, and a hostile app name is escaped', () => {
  const off = PAGES.sound(STATE, { micTest: false });
  assert.doesNotMatch(off, /data-mic-bar/);
  const on = PAGES.sound(STATE, { micTest: true });
  assert.match(on, /data-mic-bar/, 'the level meter shows when testing');
  assert.match(on, /aria-checked="true"/);

  const evil = { ...STATE, apps: [{ index: 9, level: 50, muted: false, name: '<img src=x onerror=alert(1)>' }] };
  const html = PAGES.sound(evil, {});
  assert.ok(!html.includes('<img src=x'), 'app name escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
});

test('empty and absent states read plainly', () => {
  assert.match(PAGES.sound({ ...STATE, apps: [] }, {}), /Nothing is playing right now/);
  assert.match(PAGES.sound({}, {}), /No sound device was found/);
  // No cards -> no profiles card; no input -> no microphone/test cards.
  const outputOnly = PAGES.sound({ sink: { level: 30, muted: true }, outputs: parseAudioNodes(WPCTL).sinks }, {});
  assert.doesNotMatch(outputOnly, /data-do="profile"/);
  assert.doesNotMatch(outputOnly, /data-mictest/);
  assert.match(outputOnly, /Muted/);
});
