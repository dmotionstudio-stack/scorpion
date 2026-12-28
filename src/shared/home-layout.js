// The Control room's Home (renderer/home-control.js): which panels are shown, on which side and in what order, which shortcuts sit under
// the ask box, and how the scorpion looks. Kept in the settings as homeLayout. Nothing here touches the page, so it is all tested.
export const PANELS = [
  { id: 'chats', name: 'Recent chats', note: 'The last chats, one click away' },
  { id: 'done', name: 'Done lately', note: 'What Scorpion did for you' },
  { id: 'touch', name: 'What it can touch', note: 'Files, commands and the internet' },
  { id: 'memory', name: 'What it remembers', note: 'The newest things it learned' },
  { id: 'pc', name: 'This computer', note: 'How busy the memory and processor are' },
  { id: 'checks', name: 'Checks', note: 'The model, the internet, and what is running' },
  { id: 'week', name: 'Your week', note: 'Chats on each of the last 7 days' },
  { id: 'schedules', name: 'On a timer', note: 'The jobs that run by themselves' },
];
export const PANEL_IDS = PANELS.map((p) => p.id);
export const SCORPION_SIZES = ['large', 'small', 'off'];
export const MAX_SHORTCUTS = 6;
const DEFAULT_SHORTCUTS = ['chat', 'interact', 'apps', 'files'];

// Calm is how Home starts: the scorpion, the ask box and a few shortcuts, with no panels at all.
export const PRESETS = {
  calm: { name: 'Calm', left: [], right: [] },
  everyday: { name: 'Everyday', left: ['chats'], right: ['touch'] },
  full: { name: 'Everything', left: ['chats', 'done', 'schedules', 'week'], right: ['memory', 'touch', 'pc', 'checks'] },
};
export const defaultLayout = () => ({ left: [], right: [], shortcuts: [...DEFAULT_SHORTCUTS], scorpion: 'large', title: true, motion: true });

// Whatever is saved, made safe to draw: unknown and repeated panels are dropped, missing choices get their first value.
export function cleanLayout(raw) {
  const d = defaultLayout();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  const seen = new Set();
  const side = (list) => (Array.isArray(list) ? list : []).filter((id) => PANEL_IDS.includes(id) && !seen.has(id) && seen.add(id));
  return {
    left: side(raw.left),
    right: side(raw.right),
    shortcuts: Array.isArray(raw.shortcuts) ? [...new Set(raw.shortcuts.filter((k) => typeof k === 'string'))].slice(0, MAX_SHORTCUTS) : d.shortcuts,
    scorpion: SCORPION_SIZES.includes(raw.scorpion) ? raw.scorpion : d.scorpion,
    title: raw.title !== false,
    motion: raw.motion !== false,
  };
}

export const sideOf = (layout, id) => (layout.left.includes(id) ? 'left' : layout.right.includes(id) ? 'right' : 'off');

// Puts a panel on a side ('left', 'right' or 'off'), before the panel `before` when it is given, else at the end.
export function placePanel(layout, id, side, before = null) {
  const next = cleanLayout(layout);
  if (!PANEL_IDS.includes(id) || before === id) return next;
  for (const s of ['left', 'right']) next[s] = next[s].filter((x) => x !== id);
  if (side !== 'left' && side !== 'right') return next;
  const at = before ? next[side].indexOf(before) : -1;
  next[side].splice(at < 0 ? next[side].length : at, 0, id);
  return next;
}

// One place up (-1) or down (1) in its own column; at the end it stays where it is.
export function movePanel(layout, id, dir) {
  const next = cleanLayout(layout);
  const side = sideOf(next, id);
  if (side === 'off') return next;
  const list = next[side];
  const from = list.indexOf(id);
  const to = from + Math.sign(dir);
  if (to < 0 || to >= list.length) return next;
  [list[from], list[to]] = [list[to], list[from]];
  return next;
}

export function toggleShortcut(layout, key) {
  const next = cleanLayout(layout);
  if (next.shortcuts.includes(key)) next.shortcuts = next.shortcuts.filter((k) => k !== key);
  else if (next.shortcuts.length < MAX_SHORTCUTS) next.shortcuts.push(key);
  return next;
}

// A preset changes the panels only: the shortcuts and the scorpion stay as they were chosen.
export function applyPreset(layout, id) {
  const p = PRESETS[id];
  return p ? { ...cleanLayout(layout), left: [...p.left], right: [...p.right] } : cleanLayout(layout);
}
export function presetOf(layout) {
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  return Object.keys(PRESETS).find((k) => same(PRESETS[k].left, layout.left) && same(PRESETS[k].right, layout.right)) || null;
}

// Chats on each of the last 7 days, oldest first, by the calendar here.
export function chatsByDay(threads, now = Date.now()) {
  const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  const today = day(now);
  const out = Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - (6 - i)); return { label: d.toLocaleDateString('en', { weekday: 'short' }), count: 0 }; });
  for (const t of threads || []) { const ago = today - day(t.updatedAt || 0); if (ago >= 0 && ago < 7) out[6 - ago].count++; }
  return out;
}
