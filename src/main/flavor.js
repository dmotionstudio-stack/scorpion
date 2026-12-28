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
// The small orb shows just the orb: no bubbles around it (Scorpion's places, the open windows) and no title line.
export const LITE_PLACES = ['apps', 'files', 'library', 'chats', 'people', 'settings']; // = PLACE_IDS in renderer/orb-bubbles.js (a test keeps them the same)
export const LITE_DEFAULTS = {
  theme: 'classic', // its orb takes its gold from the theme
  assistantMode: true, wakeWord: true, voiceSpeak: true, orbVoiceOnly: true, handsAlwaysOn: false, orbTitle: 'hidden', liteInit: true, liteFastTalk: true, talkPauseSec: 1, modelAuto: true, voiceModel: 'auto', orbPet: false, railAway: false, taskbarAlwaysOn: false, orbFloat: false, welcomeDone: false,
  orbBubbles: { places: LITE_PLACES.map((id) => ({ id, on: false })), custom: [], windows: false, maxWindows: 8, size: 'normal', speed: 'normal' },
};
