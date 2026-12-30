// The floating voice: the small orb that stays over your other apps while Scorpion is minimized, in the tray or (Scorpion OS) covered
// by apps, and the card beside it with the words. Where they go, and when they show. Pure functions, tested on their own.
import { keepInside } from './lite-window.js';

// Scorpion OS's desktop has no floating orb: the assistant is a glowing bar at the bottom centre. The window has room around it for the glow.
export const BAR = { width: 540, height: 92, reply: 520, lift: 96, handle: { width: 150, height: 24 } }; // the handle: all that shows collapsed
const BESIDE = 356; // the clock's panel in the corner and a gap: the bar, in the middle, stays clear of it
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
// The bar's window: the middle of the bottom of the screen's free part; `lift` higher when the taskbar lies along the bottom.
export function barBounds(area, lift = 0, collapsed = false) {
  const width = collapsed ? BAR.handle.width : Math.min(area.width, Math.max(320, Math.min(BAR.width, area.width - 2 * BESIDE))); // narrower on a small screen
  const height = collapsed ? BAR.handle.height : BAR.height;
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + area.height - height - lift), width, height };
}
// The words and the panel: centred just above the bar.
export function cardAbove(bar, height, area) {
  const width = Math.min(BAR.reply, area.width);
  const h = Math.round(Math.max(CARD.minHeight, Math.min(CARD.maxHeight, bar.y - area.y, Number(height) || CARD.minHeight)));
  return keepInside({ x: Math.round(bar.x + (bar.width - width) / 2), y: bar.y - h + 10, width, height: h }, area);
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
export function floatWanted({ lite = false, enabled = true, leaving = false, dismissed = false, hidden = false, covers = false, appsOpen = false, focused = false, desktop = false, installing = false } = {}) {
  if (lite || !enabled || leaving || installing) return false; // nothing floats over the installer
  // Scorpion OS: the orb is the desktop's assistant, there whenever Scorpion's own window is not the one in use.
  if (desktop) return hidden || !focused;
  if (dismissed) return false;
  return covers ? appsOpen && !focused : hidden;
}

// Whether the card shows: always while it waits for a yes or no; with words, while Scorpion is busy and for a while after.
export const CARD_STAYS_MS = 12_000;
export function cardShows({ ask = '', you = '', reply = '', state = 'standby', quietFor = 0, panel = false } = {}) {
  if (ask || panel) return true;
  if (!you && !reply) return false;
  return state !== 'standby' || quietFor < CARD_STAYS_MS;
}
