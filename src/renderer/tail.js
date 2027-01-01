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
let minimized = new Set();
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
let installing = false; // the installer is open: no tail
let peek = 0; // out for a moment: a window was just minimized onto it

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
  // A window that was just minimized drops into its segment.
  const down = new Set(windows.filter((w) => w.minimized).map((w) => w.hwnd));
  const arrived = new Set([...down].filter((h) => !minimized.has(h)));
  minimized = down;
  if (arrived.size && options.autoFold) { // show where it went, then fold again
    clearTimeout(peek);
    peek = setTimeout(() => { peek = 0; settle(); }, 2500);
  }
  const list = items.more.length ? [...items.shown, { kind: 'more', name: `${items.more.length} more` }] : items.shown;
  $('#segments').innerHTML = list.map((it, i) => {
    const face = it.kind === 'more' ? '<span class="initial">•••</span>'
      : it.icon ? `<img src="${esc(it.icon)}" alt="">` : `<span class="initial">${esc(String(it.name).slice(0, 1).toUpperCase())}</span>`;
    const min = it.windows?.length && it.windows.every((w) => w.minimized) ? ' min' : '';
    const drop = it.windows?.some((w) => arrived.has(w.hwnd)) ? ' arrive' : '';
    return `<button class="seg${it.running ? ' running' : ''}${it.active ? ' active' : ''}${min}${drop}" data-i="${i}" title="${esc(it.name)}" aria-label="${esc(it.name)}"><svg class="plate" viewBox="0 0 64 64" aria-hidden="true">${PLATE[options.segment]}</svg><span class="face">${face}</span><span class="name">${esc(it.name)}</span></button>`;
  }).join('');
  draw();
  report();
  if (peek) settle();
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
}

// Tell the host where the window goes and what of it takes the pointer.
function report() {
  if (!layout) return;
  const folded = goal === 0;
  // While it moves, the whole window listens; settled, only its parts.
  // Hidden for the installer: nothing of it takes the pointer.
  const rects = installing ? [] : folded || progress === goal ? tailClicks(layout, folded, null) : [[0, 0, layout.width, layout.height]];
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
  repaint();
}
// WebKit leaves traces of the stinger's glow where it passed: everything is drawn again once it has stopped.
function repaint() {
  document.body.style.opacity = '.999';
  requestAnimationFrame(() => requestAnimationFrame(() => { document.body.style.opacity = ''; }));
}

// Folded while asked to be: by hand, by an app in front, or by hiding itself.
function settle() {
  const wanted = byHand ?? !(options.autoFold || (options.foldInApp && windows.some((w) => w.active)) || autoHide);
  const next = wanted || over || peek ? 1 : 0;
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
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  options = tailOptions(t.tail);
  autoHide = t.autoHide === true;
  look = { groups: t.groups || [], combine: t.combine !== false };
  document.body.classList.toggle('glow', options.glow);
  document.body.classList.toggle('names', options.names);
  pinned = await api.shellPinned().catch(() => pinned);
  render();
  settle();
}

async function refreshWindows() {
  try {
    const next = await api.shellWindows();
    const key = (list) => list.map((w) => `${w.hwnd}|${w.title}|${w.active}|${w.minimized}`).join('\n');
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
// Super+S opens Start; Super+A and Super+N come the same way, with the panel's name.
api.onShellStart?.((what) => (what === 'quick' || what === 'notify' ? api.host({ type: 'panel', name: what, toggle: true }) : openStart()));
$('#sting').addEventListener('click', () => api.shellGlance('talk').catch(() => {}));
// A folded tail comes out while the pointer is on it.
let away = 0;
// Once the pointer has left, WebKit repeats its last event at the same spot: only another spot means it is back.
let out = true;
let at = '';
function here(e) {
  const now = `${e.clientX},${e.clientY}`;
  if (out && now === at) return;
  at = now;
  out = false;
  clearTimeout(away);
  if ((autoHide || options.autoFold) && !over) { over = true; settle(); }
}
document.addEventListener('pointerover', here);
document.addEventListener('pointermove', here);
const left = () => { out = true; clearTimeout(away); away = setTimeout(() => { if (over) { over = false; if (options.autoFold) byHand = null; settle(); } }, 600); };
document.documentElement.addEventListener('pointerleave', left);
// The page isn't told when the pointer leaves through a part that lets it through: the shell host says so.
window.scorpionTailLeft = left;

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

api.onSettingsChanged?.((s) => applySettings(s));
const VOICE = { idle: 'Talk to Scorpion', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…' };
api.onVoiceState?.((state) => {
  const s = VOICE[state] ? state : 'idle';
  $('#sting').dataset.voice = s;
  $('#sting').title = VOICE[s];
  $('#sting').setAttribute('aria-label', VOICE[s]);
});
applySettings();
refreshWindows();
setInterval(refreshWindows, 1500);
