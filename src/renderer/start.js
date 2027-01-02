// Scorpion's start menu on Scorpion OS, opened by the tail's gold button (the
// native shell host shows this page above it): search, the pinned apps, the
// recent ones, all apps, lock and power. The search finds settings and your files too.
import { PINNED_SHOWN, RECENT_SHOWN, searchApps, searchSettings } from './start-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const M = { open: false, all: false, editing: false, startRecent: true, apps: [], icons: {}, pinned: [], recent: [], closedAt: 0, focused: false, inMenu: false, files: [], filesFor: '' };

// The host makes the panel as tall as the page, and hides it when closed.
function fit() {
  api.host?.({ type: 'size', panel: 'start', height: Math.ceil(document.body.scrollHeight), visible: M.open });
}

const tile = (a, first = false) => {
  const icon = a.icon || M.icons[a.id];
  const pinned = M.pinned.some((p) => p.id === a.id);
  const badge = M.editing ? `<span class="sm-x" data-x title="${pinned ? 'Unpin' : 'Pin'}" aria-label="${pinned ? 'Unpin' : 'Pin'}">${pinned ? '\u00d7' : '+'}</span>` : '';
  return `<button type="button" class="sm-app${first ? ' first' : ''}" data-id="${esc(a.id)}" title="${esc(a.name)}">${badge}${icon ? `<img src="${esc(icon)}" alt="">` : `<span class="initial">${esc(String(a.name).slice(0, 1).toUpperCase())}</span>`}<span class="name">${esc(a.name)}</span></button>`;
};
const byId = (id) => M.apps.find((a) => a.id === id) || M.pinned.find((a) => a.id === id);

function render() {
  const q = $('#search').value.trim();
  const whole = M.all || (!q && !M.pinned.length); // nothing pinned yet: all of them
  const list = q ? searchApps(M.apps, q) : whole ? M.apps : M.pinned.slice(0, PINNED_SHOWN);
  $('#grid-title').parentElement.hidden = Boolean(q) && !list.length && Boolean(searchSettings(q).length || (M.filesFor === q && M.files.length));
  $('#grid-title').textContent = q ? 'Apps' : whole ? 'All apps' : 'Pinned';
  $('#all').hidden = Boolean(q) || !M.pinned.length;
  $('#all').textContent = M.all ? '‹ Pinned' : 'All apps ›';
  $('#sm').classList.toggle('editing', M.editing);
  $('#edit').hidden = Boolean(q) || !M.apps.length;
  $('#edit').textContent = M.editing ? 'Done' : 'Edit';
  $('#edit-bar').hidden = !M.editing;
  const rt = $('#recent-toggle'); if (rt) rt.checked = M.startRecent;
  $('#grid').innerHTML = list.map((a, i) => tile(a, Boolean(q) && i === 0)).join('') || `<span class="sm-empty">${q ? 'No app by that name.' : 'Loading…'}</span>`;
  const recent = M.recent.map(byId).filter(Boolean).slice(0, RECENT_SHOWN);
  $('#recent-box').hidden = Boolean(q) || whole || !recent.length || !M.startRecent;
  $('#recent').innerHTML = recent.map((a) => tile(a)).join('');
  const found = q ? [...searchSettings(q).map((s) => `<button type="button" data-section="${esc(s.section)}">${esc(s.name)}<small>Settings</small></button>`),
    ...(M.filesFor === q ? M.files : []).map((f) => `<button type="button" data-file="${esc(f.path)}">${esc(f.name)}<small>${esc(f.path.slice(0, -f.name.length - 1))}</small></button>`)] : [];
  $('#found-box').hidden = !found.length;
  $('#found').innerHTML = found.join('');
  if (q && !list.length) { $('#found button')?.classList.add('first'); if (found.length) $('#grid').innerHTML = ''; }
  fit();
}
// Files are looked for once the typing pauses; an answer for older words is dropped.
let looking = 0;
function typed() {
  render();
  clearTimeout(looking);
  const q = $('#search').value.trim();
  if (q.length < 2) return;
  looking = setTimeout(async () => {
    const files = await api.filesFind(q).catch(() => []);
    if (!M.open || $('#search').value.trim() !== q) return;
    Object.assign(M, { files, filesFor: q });
    render();
  }, 250);
}

