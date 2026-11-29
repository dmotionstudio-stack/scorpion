import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS } from '../website/data/catalog.js';
import { INSTALLER, OWN_KEY, countDownload, githubDownloads, isOurFile, ownDownloads, totalDownloads } from '../website/lib/downloads.js';
import { resetMemoryKV, memoryKV } from '../website/lib/kv.js';
import * as downloadsCount from '../website/api/downloads-count.js';
import worker from '../website/worker.js';

const SESSION = 'cs_test_abcdefghij1234567890';
const VERSION = '0.1.8';
const KEY = `${VERSION}/${PLATFORMS.win.files(VERSION)[0].file}`; // where the release workflow puts the Windows installer

let realFetch;
let githubReleases; // what api.github.com answers for /releases
let githubStatus;
let asked; // the GitHub pages asked for

const asset = (name, download_count) => ({ name, download_count, size: 10, browser_download_url: `https://github.com/x/${name}` });

function fakeFetch(url) {
  const u = new URL(url);
  if (u.hostname === 'api.github.com') {
    asked.push(u.pathname + u.search);
    if (githubStatus !== 200) return Promise.resolve(new Response('{}', { status: githubStatus }));
    if (u.pathname.endsWith('/releases/latest')) {
      return Promise.resolve(new Response(JSON.stringify({ tag_name: `v${VERSION}`, html_url: 'https://github.com/x/releases', assets: [asset(`Scorpion-Setup-${VERSION}.exe`, 5)] })));
    }
    const page = Number(u.searchParams.get('page') || 1);
    return Promise.resolve(new Response(JSON.stringify(githubReleases.slice((page - 1) * 100, page * 100))));
  }
  // Stripe: a paid Windows Standard order
  return Promise.resolve(new Response(JSON.stringify({ payment_status: 'paid', metadata: { edition: 'standard', platform: 'win', version: VERSION } })));
}

