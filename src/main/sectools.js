// Security tools (the Decepticon red-team workspace) are a LOCAL build only: they
// are compiled out of the public released installers and present only in a build
// made with them turned on. This reads that build flag.
//
// A released build has no `scorpionSectools` in its package.json, so this returns
// false; main.js then never imports decepticon.js (which electron-builder also
// leaves out of the package — see package.json "build.files"), registers none of
// its handlers, offers the agent no run_decepticon tool, and the renderer shows
// no Security Lab. To make a local build with it, set SCORPION_SECTOOLS=1 (for
// `npm start`) or write "scorpionSectools": true into the build's package.json
// (scripts/make-lab-config.mjs does this for a packaged local build).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function readSectools({ env = process.env, pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json') } = {}) {
  if (env.SCORPION_SECTOOLS === '1') return true;
  if (env.SCORPION_SECTOOLS === '0') return false;
  try { return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).scorpionSectools === true; } catch { return false; }
}

export const SECTOOLS = readSectools();
