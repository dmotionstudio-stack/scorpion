// Scorpion OS's side menu (wallpaper.html): the greeting, Scorpion's tools, the apps you add and a few widgets, on the desktop itself.
// A tool opens in Scorpion's window; nothing of it is a window until then. It is a drawer at one side: its handle slides it off the
// screen and back, and the choice is kept. How it looks is set in its options window (sidemenu.html).
import { cleanSideMenu } from './sidemenu-core.js';
import { esc, menuMarkup, styleMenu } from './sidemenu-view.js';

const api = window.scorpion;
const greeting = (h) => (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');

const dash = document.createElement('main');
dash.className = 'dash';
const drawer = document.createElement('div');
drawer.className = 'drawer';
drawer.innerHTML = '<button type="button" class="handle"><i></i><span></span></button>';
drawer.append(dash);
document.body.append(drawer);
const $ = (s) => dash.querySelector(s);
const handle = drawer.querySelector('.handle');
let cfg = cleanSideMenu();
let shownAs = null;

let chosen = false; // the handle was used since this page loaded: what was saved before doesn't undo it
function show(open) {
  drawer.classList.toggle('shut', !open);
  document.body.classList.toggle('menu-open', open);
  dash.inert = !open; // out of sight, out of the keyboard's way
  handle.querySelector('span').textContent = open === (cfg.side === 'right') ? '\u203a' : '\u2039';
  handle.title = open ? 'Hide the menu' : 'Show the menu';
  handle.setAttribute('aria-label', handle.title);
  handle.setAttribute('aria-expanded', String(open));
}
const isOpen = () => !drawer.classList.contains('shut');
handle.addEventListener('click', () => {
  const open = !isOpen();
  chosen = true;
  show(open);
  api.shellDashboard({ open }).catch(() => {});
});
handle.addEventListener('pointerenter', () => { if (cfg.hoverOpen && !isOpen()) show(true); });
drawer.addEventListener('pointerleave', () => { if (cfg.hoverOpen && isOpen()) show(false); });

// Draws the menu as chosen; again only when the choices changed.
async function build(settings) {
  const s = settings || (await api.state().catch(() => null))?.settings;
  if (!s) return;
  const next = cleanSideMenu(s.sidemenu);
  const key = JSON.stringify(next);
  if (key === shownAs) return;
  shownAs = key;
  cfg = next;
  const icons = cfg.items.some((id) => id.startsWith('app:')) ? await api.shellAppIcons().catch(() => ({})) : {};
  styleMenu(drawer, cfg);
  document.body.style.setProperty('--dash-w', drawer.style.getPropertyValue('--dash-w'));
  document.body.classList.toggle('menu-left', cfg.side === 'left');
  dash.innerHTML = menuMarkup(cfg, icons);
  show(isOpen());
  await refresh();
}

async function refresh() {
  const set = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };
  const now = new Date();
  set('#dash-hello', greeting(now.getHours()));
  set('#dash-clock', esc(now.toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })));
  const [d, schedules] = await Promise.all([api.shellDashboard().catch(() => null), api.listSchedules?.().catch(() => []) ?? []]);
  const on = (Array.isArray(schedules) ? schedules : []).filter((s) => s.enabled !== false).slice(0, 3);
  set('#dash-today', on.length ? on.map((s) => `<p>${esc(s.name)}</p>`).join('') : '<p>Nothing scheduled</p>');
  if (!d) return; // Scorpion may still be starting: asked again below
  if (!chosen && typeof d.open === 'boolean') {
    show(d.open);
    chosen = true;
  }
  requestAnimationFrame(() => drawer.classList.add('ready')); // slides from now on, not while it first appears
  set('#dash-chats', d.chats?.length ? d.chats.map((c) => `<button type="button" data-chat="${esc(c.id)}">${esc(c.title)}</button>`).join('') : '<p>No chats yet</p>');
  set('#dash-pc', `<p>${d.freeGb >= 0 ? `Disk ${d.freeGb} GB free` : 'Disk unknown'}</p><p>${d.model ? esc(d.model) : 'No model yet'}</p>`);
}

// A click anywhere else on the desktop puts the menu away (without forgetting how the handle left it).
document.addEventListener('pointerdown', (e) => { if (!drawer.contains(e.target)) show(false); });
dash.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (cfg.closeAfter) show(false);
  if (b.dataset.chat) { api.shellOpenChat(b.dataset.chat).catch(() => {}); return; }
  if ('options' in b.dataset) { api.shellShow('sidemenu').catch(() => {}); return; }
  const tool = b.dataset.tool;
  if (tool?.startsWith('app:')) api.shellLaunch({ id: tool.slice(4), name: cfg.names[tool] }).catch(() => {});
  else if (tool) (tool === 'talk' ? api.shellGlance('talk') : api.shellShow(tool)).catch(() => {});
});
api.onSettingsChanged?.((s) => build(s));
show(true);
const start = () => build().then(refresh);
start();
setTimeout(start, 4000);
setInterval(refresh, 30_000);
