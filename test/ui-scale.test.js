// The interface size: a zoom of the whole window, automatic on Scorpion OS by screen width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { autoUiScale, uiZoom, UI_SCALES } from '../src/main/ui-scale.js';

test('automatic size grows with the screen width', () => {
  assert.equal(autoUiScale(1366), 1);
  assert.equal(autoUiScale(1920), 1.5);
  assert.equal(autoUiScale(2560), 1.75);
  assert.equal(autoUiScale(3840), 2);
  assert.equal(autoUiScale(undefined), 1);
});

test('Automatic fits the screen on Linux only', () => {
  assert.equal(uiZoom({ uiScale: 'auto', platform: 'linux', widthPx: 2560 }), 1.75);
  assert.equal(uiZoom({ uiScale: 'auto', platform: 'win32', widthPx: 2560 }), 1);
  assert.equal(uiZoom({ uiScale: 'auto', platform: 'darwin', widthPx: 3840 }), 1);
});

test('a chosen size is used as it is, on any system', () => {
  for (const s of UI_SCALES) {
    assert.equal(uiZoom({ uiScale: String(s), platform: 'linux', widthPx: 3840 }), s);
    assert.equal(uiZoom({ uiScale: s, platform: 'win32', widthPx: 1280 }), s);
  }
});

test('an unknown size falls back to Automatic; bigger text multiplies', () => {
  assert.equal(uiZoom({ uiScale: '7', platform: 'linux', widthPx: 2560 }), 1.75);
  assert.equal(uiZoom({ uiScale: undefined, platform: 'win32' }), 1);
  assert.equal(uiZoom({ uiScale: '1.5', platform: 'win32', bigText: true }), 1.875);
  assert.equal(uiZoom({ uiScale: 'auto', platform: 'win32', bigText: true }), 1.25);
});

test('the size fits the height of the screen too: laptops, TVs, projectors', () => {
  assert.equal(autoUiScale(1920, 1200), 1.5);
  assert.equal(autoUiScale(1920, 1080), 1.5);
  assert.equal(autoUiScale(3840, 2160), 2);
  assert.equal(autoUiScale(1024, 768), 1);
  assert.equal(autoUiScale(2560, 1080), 1.5); // ultrawide: wide enough for 175%, too short for it
  assert.equal(autoUiScale(3840, 1080), 1.5);
});
