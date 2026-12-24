// After a Mac build: is the app really for the chip it is meant for? The Apple-chip app is built on an Intel Mac (GitHub has more of
// those free), so a library for the wrong chip would only show when someone starts it. Prints the "base" of its in-app update too:
// the same base as the last release means the same engine and libraries, so copies already installed get the small update.
//   node scripts/check-mac-app.mjs arm64 [folder]      (release-lite: Scorpion Voice; release: the full Scorpion)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CPU = { 0x01000007: 'x64', 0x0100000c: 'arm64' };

/** The chips a file's Mac code is for: [] when it is not Mac code. */
export function chipsOf(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(4096);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    if (n < 8) return [];
    if (b.readUInt32LE(0) === 0xfeedfacf) return [CPU[b.readUInt32LE(4)] || 'other'];
    if (b.readUInt32BE(0) !== 0xcafebabe) return [];
    const count = b.readUInt32BE(4); // one file for several chips
    if (count > 8) return []; // a Java class file starts the same way
    return Array.from({ length: count }, (_, i) => CPU[b.readUInt32BE(8 + i * 20)] || 'other');
  } finally { fs.closeSync(fd); }
}

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p); else if (e.isFile()) yield p;
  }
}

// What the app cannot start or work without.
const NEEDED = [
  ['the app itself', /^Contents\/MacOS\/[^/]+$/],
  ['the engine', /Electron Framework\.framework\/.*\/Electron Framework$/],
  ['the language model', /@node-llama-cpp\/.*\/llama-addon\.node$/],
  ['the voice', /onnxruntime-node\/.*\/onnxruntime_binding\.node$/],
  ['the pictures library', /@img\/sharp-darwin-[^/]+\/.*\.node$/],
];

/** What is missing for this chip: [] when the app is right. */
export function problems(app, arch) {
  const code = [...files(app)].map((f) => [path.relative(app, f).replaceAll('\\', '/'), chipsOf(f)]).filter(([, c]) => c.length);
  return NEEDED.filter(([, re]) => !code.some(([p, c]) => re.test(p) && c.includes(arch))).map(([name]) => `${name} is not there for ${arch}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arch = process.argv[2];
  const out = path.resolve(process.argv[3] || path.join(import.meta.dirname, '..', 'release-lite'));
  const dir = path.join(out, arch === 'arm64' ? 'mac-arm64' : 'mac');
  const name = fs.readdirSync(dir).find((f) => f.endsWith('.app'));
  if (!name) { console.log(`::error::No app in ${dir}`); process.exit(1); }
  const app = path.join(dir, name);
  const bad = problems(app, arch);
  if (bad.length) { console.log(`::error::${bad.join('; ')}`); process.exit(1); }
  const pack = fs.readdirSync(out).find((f) => f.endsWith(`-code-darwin-${arch}.json`));
  const base = pack ? ` Update base ${JSON.parse(fs.readFileSync(path.join(out, pack), 'utf8')).base}` : ''; // only Scorpion Voice has these updates
  console.log(`::notice::${name} for ${arch}: every part is for this chip.${base}`);
}
