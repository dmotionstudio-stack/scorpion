// Scorpion's tail: the Scorpion OS taskbar as a scorpion tail in a corner
// (tail-core.js says where everything goes). Shown by the native shell host,
// which is told where the window goes and which parts of it take the pointer.
import { layoutTaskbar } from './taskbar-core.js';
import { DURATION, installerOpen, tailClicks, tailItems, tailLayout, tailOptions } from './tail-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const still = matchMedia('(prefers-reduced-motion: reduce)');

let windows = [];
let pinned = [];
let look = { groups: [], combine: true };
let options = tailOptions({});
let autoHide = false;
let items = { shown: [], more: [] }; // what the segments are
let progress = 1;
let goal = 1;
let opening = true;
let frame = 0;
let last = 0;
let byHand = null; // folded or unfolded by the person, until the app in front changes
let over = false; // the pointer is on the tail
let layout = null;
let showBattery = true;
let installing = false; // the installer is open: no tail

const PLATE = {
  armor: '<path d="M6 8Q40 0 56 15Q68 32 56 49Q40 64 6 56Q17 32 6 8Z"/><path class="ridge" d="M16 16Q36 10 52 20"/>',
  round: '<circle cx="32" cy="32" r="29"/>',
  blade: '<path d="M-2 32 32 4 66 32 32 60Z"/>',
};

function entries() {
  const bar = layoutTaskbar({ pinned, windows, groups: look.groups, combine: look.combine });
  return [
    ...bar.pins.map((it) => (it.kind === 'group'
      ? { kind: 'group', id: it.id, name: it.name, icon: it.apps[0]?.icon, running: it.running, active: it.active }
      : { kind: 'pin', id: it.app.id, name: it.app.name, icon: it.app.icon, running: it.running, active: it.active, windows: it.windows })),
    ...bar.wins.map((it) => (it.kind === 'windows'
      ? { kind: 'windows', name: it.name, icon: it.icon, running: true, active: it.active, windows: it.windows }
      : { kind: 'window', name: it.w.title, icon: it.w.icon, running: true, active: it.w.active, windows: [it.w] })),
  ];
}

function render() {
  items = tailItems(entries());
  const list = items.more.length ? [...items.shown, { kind: 'more', name: `${items.more.length} more` }] : items.shown;
  $('#segments').innerHTML = list.map((it, i) => {
    const face = it.kind === 'more' ? '<span class="initial">•••</span>'
      : it.icon ? `<img src="${esc(it.icon)}" alt="">` : `<span class="initial">${esc(String(it.name).slice(0, 1).toUpperCase())}</span>`;
    return `<button class="seg${it.running ? ' running' : ''}${it.active ? ' active' : ''}" data-i="${i}" title="${esc(it.name)}" aria-label="${esc(it.name)}"><svg class="plate" viewBox="0 0 64 64" aria-hidden="true">${PLATE[options.segment]}</svg><span class="face">${face}</span><span class="name">${esc(it.name)}</span></button>`;
  }).join('');
  draw();
  report();
}

// Put everything where the tail's progress says it is.
function draw() {
  const buttons = [...document.querySelectorAll('.seg')];
  layout = tailLayout({ ...options, count: buttons.length }, progress, opening);
  const { base, sting, segments, k } = layout;
  buttons.forEach((b, i) => {
    const s = segments[i];
    b.style.transform = `translate(${s.x - 32}px, ${s.y - 32}px) scale(${(s.r / 30) * s.scale})`;
    b.style.opacity = s.opacity;
    b.style.visibility = s.opacity ? 'visible' : 'hidden';
    b.querySelector('.plate').style.transform = `rotate(${s.angle}deg)${sting.flip ? ' scaleY(-1)' : ''}`;
  });
  $('#spine-line').setAttribute('points', [base, ...segments, sting].map((p) => `${p.x},${p.y}`).join(' '));
  Object.assign($('#base').style, { left: `${base.x - base.r}px`, top: `${base.y - base.r}px`, width: `${base.r * 2}px`, height: `${base.r * 2}px` });
  // The stinger's middle is at (28, 40) of its 96 × 70 box.
  Object.assign($('#sting').style, { left: `${sting.x - 28}px`, top: `${sting.y - 40}px`, transformOrigin: '28px 40px', transform: `scale(${k * sting.scale})` });
  $('#sting-art').setAttribute('transform', `rotate(${sting.angle})${sting.flip ? ' scale(1,-1)' : ''}`);
  // The card sits inside the curl.
  const card = $('#card').style;
  card.left = layout.right ? '' : `${16 * k}px`;
  card.right = layout.right ? `${16 * k}px` : '';
  card.top = layout.top ? `${108 * k}px` : '';
  card.bottom = layout.top ? '' : `${108 * k}px`;
}

