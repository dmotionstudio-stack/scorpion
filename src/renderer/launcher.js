// The Launcher: a centred panel that opens on the quick shortcut (Win+Space unless changed) over whatever you are
// doing. One ask box that sends to Scorpion, your apps as tiles, and a few
// places to jump to. It opens nothing on its own and keeps no history; the ask
// starts a fresh chat, exactly like the Home screen's box.
//
// ctx: { $, esc, api, toast, errText, ask, openApp, places }
//   ask(text)      -> start a new chat with this text (async)
//   openApp(app)   -> launch an installed app (api.shellLaunch)
//   places()       -> [{ key, name, svg, run }] the jump-to tiles (New chat, Apps, Files, …)
const WIN = navigator.userAgent.includes('Windows');
const MAX_APPS = 12;

export function initLauncher({ $, esc, api, toast, errText, ask, openApp, places }) {
  const L = { open: false, query: '', apps: [], icons: {}, loaded: false, back: null };

  const root = document.createElement('div');
  root.className = 'launcher hidden';
  root.id = 'launcher';
  root.innerHTML = `<div class="lx-box" role="dialog" aria-label="Scorpion launcher">
      <form class="lx-ask" id="lx-ask" autocomplete="off">
        <span class="lx-mark" aria-hidden="true"></span>
        <input id="lx-input" class="lx-input" type="text" placeholder="What can I do for you?" aria-label="Ask Scorpion" spellcheck="false">
        <button class="lx-send" type="submit" aria-label="Ask Scorpion">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </form>
      <div class="lx-body" id="lx-body"></div>
      <div class="lx-foot"><span class="lx-foot-left">Enter asks Scorpion · Esc closes</span><span>Its shortcut is in Settings → General → Orb</span></div>
    </div>`;
  document.body.appendChild(root);
  const input = $('#lx-input');

  const SVG = {
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    apps: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
    files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  };
  const ico = (svg) => `<svg class="lx-ico" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;

  // An installed app as a tile; its own icon when we have one, else its initial.
  const appTile = (a) => `<button type="button" class="lx-tile" data-app="${esc(a.id)}" title="${esc(a.name)}">
    <span class="lx-tile-ico">${L.icons[a.id] ? `<img src="${esc(L.icons[a.id])}" alt="">` : `<span class="lx-initial">${esc((a.name || '?').slice(0, 1).toUpperCase())}</span>`}</span>
    <span class="lx-tile-name">${esc(a.name)}</span></button>`;

  const placeTile = (p) => `<button type="button" class="lx-tile lx-place" data-place="${esc(p.key)}">
    <span class="lx-tile-ico">${ico(p.svg || SVG.chat)}</span><span class="lx-tile-name">${esc(p.name)}</span></button>`;

  function render() {
    const q = L.query.trim();
    const ql = q.toLowerCase();
    const list = places();
    const apps = L.apps.filter((a) => a.name && a.name.toLowerCase().includes(ql));
    const spots = q ? list.filter((p) => p.name.toLowerCase().includes(ql)) : list;
    let html = '';
    if (q) {
      html += `<button type="button" class="lx-askrow" data-ask="1"><span class="lx-ask-ico">${ico(SVG.chat)}</span>
        <span><b>Ask Scorpion</b><span class="lx-ask-q">“${esc(q)}”</span></span></button>`;
    }
    if (spots.length) html += `<h2 class="lx-head">${q ? 'Go to' : 'Jump to'}</h2><div class="lx-tiles">${spots.map(placeTile).join('')}</div>`;
    if (WIN) {
      const shown = apps.slice(0, q ? MAX_APPS : MAX_APPS);
      if (shown.length) html += `<h2 class="lx-head">${q ? 'Apps' : 'Your apps'}</h2><div class="lx-tiles">${shown.map(appTile).join('')}</div>`;
      else if (q && !spots.length) html += `<p class="lx-none">No app by that name. Press Enter to ask Scorpion.</p>`;
      else if (!L.loaded) html += `<p class="lx-none">Finding your apps…</p>`;
    }
    $('#lx-body').innerHTML = html;
  }

  async function loadApps() {
    if (!WIN || L.loaded) return;
    try {
      L.apps = (await api.shellApps(false)) || [];
      L.loaded = true;
      if (L.open) render();
      L.icons = (await api.shellAppIcons(false)) || {};
      if (L.open) render();
    } catch { /* tiles just show initials, or none */ }
  }

  function open() {
    if (!L.open) L.back = document.activeElement;
    L.open = true;
    L.query = '';
    root.classList.remove('hidden');
    input.value = '';
    render();
    loadApps();
    input.focus();
  }
  function close() {
    if (!L.open) return;
    L.open = false;
    root.classList.add('hidden');
    if (L.back?.isConnected && L.back !== document.body) L.back.focus(); else input.blur();
    L.back = null;
  }

  async function doAsk() {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    close();
    try { await ask(text); } catch (err) { toast(errText(err), 'error'); }
  }

  $('#lx-ask').addEventListener('submit', (e) => { e.preventDefault(); doAsk(); });
  input.addEventListener('input', () => { L.query = input.value; render(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });

  $('#lx-body').addEventListener('click', async (e) => {
    if (e.target.closest('[data-ask]')) { doAsk(); return; }
    const appBtn = e.target.closest('[data-app]');
    if (appBtn) {
      const app = L.apps.find((a) => a.id === appBtn.dataset.app);
      if (!app) return;
      close();
      toast(`Opening ${app.name}…`);
      try { await openApp(app); } catch (err) { toast(errText(err), 'error'); }
      return;
    }
    const spot = e.target.closest('[data-place]');
    if (spot) {
      const p = places().find((x) => x.key === spot.dataset.place);
      if (!p) return;
      close();
      try { await p.run(); } catch (err) { toast(errText(err), 'error'); }
    }
  });
  root.addEventListener('pointerdown', (e) => { if (e.target === root) close(); });

  return { open, close, get isOpen() { return L.open; } };
}
