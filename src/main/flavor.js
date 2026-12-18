// Scorpion Voice (the lite build): the same app, built smaller and started as a voice assistant. A lite build says so in its own
// package.json ("scorpionFlavor": "lite", written by scripts/make-lite-config.mjs); SCORPION_LITE=1 turns it on for a test run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function readFlavor({ env = process.env, pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json') } = {}) {
  if (env.SCORPION_LITE === '1') return 'lite';
  if (env.SCORPION_LITE === '0') return 'full';
  try { return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).scorpionFlavor === 'lite' ? 'lite' : 'full'; } catch { return 'full'; }
}
export const LITE = readFlavor() === 'lite';

// What a lite copy starts with (applied once, on its first start): the voice assistant on, and the camera features off. The person
// can change all of it in Settings; the sign-in start stays their choice (Settings → Voice).
export const LITE_DEFAULTS = { assistantMode: true, wakeWord: true, voiceSpeak: true, orbVoiceOnly: true, handsAlwaysOn: false, liteInit: true };