async function load() {
  const [pinned, recent, apps, icons] = await Promise.all([
    api.shellPinned().catch(() => M.pinned),
    api.shellRecent().catch(() => M.recent),
    api.shellApps().catch(() => M.apps),
    api.shellAppIcons().catch(() => M.icons),
  ]);
  Object.assign(M, { pinned, recent, apps, icons });
  if (M.open) render();
}

function open() {
  if (Date.now() - M.closedAt < 300) return; // the click that just closed it
  Object.assign(M, { open: true, all: false, editing: false, focused: false });
  $('#search').value = '';
  $('#sm').hidden = false;
  $('#power-row').hidden = !M.asked;
  render();
  load();
  setTimeout(() => $('#search').focus(), 60);
}
function close() {
  if (!M.open) return;
  Object.assign(M, { open: false, focused: false, closedAt: Date.now() });
  $('#sm').hidden = true;
  fit();
}

function launch(id) {
  const a = byId(id);
  if (!a) return;
  close();
  api.shellLaunch({ id: a.id, name: a.name }).catch(() => {});
}
// Pin or unpin an app while editing (the ✕ / + badge on a tile).
async function togglePin(id) {
  const a = byId(id);
  if (!a) return;
  const on = !M.pinned.some((p) => p.id === a.id);
  await api.shellPin({ id: a.id, name: a.name, on }).catch(() => {});
  M.pinned = await api.shellPinned().catch(() => M.pinned);
  render();
}
$('#search').addEventListener('input', typed);
$('#search').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const first = $('#grid .sm-app.first');
  if (first) launch(first.dataset.id); else $('#found button')?.click();
});
$('.sm-body').addEventListener('click', (e) => {
  const b = e.target.closest('.sm-app');
  if (!b) return;
  if (e.target.closest('[data-x]')) { e.stopPropagation(); togglePin(b.dataset.id); return; }
  if (M.editing) return; // while editing, tiles are for pinning, not launching
  launch(b.dataset.id);
});
$('#all').addEventListener('click', () => { M.all = !M.all; render(); });
$('#edit').addEventListener('click', () => { M.editing = !M.editing; if (M.editing) M.all = false; render(); });
$('#recent-toggle').addEventListener('change', (e) => { M.startRecent = e.target.checked; render(); api.shellSetRecent?.(M.startRecent).catch(() => {}); });
$('#found').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  close();
  (b.dataset.file ? api.filesOpen(b.dataset.file) : api.shellShow({ view: 'settings', section: b.dataset.section })).catch(() => {});
});
// Scorpion AI, Files and Settings: each in its own window.
$('#sm').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (!b) return;
  close();
  api.shellShow(b.dataset.view).catch(() => {});
});
$('#lock').addEventListener('click', () => { close(); api.shellPower('lock').catch(() => {}); });
$('#power').addEventListener('click', () => { M.inMenu = true; api.shellMenu({ kind: 'power' }); });

// Right-click an app: put it on the tail, or take it off.
document.addEventListener('contextmenu', async (e) => {
  e.preventDefault();
  const a = byId(e.target.closest('.sm-app')?.dataset.id);
  if (!a) return;
  await api.shellPin({ id: a.id, name: a.name, on: !M.pinned.some((p) => p.id === a.id) }).catch(() => {});
  M.pinned = await api.shellPinned().catch(() => M.pinned);
  render();
});

// The computer's own power button, where Settings says to ask (the tail opens this menu): what should it do?
api.onShellStart?.((what) => { if (what === 'power') M.asked = true; });
$('#power-row').addEventListener('click', (e) => {
  const what = e.target.closest('[data-power]')?.dataset.power;
  if (!what) return;
  close();
  api.shellPower(what).catch(() => {});
});
window.scorpionPanel = { toggle: () => { if (M.open && !M.asked) close(); else if (M.open) { $('#power-row').hidden = false; fit(); } else { M.closedAt = 0; open(); } M.asked = false; }, close };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
// A click elsewhere closes it (not the power menu taking the focus).
addEventListener('focus', () => { if (M.open) { M.focused = true; M.inMenu = false; } });
addEventListener('blur', () => { if (M.focused && !M.inMenu) close(); });

function applySettings(s) {
  if (!s) return;
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  if (typeof s.startRecent === 'boolean') M.startRecent = s.startRecent;
  if (M.open) render();
}
api.state?.().then((st) => applySettings(st?.settings)).catch(() => {});
api.onSettingsChanged?.(applySettings);
load(); // so the first opening is quick
fit();
