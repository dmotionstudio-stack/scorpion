// Scorpion Voice updates inside itself: only Scorpion's own code is downloaded (under 1 MB, against about 160 MB for the installer), and nothing is
// installed. The code pack is joined with the libraries already here into a new app.asar in Scorpion Voice's own data folder, and the next start
// (src/boot.js) runs that one. The installed program is never changed: it is what starts again if a new version does not come up.
// A pack only fits when the engine and the libraries are the same as in the installed copy (its "base"); otherwise the installer is used as before.
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

// Electron shows an .asar as a folder; here it is handled as the plain file it is.
const require = createRequire(import.meta.url);
const fs = process.versions.electron ? require('original-fs') : require('node:fs');

const BLOCK = 4 * 1024 * 1024;
const MAX = 64 * 1024 * 1024; // far more than Scorpion's own code
const MAX_TRIES = 4; // starts without coming up before a version is given up
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const isOwn = (p) => !p.startsWith('node_modules/');
const safe = (p) => typeof p === 'string' && p.length < 300 && isOwn(p) && !/(^|\/)\.{0,2}(\/|$)|[\\:\0]/.test(p);

// ---------- the .asar file ----------

export function readAsar(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    const json = Buffer.alloc(head.readUInt32LE(12));
    fs.readSync(fd, json, 0, json.length, 16);
    return { header: JSON.parse(json.toString('utf8')), dataAt: 8 + head.readUInt32LE(4) };
  } finally { fs.closeSync(fd); }
}
function* entries(node, base = '') {
  for (const [name, v] of Object.entries(node.files || {})) {
    const p = base ? `${base}/${name}` : name;
    if (v.files) yield* entries(v, p); else yield [p, v];
  }
}
const integrity = (b) => ({ algorithm: 'SHA256', hash: sha256(b), blockSize: BLOCK, blocks: Array.from({ length: Math.max(1, Math.ceil(b.length / BLOCK)) }, (_, i) => sha256(b.subarray(i * BLOCK, (i + 1) * BLOCK))) });

// What the code needs to fit: the engine's version and every library file.
export function baseOf(header, electron) {
  const libs = [...entries(header)].filter(([p]) => !isOwn(p) && !/^node_modules\/\.[^/]+$/.test(p)).map(([p, v]) => `${p}|${v.size ?? v.link}|${v.unpacked ? 1 : 0}`).sort();
  return sha256(`${electron}\n${libs.join('\n')}`);
}

// ---------- the pack: Scorpion's own files, compressed ----------

export function makePack(asar) {
  const { header, dataAt } = readAsar(asar);
  const all = fs.readFileSync(asar);
  const own = [...entries(header)].filter(([p, v]) => isOwn(p) && !v.link && !v.unpacked);
  const list = Buffer.from(JSON.stringify(own.map(([p, v]) => [p, v.size])));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(list.length);
  const raw = Buffer.concat([len, list, ...own.map(([, v]) => all.subarray(dataAt + Number(v.offset), dataAt + Number(v.offset) + v.size))]);
  return zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
}
export function openPack(buf) {
  const raw = zlib.brotliDecompressSync(buf, { maxOutputLength: MAX });
  const n = raw.readUInt32LE(0);
  const files = new Map();
  let at = 4 + n;
  for (const [p, size] of JSON.parse(raw.subarray(4, 4 + n).toString('utf8'))) {
    if (!safe(p) || !Number.isInteger(size) || size < 0 || at + size > raw.length) throw new Error('The update is damaged.');
    files.set(p, raw.subarray(at, at + size));
    at += size;
  }
  if (at !== raw.length || !files.has('package.json') || !files.has('src/main/main.js')) throw new Error('The update is damaged.');
  return files;
}

