// Writes electron-builder.lab.json: a LOCAL build that INCLUDES the Security Lab
// (Decepticon) red-team tools, which the normal released build leaves out.
//   node scripts/make-lab-config.mjs && npx electron-builder --win --config electron-builder.lab.json --publish never
// It re-includes the files package.json excludes and sets "scorpionSectools": true
// so the feature is on. For your own authorized testing only — do not distribute an
// installer built this way.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The exclusions in package.json's build.files that keep the feature out of releases.
export const LAB_FILES = ['src/main/decepticon.js', 'src/renderer/security-lab.js', 'src/renderer/security-lab.css'];
const DROP = LAB_FILES.map((f) => `!${f}`);

export function labConfig(pkg) {
  const c = JSON.parse(JSON.stringify(pkg.build));
  c.directories = { ...(c.directories || {}), output: 'release-lab' };
  delete c.publish; // a local build is never published
  const keep = (arr) => (arr || []).filter((f) => !DROP.includes(f));
  c.files = keep(c.files);
  if (c.win) c.win = { ...c.win, files: keep(c.win.files), artifactName: 'Scorpion-Lab-Setup-${version}.${ext}' };
  if (c.mac) c.mac = { ...c.mac, files: keep(c.mac.files), artifactName: 'Scorpion-Lab-${version}-${arch}.${ext}' };
  if (c.linux) c.linux = { ...c.linux, files: keep(c.linux.files) };
  c.extraMetadata = { ...(c.extraMetadata || {}), scorpionSectools: true };
  return c;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(root, 'electron-builder.lab.json'), `${JSON.stringify(labConfig(pkg), null, 2)}\n`);
  console.log('Wrote electron-builder.lab.json');
}
