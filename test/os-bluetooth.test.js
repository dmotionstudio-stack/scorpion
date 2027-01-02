import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBtShow, parseBtInfo, parsePairPrompt, btTypeLabel, btSendArgs } from '../src/main/os-pages.js';
import { cleanPrefs, isPref } from '../src/main/os-prefs.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS's native Bluetooth page (Settings -> Devices and Bluetooth) reads and pairs with bluetoothctl/BlueZ and
// sends/receives files with bt-obex (bluez-tools + bluez-obexd, os/config/packages.list). Pairing and file transfer need a
// real radio, so here we cover the text parsing and argument-building; the live pieces are noted in the page.

const SHOW = [
  'Controller AA:BB:CC:DD:EE:FF (public)',
  '\tName: scorpion',
  '\tAlias: Scorpion BT',
  '\tClass: 0x006c010c',
  '\tPowered: yes',
  '\tDiscoverable: no',
  '\tPairable: yes',
  '\tUUID: Generic Access        (00001800-0000-1000-8000-00805f9b34fb)',
].join('\n');

test('bluetoothctl show gives the adapter and its state', () => {
  const s = parseBtShow(SHOW);
  assert.deepEqual([s.adapter, s.powered, s.discoverable, s.pairable], ['Scorpion BT', true, false, true]);
  // No controller at all (no adapter, or the service is down) reads as nothing.
  const none = parseBtShow('No default controller available');
  assert.equal(none.adapter, null);
  assert.equal(none.powered, false);
  // Falls back to Name when there is no Alias.
  assert.equal(parseBtShow('Controller X\n\tName: bt0\n\tPowered: no').adapter, 'bt0');
});

const INFO = [
  'Device 00:1A:7D:DA:71:13 (public)',
  '\tName: WH-1000XM4',
  '\tAlias: Sony WH-1000XM4',
  '\tIcon: audio-headset',
  '\tPaired: yes',
  '\tTrusted: yes',
  '\tBlocked: no',
  '\tConnected: yes',
  '\tBattery Percentage: 0x50 (80)',
].join('\n');

test('bluetoothctl info gives a device and its state, with battery when it reports one', () => {
  const d = parseBtInfo(INFO);
  assert.deepEqual([d.name, d.icon, d.paired, d.trusted, d.connected, d.battery], ['Sony WH-1000XM4', 'audio-headset', true, true, true, 80]);
  // A device that says no battery.
  const k = parseBtInfo('Device 11:22:33:44:55:66\n\tName: K380\n\tIcon: input-keyboard\n\tPaired: yes\n\tConnected: no');
  assert.deepEqual([k.name, k.paired, k.connected, k.battery], ['K380', true, false, null]);
  assert.equal(btTypeLabel('audio-headset'), 'Headphones');
  assert.equal(btTypeLabel('input-keyboard'), 'Keyboard');
  assert.equal(btTypeLabel('something-unknown'), '');
});

test('the pairing agent prompts are read: confirm, enter, display, and the result', () => {
  assert.deepEqual(parsePairPrompt('[agent] Confirm passkey 428193 (yes/no):'), { kind: 'confirm', value: '428193' });
  assert.deepEqual(parsePairPrompt('\u001b[0;94m[agent]\u001b[0m Confirm passkey 42 (yes/no):'), { kind: 'confirm', value: '000042' }, 'colour codes stripped, code padded');
  assert.deepEqual(parsePairPrompt('[agent] Confirm pairing (yes/no):'), { kind: 'confirm', value: null });
  assert.deepEqual(parsePairPrompt('[agent] Authorize service 0000110b-0000-1000-8000-00805f9b34fb (yes/no):'), { kind: 'confirm', value: null });
  assert.deepEqual(parsePairPrompt('[agent] Enter passkey (number in 0-999999):'), { kind: 'passkey', value: null });
  assert.deepEqual(parsePairPrompt('[agent] Enter PIN code:'), { kind: 'pin', value: null });
  assert.deepEqual(parsePairPrompt('[agent] Passkey: 428193'), { kind: 'display', value: '428193' });
  assert.deepEqual(parsePairPrompt('Pairing successful'), { kind: 'success' });
  assert.equal(parsePairPrompt('Failed to pair: org.bluez.Error.AuthenticationFailed').kind, 'fail');
  assert.equal(parsePairPrompt('[bluetooth]# [CHG] Device 00:11 Connected: yes'), null, 'ordinary chatter is not a prompt');
  assert.equal(parsePairPrompt(''), null);
});

