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
  for (const s of ['minimize it', 'minimize everything', 'set the volume to loud', 'volume up', 'what is the volume of a sphere in liters', 'tell me about brightness in photography today', '']) {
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

test('an app is closed by voice at once, without the model: "close Chrome", "quit the calculator"', () => {
  assert.deepEqual(parseQuickControl('close Chrome'), { say: 'Closing chrome.', window: 'chrome', action: 'close' });
  assert.equal(parseQuickControl('quit the calculator please').action, 'close');
  assert.equal(parseQuickControl('Hey Scorpion, close my notepad window').window, 'notepad');
  assert.equal(parseQuickControl('exit spotify').window, 'spotify');
  // not Scorpion itself, not a place or a thing: those go to the model
  for (const s of ['close it', 'close everything', 'close scorpion', 'close the orb', 'exit full screen', 'close settings', 'close this tab', 'close the door']) assert.equal(parseQuickControl(s), null, s);
  assert.equal(parseQuickControl('close Chrome', { lang: 'fr' }), null);
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /action === 'close'\) \{ const r = await winctl\.closeApp\(/);
  // closing can lose work: the orb asks aloud first, and only a plain yes closes; no voice, no shortcut (the model's approval card asks)
  const orb = fs.readFileSync(new URL('../src/renderer/orb-system.js', import.meta.url), 'utf8');
  assert.match(orb, /qc\.action === 'close' && !S\.voice\?\.installed\) return false;/);
  assert.match(orb, /confirmAloud\(`Should I close \$\{qc\.window\}\? Say yes to confirm, or no\.`/);
  assert.match(orb, /parseConfirm\(heard\) === true\) run\(\)/);
});
