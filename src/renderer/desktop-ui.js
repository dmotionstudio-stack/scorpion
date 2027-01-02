// Apps and Files: what the Windows Start menu and File Explorer do, inside
// Scorpion, for when Scorpion is the Windows desktop (they work any time).
import { BODY_FONTS, TITLE_FONTS, cleanFonts } from './fonts-core.js';
import { LOOKS, cleanAccess, currentLook, lookPatch } from './looks-core.js';
import { folderSvg } from './scorpion-icons.js';
import { TAIL_CHOICES, TAIL_SWITCHES, tailOptions } from './tail-core.js';
import { cleanGroups, groupOf, setGroup, freeGroupNames } from './taskbar-core.js';

const svg = (paths) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON = {
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  file: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  drive: svg('<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 13h.01M11 13h6"/>'),
  up: svg('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  pc: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
};
const KB = 1024;
const size = (n) => (n == null ? '' : n < KB ? `${n} B` : n < KB ** 2 ? `${(n / KB).toFixed(0)} KB` : n < KB ** 3 ? `${(n / KB ** 2).toFixed(1)} MB` : `${(n / KB ** 3).toFixed(1)} GB`);

export function initDesktop({ api, $, esc, toast, errText, setView, S }) {
  const A = { apps: [], icons: {}, query: '', store: false, found: null, searching: '', installing: new Set(), storeError: '', tab: 'mine', shelf: 'popular', storeQ: '', winQ: '', detail: null, wantTab: null, storeName: 'Flathub', tabs: null, ready: true, setupMessage: '', canSetup: false };
  const F = { dir: null, parent: null, items: [], selected: new Set(), clip: null, hidden: false, renaming: null, history: [] };

  // ---------- Apps ----------
  // Every installed app with its own icon: the apps pinned to the taskbar
  // first, then A to Z in letter sections (a letter bar jumps to one). Search
  // shows the best matches. Right-click an app to pin it to the taskbar.
  const letterOf = (name) => { const c = name.trim().charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
  const pinnedIds = () => new Set((S.settings.taskbar?.pinned || []).map((p) => p.id));
  const tile = (a) => `<button type="button" class="app-tile${pinnedIds().has(a.id) ? ' pinned' : ''}" data-app="${esc(a.id)}" title="${esc(a.name)}${pinnedIds().has(a.id) ? ' (pinned to the taskbar)' : ''}">${
    A.icons[a.id] ? `<img class="app-icon" src="${esc(A.icons[a.id])}" alt="">` : `<span class="app-initial">${esc(a.name.slice(0, 1).toUpperCase())}</span>`
  }<span class="app-name">${esc(a.name)}</span></button>`;

  // Get more apps (Scorpion OS): Flathub, searched when asked (it needs the
  // internet and takes a few seconds), installed for this user.
  function renderStore() {
    const box = $('#apps-store');
    if (!box) return;
    const q = A.query.trim();
    box.hidden = !A.store || !q || A.tab !== 'mine';
    if (box.hidden) return;
    const rows = (A.found || []).map((a) => `<div class="store-app"><span class="app-initial">${esc(a.name.slice(0, 1).toUpperCase())}</span>
        <div class="store-text"><b>${esc(a.name)}</b><span class="muted small">${esc(a.description)}</span></div>
        ${a.installed ? '<span class="muted small">Installed</span>' : A.installing.has(a.id) ? '<button class="btn small" disabled>Installing…</button>' : `<button class="btn small primary" data-get="${esc(a.id)}">Install</button>`}</div>`).join('');
    box.innerHTML = `<h2 class="apps-letter">Get more apps</h2>`
      + (A.searching === q ? `<p class="muted small">Searching ${esc(A.storeName)}…</p>`
        : A.storeError ? `<p class="muted small">${esc(A.storeError)}</p>`
          : A.found && A.foundFor === q ? (rows || `<p class="muted small">Nothing on ${esc(A.storeName)} matches that.</p>`)
            : `<button class="btn small" id="store-search">Search ${esc(A.storeName)} for “${esc(q)}”</button>`);
  }
  async function searchStore() {
    const q = A.query.trim();
    if (!q) return;
    A.searching = q; A.storeError = ''; renderStore();
    try { A.found = (await api.sysApps({ action: 'find', query: q })).results; A.foundFor = q; } catch (err) { A.storeError = errText(err); }
    A.searching = ''; renderStore();
  }

  // ---------- the store (Scorpion OS): tabs for My apps, Store (Flathub's popular apps and categories, with search),
  // Installed (open or remove) and Updates (one app or all) ----------
  const TABS = [['mine', 'My apps'], ['store', 'Store'], ['windows', 'Windows'], ['installed', 'Installed'], ['updates', 'Updates']];
  const byId = (id) => [A.shelfApps, A.storeFound, A.installedApps, A.updatesApps, A.detail?.app ? [A.detail.app] : []].flatMap((l) => l || []).find((a) => a.id === id);
  function renderTabs() {
    const bar = $('#apps-tabs');
    if (!bar) return;
    bar.hidden = !A.store;
    bar.innerHTML = TABS.filter(([id]) => !A.tabs || A.tabs.includes(id)).map(([id, name]) => `<button type="button" role="tab" class="apps-tab${A.tab === id ? ' on' : ''}" aria-selected="${A.tab === id}" data-tab="${id}">${name}${id === 'updates' && A.updatesApps?.length ? `<span class="apps-badge">${A.updatesApps.length}</span>` : ''}</button>`).join('');
    const mine = A.tab === 'mine';
    for (const sel of ['#apps-search', '.apps-hint', '.apps-body']) { const el = $(sel); if (el) el.hidden = !mine; }
    $('#store-pane').hidden = mine;
    renderStore();
  }
  const storeIcon = (a) => (a.icon
    ? `<img class="store-icon" src="${esc(a.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="app-initial">${esc(a.name.slice(0, 1).toUpperCase())}</span>`);
  const storeRow = (a, buttons) => `<div class="store-app">${storeIcon(a)}<div class="store-text${a.source !== 'windows' ? ' store-link' : ''}"${a.source !== 'windows' ? ` role="button" tabindex="0" title="About ${esc(a.name)}" data-detail="${esc(a.id)}"` : ''}><b>${esc(a.name)}</b><span class="muted small">${esc(a.description || (a.version ? `Version ${a.version}` : ''))}</span></div><div class="store-actions">${buttons}</div></div>`;
  function renderPaneHead() {
    const head = $('#store-head');
    if (!head) return;
    if (A.ready === false) { head.innerHTML = ''; return; } // no package manager yet: just the explanation below
    if (A.detail) { head.innerHTML = '<button type="button" class="btn small" id="store-back">← Back</button>'; return; }
    if (A.tab === 'windows') {
      head.innerHTML = `<input class="text-input apps-search" id="win-q" placeholder="Search Windows programs (7-Zip, Notepad++, foobar2000…)" aria-label="Search Windows programs" autocomplete="off" value="${esc(A.winQ || '')}">`
        + '<div class="store-bar"><span class="muted small">Windows programs run with Wine: most everyday programs and many games, not all.</span><button type="button" class="btn small" id="win-run">Open a Windows program (.exe or .msi)…</button></div>';
      return;
    }
    if (A.tab === 'store') {
      head.innerHTML = `<input class="text-input apps-search" id="store-q" placeholder="Search ${esc(A.storeName)} (Spotify, VLC, Discord…)" aria-label="Search the store" autocomplete="off" value="${esc(A.storeQ || '')}">`
        + `<div class="store-chips" role="group" aria-label="Groups of apps">${(A.shelves || []).map((s) => `<button type="button" class="chip${!A.storeQ && A.shelf === s.id ? ' on' : ''}" data-shelf="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>`;
    } else if (A.tab === 'installed') {
      head.innerHTML = `<p class="muted small">${installedNote()}</p>`;
    } else {
      head.innerHTML = `<div class="store-bar"><span class="muted small">${A.paneLoading ? `Checking ${esc(A.storeName)}…` : A.updatesApps ? (A.updatesApps.length ? `${A.updatesApps.length} app${A.updatesApps.length === 1 ? '' : 's'} can be updated` : 'Your apps are up to date.') : ''}</span><span class="spacer"></span>`
        + `<button type="button" class="btn small" id="store-recheck"${A.paneLoading ? ' disabled' : ''}>Check again</button>`
        + `${A.updatesApps?.length ? `<button type="button" class="btn small primary" data-up="*"${A.installing.has('*') ? ' disabled' : ''}>${A.installing.has('*') ? 'Updating…' : 'Update all'}</button>` : ''}</div>`;
    }
  }
  function renderPaneList() {
    const list = $('#store-list');
    if (!list || A.tab === 'mine') return;
    if (A.ready === false) { list.innerHTML = `<p class="muted small">${esc(A.setupMessage)}</p>${A.canSetup ? '<div class="row"><button type="button" class="btn small primary" id="store-setup">Set it up…</button></div>' : ''}`; return; }
    if (A.detail) { list.innerHTML = detailHtml(); return; }
    if (A.paneLoading) { list.innerHTML = '<p class="muted small">Loading…</p>'; return; }
    if (A.paneError) { list.innerHTML = `<p class="muted small">${esc(A.paneError)}</p>`; return; }
    if (A.tab === 'windows') {
      const q = (A.winQ || '').trim().toLowerCase();
      const mine = (A.winInstalled || []).filter((a) => !q || a.name.toLowerCase().includes(q));
      const rest = (A.winApps || []).filter((a) => !q || a.id.includes(q) || a.name.toLowerCase().includes(q)).slice(0, 80);
      const btn = (a) => (a.installed ? '<span class="muted small">Installed</span>' : A.installing.has(a.id) ? '<button type="button" class="btn small" disabled>Installing…</button>' : `<button type="button" class="btn small primary" data-wininstall="${esc(a.id)}">Install</button>`);
      list.innerHTML = (mine.length ? `<h2 class="apps-letter">Added so far</h2>${mine.map((a) => storeRow(a, `<button type="button" class="btn small" data-winopen="${esc(a.id)}">Open</button><button type="button" class="btn small danger" data-winrm="${esc(a.id)}">${A.sure === a.id ? 'Click again to remove' : 'Remove'}</button>`)).join('')}` : '')
        + `<h2 class="apps-letter">Popular Windows programs</h2>`
        + (rest.length ? rest.map((a) => storeRow(a, btn(a))).join('') : `<p class="muted small">${q ? 'No program in the list matches that. If it has an installer, use Open a Windows program.' : 'No list of programs is available (internet needed once).'}</p>`);
    } else if (A.tab === 'store') {
      const apps = A.storeQ ? (A.storeFound || []) : (A.shelfApps || []);
      const btn = (a) => (a.installed ? `<button type="button" class="btn small" data-open="${esc(a.id)}">Open</button>`
        : A.installing.has(a.id) ? '<button type="button" class="btn small" disabled>Installing…</button>'
          : `<button type="button" class="btn small primary" data-get="${esc(a.id)}">Install</button>`);
      list.innerHTML = (apps.length ? apps.map((a) => storeRow(a, btn(a))).join('') : `<p class="muted small">${A.storeQ ? `Nothing on ${esc(A.storeName)} matches that.` : 'No apps here.'}</p>`)
        + (!A.storeQ && A.shelfMore ? '<button type="button" class="btn small store-more" id="store-more">Show more</button>' : '');
    } else if (A.tab === 'installed') {
      const apps = A.installedApps || [];
      list.innerHTML = apps.length ? apps.map((a) => storeRow(a, `<button type="button" class="btn small" data-open="${esc(a.id)}">Open</button>${removeBtn(a)}`)).join('')
        : '<p class="muted small">You have not added any apps yet. Open the Store tab to find some.</p>';
    } else {
      const apps = A.updatesApps || [];
      list.innerHTML = apps.map((a) => storeRow(a, A.installing.has(a.id) ? '<button type="button" class="btn small" disabled>Updating…</button>' : `<button type="button" class="btn small primary" data-up="${esc(a.id)}">Update</button>`)).join('');
    }
  }
  // Windows asks for administrator rights for many installs and removals, and as winget works in the background its prompt starts
  // minimized: a shield on the taskbar. Said while it works, or the Store just seems stuck.
  const askHint = () => (A.storeName === 'winget' ? ' If Windows asks for permission (a shield on the taskbar), click it and choose Yes.' : '');
  // The Installed tab's note, for the store this computer has.
  function installedNote() {
    if (A.storeName === 'winget') return "Apps winget knows on this computer, including ones you installed yourself. Parts of Windows (Edge, its runtimes) are listed but can't be removed here.";
    if (A.storeName === 'Homebrew') return 'Apps added with Homebrew. Apps you installed another way are under My apps.';
    return 'Apps you added from the store. Apps that came with Scorpion OS are under My apps.';
  }
  // Remove, unless the app is a part of Windows (app-store.js: isWindowsPart).
  const removeBtn = (a) => (a.removable === false ? '<span class="muted small">Part of Windows</span>'
    : `<button type="button" class="btn small danger" data-rm="${esc(a.id)}">${A.sure === a.id ? 'Click again to remove' : 'Remove'}</button>`);
  async function loadShelf(shelf, page = 1) {
    A.paneLoading = page === 1; A.paneError = ''; renderPaneList();
    try {
      const r = await api.sysApps({ action: 'shelf', shelf, page });
      A.shelves = r.shelves; A.shelf = r.shelf; A.shelfMore = r.more; A.shelfPage = r.page;
      A.shelfApps = page === 1 ? r.apps : [...(A.shelfApps || []), ...r.apps];
    } catch (err) { A.paneError = errText(err); }
    A.paneLoading = false; renderPaneHead(); renderPaneList();
  }
  async function loadInstalled() {
    A.paneLoading = true; A.paneError = ''; renderPaneList();
    try { A.installedApps = (await api.sysApps({ action: 'installed' })).apps; } catch (err) { A.paneError = errText(err); }
    A.paneLoading = false; renderPaneList();
  }
  async function loadUpdates() {
    A.paneLoading = true; A.paneError = ''; renderPaneHead(); renderPaneList();
    try { A.updatesApps = (await api.sysApps({ action: 'updates' })).apps; } catch (err) { A.paneError = errText(err); }
    A.paneLoading = false; renderPaneHead(); renderPaneList(); renderTabs();
  }
  // A small menu where the pointer is: [[label, action], ...]. It closes on a click anywhere else or Escape.
  function showMenu(x, y, items) {
    document.querySelector('.ctx-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = items.map(([label], i) => `<button type="button" role="menuitem" data-i="${i}">${esc(label)}</button>`).join('');
    document.body.appendChild(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
    const close = () => { menu.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc2, true); };
    const away = (ev) => { if (!menu.contains(ev.target)) close(); };
    const esc2 = (ev) => { if (ev.key === 'Escape') close(); };
    menu.addEventListener('click', (ev) => { const i = ev.target.closest('[data-i]')?.dataset.i; if (i == null) return; close(); items[Number(i)][1](); });
    document.addEventListener('mousedown', away, true);
    document.addEventListener('keydown', esc2, true);
    menu.querySelector('button')?.focus();
  }
  async function uninstall(app) {
    const windows = app.removable === 'windows';
    if (!confirm(windows ? `Uninstall ${app.name}?\n\nIts own uninstaller opens, as it does on Windows.` : `Uninstall ${app.name}?\n\nThe app is removed from this computer. Your files are not touched.`)) return;
    toast(`Removing ${app.name}…`);
    try {
      const r = await api.sysApps({ action: 'uninstall', id: app.id });
      toast(r.message, 8000);
      A.installedApps = null; A.winInstalled = null;
      loadApps(true);
    } catch (err) { toast(errText(err), 'error'); }
  }
  async function loadWindows() {
    A.paneLoading = !A.winApps; A.paneError = ''; renderPaneHead(); renderPaneList();
    try {
      const [list, mine] = await Promise.all([api.sysApps({ action: 'winlist' }), api.sysApps({ action: 'wininstalled' })]);
      A.winApps = list.apps; A.winInstalled = mine.apps;
    } catch (err) { A.paneError = errText(err); }
    A.paneLoading = false; renderPaneHead(); renderPaneList();
  }
  // One app's page: screenshots, what it is, who makes it, its licence, and the buttons.
  function detailHtml() {
    const d = A.detail;
    if (d.loading) return '<p class="muted small">Loading…</p>';
    if (d.error) return `<p class="muted small">${esc(d.error)}</p>`;
    const a = d.app;
    const btn = a.installed ? `<button type="button" class="btn small" data-open="${esc(a.id)}">Open</button>${removeBtn(a)}`
      : A.installing.has(a.id) ? '<button type="button" class="btn small" disabled>Installing…</button>' : `<button type="button" class="btn small primary" data-get="${esc(a.id)}">Install</button>`;
    const meta = [a.developer && `By ${a.developer}`, a.license && `Licence: ${a.license}`, a.version && `Version ${a.version}`, a.categories.length && a.categories.join(', ')].filter(Boolean).map(esc).join(' · ');
    return `<div class="store-detail"><div class="store-detail-head">${storeIcon(a)}<div class="store-text"><b class="store-detail-name">${esc(a.name)}</b><span class="muted small">${esc(a.summary)}</span></div><div class="store-actions">${btn}</div></div>`
      + (a.screenshots.length ? `<div class="store-shots">${a.screenshots.map((u) => `<img src="${esc(u)}" alt="Screenshot of ${esc(a.name)}" loading="lazy" referrerpolicy="no-referrer">`).join('')}</div>` : '')
      + (a.description ? `<p class="store-detail-text">${esc(a.description)}</p>` : '')
      + (meta ? `<p class="muted small">${meta}</p>` : '') + '</div>';
  }
  async function openDetail(id) {
    A.detail = { loading: true }; renderPaneHead(); renderPaneList();
    try { A.detail = { app: (await api.sysApps({ action: 'detail', id })).app }; } catch (err) { A.detail = { error: errText(err) }; }
    renderPaneHead(); renderPaneList();
  }
  async function openTab(tab) {
    A.tab = tab; A.sure = null; A.detail = null;
    renderTabs();
    if (tab === 'mine') { $('#apps-search').focus(); return; }
    $('#store-pane').innerHTML = '<div id="store-head"></div><div class="store-list" id="store-list"></div>';
    renderPaneHead(); renderPaneList();
    if (A.ready === false) return; // the package manager is missing: the pane says so
    if (tab === 'store') { if (!A.shelfApps) await loadShelf(A.shelf || 'popular'); else renderPaneList(); }
    else if (tab === 'windows') await loadWindows();
    else if (tab === 'installed') await loadInstalled();
    else await loadUpdates();
  }
  async function installFromStore(app) {
    A.installing.add(app.id); renderPaneList(); renderStore();
    toast(`Installing ${app.name}… (this can take a few minutes).${askHint()}`, 20000);
    try {
      await api.sysApps({ action: 'install', id: app.id });
      app.installed = true;
      for (const l of [A.shelfApps, A.storeFound, A.found]) for (const x of l || []) if (x.id === app.id) x.installed = true;
      if (A.detail?.app?.id === app.id) A.detail.app.installed = true;
      A.installedApps = null;
      toast(`${app.name} is installed.`);
      loadApps(true);
    } catch (err) { toast(errText(err), 'error'); }
    A.installing.delete(app.id); renderPaneList(); renderStore();
  }
  async function storePaneClick(e) {
    const t = e.target.closest('button');
    if (!t) { const row = e.target.closest('[data-detail]'); if (row) openDetail(row.dataset.detail); return; }
    const d = t.dataset;
    try {
      if (t.id === 'store-setup') {
        if (!confirm(A.storeName === 'Homebrew' ? 'Install Homebrew?\n\nTerminal opens and runs Homebrew\'s own installer (from brew.sh). It asks for your password there.' : 'Open the App Installer page in the Microsoft Store?')) return;
        const r = await api.sysApps({ action: 'setup' }); toast(r.message, 12000); return;
      }
      if (t.id === 'store-back') { A.detail = null; A.sure = null; renderPaneHead(); renderPaneList(); return; }
      if (t.id === 'win-run') { const r = await api.sysApps({ action: 'winrun' }); if (r.message) toast(r.message, 9000); return; }
      if (d.winrm) {
        if (A.sure !== d.winrm) { A.sure = d.winrm; renderPaneList(); return; } // the first click asks, a second removes
        A.sure = null;
        const r = await api.sysApps({ action: 'winremove', id: d.winrm });
        toast(r.message, 9000); renderPaneList(); return;
      }
      if (d.winopen) { const r = await api.sysApps({ action: 'winopen', id: d.winopen }); toast(r.message); return; }
      if (d.wininstall) {
        const app = (A.winApps || []).find((a) => a.id === d.wininstall);
        A.installing.add(d.wininstall); renderPaneList();
        toast(`Adding ${app?.name || d.wininstall}… (this can take several minutes)`, 9000);
        try {
          const r = await api.sysApps({ action: 'wininstall', id: d.wininstall });
          if (app) app.installed = true;
          A.winInstalled = (await api.sysApps({ action: 'wininstalled' })).apps;
          toast(r.message); loadApps(true);
        } finally { A.installing.delete(d.wininstall); }
        renderPaneList(); return;
      }
      if (d.shelf) { A.storeQ = ''; A.shelf = d.shelf; A.shelfApps = null; renderPaneHead(); await loadShelf(d.shelf); return; }
      if (t.id === 'store-more') { t.disabled = true; await loadShelf(A.shelf, (A.shelfPage || 1) + 1); return; }
      if (t.id === 'store-recheck') { await loadUpdates(); return; }
      if (d.get) { const app = byId(d.get); if (app) await installFromStore(app); return; }
      if (d.open) { const r = await api.sysApps({ action: 'open', id: d.open }); toast(r.message); return; }
      if (d.rm) {
        // The first click asks; a second one on the same app removes it.
        if (A.sure !== d.rm) { A.sure = d.rm; renderPaneList(); return; }
        A.sure = null;
        const app = byId(d.rm);
        toast(`Removing ${app?.name || d.rm}…${askHint()}`, 20000);
        await api.sysApps({ action: 'remove', id: d.rm });
        A.installedApps = (A.installedApps || []).filter((a) => a.id !== d.rm);
        for (const l of [A.shelfApps, A.storeFound]) for (const x of l || []) if (x.id === d.rm) x.installed = false;
        if (A.detail?.app?.id === d.rm) A.detail.app.installed = false;
        renderPaneList(); loadApps(true);
        toast(`${app?.name || d.rm} is removed.`);
        return;
      }
      if (d.up) {
        const all = d.up === '*';
        A.installing.add(d.up); renderPaneHead(); renderPaneList();
        toast(`${all ? 'Updating your apps… (this can take a few minutes).' : `Updating ${byId(d.up)?.name || d.up}…`}${askHint()}`, 20000);
        try {
          await api.sysApps({ action: 'update', id: all ? undefined : d.up });
          A.updatesApps = all ? [] : (A.updatesApps || []).filter((a) => a.id !== d.up);
          toast(all ? 'Your apps are up to date.' : 'Updated.');
        } finally { A.installing.delete(d.up); }
        renderPaneHead(); renderPaneList(); renderTabs();
      }
    } catch (err) { toast(errText(err), 'error'); A.installing.clear(); A.sure = null; renderPaneHead(); renderPaneList(); }
  }
  async function searchFlathub(q) {
    A.storeQ = q.trim();
    if (!A.storeQ) { renderPaneHead(); renderPaneList(); return; }
    A.paneLoading = true; A.paneError = ''; renderPaneList();
    try { A.storeFound = (await api.sysApps({ action: 'find', query: A.storeQ })).results; } catch (err) { A.paneError = errText(err); }
    A.paneLoading = false; renderPaneHead(); renderPaneList();
    $('#store-q')?.focus();
  }

  function renderApps() {
    renderStore();
    const q = A.query.trim().toLowerCase();
    if (!A.apps.length) { $('#apps-grid').innerHTML = '<p class="muted">Loading your apps…</p>'; $('#apps-letters').innerHTML = ''; return; }
    if (q) {
      // Names starting with the search first, then names containing it.
      const hits = A.apps.filter((a) => a.name.toLowerCase().includes(q))
        .sort((x, y) => (y.name.toLowerCase().startsWith(q) - x.name.toLowerCase().startsWith(q)) || x.name.localeCompare(y.name));
      $('#apps-grid').innerHTML = hits.length ? `<div class="apps-section"><div class="apps-tiles">${hits.map(tile).join('')}</div></div>` : '<p class="muted">No app matches that.</p>';
      $('#apps-letters').innerHTML = '';
      return;
    }
    const sorted = [...A.apps].sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
    const groups = new Map();
    for (const a of sorted) { const l = letterOf(a.name); if (!groups.has(l)) groups.set(l, []); groups.get(l).push(a); }
    const pinned = sorted.filter((a) => pinnedIds().has(a.id));
    $('#apps-grid').innerHTML = (pinned.length ? `<section class="apps-section"><h2 class="apps-letter">Pinned</h2><div class="apps-tiles">${pinned.map(tile).join('')}</div></section>` : '')
      + [...groups].map(([l, list]) => `<section class="apps-section" id="apps-${l === '#' ? 'num' : l}"><h2 class="apps-letter">${l}</h2><div class="apps-tiles">${list.map(tile).join('')}</div></section>`).join('');
    $('#apps-letters').innerHTML = [...groups.keys()].map((l) => `<button type="button" data-letter="${l === '#' ? 'num' : l}">${l}</button>`).join('');
  }

  async function showApps(tab) {
    setView('apps');
    if (tab && A.store) openTab(tab); else A.wantTab = tab || null;
    if (!$('#apps-page').dataset.ready) {
      $('#apps-page').dataset.ready = '1';
      $('#apps-page').innerHTML = `
        <div class="files-head"><h1>Apps</h1><span class="muted small" id="apps-count"></span><span class="spacer"></span><button class="btn small" id="apps-refresh" type="button">Refresh</button></div>
        <div class="apps-tabs" id="apps-tabs" role="tablist" hidden></div>
        <input class="text-input apps-search" id="apps-search" placeholder="Search your apps" aria-label="Search apps" autocomplete="off">
        <p class="muted small apps-hint">Click to open. Right-click to pin to the taskbar, or unpin.</p>
        <div class="apps-store" id="apps-store" hidden></div>
        <div class="store-pane" id="store-pane" hidden></div>
        <div class="apps-body"><div class="apps-grid" id="apps-grid"></div><nav class="apps-letters" id="apps-letters" aria-label="Jump to a letter"></nav></div>`;
      // Scorpion OS: apps from Flathub too.
      api.sysApps?.({ action: 'prepare' }).then((r) => {
        A.store = Boolean(r?.supported);
        A.live = Boolean(r?.live);
        if (!A.store) return;
        A.storeName = r.storeName || 'Flathub'; // the store of this computer: Flathub (Scorpion OS), winget (Windows), Homebrew (macOS)
        A.tabs = r.tabs || null; // (Scorpion OS also has the Windows-programs tab)
        A.ready = r.ready !== false; A.setupMessage = r.message || ''; A.canSetup = Boolean(r.setup);
        $('#apps-search').placeholder = 'Search your apps, or apps to get (Spotify, GIMP, VLC…)';
        $('.apps-hint').textContent = A.live
          ? 'Click to open. To add apps, install Scorpion OS first (the Install button on the right): apps added now would be gone at the next restart.'
          : `Click to open. Right-click to pin to the taskbar. To add an app, search for it and choose Search ${A.storeName}.`;
        renderTabs();
        if (A.wantTab) { const t = A.wantTab; A.wantTab = null; openTab(t); }
      }).catch(() => {});
      $('#apps-tabs').addEventListener('click', (e) => { const tab = e.target.closest('[data-tab]')?.dataset.tab; if (tab && tab !== A.tab) openTab(tab); });
      $('#store-pane').addEventListener('click', storePaneClick);
      // A screenshot that does not load (no connection) leaves no empty box.
      $('#store-pane').addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('.store-shots')) e.target.remove(); }, true);
      $('#store-pane').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.id === 'store-q') searchFlathub(e.target.value);
        else if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.detail) { e.preventDefault(); openDetail(e.target.dataset.detail); }
      });
      $('#store-pane').addEventListener('input', (e) => {
        if (e.target.id === 'store-q' && !e.target.value.trim() && A.storeQ) searchFlathub('');
        else if (e.target.id === 'win-q') { A.winQ = e.target.value; renderPaneList(); }
      });
      $('#apps-store').addEventListener('click', async (e) => {
        if (e.target.closest('#store-search')) { searchStore(); return; }
        const id = e.target.closest('[data-get]')?.dataset.get;
        if (!id) return;
        const app = A.found.find((a) => a.id === id);
        A.installing.add(id); renderStore();
        toast(`Installing ${app.name}… (this can take a few minutes)`, 8000);
        try {
          await api.sysApps({ action: 'install', id });
          app.installed = true;
          toast(`${app.name} is installed.`);
          loadApps(true);
        } catch (err) { toast(errText(err), 'error'); }
        A.installing.delete(id); renderStore();
      });
      $('#apps-search').addEventListener('input', (e) => { A.query = e.target.value; renderApps(); });
      // Enter opens the first app; with none, it searches Flathub.
      $('#apps-search').addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const first = $('#apps-grid .app-tile'); if (first) first.click(); else if (A.store) searchStore(); });
      $('#apps-refresh').onclick = () => loadApps(true);
      $('#apps-letters').addEventListener('click', (e) => {
        const l = e.target.closest('[data-letter]')?.dataset.letter;
        if (l) document.getElementById(`apps-${l}`)?.scrollIntoView({ block: 'start' });
      });
      $('#apps-grid').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-app]');
        if (!b) return;
        const app = A.apps.find((a) => a.id === b.dataset.app);
        toast(`Opening ${app.name}…`);
        try { await api.shellLaunch(app); } catch (err) { toast(errText(err), 'error'); }
      });
      // Right-click: pin to the taskbar, or unpin.
      // Right-click an app: pin it to the taskbar (or unpin it), or uninstall it (an app from the store or a Windows program; what came
      // with Scorpion OS is not offered).
      $('#apps-grid').addEventListener('contextmenu', (e) => {
        const b = e.target.closest('[data-app]');
        if (!b) return;
        e.preventDefault();
        const app = A.apps.find((x) => x.id === b.dataset.app);
        if (!app) return;
        const on = !pinnedIds().has(app.id);
        const items = [[on ? 'Pin to the taskbar' : 'Unpin from the taskbar', async () => {
          try {
            S.settings = await api.shellPin({ id: app.id, name: app.name, on });
            toast(on ? `${app.name} is pinned to the taskbar.` : `${app.name} is unpinned.`);
            renderApps();
          } catch (err) { toast(errText(err), 'error'); }
        }]];
        if (app.removable) items.push([`Uninstall ${app.name}…`, () => uninstall(app)]);
        showMenu(e.clientX, e.clientY, items);
      });
    }
    renderApps();
    $('#apps-search').value = A.query;
    $('#apps-search').focus();
    if (!A.apps.length) await loadApps(false);
  }
  async function loadApps(fresh) {
    try {
      A.apps = await api.shellApps(fresh);
      $('#apps-count').textContent = `${A.apps.length} apps`;
      renderApps();
      // The icons (from disk at once; looked up again on Refresh).
      A.icons = await api.shellAppIcons(fresh);
      renderApps();
    } catch (err) { toast(errText(err), 'error'); }
  }

  // ---------- Files ----------
  const visible = () => F.items.filter((i) => F.hidden || !i.hidden);
  const selectedItems = () => F.items.filter((i) => F.selected.has(i.path));

  // A Mac writes paths with / (and its top is "This Mac" with the startup disk), Windows with \ ("This PC").
  const MAC = navigator.userAgent.includes('Macintosh');
  const TOP = MAC ? 'This Mac' : 'This PC';
  const BIN = MAC ? 'the Trash' : 'the Recycle Bin';
  function crumbs() {
    if (!F.dir) return `<button class="crumb" data-go="">${TOP}</button>`;
    if (!F.dir.includes('\\')) {
      const names = F.dir.split('/').filter(Boolean);
      const root = `<button class="crumb" data-go="">${TOP}</button><span class="crumb-sep">›</span><button class="crumb" data-go="/">${MAC ? 'Macintosh HD' : '/'}</button>`;
      return root + names.map((p, i) => `<span class="crumb-sep">›</span><button class="crumb" data-go="${esc('/' + names.slice(0, i + 1).join('/'))}">${esc(p)}</button>`).join('');
    }
    const parts = F.dir.split('\\').filter(Boolean);
    let acc = '';
    return `<button class="crumb" data-go="">${TOP}</button>` + parts.map((p, i) => {
      acc = i === 0 ? `${p}\\` : `${acc}${acc.endsWith('\\') ? '' : '\\'}${p}`;
      return `<span class="crumb-sep">›</span><button class="crumb" data-go="${esc(acc)}">${esc(p)}</button>`;
    }).join('');
  }

  function renderFiles() {
    const items = visible();
    const sel = selectedItems();
    $('#files-crumbs').innerHTML = crumbs();
    $('#files-up').disabled = !F.dir;
    $('#files-paste').disabled = !F.clip || !F.dir;
    $('#files-paste').textContent = F.clip ? `Paste ${F.clip.items.length} ${F.clip.move ? '(move)' : ''}`.trim() : 'Paste';
    $('#files-new').disabled = !F.dir;
    for (const id of ['#files-copy', '#files-cut', '#files-recycle']) $(id).disabled = !sel.length || !F.dir;
    $('#files-rename').disabled = sel.length !== 1 || !F.dir;
    $('#files-list').innerHTML = items.length ? items.map((i) => {
      const icon = !F.dir && (i.drive || /^[A-Z]:\\$/.test(i.path)) ? ICON.drive : i.dir ? (S.scorpionOs ? folderSvg().replace('<svg ', '<svg class="ico-folder" ') : ICON.folder) : ICON.file;
      const name = F.renaming === i.path
        ? `<form class="files-rename" data-rename="${esc(i.path)}"><input class="text-input" value="${esc(i.name)}" aria-label="New name"><button class="btn small" type="submit">Rename</button></form>`
        : `<span class="files-name">${esc(i.name)}</span>`;
      return `<div class="files-row${F.selected.has(i.path) ? ' selected' : ''}${i.dir ? ' dir' : ''}${i.hidden ? ' faded' : ''}" data-path="${esc(i.path)}" tabindex="-1">${icon}${name}<span class="muted small files-date">${i.modified ? new Date(i.modified).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''}</span><span class="muted small files-size">${size(i.size)}</span></div>`;
    }).join('') : '<p class="muted">This folder is empty.</p>';
    const input = $('#files-list .files-rename input');
    if (input) { input.focus(); input.setSelectionRange(0, input.value.replace(/\.[^.]+$/, '').length || input.value.length); }
    $('#files-status').textContent = `${items.length} item${items.length === 1 ? '' : 's'}${sel.length ? ` · ${sel.length} selected` : ''}`;
  }

  async function go(dir, { select = null, remember = true } = {}) {
    try {
      const r = await api.filesList(dir || null);
      if (remember && F.dir !== r.dir) F.history.push(F.dir);
      Object.assign(F, { dir: r.dir, parent: r.parent, items: r.items, renaming: null });
      F.selected = new Set(select ? [select] : []);
      renderFiles();
      if (select) document.querySelector(`.files-row[data-path="${CSS.escape(select)}"]`)?.scrollIntoView({ block: 'center' });
    } catch (err) { toast(errText(err), 'error'); }
  }

  let openedAt = 0;
  async function open(item) {
    if (Date.now() - openedAt < 600) return; // the double-click arrives as a click and as a dblclick (hand control sends only the second)
    openedAt = Date.now();
    if (item.dir) return go(item.path);
    try { await api.filesOpen(item.path); } catch (err) { toast(errText(err), 'error'); }
  }

  async function recycle() {
    const sel = selectedItems();
    if (!sel.length) return;
    if (!confirm(sel.length === 1 ? `Move "${sel[0].name}" to ${BIN}?` : `Move ${sel.length} items to ${BIN}?`)) return;
    try { await api.filesRecycle(sel.map((i) => i.path)); toast(`Moved to ${BIN}`); } catch (err) { toast(errText(err), 'error'); }
    go(F.dir, { remember: false });
  }

  async function paste() {
    if (!F.clip || !F.dir) return;
    try {
      const done = await api.filesPaste({ items: F.clip.items, dir: F.dir, move: F.clip.move });
      if (F.clip.move) F.clip = null;
      go(F.dir, { remember: false, select: done[0] });
    } catch (err) { toast(errText(err), 'error'); go(F.dir, { remember: false }); }
  }

  function build() {
    $('#files-page').dataset.ready = '1';
    $('#files-page').innerHTML = `
      <div class="files-head"><h1>Files</h1><span class="spacer"></span>
        <label class="small muted files-hidden"><input type="checkbox" id="files-hidden"> Hidden items</label></div>
      <div class="files-bar">
        <button class="btn small" id="files-back" type="button" title="Back">‹</button>
        <button class="btn small" id="files-up" type="button" title="Up one folder">${ICON.up}</button>
        <div class="files-crumbs" id="files-crumbs"></div>
      </div>
      <div class="files-bar">
        <button class="btn small" id="files-new" type="button">New folder</button>
        <button class="btn small" id="files-rename" type="button">Rename</button>
        <button class="btn small" id="files-copy" type="button">Copy</button>
        <button class="btn small" id="files-cut" type="button">Cut</button>
        <button class="btn small" id="files-paste" type="button">Paste</button>
        <button class="btn small danger" id="files-recycle" type="button">Recycle Bin</button>
        <span class="spacer"></span><span class="muted small" id="files-status"></span>
      </div>
      <div class="files-list" id="files-list" tabindex="0"></div>`;
    $('#files-hidden').onchange = (e) => { F.hidden = e.target.checked; renderFiles(); };
    $('#files-back').onclick = () => { if (F.history.length) go(F.history.pop(), { remember: false }); };
    $('#files-up').onclick = () => go(F.parent || null);
    $('#files-crumbs').onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go || null); };
    $('#files-new').onclick = async () => {
      try { const p = await api.filesNewFolder({ dir: F.dir, name: 'New folder' }); await go(F.dir, { remember: false, select: p }); F.renaming = p; renderFiles(); } catch (err) { toast(errText(err), 'error'); }
    };
    $('#files-rename').onclick = () => { F.renaming = selectedItems()[0]?.path || null; renderFiles(); };
    $('#files-copy').onclick = () => { F.clip = { items: selectedItems().map((i) => i.path), move: false }; renderFiles(); toast('Copied: choose a folder, then Paste'); };
    $('#files-cut').onclick = () => { F.clip = { items: selectedItems().map((i) => i.path), move: true }; renderFiles(); toast('Cut: choose a folder, then Paste'); };
    $('#files-paste').onclick = paste;
    $('#files-recycle').onclick = recycle;

    const list = $('#files-list');
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.files-row');
      if (!row || e.target.closest('.files-rename')) return;
      const p = row.dataset.path;
      // The second click of a double-click opens it. (A "dblclick" event never arrives here: the first click redraws the list,
      // and the row the person is pointing at is a new element by the time of the second.)
      const item = F.items.find((i) => i.path === p);
      if (e.detail >= 2 && !e.ctrlKey && !e.shiftKey && item) { open(item); return; }
      if (e.ctrlKey) { if (F.selected.has(p)) F.selected.delete(p); else F.selected.add(p); }
      else F.selected = new Set([p]);
      renderFiles();
      list.focus({ preventScroll: true }); // the list was redrawn: keep the keyboard (Enter) working
    });
    // Enter opens the selected folder or file.
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.closest('.files-rename')) return;
      const item = selectedItems()[0];
      if (item) { e.preventDefault(); open(item); }
    });
    // Right-click: an item (its own menu) or empty space (New ▸ folder, documents). The menu is native;
    // what it makes comes back as files:changed (below).
    list.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!F.dir) return; // the top of the computer: nothing to make here
      const row = e.target.closest('.files-row');
      if (row && !e.target.closest('.files-rename')) {
        if (!F.selected.has(row.dataset.path)) { F.selected = new Set([row.dataset.path]); renderFiles(); }
        api.shellMenu({ kind: 'files', dir: F.dir, path: row.dataset.path });
      } else api.shellMenu({ kind: 'files', dir: F.dir });
    });
    api.onFilesChanged?.(async ({ dir, select, rename } = {}) => {
      if (!F.dir || (dir && dir !== F.dir)) return;
      await go(F.dir, { remember: false, select: select || null });
      if (rename && select) { F.renaming = select; renderFiles(); }
    });
    list.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.files-row');
      const item = row && F.items.find((i) => i.path === row.dataset.path);
      if (item && !e.target.closest('.files-rename')) open(item);
    });
    list.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target.closest('[data-rename]');
      try { const to = await api.filesRename({ from: form.dataset.rename, name: form.querySelector('input').value }); F.renaming = null; go(F.dir, { remember: false, select: to }); } catch (err) { toast(errText(err), 'error'); }
    });
    list.addEventListener('keydown', (e) => {
      if (e.target.closest('.files-rename')) { if (e.key === 'Escape') { F.renaming = null; renderFiles(); list.focus(); } return; }
      const items = visible();
      const sel = selectedItems();
      if (e.key === 'Enter' && sel.length === 1) open(sel[0]);
      else if (e.key === 'F2' && sel.length === 1 && F.dir) { F.renaming = sel[0].path; renderFiles(); }
      else if (e.key === 'Delete' && F.dir) recycle();
      else if (e.key === 'Backspace') $('#files-up').click();
      else if (e.ctrlKey && e.key === 'c' && sel.length) $('#files-copy').click();
      else if (e.ctrlKey && e.key === 'x' && sel.length) $('#files-cut').click();
      else if (e.ctrlKey && e.key === 'v') paste();
      else if (e.ctrlKey && e.key === 'a') { F.selected = new Set(items.map((i) => i.path)); renderFiles(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const i = items.findIndex((x) => F.selected.has(x.path));
        const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) { F.selected = new Set([next.path]); renderFiles(); document.querySelector(`.files-row[data-path="${CSS.escape(next.path)}"]`)?.scrollIntoView({ block: 'nearest' }); }
      } else return;
      e.preventDefault();
    });
  }

  async function showFiles(dir, select) {
    setView('files');
    if (!$('#files-page').dataset.ready) build();
    if (dir !== undefined || !$('#files-list').children.length) await go(dir ?? F.dir, { select });
    $('#files-list').focus();
  }

  // ---------- Settings → Windows and taskbar ----------
  // How windows and the taskbar behave, your way: apps full screen, the rail
  // while Scorpion is minimized, auto-hide, what the taskbar shows and which
  // apps are pinned to it (in order).
  const TASKBAR_ITEMS = [['clock', 'Clock'], ['network', 'Network'], ['battery', 'Battery'], ['notifications', 'Notifications'], ['mail', 'Mail'], ['chat', 'Chat'], ['volume', 'Volume']];
  async function renderLayout() {
    const box = $('#layout-settings');
    if (!box) return;
    const st = await api.state().catch(() => null);
    const win = st?.platform === 'win32';
    const s = S.settings;
    const t = s.taskbar || {};
    const show = t.show || {};
    const pinned = t.pinned || [];
    const groups = cleanGroups(t.groups, pinned);
    // A pinned app's group: none, one there is, or a new one.
    const groupPick = (p) => {
      const mine = groupOf(groups, p.id);
      const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
      return `<select class="pin-group" data-pin-group="${esc(p.id)}" aria-label="Group for ${esc(p.name)}">${opt('', 'No group', !mine)}${groups.map((g) => opt(g.name, g.name, mine?.id === g.id)).join('')}${freeGroupNames(groups).map((n) => opt(n, `New: ${n}`, false)).join('')}</select>`;
    };
    const check = (attr, on, label) => `<label class="toggle"><input type="checkbox" ${attr}${on ? ' checked' : ''}><span>${label}</span></label>`;
    // Buttons for one of several (the one chosen is highlighted).
    const pick = (attr, now, options) => options.map(([v, label]) => `<button class="btn small${v === now ? ' primary' : ''}" type="button" ${attr}="${v}" aria-pressed="${v === now}">${label}</button>`).join('');
    const style = t.layout === 'bar' ? 'bar' : 'orbit';
    const edge = t.edge || (style === 'bar' ? 'bottom' : 'right');
    const hosted = st?.scorpionOs === true;
    const tail = hosted; // Scorpion OS's taskbar is the tail
    const own = tailOptions(t.tail);
    const tailFields = tail ? `<p class="muted small">Your apps curl out of a corner as a scorpion's tail. The gold button at its base opens Apps; the stinger is Scorpion's voice.</p>
      ${Object.entries(TAIL_CHOICES).map(([key, c]) => `<p class="small">${c.label}</p>
      <div class="row wrap" role="group" aria-label="${c.label}">${c.values.map(([v, label]) => `<button class="btn small${own[key] === v ? ' primary' : ''}" type="button" data-tail="${key}" data-value="${v}" aria-pressed="${own[key] === v}">${label}</button>`).join('')}</div>`).join('')}
      <div class="row wrap">${Object.entries(TAIL_SWITCHES).map(([key, [label]]) => check(`data-tail-on="${key}"`, own[key], label)).join('')}</div>` : '';
    const fonts = cleanFonts(s.fonts);
    const fontPick = (key, label, list) => `<label class="small">${label} <select data-font="${key}">${list.map((f) => `<option${fonts[key] === f ? ' selected' : ''}>${f}</option>`).join('')}</select></label>`;
    const fontFields = hosted ? `<p class="small">Fonts</p>
      <div class="row wrap">${fontPick('title', 'Titles', TITLE_FONTS)}${fontPick('body', 'Reading', BODY_FONTS)}</div>
      <p class="muted small">Window title bars and apps that are already open may change at the next sign-in.</p>` : '';
    const access = cleanAccess(s.access);
    const look = currentLook(s);
    const customOpen = box.querySelector('details.customize')?.open ?? false;
    const lookFields = hosted ? `<p class="small">Look</p>
      <div class="row wrap" role="group" aria-label="Look">${pick('data-look-preset', look, Object.entries(LOOKS).map(([id, l]) => [id, l.label]))}</div>
      <p class="muted small">${look ? LOOKS[look].hint : 'Your own mix.'}</p>
      ${check('data-access="contrast"', access.contrast, 'High contrast')}${check('data-access="stillness"', access.stillness, 'Reduce motion')}
      <details class="customize"${customOpen ? ' open' : ''}><summary>Customize</summary>${tailFields}${fontFields}</details>` : '';
    const railFields = tail ? '' : `
      <p class="small">The taskbar</p>
      <div class="row wrap" role="group" aria-label="The taskbar">${pick('data-style', style, [['orbit', 'Edge rail'], ['bar', 'Classic bar']])}</div>
      <p class="muted small">${style === 'orbit' ? 'A glance rail with the clock, notifications and your apps.' : 'A bar with Scorpion, Apps and Files, your apps and the tray.'}</p>
      <p class="small">The taskbar's place on the screen</p>
      <div class="row wrap" role="group" aria-label="The taskbar's place on the screen">${pick('data-edge', edge, [['bottom', 'Bottom'], ['top', 'Top'], ['left', 'Left'], ['right', 'Right']])}</div>
      <p class="small">Its look</p>
      <div class="row wrap" role="group" aria-label="The taskbar's look">${pick('data-look', ['holo', 'neon', 'glass', 'solid'].includes(t.style) ? t.style : 'holo', [['holo', 'Holographic'], ['neon', 'Neon'], ['glass', 'Glass'], ['solid', 'Solid']])}</div>
      <p class="small">Its size</p>
      <div class="row wrap" role="group" aria-label="The taskbar's size">${pick('data-size', ['small', 'normal', 'large'].includes(t.size) ? t.size : 'normal', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']])}</div>
      <div class="row wrap">${check('data-taskbar="labels"', t.labels !== false, 'Show app names')}${check('data-taskbar="center"', t.center === true, 'Center the apps')}</div>
      ${check('data-taskbar="groupTray"', t.groupTray === true, 'Group the status icons (network, battery, notifications, mail, chat, sound) in one dropdown on the taskbar')}
      ${check('data-taskbar="combine"', t.combine !== false, 'Combine an app\'s open windows under one icon: click it for the list of its windows')}`;
    box.innerHTML = `
      ${check('data-layout="appsFull"', s.appsFull !== false, 'Open apps full screen: an app\'s window fills the screen when it opens (off: apps open windowed and Scorpion\'s own windows reopen at the size you last left them)')}
      <p class="small">Notifications disappear after</p>
      <div class="row wrap" role="group" aria-label="Notifications disappear after">${pick('data-notify', String(Number.isFinite(s.notifyTimeout) ? Math.round(s.notifyTimeout / 1000) : 5), [['3', '3 seconds'], ['5', '5 seconds'], ['10', '10 seconds'], ['0', 'Until I dismiss them']])}</div>
      <p class="muted small">How long a notification card stays on screen. Cards with buttons, and urgent alerts, always stay until you act on them.</p>
      ${win ? check('data-layout="railAway"', s.railAway !== false, 'When Scorpion is minimized, keep its rail on the desktop: your open apps, clock and notifications along the taskbar\'s edge') : ''}
      ${check('data-taskbar="autoHide"', t.autoHide === true, 'Hide the taskbar until the pointer touches its edge')}
      ${lookFields}${railFields}
      <p class="small">Desktop background</p>
      <div class="bg-grid" id="bg-grid"><span class="muted small">Loading…</span></div>
      <div class="row"><button class="btn small" type="button" id="bg-add">Add pictures…</button><span class="muted small">Click a picture to make it your desktop's background. Also from the taskbar: right-click it → Desktop background.</span></div>
      <p class="small">The taskbar shows</p>
      <div class="row wrap">${TASKBAR_ITEMS.map(([k, label]) => check(`data-show="${k}"`, show[k] !== false, label)).join('')}</div>
      <p class="small">Apps on the taskbar</p>
      <ol class="pin-list">${pinned.map((p, i) => `<li><span>${esc(p.name)}</span>
        ${groupPick(p)}
        <button class="btn small" type="button" data-pin-move="${i}" data-by="-1"${i ? '' : ' disabled'} aria-label="Move ${esc(p.name)} up">↑</button>
        <button class="btn small" type="button" data-pin-move="${i}" data-by="1"${i < pinned.length - 1 ? '' : ' disabled'} aria-label="Move ${esc(p.name)} down">↓</button>
        <button class="btn small" type="button" data-pin-remove="${i}">Remove</button></li>`).join('') || '<li class="muted small">None yet.</li>'}</ol>
      <div class="row"><button class="btn small" type="button" id="pin-add">Add apps…</button><span class="muted small">In Apps, right-click an app to add it; right-click an open window on the taskbar to pin it. Apps in the same group share one icon on the taskbar: click it for a dropdown of its apps (also: right-click a pinned app → Group).</span></div>`;
    const save = async (patch) => { try { S.settings = await api.updateSettings(patch); } catch (err) { toast(errText(err), 'error'); } renderLayout(); };
    const saveTaskbar = (patch) => save({ taskbar: { ...(S.settings.taskbar || {}), ...patch } });
    for (const b of box.querySelectorAll('[data-layout]')) {
      b.onchange = () => save({ [b.dataset.layout]: b.checked });
    }
    for (const b of box.querySelectorAll('[data-notify]')) b.onclick = () => save({ notifyTimeout: Number(b.dataset.notify) * 1000 });
    for (const b of box.querySelectorAll('[data-taskbar]')) b.onchange = () => saveTaskbar({ [b.dataset.taskbar]: b.checked });
    for (const b of box.querySelectorAll('[data-show]')) b.onchange = () => saveTaskbar({ show: { ...(S.settings.taskbar?.show || {}), [b.dataset.show]: b.checked } });
    for (const b of box.querySelectorAll('[data-pin-move]')) {
      b.onclick = () => {
        const list = [...pinned];
        const i = Number(b.dataset.pinMove);
        const j = i + Number(b.dataset.by);
        [list[i], list[j]] = [list[j], list[i]];
        saveTaskbar({ pinned: list });
      };
    }
    for (const b of box.querySelectorAll('[data-pin-group]')) b.onchange = () => saveTaskbar({ groups: setGroup(groups, b.dataset.pinGroup, b.value || null) });
    for (const b of box.querySelectorAll('[data-pin-remove]')) b.onclick = () => saveTaskbar({ pinned: pinned.filter((_, i) => i !== Number(b.dataset.pinRemove)) });
    const add = $('#pin-add');
    if (add) add.onclick = () => showApps();
    for (const b of box.querySelectorAll('[data-look-preset]')) b.onclick = () => save(lookPatch(b.dataset.lookPreset, S.settings));
    for (const b of box.querySelectorAll('[data-access]')) b.onchange = () => save({ access: { [b.dataset.access]: b.checked } });
    for (const b of box.querySelectorAll('[data-font]')) b.onchange = () => save({ fonts: { ...cleanFonts(S.settings.fonts), [b.dataset.font]: b.value } });
    const saveTail = (patch) => saveTaskbar({ tail: { ...tailOptions(S.settings.taskbar?.tail), ...patch } });
    for (const b of box.querySelectorAll('[data-tail]')) b.onclick = () => saveTail({ [b.dataset.tail]: b.dataset.value });
    for (const b of box.querySelectorAll('[data-tail-on]')) b.onchange = () => saveTail({ [b.dataset.tailOn]: b.checked });
    for (const b of box.querySelectorAll('[data-edge]')) b.onclick = () => saveTaskbar({ edge: b.dataset.edge });
    for (const b of box.querySelectorAll('[data-style]')) b.onclick = () => saveTaskbar({ layout: b.dataset.style });
    for (const b of box.querySelectorAll('[data-look]')) b.onclick = () => saveTaskbar({ style: b.dataset.look });
    for (const b of box.querySelectorAll('[data-size]')) b.onclick = () => saveTaskbar({ size: b.dataset.size });
    // The desktop background's pictures.
    const showBackgrounds = (list) => {
      const grid = $('#bg-grid');
      if (!grid) return;
      grid.innerHTML = list.map((b) => `<div class="bg-item${b.current ? ' current' : ''}${b.missing ? ' missing' : ''}">
        <button class="bg-pick" type="button" data-bg="${esc(b.path)}" title="${esc(b.path)}" aria-pressed="${b.current}"${b.missing ? ' disabled' : ''}>${b.thumb ? `<img src="${b.thumb}" alt="">` : '<span class="bg-none">Not found</span>'}<span class="bg-name">${esc(b.name)}</span></button>
        <button class="bg-x" type="button" data-bg-remove="${esc(b.path)}" aria-label="Remove ${esc(b.name)} from the list">×</button></div>`).join('') || '<span class="muted small">No pictures yet: add some.</span>';
      for (const el of grid.querySelectorAll('[data-bg]')) el.onclick = async () => { try { showBackgrounds(await api.setBackground(el.dataset.bg)); toast('Desktop background changed'); } catch (err) { toast(errText(err), 'error'); } };
      for (const el of grid.querySelectorAll('[data-bg-remove]')) el.onclick = async () => showBackgrounds(await api.removeBackground(el.dataset.bgRemove));
    };
    api.desktopBackgrounds?.().then(showBackgrounds).catch(() => showBackgrounds([]));
    const addBg = $('#bg-add');
    if (addBg) addBg.onclick = async () => { try { showBackgrounds(await api.addBackgrounds()); } catch (err) { toast(errText(err), 'error'); } };
  }

  // ---------- Settings → Windows desktop ----------
  // The switch is the user's: nothing changes until they press the button.
  async function renderSettings() {
    renderLayout();
    const st = await api.shellStatus().catch(() => null);
    $('#desktop-field').classList.toggle('hidden', !st?.supported);
    if (!st?.supported) return;
    const now = st.mode === 'shell' ? ' Scorpion is your desktop right now.' : st.mode === 'bar' ? " Scorpion's taskbar is in place of the Windows one." : '';
    $('#desktop-settings').innerHTML = `
      <p>${st.isScorpion
        ? '<strong>Scorpion is your Windows desktop.</strong> When you sign in, Scorpion starts in place of the Windows taskbar, Start menu and desktop.'
        : 'When you sign in, Windows starts its own desktop (taskbar, Start menu, File Explorer).'}${now}</p>
      <div class="row">
        ${st.isScorpion
          ? '<button class="btn" id="desktop-off" type="button">Go back to the Windows desktop</button>'
          : `<button class="btn primary" id="desktop-on" type="button"${st.packaged ? '' : ' disabled title="Install Scorpion first: Windows starts the installed app"'}>Use Scorpion as my Windows desktop</button>`}
        ${st.isScorpion && st.mode !== 'shell' ? '<button class="btn" id="desktop-signout" type="button">Sign out now</button>' : ''}
        ${st.mode === 'shell' ? '<button class="btn" id="desktop-explorer" type="button">Switch to the Windows desktop now</button>' : ''}
      </div>
      <p class="muted small">Using Scorpion as your desktop changes only your own Windows account, removes nothing from Windows, and takes effect the next time you sign in. Your apps and files stay where they are: open them from Apps and Files, or ask Scorpion.</p>
      <p class="muted small">If anything goes wrong: press Ctrl+Alt+Delete, open Task Manager, choose Run new task and type <code>explorer.exe</code> to get the Windows desktop back. If Scorpion fails to start three times in a row, Windows' own desktop starts instead.</p>
      <label class="toggle"><input type="checkbox" id="taskbar-always"${S.settings.taskbarAlwaysOn ? ' checked' : ''}${st.mode === 'shell' || st.isScorpion ? ' disabled' : ''}><span>Use Scorpion's holographic taskbar instead of the Windows taskbar whenever Scorpion runs (no sign-out needed; the Windows taskbar comes back when Scorpion quits${st.isScorpion ? '; as your desktop Scorpion always has its own' : ''})</span></label>
      <label class="toggle"><input type="checkbox" data-orb-setting="orbDesktop"${S.settings.orbDesktop !== false ? ' checked' : ''}><span>Show the orb as the desktop (otherwise the Home page)</span></label>
      <label class="toggle"><input type="checkbox" data-orb-setting="orbApps"${S.settings.orbApps !== false ? ' checked' : ''}><span>Open apps inside the orb (Windows): the app in front fills a panel next to the orb; Pop out gives it its normal window</span></label>
      <label class="toggle"><input type="checkbox" data-orb-setting="orbGreet"${S.settings.orbGreet !== false ? ' checked' : ''}><span>Greet me by name when I sign in (uses the camera briefly; needs face recognition from People)</span></label>
      <label class="toggle"><input type="checkbox" data-orb-setting="orbSpeakEvents"${S.settings.orbSpeakEvents ? ' checked' : ''}><span>Say PC events out loud: low battery, finished downloads, schedules and check-ins</span></label>
      <p class="muted small">The orb: its shortcuts orbit it (Apps, Files, Library, Chats, People, Settings and your open windows). Pick one by saying its name, pointing and pinching with Gestures on, or clicking. Saying "back", or pushing your open hand toward the screen, returns to the orb. With the wake word on (in the orb's controls), saying "Scorpion" starts listening; the speech is turned into text on this computer and nothing is kept.</p>`;
    for (const box of document.querySelectorAll('[data-orb-setting]')) {
      box.onchange = async () => { S.settings = await api.updateSettings({ [box.dataset.orbSetting]: box.checked }); };
    }
    const act = (id, fn) => { const b = $(`#${id}`); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (err) { toast(errText(err), 'error'); } renderSettings(); }; };
    const bar = $('#taskbar-always');
    if (bar) bar.onchange = async () => { bar.disabled = true; try { await api.shellTaskbar(bar.checked); S.settings.taskbarAlwaysOn = bar.checked; } catch (err) { toast(errText(err), 'error'); } renderSettings(); };
    act('desktop-on', async () => {
      if (!confirm('Use Scorpion as your Windows desktop?\n\nNext time you sign in, Scorpion starts instead of the Windows taskbar and Start menu. You can switch back here at any time, or with Ctrl+Alt+Delete → Task Manager → Run new task → explorer.exe.')) return;
      await api.shellSetDesktop(true);
      toast('Done. Sign out and back in to start Scorpion as your desktop.');
    });
    act('desktop-off', async () => { await api.shellSetDesktop(false); toast('Done. Next time you sign in, Windows starts its own desktop.'); });
    act('desktop-signout', async () => { if (confirm('Sign out of Windows now? Save your work in other apps first.')) await api.shellPower('signout'); });
    act('desktop-explorer', () => api.shellPower('explorer'));
  }

  return { showApps, showFiles, renderSettings };
}