test('the file-send arguments are built safely', () => {
  assert.deepEqual(btSendArgs('00:1a:7d:da:71:13', '/home/me/a.pdf'), ['-p', '00:1A:7D:DA:71:13', '/home/me/a.pdf']);
  for (const bad of ['', 'not-a-mac', '00:1A:7D:DA:71', 'GG:11:22:33:44:55']) assert.throws(() => btSendArgs(bad, '/x'), /Which device/);
  assert.throws(() => btSendArgs('00:1A:7D:DA:71:13', ''), /Which file/);
});

test('the receive-files setting is a checked boolean', () => {
  assert.ok(isPref('btReceive', true) && isPref('btReceive', false));
  assert.equal(isPref('btReceive', 'yes'), false);
  assert.equal(cleanPrefs({ btReceive: true }).btReceive, true);
  assert.equal(cleanPrefs({}).btReceive, false, 'off by default');
  assert.equal(cleanPrefs({ btReceive: 'nope' }).btReceive, false, 'a bad value falls back to the default');
});

// A full page state: the adapter on, one connected and one paired device, one nearby, mid-pair with a passkey to confirm.
const STATE = {
  adapter: 'Scorpion BT', on: true, discoverable: false,
  devices: [
    { mac: '00:1A:7D:DA:71:13', name: 'Sony WH-1000XM4', type: 'Headphones', paired: true, connected: true, battery: 80 },
    { mac: '11:22:33:44:55:66', name: 'K380', type: 'Keyboard', paired: true, connected: false, battery: null },
  ],
  nearby: [{ mac: '4C:B9:9A:2E:01:7F', name: 'Pixel 8', type: 'Phone', paired: false, connected: false }],
  scanning: true,
  pairing: { mac: '4C:B9:9A:2E:01:7F', name: 'Pixel 8', prompt: { kind: 'confirm', value: '428193' } },
  pairResult: null, receive: false,
};

test('the page draws the Bluetooth controls, safely', () => {
  const html = PAGES.devices(STATE);
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  for (const act of ['power', 'discoverable', 'scan', 'pair', 'connect', 'disconnect', 'remove', 'send', 'receive', 'pairRespond']) {
    assert.match(html, new RegExp(`data-do="${act}"`), `${act} control present`);
  }
  assert.match(html, /428193/, 'the passkey to confirm is shown');
  assert.match(html, /Searching/, 'the scan shows as running');
  assert.match(html, /80%/, 'the battery level');
  assert.match(html, /Pixel 8/, 'a nearby device to pair');
});

test('device names from the air are escaped, not run', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const html = PAGES.devices({ ...STATE, pairing: null, devices: [{ mac: '00:11:22:33:44:55', name: evil, type: '', paired: true, connected: false, battery: null }] });
  assert.ok(!html.includes('<img src=x'), 'name escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
});

test('with no adapter, or Bluetooth off, only what fits is shown', () => {
  assert.match(PAGES.devices({ adapter: null }), /No Bluetooth/);
  const off = PAGES.devices({ ...STATE, on: false, pairing: null });
  assert.match(off, /data-do="power"/, 'the on/off switch stays');
  assert.doesNotMatch(off, /data-do="scan"/, 'nothing else while it is off');
});

test('the pin and passkey prompts ask for a code; display only shows one', () => {
  const pin = PAGES.devices({ ...STATE, pairing: { mac: STATE.nearby[0].mac, name: 'Pixel 8', prompt: { kind: 'pin', value: null } } });
  assert.match(pin, /data-form="pairRespond"/, 'a code form for a PIN');
  assert.match(pin, /name="code"/);
  const disp = PAGES.devices({ ...STATE, pairing: { mac: STATE.nearby[0].mac, name: 'Pixel 8', prompt: { kind: 'display', value: '428193' } } });
  assert.match(disp, /Type this code on the other device/);
  assert.match(disp, /428193/);
});
