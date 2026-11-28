// The orb on the desktop while apps are open: where it sits and how big it is. Pure geometry (the window that shows it is
// src/main/orb-pet.js). Rectangles are { x, y, width, height } in the same pixels as the work area.
//
//   - Apps cover part of the screen: the orb goes into the biggest free space, as big as fits (never bigger than MAX).
//   - Little room is left: it shrinks to MIN and sits in the corner the apps cover least (above them, so it is always on the screen).
//   - An app fills the whole screen (maximized, full screen): the orb steps aside (null), as the desktop does.
export const PET_MIN = 96;
export const PET_MAX = 340;
const MARGIN = 12;
const FULL = 0.98; // apps covering this share of the work area (together) count as filling it

const area = (r) => Math.max(0, r.width) * Math.max(0, r.height);

function overlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// The free rectangles left of `free` when `cut` is taken out of it (up to four).
function subtract(free, cut) {
  if (!overlap(free, cut)) return [free];
  const out = [];
  const fx2 = free.x + free.width; const fy2 = free.y + free.height;
  const cx1 = Math.max(cut.x, free.x); const cy1 = Math.max(cut.y, free.y);
  const cx2 = Math.min(cut.x + cut.width, fx2); const cy2 = Math.min(cut.y + cut.height, fy2);
  if (cy1 > free.y) out.push({ x: free.x, y: free.y, width: free.width, height: cy1 - free.y }); // above
  if (cy2 < fy2) out.push({ x: free.x, y: cy2, width: free.width, height: fy2 - cy2 }); // below
  if (cx1 > free.x) out.push({ x: free.x, y: cy1, width: cx1 - free.x, height: cy2 - cy1 }); // left
  if (cx2 < fx2) out.push({ x: cx2, y: cy1, width: fx2 - cx2, height: cy2 - cy1 }); // right
  return out;
}

export function freeSpaces(workArea, windows) {
  let free = [workArea];
  for (const w of windows) free = free.flatMap((f) => subtract(f, w));
  return free;
}

// previous: the last answer, so the orb stays put while it is still a good place (it does not hop about as an app is dragged a little).
export function petPlacement(workArea, windows, { previous = null, min = PET_MIN, max = PET_MAX } = {}) {
  const wins = (windows || []).filter((w) => w && w.width > 0 && w.height > 0);
  const total = area(workArea);
  if (!wins.length) return null; // no apps: the desktop's own orb is on the screen
  const spaces = freeSpaces(workArea, wins);
  if (spaces.reduce((n, f) => n + area(f), 0) <= total * (1 - FULL)) return null; // apps fill the screen

  const fits = spaces
    .map((f) => ({ f, side: Math.min(f.width, f.height) - MARGIN * 2 }))
    .filter((c) => c.side >= min);
  if (fits.length) {
    // Still inside the free space it was in, and still at least min big: stay (but follow the free space growing or shrinking).
    if (previous) {
      const keep = fits.find((c) => previous.x >= c.f.x && previous.y >= c.f.y && previous.x + previous.width <= c.f.x + c.f.width && previous.y + previous.height <= c.f.y + c.f.height);
      if (keep) {
        const size = Math.round(Math.min(max, keep.side));
        const x = Math.min(Math.max(previous.x + previous.width - size, keep.f.x + MARGIN), keep.f.x + keep.f.width - size - MARGIN);
        const y = Math.min(Math.max(previous.y + previous.height - size, keep.f.y + MARGIN), keep.f.y + keep.f.height - size - MARGIN);
        return { x: Math.round(x), y: Math.round(y), width: size, height: size };
      }
    }
    const best = fits.sort((a, b) => b.side - a.side || (b.f.x + b.f.y) - (a.f.x + a.f.y))[0];
    const size = Math.round(Math.min(max, best.side));
    // The bottom-right corner of the free space, where an assistant sits.
    return { x: Math.round(best.f.x + best.f.width - size - MARGIN), y: Math.round(best.f.y + best.f.height - size - MARGIN), width: size, height: size };
  }

  // No free space big enough: the smallest orb, in the corner the apps cover least.
  const size = min;
  const corners = [
    { x: workArea.x + workArea.width - size - MARGIN, y: workArea.y + workArea.height - size - MARGIN },
    { x: workArea.x + MARGIN, y: workArea.y + workArea.height - size - MARGIN },
    { x: workArea.x + workArea.width - size - MARGIN, y: workArea.y + MARGIN },
    { x: workArea.x + MARGIN, y: workArea.y + MARGIN },
  ].map((c) => ({ ...c, width: size, height: size }));
  const covered = (c) => wins.reduce((n, w) => n + overlap(c, w), 0);
  return corners.map((c) => ({ c, n: covered(c) })).sort((a, b) => a.n - b.n)[0].c;
}
