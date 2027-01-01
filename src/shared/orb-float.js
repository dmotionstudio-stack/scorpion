// The floating voice: the small orb that stays over your other apps while Scorpion is minimized, in the tray or (Scorpion OS) covered
// by apps, and the card beside it with the words. Where they go, and when they show. Pure functions, tested on their own.
import { keepInside } from './lite-window.js';

export const FLOAT = { size: 200, min: 100, max: 420, label: 26, margin: 16 };
export const CARD = { width: 354, gap: 2, minHeight: 60, maxHeight: 460 };

const num = (v) => typeof v === 'number' && Number.isFinite(v);
export const floatSize = (v) => Math.round(Math.max(FLOAT.min, Math.min(FLOAT.max, Number(v) || FLOAT.size)));

// The orb's window: where it was left ({ x, y, size }), or the bottom right corner; always whole inside the screen's free part.
export function floatBounds(area, saved = null) {
  const size = Math.min(floatSize(saved?.size), area.width, area.height - FLOAT.label);
  const b = { width: size, height: size + FLOAT.label };
  return keepInside(num(saved?.x) && num(saved?.y)
    ? { x: Math.round(saved.x), y: Math.round(saved.y), ...b }
    : { x: area.x + area.width - b.width - FLOAT.margin, y: area.y + area.height - b.height - FLOAT.margin, ...b }, area);
}
// The wheel: bigger or smaller around its middle.
export function floatResized(b, factor, area) {
  const size = Math.min(floatSize(b.width * (Number(factor) || 1)), area.width, area.height - FLOAT.label);
  return keepInside({ x: Math.round(b.x + (b.width - size) / 2), y: Math.round(b.y + (b.height - size - FLOAT.label) / 2), width: size, height: size + FLOAT.label }, area);
}
// The card: left of the orb, or right of it when there is no room on the left; level with the orb's middle.
export function cardBounds(orb, height, area) {
  const width = Math.min(CARD.width, area.width);
  const h = Math.round(Math.max(CARD.minHeight, Math.min(CARD.maxHeight, area.height, Number(height) || CARD.minHeight)));
  const left = orb.x - CARD.gap - width;
  const x = left >= area.x ? left : orb.x + orb.width + CARD.gap;
  return keepInside({ x, y: Math.round(orb.y + (orb.height - FLOAT.label) / 2 - h / 2), width, height: h }, area);
}

// Whether the voice floats now. hidden: Scorpion's window is minimized or in the tray. covers: Scorpion is the desktop of Scorpion OS,
// which cannot be minimized: the voice floats when apps are open and Scorpion itself is not in use.
export function floatWanted({ lite = false, enabled = true, leaving = false, dismissed = false, hidden = false, covers = false, appsOpen = false, focused = false, desktop = false } = {}) {
  if (lite || !enabled || leaving || dismissed || desktop) return false; // on Scorpion OS's desktop Scorpion AI is an app: nothing of it floats over the others
  return covers ? appsOpen && !focused : hidden;
}

// Whether the card shows: always while it waits for a yes or no; with words, while Scorpion is busy and for a while after.
export const CARD_STAYS_MS = 12_000;
export function cardShows({ ask = '', you = '', reply = '', state = 'standby', quietFor = 0 } = {}) {
  if (ask) return true;
  if (!you && !reply) return false;
  return state !== 'standby' || quietFor < CARD_STAYS_MS;
}