// Tell the host where the window goes and what of it takes the pointer.
function report() {
  if (!layout) return;
  const folded = goal === 0;
  const c = $('#card');
  const card = folded ? null : [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight];
  // While it moves, the whole window listens; settled, only its parts.
  // Hidden for the installer: nothing of it takes the pointer.
  const rects = installing ? [] : progress === goal ? tailClicks(layout, folded, card) : [[0, 0, layout.width, layout.height]];
  api.host?.({ type: 'tail', corner: options.corner, width: layout.width, height: layout.height, rects });
}

function step(now) {
  const dt = last ? now - last : 16;
  last = now;
  progress = goal > progress ? Math.min(goal, progress + dt / DURATION[options.speed]) : Math.max(goal, progress - dt / DURATION[options.speed]);
  draw();
  if (progress !== goal) { frame = requestAnimationFrame(step); return; }
  frame = 0;
  report();
}

// Folded while asked to be: by hand, by an app in front, or by hiding itself.
function settle() {
  const wanted = byHand ?? !((options.foldInApp && windows.some((w) => w.active)) || autoHide);
  const next = wanted || over ? 1 : 0;
  if (next === goal && !frame) return;
  goal = next;
  opening = next === 1;
  document.body.classList.toggle('folded', next === 0);
  if (!options.animate || still.matches || document.documentElement.hasAttribute('data-still')) { progress = goal; draw(); report(); return; }
  report();
  if (!frame) { last = 0; frame = requestAnimationFrame(step); }
}

async function applySettings(settings) {
  const s = settings || (await api.state().catch(() => null))?.settings;
  if (!s) return;
  const t = s.taskbar || {};
  if (t.dock === 'rail') { api.host?.({ type: 'dock', dock: 'rail' }); return; }
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  options = tailOptions(t.tail);
  autoHide = t.autoHide === true;
  look = { groups: t.groups || [], combine: t.combine !== false };
  document.body.classList.toggle('glow', options.glow);
  document.body.classList.toggle('names', options.names);
  // "The taskbar shows" (Settings) is honoured on the card too.
  const show = t.show || {};
  for (const [key, id] of [['clock', 'clock'], ['network', 'net'], ['volume', 'volume'], ['notifications', 'bell'], ['power', 'power']]) $(`#${id}`).hidden = show[key] === false;
  showBattery = show.battery !== false;
  refreshTray();
  pinned = await api.shellPinned().catch(() => pinned);
  render();
  settle();
}

async function refreshWindows() {
  try {
    const next = await api.shellWindows();
    const key = (list) => list.map((w) => `${w.hwnd}|${w.title}|${w.active}`).join('\n');
    if (key(next) === key(windows)) return;
    const front = (list) => list.find((w) => w.active)?.hwnd;
    if (front(next) !== front(windows)) byHand = null;
    windows = next;
    installing = installerOpen(next);
    document.documentElement.style.opacity = installing ? '0' : '';
    render();
    settle();
  } catch { /* locked or busy: keep the last list */ }
}

