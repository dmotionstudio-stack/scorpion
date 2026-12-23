// The "Check your download" page: the fingerprint it works out in the browser must be exactly what sha256sum would say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSha256, hashBlob, normalizeHash, parseChecksums, versionFromName, listsFor, listsForVersion, plainName, judge } from '../website/assets/fingerprint.js';

const ref = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

test('the in-browser SHA-256 agrees with Node on empty, short, block-edge and long inputs, in any piece size', () => {
  for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 65537]) {
    const buf = crypto.randomBytes(n);
    assert.equal(createSha256().update(buf).hex(), ref(buf), `${n} bytes at once`);
    for (const piece of [1, 7, 63, 64, 65, 4096]) {
      const sha = createSha256();
      for (let i = 0; i < buf.length; i += piece) sha.update(buf.subarray(i, i + piece));
      assert.equal(sha.hex(), ref(buf), `${n} bytes in pieces of ${piece}`);
    }
  }
  assert.equal(createSha256().update(Buffer.from('abc')).hex(), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('hashBlob reads a file in pieces, reports progress and can be stopped', async () => {
  const buf = crypto.randomBytes(3 * 1024 * 1024 + 123);
  const seen = [];
  assert.equal(await hashBlob(new Blob([buf]), { piece: 1024 * 1024, onProgress: (d, t) => seen.push([d, t]) }), ref(buf));
  assert.equal(seen.length, 4);
  assert.deepEqual(seen.at(-1), [buf.length, buf.length]);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(hashBlob(new Blob([buf]), { signal: stop.signal }), { name: 'AbortError' });
});

test('fingerprints are read from whatever way people copy them', () => {
  const h = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(normalizeHash(h), h);
  assert.equal(normalizeHash(` ${h.toUpperCase()} \n`), h);
  assert.equal(normalizeHash(h.match(/.{1,8}/g).join(' ')), h);
  assert.equal(normalizeHash(`SHA256: ${h}`), h);
  assert.equal(normalizeHash(h.match(/.{2}/g).join(':')), h);
  assert.equal(normalizeHash(h.slice(1)), '');
  assert.equal(normalizeHash('hello'), '');
  assert.equal(normalizeHash(''), '');
});

test('SHA256SUMS lines are read, whichever way the file was written', () => {
  const a = 'a'.repeat(64);
  const b = 'B'.repeat(64);
  const sums = `${a}  Scorpion Setup 0.1.129.exe\r\n${b} *Scorpion-0.1.129.dmg\n\nnot a line\n`;
  assert.deepEqual(parseChecksums(sums), [{ hash: a, name: 'Scorpion Setup 0.1.129.exe' }, { hash: 'b'.repeat(64), name: 'Scorpion-0.1.129.dmg' }]);
  assert.deepEqual(parseChecksums(''), []);
});

test('the version and the list to check against come from the file name, with the newest version for a renamed file', () => {
  assert.equal(versionFromName('Scorpion Setup 0.1.129.exe'), '0.1.129');
  assert.equal(versionFromName('Scorpion-0.1.72-arm64.dmg'), '0.1.72');
  assert.equal(versionFromName('scorpion_0.1.129_amd64.deb'), '0.1.129');
  assert.equal(versionFromName('Scorpion Setup 0.1.129 (1).exe'), '0.1.129');
  assert.equal(versionFromName('setup.exe'), '');
  const urls = (name, latest) => listsFor(name, latest).map((l) => l.url);
  const latest = { app: '0.1.200', voice: '0.1.201' };
  assert.deepEqual(urls('Scorpion Setup 0.1.129.exe', latest), ['/checksums/0.1.129/SHA256SUMS']);
  assert.deepEqual(urls('Scorpion-Voice-Setup-0.1.129.exe', latest), ['/checksums/voice-0.1.129/SHA256SUMS']);
  assert.deepEqual(urls('setup.exe', latest), ['/checksums/0.1.200/SHA256SUMS', '/checksums/0.1.200/SHA256SUMS-linux', '/checksums/voice-0.1.201/SHA256SUMS']);
  assert.deepEqual(urls('scorpion_0.1.129_amd64.deb', latest), ['/checksums/0.1.129/SHA256SUMS-linux']);
  assert.deepEqual(urls('Scorpion-0.1.129.AppImage', latest), ['/checksums/0.1.129/SHA256SUMS-linux']);
  assert.deepEqual(urls('scorpion.deb', latest), ['/checksums/0.1.200/SHA256SUMS-linux']);
  assert.deepEqual(urls('setup.exe'), []);
  assert.deepEqual(urls('scorpion-os-0.1-amd64 (1).iso'), ['/checksums/os/scorpion-os-0.1-amd64.iso.sha256']);
  assert.deepEqual(urls('scorpion-os-0.1.5-amd64.iso'), ['/checksums/os/scorpion-os-0.1.5-amd64.iso.sha256'], 'an OS image is never compared with the app');
  assert.equal(listsForVersion('0.1.129').length, 3);
  assert.equal(plainName('Scorpion Setup 0.1.129 (2).exe'), plainName('Scorpion-Setup-0.1.129.exe'));
});

test('only a file named in the list with another fingerprint is called bad; one we cannot find is only unconfirmed', () => {
  const a = 'a'.repeat(64);
  const c = 'c'.repeat(64);
  const lists = [{ label: 'Scorpion 0.1.129', entries: [{ hash: a, name: 'Scorpion-Setup-0.1.129.exe' }] }];
  assert.equal(judge(a, lists, 'renamed.exe').state, 'match');
  assert.equal(judge(c, lists, 'Scorpion Setup 0.1.129 (1).exe').state, 'mismatch');
  assert.equal(judge(c, lists, 'scorpion_0.1.129_amd64.deb').state, 'unlisted');
  assert.equal(judge(c, lists, 'setup.exe').state, 'unlisted');
  assert.equal(judge(c, lists).state, 'unlisted');
  assert.equal(judge(a, [{ label: 'x', entries: null }], 'x.exe').state, 'unknown');
  assert.equal(judge(a, []).state, 'unknown');
});

test('the Scorpion Voice list is passed on from its GitHub release, and nothing else is', async () => {
  const { GET } = await import('../website/api/checksums.js');
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(String(url)); return String(url).includes('v0.1.129/') ? new Response('abc  file') : new Response('', { status: 404 }); };
  try {
    const get = (p) => GET(new Request(`https://x.test/checksums/${p}`), {});
    assert.equal(await (await get('voice-0.1.129/SHA256SUMS')).text(), 'abc  file');
    assert.equal((await get('voice-9.9.9/SHA256SUMS')).status, 404);
    assert.equal((await get('voice-0.1.129/SHA256SUMS.asc')).status, 200);
    assert.match(asked.at(-1), /scorpion-voice-v0\.1\.129\/SHA256SUMS\.asc$/);
    assert.equal((await get('voice-0.1.129/SHA256SUMS-linux')).status, 404);
    const before = asked.length;
    assert.equal((await get('voice-0.1.129/Scorpion-Voice-Setup-0.1.129.exe')).status, 404);
    assert.equal((await get('voice-..%2F..%2Fx/SHA256SUMS')).status, 404);
    assert.equal(asked.length, before, 'no request for anything but a list');
    assert.match(asked[0], /releases\/download\/scorpion-voice-v0\.1\.129\/SHA256SUMS$/);
  } finally { globalThis.fetch = real; }
});

test('the page has the checker, no fixed old version in its commands, and commands that name the real files', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../website/verify.html', import.meta.url), 'utf8');
  assert.match(page, /type="file" data-file/);
  assert.match(page, /assets\/verify\.js/);
  assert.doesNotMatch(page, /0\.1\.\d+/, 'versions are filled in from the newest release');
  assert.match(page, /Downloads\\Scorpion-Setup-/);
  assert.match(await readFile(new URL('../website/assets/style.css', import.meta.url), 'utf8'), /\.progress-row\[hidden\][^}]*display: none/);
});
