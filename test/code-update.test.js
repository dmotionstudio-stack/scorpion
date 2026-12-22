import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createPackage, extractFile, listPackage } from '@electron/asar';
import { baseOf, makePack, openPack, joinAsar, readAsar, packName, createCodeUpdates, chooseCode, healthyCode, failedCode } from '../src/main/code-update.js';
import { createAppUpdates } from '../src/main/app-updates.js';
import { liteConfig } from '../scripts/make-lite-config.mjs';

// Scorpion Voice updates inside itself: only its own code comes down, and the installed program is never touched.
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-code-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function build(name, version, { lib = 'lib 1', extra = '' } = {}) {
  const src = path.join(tmp, `${name}-src`);
  const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(src, p)), { recursive: true }); fs.writeFileSync(path.join(src, p), s); };
  put('package.json', JSON.stringify({ version }));
  put('src/main/main.js', `export const v = '${version}';`);
  if (extra) put(extra, 'new file é');
  put('node_modules/a/index.js', lib);
  put('node_modules/b/deep/x.js', 'x'.repeat(5000));
  const res = path.join(tmp, name);
  fs.mkdirSync(path.join(res, 'app.asar.unpacked', 'node_modules', 'b'), { recursive: true });
  fs.writeFileSync(path.join(res, 'app.asar.unpacked', 'node_modules', 'b', 'native.node'), 'native');
  await createPackage(src, path.join(res, 'app.asar'));
  return res;
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const nums = (r) => path.join(r, 'app.asar');
const [old, next, engine] = [await build('old', '0.1.1'), await build('next', '0.1.2', { extra: 'src/shared/deep/new.js' }), await build('engine', '0.1.3', { lib: 'a longer library' })];

function release(res, version, change = {}) {
  const pack = change.pack || makePack(nums(res)), n = packName(version, 'win32', 'x64');
  const files = { [`u/${n}.pack`]: pack, [`u/${n}.json`]: { version, base: baseOf(readAsar(nums(res)).header, '44'), size: pack.length, sha256: sha(pack), ...change.json } };
  return { files, release: { assets: Object.keys(files).map((u) => ({ name: u.slice(2), browser_download_url: u })) } };
}
const updates = (data, files) => createCodeUpdates({ data, resources: old, installed: '0.1.1', electron: '44', platform: 'win32', arch: 'x64', fetchJson: async (u) => files[u], fetchBytes: async (u) => files[u] });

test('the new code joined with the installed libraries is a complete app', () => {
  const to = path.join(tmp, 'joined.asar');
  const size = joinAsar(nums(old), openPack(makePack(nums(next))), to);
  assert.equal(fs.statSync(to).size, size);
  for (const f of ['package.json', 'src/main/main.js', 'src/shared/deep/new.js', 'node_modules/a/index.js', 'node_modules/b/deep/x.js']) assert.deepEqual(extractFile(to, path.normalize(f)), extractFile(nums(next), path.normalize(f)), f);
  assert.deepEqual(listPackage(to).sort(), listPackage(nums(next)).sort());
});

test('found, put in place, used on the next start, and kept once it runs', async () => {
  const data = path.join(tmp, 'data1');
  const { files, release: rel } = release(next, '0.1.2');
  const u = updates(data, files);
  const before = sha(fs.readFileSync(nums(old)));
  await u.stage(await u.find(rel, '0.1.2'));
  const c = chooseCode({ data, installed: '0.1.1', resources: old });
  assert.equal(c.version, '0.1.2');
  assert.match(extractFile(c.asar, path.normalize('src/main/main.js')).toString(), /0\.1\.2/);
  assert.equal(fs.readFileSync(path.join(path.dirname(c.asar), 'app.asar.unpacked', 'node_modules', 'b', 'native.node'), 'utf8'), 'native');
  healthyCode(data, '0.1.2', '0.1.1');
  for (let i = 0; i < 8; i++) assert.equal(chooseCode({ data, installed: '0.1.1', resources: old })?.version, '0.1.2');
  assert.equal(sha(fs.readFileSync(nums(old))), before, 'the installed program is untouched');
  // A newer installer wins, and what was kept is cleared without touching the libraries it pointed to.
  assert.equal(chooseCode({ data, installed: '0.1.3', resources: old }), null);
  healthyCode(data, '0.1.3', '0.1.3');
  assert.deepEqual(fs.readdirSync(path.join(data, 'app-code')), ['state.json']);
  assert.ok(fs.existsSync(path.join(old, 'app.asar.unpacked', 'node_modules', 'b', 'native.node')));
});

test('a version that does not come up is given up, and not offered again', async () => {
  const data = path.join(tmp, 'data2');
  const { files, release: rel } = release(next, '0.1.2');
  const u = updates(data, files);
  await u.stage(await u.find(rel, '0.1.2'));
  for (let i = 0; i < 4; i++) assert.ok(chooseCode({ data, installed: '0.1.1', resources: old }));
  assert.equal(chooseCode({ data, installed: '0.1.1', resources: old }), null, 'back to the installed version');
  assert.equal(await u.find(rel, '0.1.2'), null);
  await u.stage({ ...(await updates(path.join(tmp, 'x'), files).find(rel, '0.1.2')) });
  failedCode(data);
  assert.equal(chooseCode({ data, installed: '0.1.1', resources: old }), null);
});

