import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseQuickControl } from '../src/renderer/orb-commands.js';

test('a spoken level sets the volume or the brightness at once', () => {
  assert.deepEqual(parseQuickControl('Set the volume to 40 percent'), { say: 'Volume 40 percent.', control: 'set_volume', amount: 40 });
  assert.equal(parseQuickControl('volume 70').amount, 70);
  assert.equal(parseQuickControl('turn the volume to fifty').amount, 50);
  assert.equal(parseQuickControl('Hey Scorpion, set the volume to max please').amount, 100);
  assert.equal(parseQuickControl('brightness to 30').control, 'brightness');
  assert.equal(parseQuickControl('brightness 2').amount, 5, 'a screen is never made black');
  assert.equal(parseQuickControl('volume 250').amount, 100);
});

test('a window is minimized, maximized, restored or brought up by name', () => {
  assert.deepEqual(parseQuickControl('minimize Chrome'), { say: 'Minimizing chrome.', window: 'chrome', action: 'minimize' });
  assert.equal(parseQuickControl('maximise the calculator please').action, 'maximize');
  assert.equal(parseQuickControl('restore my spotify window').window, 'spotify');
  assert.equal(parseQuickControl('bring up notepad').action, 'focus');
});

test('anything that is not clearly a control goes to the model', () => {
  for (const s of ['minimize it', 'minimize everything', 'set the volume to loud', 'volume up', 'what is the volume of a sphere in liters', 'tell me about brightness in photography today', '', 'close chrome']) {
    assert.equal(parseQuickControl(s), null, s);
  }
  assert.equal(parseQuickControl('set the volume to 40', { lang: 'fr' }), null);
});

test('the quick controls are wired through main and preload, and the assistant switch turns the orb, wake word and voice on together', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../src/main/main.js'), /h\('shell:voicecontrol'/);
  assert.match(read('../src/preload.cjs'), /shellVoiceControl: invoke\('shell:voicecontrol'\)/);
  assert.match(read('../src/renderer/orb-system.js'), /parseQuickControl\(text/);
  const app = read('../src/renderer/app.js');
  assert.match(app, /updateSettings\(\{ assistantMode: on, wakeWord: on, voiceSpeak: on \}\)/);
  assert.match(app, /setLoginStart\('orb'\)/);
  assert.match(read('../src/main/store.js'), /assistantMode: false/);
});
