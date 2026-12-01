// The apps store (Apps → Store, Installed, Updates): what the Flathub lists and the flatpak output become.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlathubHits, parseFlatpakList, STORE_SHELVES, updateApps, openFlatpak } from '../src/main/linux-control.js';

test('a Flathub list becomes apps: only usable ids and names, icons only from Flathub, installed ones marked', () => {
  const json = {
    hits: [
      { app_id: 'org.mozilla.firefox', name: 'Firefox', summary: ' Fast, Private & Safe Web Browser ', icon: 'https://dl.flathub.org/media/icons/128x128/org.mozilla.firefox.png' },
      { app_id: 'com.evil.App', name: 'Evil', summary: 'x', icon: 'https://evil.example/icon.png' },
      { app_id: 'bad id with spaces', name: 'Nope' },
      { app_id: 'org.no.Name', name: '  ' },
      null,
    ],
  };
  const apps = parseFlathubHits(json, new Set(['org.mozilla.firefox']));
  assert.deepEqual(apps, [
    { source: 'flathub', id: 'org.mozilla.firefox', name: 'Firefox', description: 'Fast, Private & Safe Web Browser', icon: 'https://dl.flathub.org/media/icons/128x128/org.mozilla.firefox.png', installed: true },
    { source: 'flathub', id: 'com.evil.App', name: 'Evil', description: 'x', icon: '', installed: false },
  ]);
});

test('a missing or odd Flathub answer gives an empty list', () => {
  assert.deepEqual(parseFlathubHits(undefined), []);
  assert.deepEqual(parseFlathubHits({ hits: 'x' }), []);
  assert.deepEqual(parseFlathubHits({}), []);
});

test('flatpak list output becomes the installed apps', () => {
  const out = 'org.videolan.VLC\tVLC\t3.0.21\nnot-an-app\tX\t1\ncom.spotify.Client\tSpotify\t\n';
  assert.deepEqual(parseFlatpakList(out), [
    { source: 'flathub', id: 'org.videolan.VLC', name: 'VLC', version: '3.0.21', installed: true },
    { source: 'flathub', id: 'com.spotify.Client', name: 'Spotify', version: '', installed: true },
  ]);
});

test('the store groups: popular first, each with an id, a name and a Flathub path', () => {
  assert.equal(STORE_SHELVES[0].id, 'popular');
  assert.ok(STORE_SHELVES.length >= 10);
  for (const s of STORE_SHELVES) assert.ok(s.id && s.name && /^collection\//.test(s.path), s.id);
  assert.equal(new Set(STORE_SHELVES.map((s) => s.id)).size, STORE_SHELVES.length);
});

test('updating and opening refuse an id that is not an app id', async () => {
  await assert.rejects(() => updateApps('x; rm -rf /'), /Which app/);
  assert.throws(() => openFlatpak('a b'), /Which app/);
  assert.throws(() => openFlatpak(''), /Which app/);
});
