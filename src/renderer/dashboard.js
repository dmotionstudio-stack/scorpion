// Scorpion OS's desktop dashboard (wallpaper.html): the greeting, Scorpion's tools and a few widgets, on the desktop itself. A tool opens
// in Scorpion's window; nothing of it is a window until then. It is a drawer on the
// right: its handle slides it off the screen and back, and the choice is kept.
const api = window.scorpion;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TOOLS = [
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

const greeting = (h) => (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');

const dash = document.createElement('main');
dash.className = 'dash';
dash.innerHTML = `<header><h1 id="dash-hello"></h1><p>Offline and private</p></header>
  <div class="dash-tools">${TOOLS.map(([id, name, d]) => `<button type="button" data-tool="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${name}</button>`).join('')}</div>
  <aside class="dash-side"><section><h2>Today</h2><div id="dash-today"></div></section><section><h2>Recent chats</h2><div id="dash-chats"></div></section><section><h2>This computer</h2><div id="dash-pc"></div></section></aside>`;
const drawer = document.createElement('div');
drawer.className = 'drawer';
drawer.innerHTML = '<button type="button" class="handle"><i></i><span></span></button>';
drawer.append(dash);
document.body.append(drawer);
const $ = (s) => dash.querySelector(s);
const handle = drawer.querySelector('.handle');

let chosen = false; // the handle was used since this page loaded: what was saved before doesn't undo it
function show(open) {
  drawer.classList.toggle('shut', !open);
  dash.inert = !open; // out of sight, out of the keyboard's way
  handle.querySelector('span').textContent = open ? '\u203a' : '\u2039';
  handle.title = open ? 'Hide the menu' : 'Show the menu';
  handle.setAttribute('aria-label', handle.title);
  handle.setAttribute('aria-expanded', String(open));
}
show(true);
handle.addEventListener('click', () => {
  const open = drawer.classList.contains('shut');
  chosen = true;
  show(open);
  api.shellDashboard({ open }).catch(() => {});
});

async function refresh() {
  $('#dash-hello').textContent = greeting(new Date().getHours());
  const [d, schedules] = await Promise.all([api.shellDashboard().catch(() => null), api.listSchedules?.().catch(() => []) ?? []]);
  const on = (Array.isArray(schedules) ? schedules : []).filter((s) => s.enabled !== false).slice(0, 3);
  $('#dash-today').innerHTML = on.length ? on.map((s) => `<p>${esc(s.name)}</p>`).join('') : '<p>Nothing scheduled</p>';
  if (!d) return; // Scorpion may still be starting: asked again below
  if (!chosen && typeof d.open === 'boolean') {
    show(d.open);
    chosen = true;
  }
  requestAnimationFrame(() => drawer.classList.add('ready')); // slides from now on, not while it first appears
  $('#dash-chats').innerHTML = d.chats?.length ? d.chats.map((c) => `<button type="button" data-chat="${esc(c.id)}">${esc(c.title)}</button>`).join('') : '<p>No chats yet</p>';
  $('#dash-pc').innerHTML = `<p>${d.freeGb >= 0 ? `Disk ${d.freeGb} GB free` : 'Disk unknown'}</p><p>${d.model ? esc(d.model) : 'No model yet'}</p>`;
}

// A click anywhere else on the desktop puts the menu away (without forgetting how the handle left it).
document.addEventListener('pointerdown', (e) => { if (!drawer.contains(e.target)) show(false); });
dash.addEventListener('click', (e) => {
  if (e.target.closest('button')) show(false);
  const chat = e.target.closest('[data-chat]');
  if (chat) { api.shellOpenChat(chat.dataset.chat).catch(() => {}); return; }
  const tool = e.target.closest('[data-tool]')?.dataset.tool;
  if (tool) (tool === 'talk' ? api.shellGlance('talk') : api.shellShow(tool)).catch(() => {});
});
refresh();
setTimeout(refresh, 4000);
setInterval(refresh, 30_000);
