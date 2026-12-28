// Home in the Canvas look: Scorpion OS as an endless board instead of a desktop. Everything is a
// frameless, draggable card — the assistant, recent chats, system load, files, library, notes —
// floating on a neural-lit board you pan (drag the background) and zoom (scroll). A summon puck at
// the bottom holds the AI ask bar and chips that open apps; a minimap shows where you are. No
// taskbar, no dock, no window stacking. Chosen when the theme is "canvas" (home-ui.js). It reuses
// the shared #home-page ask and tool handlers; card and board moves are handled here.

const ico = (p) => `<svg class="cv-ico" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const SPARK = ico('<path d="M12 2l1.8 5L19 9l-5.2 2L12 16l-1.8-5L5 9l5.2-2z"/>');
const SEND = ico('<path d="M12 19V5M6 11l6-6 6 6"/>');
const PLUS = ico('<path d="M12 5v14M5 12h14"/>');

const LAYOUT_KEY = 'scorpionCanvasLayout';
const DEFAULTS = {
  chat:    { x: 300, y: 150, w: 320 },
  system:  { x: 44,  y: 70,  w: 180 },
  files:   { x: 690, y: 78,  w: 220 },
  gallery: { x: 720, y: 330, w: 224 },
  notes:   { x: 150, y: 372, w: 210 },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCanvasHome({ api, $, esc, toast, errText, S, tools, icons, openThread, openInteract, setView, showSettings }) {
  const H = { load: null, timer: null, clock: null, cards: {}, view: { x: 0, y: 0, s: 1 }, drag: null, saveT: null };
  const page = () => $('#home-page');
  const root = () => page().querySelector('.cv');
  const world = () => root()?.querySelector('.cv-world');
  const titleOf = (id) => S.threads.find((t) => t.id === id)?.title || 'a chat';
  const ago = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  const clockText = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; };
  const toolBy = (k) => (tools() || []).find((t) => t.key === k);
  const winFiles = () => navigator.userAgent.includes('Windows') || navigator.userAgent.includes('Linux');

  // ---- saved layout ----
  function loadLayout() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}'); } catch { saved = {}; }
    H.cards = {};
    for (const id of Object.keys(DEFAULTS)) H.cards[id] = { ...DEFAULTS[id], ...(saved.cards?.[id] || {}) };
    if (saved.view && Number.isFinite(saved.view.s)) H.view = { x: saved.view.x || 0, y: saved.view.y || 0, s: clamp(saved.view.s, 0.4, 1.6) };
  }
  const save = () => { clearTimeout(H.saveT); H.saveT = setTimeout(() => {
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ cards: H.cards, view: H.view })); } catch { /* ignore */ }
  }, 300); };

  // ---- ring gauge for the System card ----
  const ring = (value, label) => {
    const pct = value == null ? 0 : clamp(value, 0, 100);
    return `<div class="cv-ring" style="--pct:${pct}"><b>${value == null ? '…' : `${Math.round(pct)}%`}</b><span>${label}</span></div>`;
  };

  // ---- card bodies (live data) ----
  function cardBody(id) {
    if (id === 'chat') {
      const wait = [...S.pending.values()][0];
      const busy = S.running.size;
      const head = wait ? `<button type="button" class="cv-chat-state need" data-chat="${esc(wait.threadId)}">Needs your OK · ${esc(titleOf(wait.threadId))}</button>`
        : busy ? `<button type="button" class="cv-chat-state" data-chat="${esc([...S.running][0])}">Working… · ${esc(titleOf([...S.running][0]))}${busy > 1 ? ` +${busy - 1}` : ''}</button>`
        : '';
      const chats = S.threads.slice(0, 3).map((t) => `<button type="button" class="cv-chat-row" data-chat="${esc(t.id)}"><span class="t">${esc(t.title)}</span><span class="s">${S.running.has(t.id) ? 'working' : ago(t.updatedAt || 0)}</span></button>`).join('')
        || '<p class="cv-empty">No chats yet — ask below to begin.</p>';
      return `${head}<div class="cv-chat-rows">${chats}</div><button type="button" class="cv-card-go" data-tool="chat">${PLUS}New chat</button>`;
    }
    if (id === 'system') {
      return `<div class="cv-rings">${ring(H.load?.cpu ?? null, 'Processor')}${ring(H.load?.memory ?? null, 'Memory')}</div>`;
    }
    if (id === 'files') {
      if (!winFiles()) return `<p class="cv-empty">Your documents and downloads.</p><button type="button" class="cv-card-go" data-tool="docs">Open documents</button>`;
      return `<div class="cv-chips">
        <button type="button" class="cv-chip" data-tool="files">Documents</button>
        <button type="button" class="cv-chip" data-tool="files">Downloads</button>
        <button type="button" class="cv-chip" data-tool="files">Pictures</button></div>`;
    }
    if (id === 'gallery') {
      const n = S.library?.counts?.total || 0;
      return `<p class="cv-empty">${n ? `${n} photos, videos and songs` : 'Tag your photos, videos and music'}</p><button type="button" class="cv-card-go" data-tool="library">Open library</button>`;
    }
    if (id === 'notes') {
      const n = (S.memories || []).length;
      return `<p class="cv-empty">${n ? `${n} ${n === 1 ? 'memory' : 'memories'} kept` : 'What Scorpion remembers for you'}</p><button type="button" class="cv-card-go" data-tool="memory">Open memory</button>`;
    }
    return '';
  }

  const CARD_META = {
    chat:    { name: 'Chat',    ic: 'chat' },
    system:  { name: 'System',  ic: 'models' },
    files:   { name: 'Files',   ic: 'files' },
    gallery: { name: 'Gallery', ic: 'library' },
    notes:   { name: 'Notes',   ic: 'memory' },
  };
  function cardHtml(id) {
    const m = CARD_META[id], c = H.cards[id];
    return `<section class="cv-card" data-card="${id}" style="left:${c.x}px;top:${c.y}px;width:${c.w}px">
      <header class="cv-grip" data-grip="${id}">${icons[m.ic] || ''}<span>${esc(m.name)}</span></header>
      <div class="cv-body" data-body="${id}">${cardBody(id)}</div></section>`;
  }

  // ---- summon puck + chrome ----
  function puckHtml() {
    const chip = (k) => { const t = toolBy(k); return t ? `<button type="button" class="cv-sumchip" data-tool="${k}">${icons[k] || ''}<span>${esc(t.name)}</span></button>` : ''; };
    return `<div class="cv-puck">
      <form class="cv-ask" id="home-ask" autocomplete="off">
        <span class="cv-orb">${SPARK}</span>
        <input id="home-input" placeholder="Ask Scorpion, or summon a card…" aria-label="Ask Scorpion">
        <button type="submit" class="cv-ask-send" aria-label="Ask">${SEND}</button>
      </form>
      <div class="cv-sumchips">${['chat', 'files', 'interact', 'store', 'settings'].map(chip).join('')}</div>
    </div>`;
  }

  function build() {
    page().innerHTML = `<div class="cv">
      <div class="cv-bg" data-pan></div>
      <div class="cv-world">${Object.keys(DEFAULTS).map(cardHtml).join('')}</div>
      <div class="cv-top"><span class="cv-brand">${icons.settings ? '' : ''}<b>Scorpion</b> <i>OS</i></span><span class="cv-greet"></span></div>
      <button type="button" class="cv-look" data-cv="look" title="Change the look in Settings">Change look</button>
      ${puckHtml()}
      <canvas class="cv-map" width="140" height="94" data-cv="map" aria-label="Board minimap"></canvas>
      <div class="cv-hint">${ico('<path d="M9 3L5 7l4 4M15 21l4-4-4-4M3 12h18"/>')}drag to pan · scroll to zoom</div>
      <div class="cv-zoom"><button type="button" data-cv="zin" aria-label="Zoom in">+</button><button type="button" data-cv="zreset" aria-label="Reset view">⤾</button><button type="button" data-cv="zout" aria-label="Zoom out">−</button></div>
    </div>`;
    applyView();
    wire();
  }

  // ---- view transform + minimap ----
  function applyView() {
    const w = world(); if (!w) return;
    w.style.transform = `translate(${H.view.x}px,${H.view.y}px) scale(${H.view.s})`;
    drawMap();
  }
  function placeCard(id) { const el = world()?.querySelector(`.cv-card[data-card="${id}"]`); const c = H.cards[id]; if (el) { el.style.left = `${c.x}px`; el.style.top = `${c.y}px`; } }

  function drawMap() {
    const cv = root()?.querySelector('.cv-map'); if (!cv) return;
    const ctx = cv.getContext('2d'); const W = cv.width, Hh = cv.height; ctx.clearRect(0, 0, W, Hh);
    const rects = Object.entries(H.cards).map(([id, c]) => { const el = world()?.querySelector(`.cv-card[data-card="${id}"]`); return { x: c.x, y: c.y, w: c.w, h: el?.offsetHeight || 150 }; });
    const vb = viewBox();
    let minX = vb.x, minY = vb.y, maxX = vb.x + vb.w, maxY = vb.y + vb.h;
    for (const r of rects) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); }
    const pad = 60; minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    const sx = W / (maxX - minX), sy = Hh / (maxY - minY), s = Math.min(sx, sy);
    const tx = (x) => (x - minX) * s, ty = (y) => (y - minY) * s;
    ctx.fillStyle = 'rgba(253,224,138,.55)';
    for (const r of rects) ctx.fillRect(tx(r.x), ty(r.y), Math.max(2, r.w * s), Math.max(2, r.h * s));
    ctx.strokeStyle = 'rgba(127,147,255,.9)'; ctx.lineWidth = 1;
    ctx.strokeRect(tx(vb.x), ty(vb.y), vb.w * s, vb.h * s);
    cv._map = { minX, minY, s };
  }
  // visible region in world coords
  function viewBox() {
    const el = root(); const r = el.getBoundingClientRect();
    return { x: -H.view.x / H.view.s, y: -H.view.y / H.view.s, w: r.width / H.view.s, h: r.height / H.view.s };
  }

  function zoomAt(cx, cy, factor) {
    const s0 = H.view.s, s1 = clamp(s0 * factor, 0.4, 1.6);
    H.view.x = cx - ((cx - H.view.x) / s0) * s1;
    H.view.y = cy - ((cy - H.view.y) / s0) * s1;
    H.view.s = s1; applyView(); save();
  }

  // ---- interactions ----
  function wire() {
    const el = root(); if (!el || el._wired) return; el._wired = true;
    const rel = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    el.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.cv-grip');
      const onBg = e.target.closest('[data-pan]');
      if (grip) { const id = grip.dataset.grip; H.drag = { kind: 'card', id, sx: e.clientX, sy: e.clientY, moved: false }; grip.setPointerCapture(e.pointerId); e.preventDefault(); return; }
      if (onBg) { H.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); el.classList.add('panning'); e.preventDefault(); }
    });
    el.addEventListener('pointermove', (e) => {
      const d = H.drag; if (!d) return;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy; if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      d.sx = e.clientX; d.sy = e.clientY;
      if (d.kind === 'pan') { H.view.x += dx; H.view.y += dy; applyView(); }
      else { const c = H.cards[d.id]; c.x += dx / H.view.s; c.y += dy / H.view.s; placeCard(d.id); drawMap(); }
    });
    const end = () => { if (!H.drag) return; el.classList.remove('panning'); if (H.drag.moved) save(); H.drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);

    el.addEventListener('wheel', (e) => { if (!el.contains(e.target)) return; e.preventDefault(); const p = rel(e); zoomAt(p.x, p.y, e.deltaY < 0 ? 1.12 : 0.89); }, { passive: false });

    // minimap click → centre there
    el.querySelector('.cv-map')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); const cv = e.currentTarget, m = cv._map; if (!m) return;
      const r = cv.getBoundingClientRect(); const wx = (e.clientX - r.left) / m.s + m.minX, wy = (e.clientY - r.top) / m.s + m.minY;
      const vb = viewBox(); H.view.x = -(wx - vb.w / 2) * H.view.s; H.view.y = -(wy - vb.h / 2) * H.view.s; applyView(); save();
    });

    // canvas-specific buttons; data-tool / data-chat fall through where noted
    page().addEventListener('click', onClick);
  }
  function onClick(e) {
    if (!root()) return;
    const b = e.target.closest('button'); if (!b || !root().contains(b)) return;
    const d = b.dataset;
    if (d.cv === 'look') { showSettings('look'); return; }
    if (d.cv === 'zin') { const r = root().getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.15); return; }
    if (d.cv === 'zout') { const r = root().getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 0.87); return; }
    if (d.cv === 'zreset') { H.view = { x: 0, y: 0, s: 1 }; applyView(); save(); return; }
    if (d.chat) { openThread(d.chat).then(() => setView('chat')).catch((err) => toast(errText(err), 'error')); return; }
    // data-tool buttons are handled by the shared #home-page handler in home-ui.js
  }

  // ---- refresh live bodies without disturbing positions ----
  function refreshBodies() {
    for (const id of Object.keys(DEFAULTS)) {
      const body = root()?.querySelector(`.cv-body[data-body="${id}"]`); if (!body) continue;
      const html = cardBody(id); if (body.dataset.h !== html) { body.innerHTML = html; body.dataset.h = html; }
    }
  }
  function draw() {
    if (!root()) { loadLayout(); build(); }
    refreshBodies();
    const g = root().querySelector('.cv-greet'); if (g) g.textContent = `Good ${greeting()} · ${clockText()}`;
    drawMap();
    tick();
  }

  const shown = () => S.view === 'home' && !document.hidden && root() && document.documentElement.dataset.theme === 'canvas';
  function tick() {
    if (!shown()) { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; return; }
    if (!H.timer) {
      const read = async () => {
        if (!shown()) { clearInterval(H.timer); H.timer = null; return; }
        try { H.load = await api.homeLoad(); } catch { H.load = null; }
        const body = root()?.querySelector('.cv-body[data-body="system"]'); if (body) { const html = cardBody('system'); body.innerHTML = html; body.dataset.h = html; }
      };
      H.timer = setInterval(read, 3000); read();
    }
    if (!H.clock) H.clock = setInterval(() => { const g = root()?.querySelector('.cv-greet'); if (g) g.textContent = `Good ${greeting()} · ${clockText()}`; }, 30000);
  }

  document.addEventListener('visibilitychange', () => { if (root()) tick(); });

  return {
    show() { draw(); },
    update() { if (root()) refreshBodies(); },
    leave() { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; },
  };
}
