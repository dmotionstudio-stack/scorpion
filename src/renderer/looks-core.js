// Scorpion OS's ready-made looks: one click sets the fonts, the tail and the
// accessibility choices together. Where the tail sits, its shape and the colour
// theme stay the person's own.
import { cleanFonts } from './fonts-core.js';
import { tailOptions } from './tail-core.js';

export const LOOKS = {
  armored: {
    label: 'Armored', hint: 'The Scorpion look.',
    fonts: { title: 'Chakra Petch', body: 'Inter' },
    tail: { size: 'medium', segment: 'armor', unfold: 'uncurl', speed: 'normal', animate: true, glow: true, names: false },
    access: { contrast: false, stillness: false },
  },
  calm: {
    label: 'Calm', hint: 'Softer shapes and slower movement.',
    fonts: { title: 'Exo 2', body: 'Manrope' },
    tail: { size: 'medium', segment: 'round', unfold: 'together', speed: 'slow', animate: true, glow: false, names: false },
    access: { contrast: false, stillness: false },
  },
  easy: {
    label: 'Easy to read', hint: 'Larger, high contrast, with names and no movement.',
    fonts: { title: 'Atkinson Hyperlegible', body: 'Atkinson Hyperlegible' },
    tail: { size: 'large', segment: 'round', unfold: 'together', speed: 'fast', animate: false, glow: false, names: true },
    access: { contrast: true, stillness: true },
  },
};

export const cleanAccess = (saved) => ({ contrast: saved?.contrast === true, stillness: saved?.stillness === true });

// The settings to save for a look (store.js adds its accessibility choices to the saved ones; null for one that isn't there).
export function lookPatch(id, settings) {
  const look = LOOKS[id];
  if (!look) return null;
  const taskbar = settings?.taskbar || {};
  return { fonts: { ...look.fonts }, access: { ...look.access }, taskbar: { ...taskbar, tail: { ...(taskbar.tail || {}), ...look.tail } } };
}

// Which look the settings are exactly, or null once anything was changed.
export function currentLook(settings) {
  const now = { fonts: cleanFonts(settings?.fonts), access: cleanAccess(settings?.access), tail: tailOptions(settings?.taskbar?.tail) };
  return Object.keys(LOOKS).find((id) => ['fonts', 'access', 'tail'].every((part) => Object.entries(LOOKS[id][part]).every(([k, v]) => now[part][k] === v))) || null;
}
