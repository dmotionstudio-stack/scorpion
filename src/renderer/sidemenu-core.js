// Scorpion OS's side menu (dashboard.js on the desktop): what can be on it and
// how it can look. The desktop and its options window (sidemenu.html) share this.
// [id, name, icon, what it opens: a page (view), a named entry of intents.js (intent) or a program (app)]
export const TOOLS = [
  ['files', 'Files', 'M3 6h6l2 3h10v10H3z', { view: 'files' }],
  ['browser', 'Browser', 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', { intent: 'browse' }],
  ['apps', 'Store', 'M4 9l2-5h12l2 5zM5 9v11h14V9M10 20v-6h4v6', { view: 'apps' }],
  ['library', 'Photos and media', 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6', { view: 'library' }],
  ['notes', 'Notes', 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7', { intent: 'write' }],
  ['draw', 'Drawing', 'M4 20l4-1L19 8l-3-3L5 16zM13 8l3 3', { intent: 'create' }],
  ['clocks', 'Clock', 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l3 2M9 2h6', { intent: 'focus' }],
  ['terminal', 'Terminal', 'M3 5h18v14H3zM7 9l3 3-3 3M12 15h5', { app: 'x-terminal-emulator' }],
  ['tasks', 'Task manager', 'M3 12h4l3-7 4 14 3-7h4', { app: 'gnome-system-monitor' }],
  ['printers', 'Printers', 'M7 8V3h10v5M5 8h14v8H5zM7 13h10v8H7z', { intent: 'printers' }],
  ['bluetooth', 'Devices', 'M7 8l10 8-5 4V4l5 4-10 8', { view: 'settings', section: 'devices' }],
  ['network', 'Network', 'M2 9a15 15 0 0120 0M5.5 13a10 10 0 0113 0M9 17a5 5 0 016 0M12 20.5h.01', { view: 'settings', section: 'network' }],
  ['sound', 'Sound', 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 010 6', { view: 'settings', section: 'sound' }],
  ['display', 'Display', 'M3 5h18v11H3zM9 20h6M12 16v4', { view: 'settings', section: 'display' }],
  ['settings', 'Settings', 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3', { view: 'settings' }],
  ['ai', 'Scorpion AI', 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 9a3 3 0 100 6 3 3 0 000-6z', { view: 'ai' }],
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
  pc: ['widgets', 'This computer'], clock: ['widgets', 'Clock'],
  hoverOpen: ['behaviour', 'Open when I point at the handle'], closeAfter: ['behaviour', 'Close after opening something'],
};
export const DEFAULTS = {
  layout: 'tiles', size: 'large', side: 'right', height: 'full', theme: 'match', icons: 'medium', handle: 'middle',
  color: '#f5c518', seeThrough: 10, corners: 18,
  pc: true, clock: false, hoverOpen: false, closeAfter: true,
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
  const kept = Array.isArray(saved?.items) ? [...new Set(saved.items.filter(known))].slice(0, 40) : [];
  out.items = kept.length || saved?.items?.length === 0 ? kept : DEFAULTS.items; // a menu of Scorpion AI's tools only, from before it was an app apart, starts afresh
  out.names = Object.fromEntries(out.items.filter((id) => id.startsWith('app:')).map((id) => [id, String(saved?.names?.[id] || id.slice(4)).slice(0, 60)]));
  return out;
}
