// After Scorpion Voice is built: its in-app update (src/main/code-update.js), next to the installer. One pack for each app.asar in release-lite.
//   node scripts/make-update-pack.mjs [folder]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { baseOf, makePack, openPack, packName, readAsar } from '../src/main/code-update.js';

const root = path.join(import.meta.dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'release-lite'));
const electron = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
// electron-builder's folders: win-unpacked, mac (Intel), mac-arm64.
const BUILDS = [
  ['win32', 'x64', 'win-unpacked/resources/app.asar'],
  ['darwin', 'x64', 'mac/Scorpion Voice.app/Contents/Resources/app.asar'],
  ['darwin', 'arm64', 'mac-arm64/Scorpion Voice.app/Contents/Resources/app.asar'],
];
let made = 0;
for (const [platform, arch, file] of BUILDS) {
  const asar = path.join(out, file);
  if (!fs.existsSync(asar)) continue;
  const pack = makePack(asar);
  const { version } = JSON.parse(openPack(pack).get('package.json').toString('utf8'));
  const name = packName(version, platform, arch);
  fs.writeFileSync(path.join(out, `${name}.pack`), pack);
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ version, base: baseOf(readAsar(asar).header, electron), size: pack.length, sha256: crypto.createHash('sha256').update(pack).digest('hex') }));
  console.log(`${name}: ${(pack.length / 1e6).toFixed(2)} MB`);
  made += 1;
}
if (!made) { console.error(`No built Scorpion Voice in ${out}`); process.exit(1); }