function tick() {
  const now = new Date();
  $('#time').textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('#date').textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

async function refreshTray() {
  const t = await api.shellTray().catch(() => ({}));
  $('#install').hidden = !t.live;
  $('#net').classList.toggle('off', !t.network);
  $('#net').title = t.network ? `Connected: ${t.network}` : 'Not connected';
  $('#battery').hidden = typeof t.battery !== 'number' || !showBattery;
  if (typeof t.battery === 'number') $('#battery').title = `Battery ${t.battery}%${t.charging ? ', charging' : ''}`;
  report();
}

const toggleWindow = async (w) => {
  await api.shellWindow({ hwnd: w.hwnd, action: w.active ? 'minimize' : 'focus' }).catch(() => {});
  setTimeout(refreshWindows, 250);
};
const windowsMenu = (list, name) => api.shellMenu({ kind: 'windows', name, hwnds: list.map((w) => w.hwnd) });

$('#segments').addEventListener('click', (e) => {
  const b = e.target.closest('.seg');
  if (!b) return;
  const it = items.shown[Number(b.dataset.i)];
  if (!it) { // "More": the open windows among them, or else all the apps
    const open = items.more.flatMap((m) => m.windows || []);
    if (open.length) windowsMenu(open, 'More'); else api.shellShow('apps');
    return;
  }
  if (it.kind === 'group') api.shellMenu({ kind: 'group', id: it.id });
  else if (!it.windows.length) api.shellLaunch({ id: it.id, name: it.name }).catch(() => {});
  else if (it.windows.length === 1) toggleWindow(it.windows[0]);
  else windowsMenu(it.windows, it.name);
});

// The gold button: unfolds a folded tail; on an unfolded one, the apps.
$('#base').addEventListener('click', () => {
  if (goal === 0) { byHand = true; settle(); return; }
  openStart();
});
// The start menu, just clear of the button (the button, or Super+S).
const openStart = () => !installing && api.host({ type: 'panel', name: 'start', corner: options.corner, offset: Math.round(layout.base.r + 56 * layout.k + 8) });
api.onShellStart?.(openStart);
$('#fold').addEventListener('click', () => { byHand = false; over = false; settle(); });
$('#sting').addEventListener('click', () => api.shellGlance('talk').catch(() => {}));
$('#clock').addEventListener('click', () => api.host({ type: 'panel', name: 'notify', toggle: true })); // the Today panel
$('#power').addEventListener('click', () => api.shellMenu({ kind: 'power' }));
const quick = (section) => api.host({ type: 'panel', name: 'quick', section });
$('#net').addEventListener('click', () => quick('network'));
$('#battery').addEventListener('click', () => quick('battery'));
$('#volume').addEventListener('click', () => quick('sound'));
$('#volume').addEventListener('wheel', (e) => { e.preventDefault(); api.shellVolume(e.deltaY < 0 ? 'up' : 'down'); }, { passive: false });
$('#bell').addEventListener('click', () => { api.host({ type: 'panel', name: 'notify', toggle: true }); api.notificationAct({ action: 'read' }).catch(() => {}); });
$('#install').addEventListener('click', () => api.shellInstall().catch(() => {}));

// A tail that hides itself comes out while the pointer is on it.
let away = 0;
document.addEventListener('pointerover', () => { clearTimeout(away); if (autoHide && !over) { over = true; settle(); } });
document.documentElement.addEventListener('pointerleave', () => { clearTimeout(away); away = setTimeout(() => { if (over) { over = false; settle(); } }, 600); });

document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const b = e.target.closest('.seg');
  const it = b && items.shown[Number(b.dataset.i)];
  if (it?.kind === 'pin') api.shellMenu({ kind: 'pinned', id: it.id, name: it.name });
  else if (it?.kind === 'window') api.shellMenu({ kind: 'window', hwnd: it.windows[0].hwnd, title: it.name, exe: it.windows[0].exe });
  else if (it?.kind === 'group') api.shellMenu({ kind: 'group', id: it.id });
  else if (it?.kind === 'windows') windowsMenu(it.windows, it.name);
  else api.shellMenu({ kind: 'bar' });
});

const setBadge = (s) => { const n = s?.unread || 0; $('#badge').hidden = !n; $('#badge').textContent = n > 9 ? '9+' : String(n); };
api.notifications?.().then(setBadge).catch(() => {});
api.onNotificationsChanged?.(setBadge);
api.onSettingsChanged?.((s) => applySettings(s));
const VOICE = { idle: 'Talk to Scorpion', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…' };
api.onVoiceState?.((state) => {
  const s = VOICE[state] ? state : 'idle';
  $('#sting').dataset.voice = s;
  $('#sting').title = VOICE[s];
  $('#sting').setAttribute('aria-label', VOICE[s]);
});
applySettings();
tick();
refreshWindows();
setInterval(tick, 1000);
setInterval(refreshWindows, 1500);
setInterval(refreshTray, 30_000);
