// The side menu's markup and look, for the desktop and for the preview in its options.
import { TOOLS, widthOf } from './sidemenu-core.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const GEAR = 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6';

function button(id, cfg, icons) {
  const tool = TOOLS.find(([t]) => t === id);
  const name = tool ? tool[1] : cfg.names[id];
  const src = tool ? null : icons[id.slice(4)];
  const art = tool ? svg(tool[2]) : src ? `<img src="${esc(src)}" alt="">` : `<b>${esc(name.slice(0, 1).toUpperCase())}</b>`;
  return `<button type="button" data-tool="${esc(id)}" title="${esc(name)}">${art}<span>${esc(name)}</span></button>`;
}

export function menuMarkup(cfg, icons = {}) {
  const sections = [['today', 'Today', 'dash-today'], ['chats', 'Recent chats', 'dash-chats'], ['pc', 'This computer', 'dash-pc']]
    .filter(([key]) => cfg[key]).map(([, title, id]) => `<section><h2>${title}</h2><div id="${id}"></div></section>`).join('');
  return `<header><div><h1 id="dash-hello"></h1><p>Offline and private</p>${cfg.clock ? '<p id="dash-clock"></p>' : ''}</div><button type="button" class="dash-options" data-options title="Side menu options" aria-label="Side menu options">${svg(GEAR)}</button></header>
  <div class="dash-tools">${cfg.items.map((id) => button(id, cfg, icons)).join('')}</div>${sections ? `<aside class="dash-side">${sections}</aside>` : ''}`;
}

export function styleMenu(drawer, cfg) {
  for (const [name, on] of Object.entries({ left: cfg.side === 'left', fit: cfg.height === 'fit', 'no-side': !(cfg.today || cfg.chats || cfg.pc) })) drawer.classList.toggle(name, on);
  for (const key of ['layout', 'size', 'icons', 'handle']) drawer.dataset[key] = cfg[key];
  drawer.style.setProperty('--dash-w', `${widthOf(cfg)}px`);
  drawer.style.setProperty('--dash-solid', `${100 - cfg.seeThrough}%`);
  drawer.style.setProperty('--dash-round', `${cfg.corners}px`);
  if (cfg.theme === 'own') drawer.style.setProperty('--accent', cfg.color); else drawer.style.removeProperty('--accent');
}
