// A folder in its own window, worked as in Windows' Explorer: double-click opens (a folder in the same window), Ctrl and Shift select
// several, cut, copy and paste between windows, drag onto a folder or into another window (Ctrl copies), F2, Delete, right-click.
import { canDrop, clickSelect, crumbsOf, parentOf, shownItems, titleOf } from './folder-core.js';
import { folderSvg } from './scorpion-icons.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const FILE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M11 5h18l9 9v29H11z" fill="currentColor" opacity=".25"/><path d="M11 5h18l9 9v29H11zM29 5v9h9M17 24h14M17 30h14M17 36h9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';
const DRAG = 'application/x-scorpion-files';
const F = { dir: '', items: [], places: {}, history: [], selected: new Set(), anchor: '', sort: 'name', hidden: false, query: '', renaming: '', clip: null };

const shown = () => shownItems(F.items, F);
const picked = () => shown().filter((i) => F.selected.has(i.path)).map((i) => i.path);
const inTrash = () => F.dir === F.places.trash || F.dir.startsWith(`${F.places.trash}/`);
const binTop = () => F.dir === F.places.trash; // only what was thrown away itself can be restored
const say = (text) => { $('#status').textContent = text; };

function marks() {
  for (const el of $('#items').querySelectorAll('.item')) el.classList.toggle('selected', F.selected.has(el.dataset.path));
  const n = picked().length;
  for (const b of $('#commands').querySelectorAll('[data-do]')) {
    const d = b.dataset.do;
    b.hidden = d === 'restore' || d === 'empty' ? !inTrash() : inTrash() && d !== 'copy';
    b.disabled = d === 'restore' ? !binTop() || !n : d === 'empty' ? !binTop() || !F.items.length : d === 'new' ? inTrash() : d === 'paste' ? inTrash() || !F.clip?.items?.length : d === 'rename' ? inTrash() || n !== 1 : d === 'delete' ? inTrash() || !n : !n;
  }
  const count = shown().length;
  say(`${count} item${count === 1 ? '' : 's'}${n ? ` · ${n} selected` : ''}`);
}

function render() {
  const crumbs = crumbsOf(F.dir, F.places);
  $('#crumbs').innerHTML = crumbs.map((c) => `<button type="button" data-go="${esc(c.path)}">${esc(c.name)}</button>`).join('<span>›</span>');
  document.title = titleOf(F.dir, F.places);
  $('#places').innerHTML = [['Home', 'home'], ['Desktop', 'desktop'], ['Downloads', 'downloads'], ['Documents', 'documents'], ['Recycle Bin', 'trash']]
    .map(([name, key]) => `<button type="button" data-go="${esc(F.places[key])}"${F.places[key] === F.dir ? ' class="here"' : ''}>${name}</button>`).join('');
  $('#back').disabled = !F.history.length;
  $('#up').disabled = !parentOf(F.dir) || inTrash();
  const list = shown();
  const cut = new Set(F.clip?.move ? F.clip.items : []);
  $('#items').innerHTML = list.map((i) => {
    const label = F.renaming === i.path ? `<input value="${esc(i.name)}" aria-label="New name" spellcheck="false">` : `<span class="name">${esc(i.name)}</span>`;
    return `<div class="item${i.hidden ? ' faded' : ''}${cut.has(i.path) ? ' cut' : ''}" data-path="${esc(i.path)}" title="${esc(i.name)}" draggable="${F.renaming ? 'false' : 'true'}">${i.dir ? folderSvg() : FILE}${label}</div>`;
  }).join('') || `<p class="empty">${F.query ? 'Nothing matches.' : 'This folder is empty.'}</p>`;
  marks();
  const input = $('#items input');
  if (input) { input.focus(); input.setSelectionRange(0, input.value.replace(/\.[^.]+$/, '').length || input.value.length); }
}

async function load({ select = [] } = {}) {
  F.clip = await api.folderClip().catch(() => null);
  try {
    F.items = (await api.filesList(F.dir)).items || [];
  } catch {
    F.items = [];
    render();
    say('This folder cannot be opened.');
    return;
  }
  F.selected = new Set(select.length ? select : [...F.selected].filter((p) => F.items.some((i) => i.path === p)));
  render();
}

