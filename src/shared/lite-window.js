// Scorpion Voice (the lite build) is a small orb in the corner of the screen, not a full window. These are its places: the small orb at
// the bottom right of the free part of the screen, and the bigger window for Settings, in the middle of it. Pure functions (the screen's
// work area in, the window's bounds out), so they are tested on their own.
export const COMPACT = { width: 220, height: 250, margin: 16 };
export const EXPANDED = { width: 1000, height: 720 };

const fit = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// area: { x, y, width, height } of the screen the person works on (not under the taskbar).
export function compactBounds(area, size = COMPACT) {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  return { x: area.x + area.width - width - size.margin, y: area.y + area.height - height - size.margin, width, height };
}
export function expandedBounds(area, size = EXPANDED) {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height };
}
// Where a moved small orb may stay: always inside the work area (a window dragged off the screen is brought back).
export function keepInside(b, area) {
  return { ...b, x: fit(b.x, area.x, area.x + area.width - b.width), y: fit(b.y, area.y, area.y + area.height - b.height) };
}

// The wheel on the small orb: the window grows or shrinks by a factor around its middle (same shape), from a little ball to most of the
// screen height, and stays inside the work area.
// The size the person chose (the wheel, or Settings → Voice): a width, with the same shape.
export function sizeFor(width) {
  const w = Math.round(fit(Number(width) || COMPACT.width, 90, 520));
  return { width: w, height: Math.round(w * COMPACT.height / COMPACT.width), margin: COMPACT.margin };
}
export const SMALLEST = { width: 90, height: 102 };
export function resizedBounds(b, factor, area) {
  const ratio = COMPACT.height / COMPACT.width;
  const maxW = Math.min(area.width, Math.floor(area.height / ratio));
  const width = Math.round(fit(b.width * factor, SMALLEST.width, maxW));
  const height = Math.round(width * ratio);
  const grown = { x: Math.round(b.x + (b.width - width) / 2), y: Math.round(b.y + (b.height - height) / 2), width, height };
  return keepInside(grown, area);
}
