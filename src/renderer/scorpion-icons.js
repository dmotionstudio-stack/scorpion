// Scorpion OS's armored look: the folders (with each kind's emblem) and the
// window buttons. Plain SVG text, used by the desktop's icons and Files, and
// by scripts/make-os-theme.mjs for the system's icon theme and window frames.

const dot = (x, y, r = 5.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#141006"/>`;
const line = (d, w = 3) => `<path d="${d}" fill="none" stroke="#141006" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const EMBLEMS = {
  plain: '',
  documents: '<path d="M32 34h15l5 5v20H32z" fill="#f5c518" stroke="#141006" stroke-width="2"/>' + line('M36 44h11M36 49h11M36 54h7', 2),
  download: line('M42 33v18m-8-7 8 8 8-8M32 58h20'),
  pictures: line('M29 34h26v22H29zM31 53l8-9 6 6 4-4 5 6', 2.4) + dot(48, 40, 2.4),
  music: line('M37 54V36l15-3v18', 2.6) + dot(33, 54, 5) + dot(48, 51, 5),
  videos: '<path d="M36 34l18 11-18 11z" fill="#141006"/>',
  shared: line('M30 46l24-10M30 46l24 11', 2.6) + dot(30, 46) + dot(54, 36) + dot(54, 57),
  home: line('M30 46l12-11 12 11M33 44v14h18V44', 3),
  desktop: line('M29 35h26v17H29zM36 59h12M42 52v7', 2.6),
};

// The Orb app: the eye in its ring.
export const ORB_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 68" aria-hidden="true"><circle cx="42" cy="34" r="31" fill="#141006" stroke="#f5c518" stroke-width="4"/><path d="M18 34q24-24 48 0-24 24-48 0z" fill="none" stroke="#f5c518" stroke-width="4" stroke-linejoin="round"/><circle cx="42" cy="34" r="8" fill="#f5c518"/></svg>';

// A folder: an armored back with a tab, a sheet of paper, and the front plate.
export function folderSvg(kind = 'plain') {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 68" aria-hidden="true">'
    + '<path d="M2 10Q4 2 12 2h18q5 0 8 5l4 5h32q8 1 8 10v34q-2 10-12 10H14Q4 66 2 56z" fill="#7a600c"/>'
    + '<path d="M8 14h68v16H8z" fill="#f7f2df"/>'
    + '<path d="M2 24q40-10 80 0v31q-2 11-12 11H14Q4 66 2 55z" fill="#f5c518"/>'
    + '<path d="M2 24q40-10 80 0" fill="none" stroke="#fff0b0" stroke-width="1.5"/>'
    + '<path d="M8 57q34 8 68 0" fill="none" stroke="#b8920f" stroke-width="2"/>'
    + (EMBLEMS[kind] || '')
    + '</svg>';
}

// The Contacts app's icon (its own window, the start menu and the tail).
export function contactsSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 68" aria-hidden="true">'
    + '<rect x="6" y="6" width="72" height="56" rx="9" fill="#141006" stroke="#f5c518" stroke-width="4"/>'
    + '<circle cx="34" cy="28" r="10" fill="#f5c518"/>'
    + '<path d="M18 52q2-14 16-14t16 14z" fill="#f5c518"/>'
    + '<path d="M58 24h12M58 34h12M58 44h8" fill="none" stroke="#f5c518" stroke-width="4" stroke-linecap="round"/>'
    + '</svg>';
}

// Window buttons as small plates of the tail, in a 26 × 26 cell.
const PLATE = 'M5 2Q18-2 30 2Q36 14 30 25Q18 34 5 25Q11 14 5 2Z';
const SIGNS = {
  iconify: 'M10 11l3 3 3-3',
  max: 'M13 9l4 4-4 4-4-4z',
  max_toggled: 'M10 11h5v5h-5zM12 11V9h5v5h-2',
  close: 'M10 10l6 6M16 10l-6 6',
  menu: '',
};
export const BUTTONS = Object.keys(SIGNS);

export function buttonSvg(name, { hover = false, active = true, colors = {} } = {}) {
  const c = { accent: '#f5c518', panel: '#15130d', plate: '#2b2614', sign: '#ffffff', hoverSign: '#141006', offText: '#8d8773', offPlate: '#1c1b18', offEdge: '#55503e', ...colors };
  const open = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">';
  // The window's own menu, at the left of the title: the hexagon mark.
  if (name === 'menu') return `${open}<path d="M13 5l7 4v8l-7 4-7-4V9z" fill="${active ? c.accent : c.offEdge}"/><path d="M14 9l2 5h-4l-2 3 1-5z" fill="${c.panel}"/></svg>\n`;
  const close = name === 'close';
  // Solid plates with a dark sign: seen at a glance on a small, sharp screen.
  const fill = hover ? (close ? '#ff5a61' : c.sign) : close && active ? '#e0393f' : active ? c.accent : c.offPlate;
  const edge = close && (active || hover) ? '#ffb0b3' : active || hover ? c.accent : c.offEdge;
  const sign = close && (active || hover) ? '#ffffff' : hover ? c.panel : active ? c.hoverSign : c.text || '#f7f2df';
  // Drawn large in the cell, to a normal window button's size.
  return `${open}<g transform="translate(13 13) scale(1.45) translate(-13 -13)"><g transform="translate(2.8 5.3) scale(.5)"><path d="${PLATE}" fill="${fill}" stroke="${edge}" stroke-width="2"/></g><g transform="translate(13 13) scale(1.3) translate(-13 -13)"><path d="${SIGNS[name]}" fill="none" stroke="${sign}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g></g></svg>\n`;
}