function go(dir, { remember = true } = {}) {
  if (!dir || dir === F.dir) return;
  if (remember && F.dir) F.history.push(F.dir);
  Object.assign(F, { dir, query: '', renaming: '', selected: new Set(), anchor: '' });
  $('#search').value = '';
  location.hash = encodeURIComponent(dir); // Scorpion finds the window by the folder it shows
  load();
}

// Do it, then every window and the desktop look again.
async function change(work, { select } = {}) {
  let made;
  try { made = await work(); } catch (err) { await load(); say(String(err?.message || err).replace(/^.*?Error: /, '')); return; }
  api.folderChanged(F.dir).catch(() => {});
  await load({ select: select ? select(made) : [] });
  return made;
}

const open = (item) => { if (item.dir) go(item.path); else api.filesOpen(item.path).catch((err) => say(err.message)); };
const clip = async (move) => { const items = picked(); if (!items.length) return; await api.folderClip({ items, move }); await load(); };
const ACT = {
  async new() {
    if (inTrash()) return;
    const made = await change(() => api.filesNew({ dir: F.dir, kind: 'folder' }), { select: (p) => [p] });
    if (made) { F.renaming = made; render(); }
  },
  cut: () => !inTrash() && clip(true),
  copy: () => clip(false),
  async paste() {
    const c = await api.folderClip();
    if (!c?.items?.length || inTrash()) return;
    await change(() => api.filesPaste({ items: c.items, dir: F.dir, move: c.move }), { select: (done) => done });
    if (c.move) await api.folderClip({ items: [], move: false });
    await load();
  },
  rename() { const [one] = picked(); if (one && !inTrash()) { F.renaming = one; render(); } },
  async delete() { const items = picked(); if (items.length && !inTrash()) await change(() => api.filesRecycle(items)); },
  async restore() { const items = picked(); if (items.length && binTop()) await change(() => api.folderRestore(items)); },
  async empty() { if (binTop() && F.items.length && confirm('Empty the Recycle Bin? Everything in it is deleted for good.')) await change(() => api.folderEmpty()); },
  open() { for (const p of picked()) { const i = F.items.find((x) => x.path === p); if (i) open(i); } },
  window() { for (const p of picked().length ? picked() : [F.dir]) api.folderOpen(p).catch(() => {}); },
  all() { F.selected = new Set(shown().map((i) => i.path)); marks(); },
  refresh: () => load(),
};

async function rename(input) {
  const from = F.renaming;
  F.renaming = '';
  const name = input.value.trim();
  if (!name || from.endsWith(`/${name}`)) { render(); return; }
  await change(() => api.filesRename({ from, name }), { select: (to) => [to] });
}

// ---------- the pointer ----------
const itemAt = (e) => e.target.closest('.item');
$('#items').addEventListener('click', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const el = itemAt(e);
  if (!el) { F.selected = new Set(); marks(); return; }
  Object.assign(F, clickSelect(shown().map((i) => i.path), F.selected, F.anchor, el.dataset.path, { ctrl: e.ctrlKey, shift: e.shiftKey }));
  marks(); // marked in place, so a double-click lands on the same icon
});
$('#items').addEventListener('dblclick', (e) => {
  const el = itemAt(e);
  const i = el && e.target.tagName !== 'INPUT' && F.items.find((x) => x.path === el.dataset.path);
  if (!i) return;
  if (i.dir && e.ctrlKey) api.folderOpen(i.path).catch(() => {}); else open(i);
});
for (const id of ['#crumbs', '#places']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
$('#back').addEventListener('click', () => { const dir = F.history.pop(); if (dir) go(dir, { remember: false }); });
$('#up').addEventListener('click', () => go(parentOf(F.dir)));
$('#commands').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) ACT[b.dataset.do](); });
$('#sort').addEventListener('change', (e) => { F.sort = e.target.value; render(); });
$('#hidden').addEventListener('change', (e) => { F.hidden = e.target.checked; render(); });
$('#search').addEventListener('input', (e) => { F.query = e.target.value; render(); });
$('#items').addEventListener('focusout', (e) => { if (F.renaming && e.target.tagName === 'INPUT') rename(e.target); });