const store = new Map();
const AUTH_KV = {
  async get(k) { return store.get(k) ?? null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
};

// R2's binding for a bucket holding the Windows installer (a whole file, or a range of it).
const bucket = {
  async head(key) { return key === KEY ? {} : null; },
  async get(key, opts) {
    if (key !== KEY) return null;
    const data = new TextEncoder().encode('0123456789');
    const range = /bytes=(\d+)-(\d+)/.exec(opts?.range?.get?.('range') || '');
    if (range) {
      const offset = Number(range[1]), length = Number(range[2]) - offset + 1;
      return { body: new Blob([data.slice(offset, offset + length)]).stream(), size: data.length, range: { offset, length }, httpEtag: '"x"', writeHttpMetadata() {} };
    }
    return { body: new Blob([data]).stream(), size: data.length, httpEtag: '"x"', writeHttpMetadata() {} };
  },
};

beforeEach(() => {
  resetMemoryKV();
  store.clear();
  githubReleases = [];
  githubStatus = 200;
  asked = [];
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_x', DOWNLOAD_BASE_URL: 'r2://scorpion-downloads' });
  realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

const own = () => Number(store.get(OWN_KEY) || 0);
const call = (path, headers, env = { AUTH_KV, DOWNLOADS: bucket }) => worker.fetch(new Request(`https://site.test${path}`, { headers }), env);

test('only the installers count, from every release, never update notes, checksums or block maps', async () => {
  assert.ok(['a.exe', 'a.dmg', 'a.AppImage', 'a.deb', 'a.zip', 'A.EXE'].every((n) => INSTALLER.test(n)));
  assert.ok(['a.exe.blockmap', 'latest.yml', 'latest-mac.yml', 'a.iso.sha256', 'a.dmg.blockmap'].every((n) => !INSTALLER.test(n)));
  githubReleases = [
    { assets: [asset('Scorpion-Setup-0.1.8.exe', 100), asset('Scorpion-Setup-0.1.8.exe.blockmap', 9000), asset('latest.yml', 5000), asset('Scorpion-0.1.8.dmg', 40)] },
    { assets: [asset('Scorpion-Setup-0.1.7.exe', 60), asset('Scorpion-0.1.7.AppImage', 7), asset('Scorpion-0.1.7-arm64.dmg.blockmap', 800)] },
    { assets: [] },
  ];
  assert.equal(await githubDownloads(), 100 + 40 + 60 + 7);
});

test('more than a hundred releases are read page by page', async () => {
  githubReleases = Array.from({ length: 101 }, () => ({ assets: [asset('a.exe', 2)] }));
  assert.equal(await githubDownloads(), 202);
  assert.equal(asked.length, 2);
  assert.match(asked[1], /page=2/);
});

test('the total is GitHub plus the downloads we served ourselves', async () => {
  githubReleases = [{ assets: [asset('a.exe', 120)] }];
  await memoryKV.put(OWN_KEY, '30');
  assert.deepEqual(await totalDownloads(), { total: 150, github: 120, own: 30 });
  const res = await downloadsCount.GET(new Request('https://site.test/api/downloads-count'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual(await res.json(), { total: 150, github: 120, own: 30 });
});

test('when GitHub cannot be read there is no total at all, never a wrong low one', async () => {
  githubStatus = 403;
  await memoryKV.put(OWN_KEY, '30');
  const res = await downloadsCount.GET(new Request('https://site.test/api/downloads-count'));
  assert.equal(res.status, 502);
  assert.equal((await res.json()).total, undefined);
});

test('a download is counted once; resuming one, or a HEAD, is not a new download', async () => {
  const req = (init = {}) => new Request('https://site.test/dl/win', init);
  await countDownload(req(), { AUTH_KV });
  assert.equal(own(), 1);
  await countDownload(req({ headers: { range: 'bytes=0-' } }), { AUTH_KV });
  assert.equal(own(), 2);
  await countDownload(req({ headers: { range: 'bytes=500-' } }), { AUTH_KV });
  await countDownload(req({ method: 'HEAD' }), { AUTH_KV });
  assert.equal(own(), 2);
  assert.equal(await ownDownloads({ AUTH_KV }), 2);
  assert.equal(await ownDownloads({}), 0); // a Worker without its KV counts nothing
  await countDownload(req(), {}); // and does not fail
});

test('a free installer served from our own bucket is counted', async () => {
  const res = await call('/dl/win');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '0123456789');
  assert.equal(own(), 1);
});

test('a free installer that goes to GitHub is not counted by us (GitHub counts it)', async () => {
  const noBucket = { head: async () => null, get: async () => null };
  const res = await call('/dl/win', {}, { AUTH_KV, DOWNLOADS: noBucket });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/github\.com\//);
  assert.equal(own(), 0);
});

test('a paid download is counted once, a resume of it is not, and a missing file is not', async () => {
  const path = `/api/download?session_id=${SESSION}&file=win`;
  assert.equal((await call(path)).status, 200);
  assert.equal(own(), 1);
  assert.equal((await call(path, { range: 'bytes=3-6' })).status, 206);
  assert.equal(own(), 1); // the same download, resumed
  assert.equal((await call(path, { range: 'bytes=0-4' })).status, 206);
  assert.equal(own(), 2); // a fresh one that happens to ask for a range from the start

  const empty = { head: async () => null, get: async () => null };
  assert.equal((await call(path, {}, { AUTH_KV, DOWNLOADS: empty })).status, 404);
  assert.equal(own(), 2); // nothing went out
});

test('a file served from a public address of our own is counted at the redirect', async () => {
  process.env.DOWNLOAD_BASE_URL = 'https://downloads.example.com';
  assert.equal(isOurFile('https://downloads.example.com/0.1.8/x.exe'), true);
  assert.equal(isOurFile('https://github.com/x/y.exe'), false);
  assert.equal(isOurFile('https://downloads.example.com.evil.test/x.exe'), false);
  const res = await call(`/api/download?session_id=${SESSION}&file=win`);
  assert.equal(res.status, 302);
  assert.equal(own(), 1);
});
