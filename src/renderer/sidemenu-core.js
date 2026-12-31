// Scorpion OS's side menu (dashboard.js on the desktop): what can be on it and
// how it can look. The desktop and its options window (sidemenu.html) share this.
export const TOOLS = [
  ['chat', 'Chat', 'M4 5h16v11H9l-5 4z'],
  ['talk', 'Voice', 'M12 8a4 4 0 100 8 4 4 0 000-8zM3 16c-2-3 3-8 9-9s11 1 9 4-6 6-11 7'],
  ['apps', 'Store', 'M4 9l2-5h12l2 5zM5 9v11h14V9M10 20v-6h4v6'],
  ['library', 'Library', 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6'],
  ['docs', 'Documents', 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7'],
  ['skills', 'Skills', 'M4 20l4-1L19 8l-3-3L5 16zM13 8l3 3'],
  ['agents', 'Agents', 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 6a3 3 0 010 6M17 14c3 0 5 2 5 6'],
  ['schedules', 'Schedules', 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l3 2M9 2h6'],
  ['memory', 'Memory', 'M12 3a7 7 0 00-7 7c0 3 2 4 2 6v4h3v-3h4v3h3v-4c0-2 2-3 2-6a7 7 0 00-7-7z'],
  ['people', 'People', 'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-5 4-7 8-7s8 2 8 7'],
  ['connections', 'Phone', 'M7 2h10v20H7zM11 18h2'],
  ['models', 'Models', 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4'],
  ['settings', 'Settings', 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3'],
];

// Each choice by the tab it is on; the first value is not the default, DEFAULTS is.
export const CHOICES = {
  layout: { tab: 'layout', label: 'Layout', values: [['tiles', 'Tiles'], ['list', 'List'], ['strip', 'Icon strip']] },
  size: { tab: 'layout', label: 'Size', values: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']] },
  side: { tab: 'layout', label: 'Side of screen', values: [['left', 'Left'], ['right', 'Right']] },
  height: { tab: 'layout', label: 'Height', values: [['full', 'Full'], ['fit', 'Fit to content']] },
  theme: { tab: 'style', label: 'Theme', values: [['match', 'Match system'], ['own', 'Own colour']] },
  icons: { tab: 'style', label: 'Icon size', values: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']] },
  handle: { tab: 'behaviour', label: 'Handle position', values: [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']] },
};
export const SWITCHES = {
  today: ['widgets', 'Today (schedules)'], chats: ['widgets', 'Recent chats'], pc: ['widgets', 'This computer'], clock: ['widgets', 'Clock'],
  hoverOpen: ['behaviour', 'Open when I point at the handle'], closeAfter: ['behaviour', 'Close after opening something'],
};
export const DEFAULTS = {
  layout: 'tiles', size: 'large', side: 'right', height: 'full', theme: 'match', icons: 'medium', handle: 'middle',
  color: '#f5c518', seeThrough: 10, corners: 18,
  today: true, chats: true, pc: true, clock: false, hoverOpen: false, closeAfter: true,
  items: TOOLS.map(([id]) => id), names: {},
};
const WIDTHS = { tiles: { small: 340, medium: 560, large: 786 }, list: { small: 260, medium: 330, large: 420 }, strip: { small: 90, medium: 108, large: 126 } };
export const widthOf = (c) => WIDTHS[c.layout][c.size];
const between = (v, min, max, d) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);

export function cleanSideMenu(saved) {
  const out = { ...DEFAULTS };
  for (const [key, { values }] of Object.entries(CHOICES)) if (values.some(([v]) => v === saved?.[key])) out[key] = saved[key];
  for (const key of Object.keys(SWITCHES)) if (typeof saved?.[key] === 'boolean') out[key] = saved[key];
  if (/^#[0-9a-f]{6}$/i.test(saved?.color)) out.color = saved.color;
  out.seeThrough = between(saved?.seeThrough, 0, 70, DEFAULTS.seeThrough);
  out.corners = between(saved?.corners, 0, 30, DEFAULTS.corners);
  // Scorpion's tools by id, installed apps as "app:<id>" with their names beside.
  const known = (id) => typeof id === 'string' && (TOOLS.some(([t]) => t === id) || id.startsWith('app:'));
  out.items = Array.isArray(saved?.items) ? [...new Set(saved.items.filter(known))].slice(0, 40) : DEFAULTS.items;
  out.names = Object.fromEntries(out.items.filter((id) => id.startsWith('app:')).map((id) => [id, String(saved?.names?.[id] || id.slice(4)).slice(0, 60)]));
  return out;
}