// ---------- drag and drop, within a window and between windows ----------
$('#items').addEventListener('dragstart', (e) => {
  const el = itemAt(e);
  if (!el) return;
  if (!F.selected.has(el.dataset.path)) { F.selected = new Set([el.dataset.path]); marks(); }
  e.dataTransfer.setData(DRAG, JSON.stringify(picked()));
  e.dataTransfer.effectAllowed = 'copyMove';
});
const dropDir = (e) => { const el = e.target.closest('.item, [data-go]'); if (el?.dataset.go) return el.dataset.go; const i = el && F.items.find((x) => x.path === el.dataset.path); return i?.dir ? i.path : F.dir; };
const unmark = () => { for (const el of document.querySelectorAll('.over')) el.classList.remove('over'); };
document.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes(DRAG)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
  unmark();
  e.target.closest('.item')?.classList.add('over');
});
document.addEventListener('dragend', unmark);
document.addEventListener('drop', async (e) => {
  const data = e.dataTransfer.getData(DRAG);
  unmark();
  if (!data) return;
  e.preventDefault();
  const items = JSON.parse(data);
  const dir = dropDir(e);
  if (dir === F.places.trash) await change(() => api.filesRecycle(items));
  else if (canDrop(items, dir)) await change(() => api.filesPaste({ items, dir, move: !e.ctrlKey }));
});

// ---------- the right-click menu ----------
const closeMenu = () => { $('#menu').hidden = true; };
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (e.target.tagName === 'INPUT') return;
  const el = itemAt(e);
  if (el && !F.selected.has(el.dataset.path)) { F.selected = new Set([el.dataset.path]); F.anchor = el.dataset.path; }
  if (!el) F.selected = new Set();
  marks();
  const entries = el
    ? [['open', 'Open'], ['window', 'Open in new window'], null, ...(inTrash() ? [...(binTop() ? [['restore', 'Restore']] : []), ['copy', 'Copy']] : [['cut', 'Cut'], ['copy', 'Copy'], null, ['rename', 'Rename'], ['delete', 'Move to the Recycle Bin']])]
    : [...(inTrash() ? (binTop() && F.items.length ? [['empty', 'Empty Recycle Bin'], null] : []) : [['new', 'New folder'], ['paste', 'Paste'], null]), ['all', 'Select all'], ['refresh', 'Refresh'], ['window', 'Open in new window']];
  const menu = $('#menu');
  menu.innerHTML = entries.map((x) => (x ? `<button type="button" role="menuitem" data-do="${x[0]}">${x[1]}</button>` : '<hr>')).join('');
  menu.hidden = false;
  menu.style.left = `${Math.min(e.clientX, innerWidth - menu.offsetWidth - 4)}px`;
  menu.style.top = `${Math.max(4, Math.min(e.clientY, innerHeight - menu.offsetHeight - 4))}px`;
});
$('#menu').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) { closeMenu(); ACT[b.dataset.do](); } });
document.addEventListener('pointerdown', (e) => { if (!$('#menu').contains(e.target)) closeMenu(); });
addEventListener('blur', closeMenu);

// ---------- the keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') {
    if (e.target.id === 'search') { if (e.key === 'Escape') { F.query = e.target.value = ''; render(); } return; }
    if (e.key === 'Enter') { e.preventDefault(); rename(e.target); }
    if (e.key === 'Escape') { F.renaming = ''; render(); }
    return;
  }
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const act = e.key === 'F2' ? 'rename' : e.key === 'Delete' ? 'delete' : e.key === 'Enter' ? 'open' : e.key === 'F5' ? 'refresh'
    : ctrl && e.shiftKey && key === 'n' ? 'new' : ctrl && key === 'n' ? 'window' : ctrl && key === 'x' ? 'cut' : ctrl && key === 'c' ? 'copy' : ctrl && key === 'v' ? 'paste' : ctrl && key === 'a' ? 'all' : '';
  if (e.key === 'Escape') { closeMenu(); F.selected = new Set(); marks(); }
  else if (e.altKey && e.key === 'ArrowUp') go(parentOf(F.dir));
  else if ((e.altKey && e.key === 'ArrowLeft') || e.key === 'Backspace') $('#back').click();
  else if (ctrl && key === 'w') window.close();
  else if (act) { e.preventDefault(); if (act === 'window') F.selected = new Set(); ACT[act](); }
});

const theme = (s) => { if (s?.theme) document.documentElement.dataset.theme = s.theme; };
api.onSettingsChanged?.(theme);
api.onFilesChanged?.(() => { if (!F.renaming) load(); });
addEventListener('focus', () => { if (!F.renaming) load(); });
(async () => {
  theme((await api.state().catch(() => null))?.settings);
  F.places = await api.folderPlaces();
  go(decodeURIComponent(location.hash.slice(1)) || F.places.home);
})();
