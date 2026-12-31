// Scorpion's tail (tail.html): the taskbar as a curling scorpion tail in a
// corner of the screen. Apps are its segments, the gold button at its base is
// the start button, and the stinger is the voice assistant. This file is the
// parts with no page: the choices, and where everything sits while the tail
// folds and unfolds.

// Every choice, the first one being the default. Settings and the right-click
// menu are built from this.
export const TAIL_CHOICES = {
  corner: { label: 'Position', values: [['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['top-left', 'Top left'], ['top-right', 'Top right']] },
  shape: { label: 'Direction', values: [['curl', 'Curl'], ['straight', 'Across'], ['up', 'Up or down the side'], ['tall', 'Tall curl'], ['diagonal', 'Diagonal']] },
  size: { label: 'Size', values: [['medium', 'Medium'], ['small', 'Small'], ['large', 'Large']] },
  segment: { label: 'Segments', values: [['armor', 'Armor'], ['round', 'Round'], ['blade', 'Blade']] },
  unfold: { label: 'Unfolding', values: [['uncurl', 'Uncurl'], ['whip', 'Whip'], ['together', 'All at once']] },
  speed: { label: 'Speed', values: [['normal', 'Normal'], ['slow', 'Slow'], ['fast', 'Fast']] },
};
export const TAIL_SWITCHES = { autoFold: ['Fold by itself, point to open', true], animate: ['Animation', true], glow: ['Stinger glow', true], foldInApp: ['Fold while an app is in front', true], names: ['App names', false] };
export const SEGMENTS = 7; // the most the tail holds; the rest are under "More"
export const DURATION = { slow: 1600, normal: 750, fast: 350 };

export function tailOptions(saved) {
  const out = {};
  for (const [key, { values }] of Object.entries(TAIL_CHOICES)) out[key] = values.some(([v]) => v === saved?.[key]) ? saved[key] : values[0][0];
  for (const [key, [, on]] of Object.entries(TAIL_SWITCHES)) out[key] = typeof saved?.[key] === 'boolean' ? saved[key] : on;
  return out;
}

// What goes on the segments: everything, or the first few and a "More" one.
export function tailItems(items, max = SEGMENTS) {
  if (items.length <= max) return { shown: items, more: [] };
  // Open and minimized windows keep their place on the tail: it is the closed pins that go under "More" first.
  const keep = new Set([...items.filter((it) => it?.running), ...items.filter((it) => !it?.running)].slice(0, max - 1));
  return { shown: items.filter((it) => keep.has(it)), more: items.filter((it) => !keep.has(it)) };
}

const RADII = [30, 28, 26, 24, 23, 21, 20];
export const SCALE = { small: 0.82, medium: 1, large: 1.15 };
const PANEL = { curl: [380, 370], straight: [600, 260], up: [260, 600], tall: [370, 380], diagonal: [420, 420] }; // the window it needs, at medium size
const MARGIN = 56; // the base button's middle, from both edges of the corner

// The curve, from the base (0,0), to the right and up (up is negative).
const bezier = (p, t) => [0, 1].map((k) => (1 - t) ** 3 * p[0][k] + 3 * t * (1 - t) ** 2 * p[1][k] + 3 * t * t * (1 - t) * p[2][k] + t ** 3 * p[3][k]);
function samples(shape) {
  if (shape === 'straight') return Array.from({ length: 81 }, (_, i) => [i * 7, 6]);
  if (shape === 'up') return Array.from({ length: 81 }, (_, i) => [-6, -i * 7]);
  const a = [[0, 0], [130, 35], [232, -25], [232, -125]];
  const b = [[232, -125], [232, -210], [190, -255], [135, -233]];
  const curl = [...Array.from({ length: 41 }, (_, i) => bezier(a, i / 40)), ...Array.from({ length: 40 }, (_, i) => bezier(b, (i + 1) / 40))];
  if (shape === 'tall') return curl.map(([x, y]) => [-y, -x]); // the curl on its side: up first, then over
  if (shape === 'diagonal') return Array.from({ length: 81 }, (_, i) => [i * 4.95, -i * 4.95]);
  return curl;
}
// The point (and heading) a distance along the curve.
function along(raw, d) {
  let done = 0;
  for (let j = 1; j < raw.length; j++) {
    const [p, q] = [raw[j - 1], raw[j]];
    const step = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (done + step >= d || j === raw.length - 1) {
      const f = step ? Math.max(0, (d - done) / step) : 0;
      return { x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, dx: q[0] - p[0], dy: q[1] - p[1] };
    }
    done += step;
  }
  return { x: 0, y: 0, dx: 1, dy: 0 };
}

const clamp = (x) => Math.max(0, Math.min(1, x));
function ease(x, overshoot) {
  const t = clamp(x);
  if (overshoot) return 1 + 2.6 * (t - 1) ** 3 + 1.6 * (t - 1) ** 2;
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

// Where everything is, in the panel's own pixels, with the tail `progress`
// unfolded (0 folded into the base, 1 fully out).
export function tailLayout({ count, corner, shape, size, unfold }, progress = 1, opening = true) {
  const k = SCALE[size] || 1;
  const [w, h] = PANEL[shape] || PANEL.curl;
  const right = String(corner).endsWith('right');
  const top = String(corner).startsWith('top');
  const place = (x, y) => ({ x: (right ? w - MARGIN - x : MARGIN + x) * k, y: (top ? MARGIN - y : h - MARGIN + y) * k });
  const raw = samples(shape);
  const n = Math.min(count, SEGMENTS);
  const spread = { uncurl: 0.9, whip: 1.6, together: 0 }[unfold] ?? 0.9;
  const amount = (i) => ease(progress * (1 + spread) - (spread * i) / Math.max(1, n), unfold === 'whip' && opening);
  const at = (d) => {
    const p = along(raw, d);
    const head = place(p.x + p.dx, p.y + p.dy);
    const here = place(p.x, p.y);
    return { ...here, angle: (Math.atan2(head.y - here.y, head.x - here.x) * 180) / Math.PI };
  };
  const distance = [];
  for (let i = 0, d = 64; i < n; i++) {
    if (i) d += RADII[i - 1] + RADII[i] + 2;
    distance.push(d);
  }
  const segments = distance.map((d, i) => {
    const e = Math.max(0, amount(i));
    return { ...at(d * e), r: RADII[i] * k, scale: 0.35 + 0.65 * Math.min(1, e), opacity: clamp(e * 3) };
  });
  const tip = n ? distance[n - 1] + RADII[n - 1] + 28 : 110;
  const out = Math.max(0, n ? amount(n - 1) : progress);
  const sting = { ...at(62 + (tip - 62) * out), scale: 0.6 + 0.4 * Math.min(1, out), flip: right !== top };
  const base = { ...place(0, 0), r: 36 * k };
  return { width: Math.round(w * k), height: Math.round(h * k), k, right, top, base, segments, sting };
}

// The Scorpion OS installer (Calamares) is open: the tail gets out of its way
// (its card would offer a second install, and it covers the progress).
export const installerOpen = (windows) => windows.some((w) => /calamares/i.test(`${w.appId || ''} ${w.exe || ''}`));

// The parts of the panel that take the pointer; everywhere else it goes
// through to what is underneath.
export function tailClicks(layout, folded, card) {
  const box = (p, r) => [Math.max(0, Math.round(p.x - r)), Math.max(0, Math.round(p.y - r)), Math.round(r * 2), Math.round(r * 2)];
  const rects = [box(layout.base, layout.base.r + 4), box(layout.sting, 30 * layout.k)];
  if (!folded) rects.push(...layout.segments.map((s) => box(s, s.r)));
  if (card) rects.push(card);
  return rects;
}