// The installed libraries + the new code = a complete app.asar.
export function joinAsar(from, files, to) {
  const { header, dataAt } = readAsar(from);
  const old = fs.readFileSync(from);
  const chunks = [];
  let offset = 0;
  const put = (node, buf) => { node.offset = String(offset); offset += buf.length; chunks.push(buf); };
  const root = { files: {} };
  if (header.files.node_modules) root.files.node_modules = header.files.node_modules;
  for (const [, v] of entries(root)) if (!v.unpacked && !v.link) put(v, old.subarray(dataAt + Number(v.offset), dataAt + Number(v.offset) + v.size));
  for (const [p, buf] of files) {
    const parts = p.split('/');
    let dir = root;
    for (const part of parts.slice(0, -1)) {
      if (!Object.hasOwn(dir.files, part)) dir.files[part] = { files: {} };
      dir = dir.files[part];
    }
    const node = { size: buf.length, integrity: integrity(buf) };
    put(node, buf);
    dir.files[parts.at(-1)] = node;
  }
  const json = Buffer.from(JSON.stringify(root));
  const padded = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(16 + padded);
  head.writeUInt32LE(4, 0); head.writeUInt32LE(8 + padded, 4); head.writeUInt32LE(4 + padded, 8); head.writeUInt32LE(json.length, 12);
  json.copy(head, 16);
  const fd = fs.openSync(to, 'w');
  try {
    fs.writevSync(fd, [head]);
    for (const c of chunks) { let n = 0; while (n < c.length) n += fs.writeSync(fd, c, n); }
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  return head.length + offset;
}

// ---------- the versions kept in the data folder ----------

const folder = (data) => path.join(data, 'app-code');
const stateFile = (data) => path.join(folder(data), 'state.json');
const readState = (data) => { try { return JSON.parse(fs.readFileSync(stateFile(data), 'utf8')) || {}; } catch { return {}; } };
function saveState(data, s) {
  fs.mkdirSync(folder(data), { recursive: true });
  fs.writeFileSync(`${stateFile(data)}.new`, JSON.stringify(s));
  fs.renameSync(`${stateFile(data)}.new`, stateFile(data));
}
const versionDir = (data, v) => path.join(folder(data), v);
function removeVersion(data, name) {
  const dir = versionDir(data, name);
  // The link to the installed libraries goes first, on its own: only the link, never what it points to.
  try { if (fs.lstatSync(path.join(dir, 'app.asar.unpacked')).isSymbolicLink()) fs.unlinkSync(path.join(dir, 'app.asar.unpacked')); } catch { /* none */ }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* in use: next time */ }
}
const VERSION = /^\d+(?:\.\d+){1,3}$/;
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// Which code this start runs: { version, dir } or null for the installed one. Counts the start; healthyCode() clears the count.
// Used only on the installed version it was made from: a newer installer always wins.
// resources: the installed copy's resources folder; the link to its libraries is made again when the app was moved (macOS can run it from a changing path).
export function chooseCode({ data, installed, resources }) {
  const s = readState(data);
  if (!s.version || s.from !== installed || !VERSION.test(s.version) || !newer(s.version, installed)) return null;
  const asar = path.join(versionDir(data, s.version), 'app.asar');
  let whole = false;
  try { linkLibraries(path.dirname(asar), resources); whole = fs.statSync(asar).size === s.size; } catch { /* gone */ }
  if (!whole || (!s.ok && (s.tries || 0) >= MAX_TRIES)) { failedCode(data, { bad: whole }); return chooseCode({ data, installed, resources }); }
  if (!s.ok) saveState(data, { ...s, tries: (s.tries || 0) + 1 });
  return { version: s.version, asar };
}
function linkLibraries(dir, resources) {
  const link = path.join(dir, 'app.asar.unpacked'), to = path.join(resources, 'app.asar.unpacked');
  let real = null;
  try { real = fs.realpathSync(link); } catch { /* none, or its target moved */ }
  if (real && real === fs.realpathSync(to)) return;
  try { fs.unlinkSync(link); } catch { /* none */ }
  fs.symlinkSync(to, link, 'junction');
}
// It came up and stayed up.
export function healthyCode(data, running, installed) {
  const s = readState(data);
  if (s.version === running && !s.ok) saveState(data, { ...s, ok: true, tries: 0, prev: undefined });
  try { for (const d of fs.readdirSync(folder(data), { withFileTypes: true })) if (d.isDirectory() && d.name !== running && !(d.name === s.version && s.from === installed)) removeVersion(data, d.name); } catch { /* nothing kept */ }
}
// It did not: back to the version before it (the last in-app one that worked, or the installed one), and this one is not offered again.
export function failedCode(data, { bad = true } = {}) {
  const s = readState(data);
  if (s.version) saveState(data, { ...(s.prev ? { ...s.prev, from: s.from, ok: true, tries: 0 } : {}), bad: [...(s.bad || []), ...(bad ? [s.version] : [])].slice(-10) });
}

// ---------- getting a new version ----------

export const packName = (version, platform, arch) => `Scorpion-Voice-${version}-code-${platform}-${arch}`;

// resources: the installed copy's resources folder. fetchBytes(url, onPercent) → Buffer; fetchJson(url).
export function createCodeUpdates({ data, resources, installed, electron = process.versions.electron, platform = process.platform, arch = process.arch, fetchJson, fetchBytes }) {
  const installedAsar = path.join(resources, 'app.asar');
  return {
    refused: (version) => (readState(data).bad || []).includes(version), // it did not come up here
    // The pack of a release, when there is one that fits this copy: { version, size, url, sha256 } or null.
    async find(release, version) {
      if (!VERSION.test(version) || (readState(data).bad || []).includes(version)) return null;
      const name = packName(version, platform, arch);
      const at = (n) => (release?.assets || []).find((a) => a.name === n)?.browser_download_url;
      if (!at(`${name}.json`) || !at(`${name}.pack`)) return null;
      const m = await fetchJson(at(`${name}.json`));
      if (m?.version !== version || !/^[0-9a-f]{64}$/.test(m.sha256) || !(m.size > 0 && m.size < MAX)) return null;
      if (m.base !== baseOf(readAsar(installedAsar).header, electron)) return null; // the engine or a library changed: the installer it is
      return { version, size: m.size, sha256: m.sha256, url: at(`${name}.pack`) };
    },
    // Downloads and checks it, and makes it what the next start runs.
    async stage(pack, onPercent = () => {}) {
      const buf = await fetchBytes(pack.url, onPercent);
      if (buf.length !== pack.size || sha256(buf) !== pack.sha256) throw new Error('The update did not arrive whole. Try again.');
      const files = openPack(buf);
      if (JSON.parse(files.get('package.json').toString('utf8')).version !== pack.version) throw new Error('The update is damaged.');
      const dir = versionDir(data, pack.version);
      removeVersion(data, pack.version);
      fs.mkdirSync(dir, { recursive: true });
      try {
        const size = joinAsar(installedAsar, files, path.join(dir, 'app.asar'));
        linkLibraries(dir, resources);
        const s = readState(data);
        const prev = s.from !== installed || s.version === pack.version ? undefined : s.ok ? { version: s.version, size: s.size } : s.prev;
        saveState(data, { version: pack.version, from: installed, size, tries: 0, ok: false, prev, bad: s.bad || [] });
      } catch (err) { removeVersion(data, pack.version); throw err; }
    },
  };
}