test('a bad version goes back to the last good one, and a moved app still finds its libraries', async () => {
  const data = path.join(tmp, 'data4');
  const third = await build('third', '0.1.4');
  const a = release(next, '0.1.2'), b = release(third, '0.1.4');
  const u = updates(data, { ...a.files, ...b.files });
  await u.stage(await u.find(a.release, '0.1.2'));
  chooseCode({ data, installed: '0.1.1', resources: old });
  healthyCode(data, '0.1.2', '0.1.1');
  await u.stage(await u.find(b.release, '0.1.4'));
  for (let i = 0; i < 4; i++) assert.equal(chooseCode({ data, installed: '0.1.1', resources: old }).version, '0.1.4');
  const moved = path.join(tmp, 'moved');
  fs.cpSync(old, moved, { recursive: true });
  fs.writeFileSync(path.join(moved, 'app.asar.unpacked', 'node_modules', 'b', 'native.node'), 'moved');
  const c = chooseCode({ data, installed: '0.1.1', resources: moved });
  assert.equal(c.version, '0.1.2', 'the last good one, not the installed one');
  assert.equal(fs.readFileSync(path.join(path.dirname(c.asar), 'app.asar.unpacked', 'node_modules', 'b', 'native.node'), 'utf8'), 'moved');
  assert.equal(await u.find(b.release, '0.1.4'), null);
});

test('another engine, a damaged pack, or a file that reaches outside is refused', async () => {
  const data = path.join(tmp, 'data3');
  const e = release(engine, '0.1.3');
  assert.equal(await updates(data, e.files).find(e.release, '0.1.3'), null, 'a changed library needs the installer');
  const good = release(next, '0.1.2');
  const u = updates(data, good.files);
  const found = await u.find(good.release, '0.1.2');
  await assert.rejects(u.stage({ ...found, sha256: '0'.repeat(64) }), /whole/);
  const evil = (p) => { const list = Buffer.from(JSON.stringify([['package.json', 2], ['src/main/main.js', 0], [p, 0]])), n = Buffer.alloc(4); n.writeUInt32LE(list.length); return zlib.brotliCompressSync(Buffer.concat([n, list, Buffer.from('{}')])); };
  assert.ok(openPack(evil('src/ok.js')));
  for (const p of ['../x.js', 'src/../../x', '/etc/x', 'C:/x', 'src\\x', 'node_modules/a/index.js']) assert.throws(() => openPack(evil(p)), /damaged/, p);
  assert.equal(chooseCode({ data, installed: '0.1.1', resources: old }), null);
});

test('Settings: the small update is taken first, and the usual way when it does not fit', async () => {
  const list = [{ tag_name: 'scorpion-voice-v0.1.2', assets: [{ name: 'Scorpion-Voice-0.1.2-arm64.dmg', size: 185e6, browser_download_url: 'dmg' }] }];
  const mk = (code) => { const said = []; let again = 0; return { said, get again() { return again; }, u: createAppUpdates({ voice: true, version: '0.1.1', platform: 'darwin', arch: 'arm64', packaged: true, portable: false, getSettings: () => ({}), send() {}, openExternal() {}, notify: (n) => said.push(n.title), fetchJson: async () => list, code, relaunch: () => { again++; } }) }; };
  let staged = 0;
  const m = mk({ find: async () => ({ size: 820000 }), stage: async (p, on) => { staged++; on(50); } });
  const v = await m.u.check();
  assert.equal(v.line, 'Scorpion Voice 0.1.2 is ready (only the changes: 0.8 MB of 185.0 MB). It is used when Scorpion Voice restarts.');
  assert.deepEqual([v.ready, v.downloading, v.checking, v.available.url], [true, false, false, null]);
  await m.u.check();
  assert.equal(staged, 1, 'not fetched twice');
  m.u.restart();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(m.again, 1);
  for (const code of [{ find: async () => null }, { find: async () => ({ size: 1 }), stage: async () => { throw new Error('no'); } }]) {
    const w = await mk(code).u.check();
    assert.deepEqual([w.ready, w.available.url, w.error], [false, 'dmg', null]);
  }
});

test('a version that did not start here is not fetched again by itself, only when you ask', async () => {
  const mk = () => createAppUpdates({ voice: true, version: '0.1.1', platform: 'darwin', arch: 'arm64', packaged: true, portable: false, getSettings: () => ({}), send() {}, openExternal() {}, notify() {}, fetchJson: async () => [{ tag_name: 'scorpion-voice-v0.1.2', assets: [{ name: 'Scorpion-Voice-0.1.2-arm64.dmg', browser_download_url: 'dmg' }] }], code: { refused: (v) => v === '0.1.2', find: async () => null } });
  assert.equal((await mk().check({ quiet: true })).available, null);
  assert.equal((await mk().check()).available.url, 'dmg');
});

test('built and published: Voice starts through boot.js, and every release carries the three packs', () => {
  assert.equal(liteConfig(JSON.parse(read('../package.json'))).extraMetadata.main, 'src/boot.js');
  assert.equal(JSON.parse(read('../package.json')).main, 'src/main/main.js', 'the full Scorpion is unchanged');
  const wf = read('../.github/workflows/voice-release.yml');
  assert.match(wf, /node scripts\/make-update-pack\.mjs/);
  for (const n of ['win32-x64', 'darwin-arm64', 'darwin-x64']) assert.ok(wf.includes(`-code-${n}"`), n);
  assert.match(read('../src/main/main.js'), /healthyCode\(/);
});
