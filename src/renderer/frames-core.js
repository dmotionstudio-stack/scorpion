// The colours of Scorpion OS's window frames and menus, and labwc's themerc
// made from them. The default themes keep the armored gold; any other theme
// gives the frames its own colours. High contrast is black, white and gold.
import { BUTTONS, buttonSvg } from './scorpion-icons.js';

export const ARMORED = {
  accent: '#f5c518', panel: '#15130d', line: '#4a3a08', text: '#f7f2df', off: '#121110', offLine: '#3a3830', offText: '#8d8773',
  plate: '#2b2614', sign: '#ffffff', hoverSign: '#141006', offPlate: '#1c1b18', offEdge: '#55503e',
};
const CONTRAST = {
  accent: '#ffd400', panel: '#000000', line: '#333300', text: '#ffffff', off: '#000000', offLine: '#ffffff', offText: '#d0d0d0',
  plate: '#000000', sign: '#ffffff', hoverSign: '#000000', offPlate: '#000000', offEdge: '#ffffff',
};
// The themes a new install starts with: these keep the armored colours.
const DEFAULT_THEMES = ['classic', 'obsidian'];

// The variables of one theme block in themes.css.
export function themeColors(css, name) {
  const m = new RegExp(`html\\[data-theme="${name}"\\]\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`No theme "${name}" in themes.css`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]));
}

const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;

export function frameColors(css, theme, { contrast = false } = {}) {
  if (contrast) return CONTRAST;
  if (DEFAULT_THEMES.includes(theme)) return ARMORED;
  let c;
  try { c = themeColors(css, theme); } catch { return ARMORED; }
  if (!['accent', 'panel', 'bg', 'border', 'text', 'muted'].every((k) => isHex(c[k]))) return ARMORED;
  const ink = isHex(c['accent-ink']) ? c['accent-ink'] : ARMORED.hoverSign;
  return {
    accent: c.accent, panel: c.panel, line: c.border, text: c.text, off: c.bg, offLine: c.border, offText: c.muted,
    plate: mix(c.panel, c.accent, 0.16), sign: c.text, hoverSign: ink, offPlate: mix(c.bg, c.text, 0.05), offEdge: mix(c.bg, c.text, 0.3),
  };
}

export function themerc(c, { contrast = false } = {}) {
  return `# Scorpion OS's window frames (src/renderer/frames-core.js).
border.width: ${contrast ? 2 : 1}
padding.height: 8
titlebar.height: 32
window.active.border.color: ${c.accent}
window.inactive.border.color: ${c.offLine}
window.active.title.bg.color: ${c.panel}
window.inactive.title.bg.color: ${c.off}
window.active.label.text.color: ${c.text}
window.inactive.label.text.color: ${c.offText}
window.label.text.justify: left
window.active.button.unpressed.image.color: ${c.accent}
window.inactive.button.unpressed.image.color: ${c.offText}
window.active.indicator.toggled-keybind.color: ${c.accent}
menu.items.bg.color: ${c.panel}
menu.items.text.color: ${c.text}
menu.items.active.bg.color: ${c.line}
menu.items.active.text.color: ${c.accent}
menu.separator.color: ${c.offLine}
osd.bg.color: ${c.panel}
osd.border.color: ${c.accent}
osd.label.text.color: ${c.text}
osd.window-switcher.item.active.border.color: ${c.accent}
`;
}

// Every file of a labwc theme folder: the themerc and the button pictures.
export function frameFiles(c, options) {
  const out = { themerc: themerc(c, options) };
  for (const b of BUTTONS) for (const hover of [false, true]) for (const active of [true, false]) {
    out[`${b}${hover ? '_hover' : ''}-${active ? 'active' : 'inactive'}.svg`] = buttonSvg(b, { hover, active, colors: c });
  }
  return out;
}
