// The tray (tray.html): the notification panel at the bottom right of Scorpion OS while the taskbar is the tail (with the rail, the
// rail has these). Collapsed it is the clock and a bell; clicked, it extends upward with the latest notifications, network, sound,
// battery and power. The native shell host is told its size; a tail in the bottom right corner sends it to the bottom left.
import { installerOpen, tailOptions, SCALE } from './tail-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
let installing = false; // nothing of the shell shows over the installer
let live = false;
let show = {};

let open = false;
let side = 'right';
let closing = 0;

// Closed, it is as tall as the Start button at the tail's base and level with it (tail-core.js: 72px, 20px up, at medium size).
let k = 1;
const closedHeight = () => Math.round(72 * k);
const OPEN = 380;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const place = () => api.host?.({ type: 'tray', open, visible: !installing, side, width: open || closing ? 330 : live ? 340 : 190, height: open || closing ? OPEN : closedHeight(), bottom: Math.round(20 * k) });

// Extends (the window grows first, then the panel slides up in it) or collapses (the other way round).
function extend(next) {
  if (next === open) return;
  open = next;
  clearTimeout(closing);
  closing = open ? 0 : setTimeout(() => { closing = 0; place(); }, 300);
  place();
  requestAnimationFrame(() => {
    document.body.classList.toggle('open', open);
    $('#more').inert = !open;
    $('#clock').setAttribute('aria-expanded', String(open));
  });
}

// The shell closes it on a click anywhere else (scorpion-shell, place_tray).
window.scorpionPanel = { close: () => extend(false) };

function tick() {
  const now = new Date();
  $('#time').textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('#date').textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
async function refresh() {
  const t = await api.shellTray().catch(() => ({}));
  live = Boolean(t.live);
  $('#install').hidden = !live;
  $('#net').classList.toggle('off', !t.network);
  $('#net').title = t.network ? `Connected: ${t.network}` : 'Not connected';
  $('#battery').hidden = typeof t.battery !== 'number' || show.battery === false;
  if (typeof t.battery === 'number') $('#battery').title = `Battery ${t.battery}%${t.charging ? ', charging' : ''}`;
  place();
}
async function watchInstaller() {
  const list = await api.shellWindows().catch(() => null);
  if (!list || installerOpen(list) === installing) return;
  installing = !installing;
  place();
}
async function applySettings(settings) {
  const s = settings || (await api.state().catch(() => null))?.settings;
  if (!s) return;
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  side = s.taskbar?.tail?.corner === 'bottom-right' ? 'left' : 'right';
  show = s.taskbar?.show || {};
  k = SCALE[tailOptions(s.taskbar?.tail).size] || 1;
  document.documentElement.style.setProperty('--bar-h', `${closedHeight()}px`);
  // "The taskbar shows" (Settings).
  for (const [key, id] of [['network', 'net'], ['volume', 'volume'], ['notifications', 'bell'], ['power', 'power']]) $(`#${id}`).hidden = show[key] === false;
  $('.when').hidden = show.clock === false;
  refresh();
}

const quick = (section) => { extend(false); api.host({ type: 'panel', name: 'quick', section }); };
$('#net').addEventListener('click', () => quick('network'));
$('#battery').addEventListener('click', () => quick('battery'));
$('#volume').addEventListener('click', () => quick('sound'));
$('#volume').addEventListener('wheel', (e) => { e.preventDefault(); api.shellVolume(e.deltaY < 0 ? 'up' : 'down'); }, { passive: false });
const today = () => { extend(false); api.host({ type: 'panel', name: 'notify', toggle: true }); }; // the Today panel
$('#clock').addEventListener('click', () => { extend(!open); if (open) api.notificationAct({ action: 'read' }).catch(() => {}); });
$('#today').addEventListener('click', today);
$('#notes').addEventListener('click', (e) => { if (e.target.closest('.note')) today(); });
$('#power').addEventListener('click', () => api.shellMenu({ kind: 'power' }));
$('#install').addEventListener('click', () => api.shellInstall().catch(() => {}));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') extend(false); });
document.addEventListener('contextmenu', (e) => { e.preventDefault(); api.shellMenu({ kind: 'bar' }); });

function draw(state) {
  const n = state?.unread || 0;
  $('#badge').hidden = !n;
  $('#badge').textContent = n > 9 ? '9+' : String(n);
  const list = (state?.list || []).slice(-3).reverse();
  $('#notes').innerHTML = list.length ? list.map((x) => `<button class="note"><b>${esc(x.app)}</b> ${esc(x.summary)}</button>`).join('') : '<p class="none">Nothing new</p>';
}
const readNotes = () => api.notifications?.().then(draw).catch(() => {});
readNotes();
api.onNotificationsChanged?.(readNotes);
api.onSettingsChanged?.((s) => applySettings(s));
applySettings();
tick();
watchInstaller();
setInterval(tick, 1000);
setInterval(watchInstaller, 3000);
setInterval(refresh, 30_000);
