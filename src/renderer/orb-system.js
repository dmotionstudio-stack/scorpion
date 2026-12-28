// The orb as a whole system: Interact becomes the front of everything.
// - Shortcuts orbit the orb (Scorpion's places, and every open window); pick
//   one by saying its name, pointing and pinching, or clicking.
// - As the Windows desktop the orb is what's behind your apps; places open
//   over it and "back" (or pushing your hand toward the screen) returns.
// - Changes Scorpion wants to make are asked out loud: say yes or no.
// - The PC's events (battery, downloads, finished schedules, check-ins) make
//   the orb pulse, and are spoken if the user wants.
// - Apps open inside the orb: the app in front is framed in a panel on the
//   left (orb-frame.js does the window work), the orb moves to the right.
// - At sign-in the orb greets the person it recognizes.
// - The wake word: saying "Scorpion" starts listening.
import { quickAnswer } from './orb-quick.js';
import { parseLocalAsk } from '../shared/local-ask.js';
import { parseOrders } from '../shared/voice-mouse.js';
import { parseDirections, parseTaskControl, parseWaiting, matchWaiting, createDirections, stepTitle, reminder, refersBack } from '../shared/directions.js';
import { parseWeather, parseHome, townOnly, parseNews } from '../shared/daily-ask.js';
import { parseRoutine, findRoutine, withRoutine, nameTaken, nameKey } from '../shared/routines.js';
import { instantCommand, parseQuickControl, parseMusic, parseAction, parseLook, parseSwitch, parseSoundCheck, bestApp, parseWake, afterWake, parseYesNo, matchShortcut, nextIndex, callGreeting, parseConfirm } from './orb-commands.js';
import { intentsFor, matchSpoken } from '/shared/intents.js';
import { PLATFORM } from './palette.js';
import { orbT, orbHint } from './orb-text.js';
import { bubbleItems, ringLook, siteUrl } from './orb-bubbles.js';
import { arrange, ensureWeights, resizeWeights, insertApp, removeApp, moveItem, swapItems, cellAt, sideOfRect, modeOf, MODES, GAP } from '/shared/tiles.js';

// The least a tile may be dragged down to (CSS pixels): app windows have a smallest size of their own.
const MIN_TILE_W = 280;
const MIN_TILE_H = 200;

const IS_WINDOWS = navigator.userAgent.includes('Windows');
const PLACES = [
  { id: 'apps', label: 'Apps', say: ['applications', 'programs', 'start', 'start menu', 'app store', 'apps store', 'store'], windows: true },
  { id: 'files', label: 'Files', say: ['my files', 'file explorer', 'explorer', 'this pc'], windows: true },
  { id: 'library', label: 'Library', say: ['photos', 'my photos', 'pictures', 'music', 'videos'] },
  { id: 'chats', label: 'Chats', say: ['chat', 'conversations', 'messages'] },
  { id: 'people', label: 'People', say: ['faces'] },
  { id: 'settings', label: 'Settings', say: ['preferences', 'options'] },
].filter((p) => !p.windows || IS_WINDOWS);

const GREET_BY_TIME = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

export function initOrbSystem(ctx) {
  const { voiceBusy, orbThread, api, $, S, IX, V, speaker, toast, errText, listen, sendMessage, setView, closeInteract, startFace, stopFace, FX, desktopUi, renderInteract } = ctx;
  // What the orb's screen says about itself follows the language chosen for Scorpion's voice (orb-text.js).
  const ot = (key, vars) => orbT(S.settings.voiceLanguage, key, vars);
  const O = { desktop: false, away: false, framed: null, windows: [], winIndex: -1, lastFocused: null, approval: null, asking: false, wakeListening: false, wakeTimer: 0, pollTimer: 0, eventTimer: 0, greetTimer: 0, pointer: null };

  // ---------- shortcuts ----------
  // As Settings arranges them (orb-bubbles.js): places, your own, open windows.
  // The orb as a voice chat (Settings → Voice and hands): the voice is installed and the setting is on.
  const voiceOnly = () => S.settings.orbVoiceOnly !== false && Boolean(S.voice?.installed);
  // The apps around the orb (Scorpion's places, your own bubbles, the open windows: orb-bubbles.js), for the orb sphere only: the
  // humanoid has none. Apps still open as tiles beside the orb, and Scorpion's taskbar on the orb's screen has the rest.
  const items = () => (S.settings.orbLook === 'humanoid' ? [] : bubbleItems(S.settings.orbBubbles, PLACES, O.windows));
  const showShortcuts = () => {
    IX.orb?.setRingLook?.(ringLook(S.settings.orbBubbles));
    IX.orb?.setSatellites(items());
  };
  // The orb's screen: just the orb, what is said, and how it is listening. The wake word is always on.
  function applyVoiceOnly() {
    const on = voiceOnly();
    document.body.classList.toggle('ix-voice-only', on);
    const hint = $('#ix-hint');
    if (hint) hint.innerHTML = orbHint(S.settings.voiceLanguage, on);
    if (IX.open) showShortcuts();
  }

  async function refreshWindows() {
    if (!IS_WINDOWS || !IX.open || O.away) return;
    try {
      const list = (await api.shellWindows()).filter((w) => !w.self);
      const key = (l) => l.map((w) => `${w.hwnd}|${w.title}|${Boolean(w.icon)}`).join('\n');
      if (key(list) !== key(O.windows)) { O.windows = list; showShortcuts(); }
    } catch { /* locked: keep the last list */ }
  }

  function caption(text) {
    $('#ix-reply').textContent = text;
  }

  async function activate(item) {
    if (!item) return;
    if (item.kind === 'window') {
      O.winIndex = O.windows.findIndex((w) => w.hwnd === item.hwnd);
      O.lastFocused = item.hwnd;
      caption(ot('switching', { x: item.label }));
      await show(item.hwnd);
      return;
    }
    caption(ot('opening', { x: item.label }));
    if (item.custom) { openOwn(item.custom); return; }
    leaveOrb(() => {
      if (item.id === 'apps') desktopUi.showApps();
      else if (item.id === 'files') desktopUi.showFiles();
      else if (item.id === 'library') $('#open-library').click();
      else if (item.id === 'chats') setView('chat');
      else setView(item.id);
    });
  }

  // A bubble of your own: an app (it opens inside the orb, like the others),
  // a folder (in Scorpion's Files), a website (in your browser) or one of
  // Scorpion's actions (as the command palette runs it).
  async function openOwn(b) {
    try {
      if (b.kind === 'app') await api.shellLaunch({ id: b.target, name: b.label });
      else if (b.kind === 'folder') leaveOrb(() => (desktopUi ? desktopUi.showFiles(b.target) : api.filesOpen(b.target)));
      else if (b.kind === 'site') { const url = siteUrl(b.target); if (url) await api.openLink(url); else throw new Error(`${b.target} isn't a web address`); }
      else if (b.kind === 'action') {
        const it = intentsFor(PLATFORM, { live: Boolean(S.live) }).find((i) => i.id === b.target);
        if (!it) throw new Error(`Scorpion can't do "${b.label}" here`);
        ctx.runIntent?.(it);
      }
    } catch (err) { toast(errText(err), 'error'); }
  }

  // An app inside the orb's panel; one that refuses (an app running as
  // administrator) is just brought to the front.
  async function show(hwnd) {
    const r = IS_WINDOWS ? await api.orbFrame({ frame: hwnd }).catch(() => null) : null;
    if (r?.ok) return;
    await api.shellWindow({ hwnd, action: 'focus' }).catch((err) => toast(errText(err)));
    if (IS_WINDOWS && r?.why) toast(`That app opened as a normal window, not inside the orb: ${r.why}.`, 8000);
  }

  // ---------- the title ----------
  // S.C.O.R.P.I.O.N. and the status line sit at the top left, center or right (Settings → General → Orb), or are hidden;
  // drag the title sideways to move it.
  function applyOrbLook() {
    const pos = ['left', 'center', 'right', 'hidden'].includes(S.settings.orbTitle) ? S.settings.orbTitle : 'left';
    const el = $('#interact');
    for (const p of ['left', 'center', 'right', 'hidden']) el.classList.toggle(`ix-title-${p}`, p === pos);
  }
  function wireTitle() {
    const title = $('#interact .ix-title');
    if (!title) return;
    let drag = null;
    title.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, moved: false }; title.setPointerCapture(e.pointerId); });
    title.addEventListener('pointermove', (e) => { if (drag && Math.abs(e.clientX - drag.x) > 6) { drag.moved = true; title.classList.add('dragging'); } });
    title.addEventListener('pointerup', (e) => {
      const d = drag;
      drag = null;
      title.classList.remove('dragging');
      if (!d?.moved) return;
      const share = e.clientX / (window.innerWidth || 1);
      const pos = share < 0.33 ? 'left' : share < 0.66 ? 'center' : 'right';
      api.updateSettings({ orbTitle: pos }).then((s) => { S.settings = s; applyOrbLook(); document.dispatchEvent(new Event('settings-saved')); }).catch(() => {});
    });
  }

  // ---------- apps as tiles ----------
  // Every app that opens inside the orb gets a tile (shared/tiles.js); the orb keeps a tile of its own,
  // always there. An app that opened on the left of the screen goes left, one on the right goes right, so
  // the orb ends up between them (or beside them): it moves to wherever the apps leave room. Tiles can be
  // moved (the arrows, or dragging a title bar onto another tile) and resized (drag the divider between them).
  O.tiles = { items: ['orb'], weights: null, apps: new Map(), focus: null, layout: null, els: new Map() };
  // The stage: the screen between the status lines above and the controls below.
  function stageRect() {
    const el = $('#interact');
    const w = el.clientWidth || innerWidth;
    const h = el.clientHeight || innerHeight;
    // Room for the taskbar on whichever edge it is (none when it hides by itself); below: the captions and the typing row.
    const ins = ctx.insets?.() || { top: 0, right: 0, bottom: 0, left: 0 };
    return { x: 24 + ins.left, y: 108 + ins.top, w: Math.max(480, w - 48 - ins.left - ins.right), h: Math.max(260, h - 108 - ins.top - ins.bottom - 150) };
  }
  function sendPanel() {
    if (!IS_WINDOWS || !IX.open || IX.floating || S.settings.orbApps === false) return; // floating: apps open as normal windows, not inside a hidden one
    const r = stageRect();
    api.orbFrame({ panel: { x: r.x, y: r.y, width: r.w, height: r.h } }).catch(() => {});
    relayout();
  }
  const appTitle = (id) => O.tiles.apps.get(id)?.title || 'App';
  function tileEl(id) {
    let el = O.tiles.els.get(id);
    if (el) return el;
    el = document.createElement('div');
    el.className = id === 'orb' ? 'ix-tile ix-tile-orb' : id === 'scorpion' ? 'ix-tile ix-tile-page' : 'ix-tile';
    el.dataset.id = id;
    const arrows = '<button type="button" class="ix-btn" data-act="left" title="Move this tile left">◀</button><button type="button" class="ix-btn" data-act="right" title="Move this tile right">▶</button>';
    const pageTile = `<div class="ix-tile-head"><span class="ix-tile-title">Scorpion</span><span class="ix-gap"></span>${arrows}<button type="button" class="ix-btn" data-act="closepage" title="Close this page: the orb stays">✕</button></div><div class="ix-page-body" id="ix-page-body"></div>`;
    el.innerHTML = id === 'scorpion' ? pageTile : id === 'orb'
      ? `<div class="ix-tile-head"><span class="ix-tile-title">Scorpion</span><span class="ix-gap"></span><button type="button" class="ix-btn" data-act="layout" title="How the tiles are laid out: automatic, side by side, one above the other, or a grid">▦</button>${arrows}</div>`
      : `<div class="ix-tile-head"><img class="ix-tile-icon" alt="" hidden><span class="ix-tile-title"></span><span class="ix-gap"></span>${arrows}<button type="button" class="ix-btn" data-act="min" title="Tuck this app away (it stays open, minimized)">–</button><button type="button" class="ix-btn" data-act="pop" title="Give this app its normal window">⧉</button><button type="button" class="ix-btn" data-act="close" title="Close the app (it can still ask to save your work)">✕</button></div>`;
    $('#ix-tiles').appendChild(el);
    O.tiles.els.set(id, el);
    return el;
  }
  function dividerEl(key, axis, index) {
    let el = O.tiles.els.get(key);
    if (el) return el;
    el = document.createElement('div');
    el.className = 'ix-div';
    el.dataset.axis = axis;
    el.dataset.index = String(index);
    el.title = 'Drag to resize';
    $('#ix-tiles').appendChild(el);
    O.tiles.els.set(key, el);
    return el;
  }
  const place = (el, r) => { el.style.left = `${r.x}px`; el.style.top = `${r.y}px`; el.style.width = `${r.w}px`; el.style.height = `${r.h}px`; };

  // The least each tile needs: the orb and Scorpion's page a sensible size, an app what its window allows (CSS pixels).
  function tileMins() {
    const out = { orb: { w: 220, h: 200 }, scorpion: { w: 420, h: 300 } };
    for (const [id, a] of O.tiles.apps) if (a.min) out[id] = a.min;
    return out;
  }
  // What is said and answered shows with the orb: below it, or above it (Settings → General → Orb), or not at all. On the
  // orb's screen alone it goes at the bottom or the top of the stage. Returns the part of the orb's tile left for the orb.
  function dockCaptions(region, apps) {
    const caps = $('#ix-captions');
    const where = ['below', 'above', 'hidden'].includes(S.settings.orbCaptions) ? S.settings.orbCaptions : 'below';
    caps.classList.toggle('ix-captions-off', where === 'hidden');
    caps.classList.toggle('ix-captions-docked', where !== 'hidden');
    caps.classList.toggle('ix-captions-above', where === 'above');
    if (where === 'hidden') { caps.removeAttribute('style'); return region; }
    const capH = Math.round(region.h < 200 ? region.h * 0.5 : Math.max(96, Math.min(220, region.h * 0.4)));
    const w = apps ? Math.max(120, region.w - 16) : Math.min(760, region.w);
    Object.assign(caps.style, {
      left: `${Math.round(region.x + (region.w - w) / 2)}px`,
      top: `${Math.round(where === 'below' ? region.y + region.h - capH : region.y)}px`,
      width: `${w}px`, height: `${capH}px`, bottom: 'auto', transform: 'none',
    });
    if (!apps) return region; // the orb fills the screen; the words lie over its edge
    return { x: region.x, w: region.w, h: region.h - capH, y: where === 'below' ? region.y : region.y + capH };
  }
  // Work out where everything goes, draw the frames, put the windows there and the orb in its tile.
  function relayout() {
    if (!IX.open) return;
    const T = O.tiles;
    const L = arrange(T.items, stageRect(), T.weights, { mode: modeOf(S.settings.orbTiles), mins: tileMins() });
    T.layout = L;
    T.weights = L.weights;
    const keep = new Set();
    for (const c of L.cells) {
      keep.add(c.id);
      const el = tileEl(c.id);
      place(el, c.rect);
      el.classList.toggle('focus', c.id !== 'orb' && c.id === T.focus);
      if (c.id !== 'orb' && c.id !== 'scorpion') {
        el.querySelector('.ix-tile-title').textContent = appTitle(c.id);
        const icon = T.apps.get(c.id)?.icon;
        const img = el.querySelector('.ix-tile-icon');
        if (icon && img.getAttribute('src') !== icon) img.src = icon;
        img.hidden = !icon;
      }
      el.querySelector('[data-act="left"]').disabled = T.items.indexOf(c.id) === 0;
      el.querySelector('[data-act="right"]').disabled = T.items.indexOf(c.id) === T.items.length - 1;
    }
    for (const d of L.dividers) { const key = `div-${d.axis}${d.index}`; keep.add(key); place(dividerEl(key, d.axis, d.index), d.rect); }
    for (const [key, el] of [...T.els]) if (!keep.has(key)) { el.remove(); T.els.delete(key); }
    // The orb in its tile, or the whole view when it is alone.
    const orb = L.cells.find((c) => c.id === 'orb');
    const apps = T.items.length > 1;
    const body = dockCaptions(apps ? orb.body : stageRect(), apps);
    IX.orb?.setTile(apps ? { cx: body.x + body.w / 2, cy: body.y + body.h / 2, w: body.w, h: body.h } : null);
    applyOrbLook();
    $('#ix-tiles').classList.toggle('hidden', !apps);
    $('#interact').classList.toggle('ix-framed', apps);
    // The windows go to their tiles (the newest layout wins in the main process).
    if (IS_WINDOWS) {
      const rects = L.cells.filter((c) => c.id !== 'orb').map((c) => ({ hwnd: c.id, x: c.body.x, y: c.body.y, w: c.body.w, h: c.body.h }));
      if (rects.length) api.orbFrame({ layout: rects }).catch(() => {});
    }
  }

  // The apps framed by the main process (orb-frame.js): newcomers take their side, the closed ones go.
  function onFrameChanged(v) {
    const list = Array.isArray(v) ? v : v ? [v] : [];
    O.framed = list.length ? list : null;
    if (!IX.open) return;
    const T = O.tiles;
    const now = new Set(list.map((x) => String(x.hwnd)));
    let items = T.items.filter((id) => id === 'orb' || id === 'scorpion' || now.has(id));
    for (const a of list) {
      const id = String(a.hwnd);
      if (!items.includes(id)) items = insertApp(items, id, a.orig ? sideOfRect(a.orig, screen.width * (window.devicePixelRatio || 1)) : 'right');
      const dpr = window.devicePixelRatio || 1;
      T.apps.set(id, { title: a.title, icon: O.windows.find((w) => w.hwnd === id)?.icon || T.apps.get(id)?.icon, min: a.min ? { w: Math.ceil(a.min.w / dpr), h: Math.ceil(a.min.h / dpr) } : null, clip: a.clip || 0 });
      if (a.focus) { T.focus = id; O.lastFocused = id; }
    }
    for (const id of [...T.apps.keys()]) if (!now.has(id)) T.apps.delete(id);
    if (!now.has(T.focus)) T.focus = list[0] ? String(list[0].hwnd) : null;
    T.items = items;
    if (list.length && O.away) returnToOrb(); // an app opened from a place shows in the orb
    O.winIndex = O.windows.findIndex((w) => w.hwnd === T.focus);
    relayout();
  }
  // The buttons of the tiles, the title bars (drag one onto another tile to swap them) and the dividers.
  function wireTiles() {
    const host = $('#ix-tiles');
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      const id = b?.closest('.ix-tile')?.dataset.id;
      if (!b || !id) return;
      const T = O.tiles;
      if (b.dataset.act === 'left' || b.dataset.act === 'right') { T.items = moveItem(T.items, id, b.dataset.act === 'left' ? -1 : 1); relayout(); }
      else if (b.dataset.act === 'closepage') hidePage();
      else if (b.dataset.act === 'layout') {
        const next = MODES[(MODES.indexOf(modeOf(S.settings.orbTiles)) + 1) % MODES.length];
        api.updateSettings({ orbTiles: next }).then((s) => { S.settings = s; caption(`Tiles: ${{ auto: 'automatic', columns: 'side by side', rows: 'one above the other', grid: 'a grid' }[next]}`); relayout(); }).catch(() => {});
      }
      else appAction({ min: 'minimize', pop: 'popout', close: 'close' }[b.dataset.act], id);
    });
    let drag = null;
    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const div = e.target.closest('.ix-div');
      if (div) {
        const T = O.tiles;
        const grid = T.layout.grid;
        const stage = stageRect();
        const axis = div.dataset.axis;
        drag = { kind: 'div', axis, index: Number(div.dataset.index), from: axis === 'col' ? e.clientX : e.clientY, weights: T.weights, total: axis === 'col' ? stage.w - GAP * (grid.cols - 1) : stage.h - GAP * (grid.rows - 1) };
        host.setPointerCapture(e.pointerId);
        div.classList.add('on');
        return;
      }
      const head = e.target.closest('.ix-tile-head');
      if (head && !e.target.closest('button')) {
        drag = { kind: 'tile', id: head.closest('.ix-tile').dataset.id, over: null };
        host.setPointerCapture(e.pointerId);
        head.closest('.ix-tile').classList.add('lifted');
      }
    });
    host.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const T = O.tiles;
      if (drag.kind === 'div') {
        const now = drag.axis === 'col' ? e.clientX : e.clientY;
        const floor = drag.axis === 'col' ? MIN_TILE_W : MIN_TILE_H;
        const mins = drag.axis === 'col' ? T.layout.colMin : T.layout.rowMin;
        T.weights = resizeWeights(drag.weights, drag.axis, drag.index, now - drag.from, drag.total, (i) => Math.max(floor, mins[i] || 0));
        relayout();
      } else {
        const over = cellAt(T.layout.cells, e.clientX, e.clientY);
        const id = over && over.id !== drag.id ? over.id : null;
        if (id !== drag.over) { for (const el of T.els.values()) el.classList.remove('drop'); if (id) T.els.get(id)?.classList.add('drop'); drag.over = id; }
      }
    });
    const end = () => {
      if (!drag) return;
      const d = drag;
      drag = null;
      for (const el of O.tiles.els.values()) el.classList.remove('drop', 'lifted', 'on');
      if (d.kind === 'tile' && d.over) { O.tiles.items = swapItems(O.tiles.items, d.id, d.over); relayout(); }
    };
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
  }
  // A button of a tile, or a spoken "back": minimize, pop out, close, focus, everything away.
  const appAction = (what, hwnd, dip) => api.orbFrame({ action: what, hwnd, dip }).catch((err) => toast(errText(err)));

  // ---------- Scorpion's own pages as a tile ----------
  // Home, the chat, Settings... open as a tile beside the orb, like an app: the orb is always on the screen.
  // The page is the same one as ever (the whole Scorpion window, moved into the tile), so everything in it works.
  const pageOpen = () => O.tiles.items.includes('scorpion');
  function sidebarFor() { // the page's chat list gives way when its tile is narrow
    const T = O.tiles;
    if (!T.ro && typeof ResizeObserver !== 'undefined' && $('#ix-page-body')) {
      T.ro = new ResizeObserver(() => {
        let user = false;
        try { user = localStorage.getItem('sidebarHidden') === '1'; } catch { /* default */ }
        document.body.classList.toggle('sidebar-hidden', user || ($('#ix-page-body')?.clientWidth || 0) < 900);
      });
      T.ro.observe($('#ix-page-body'));
    }
  }
  function showPage() {
    const T = O.tiles;
    const app = document.querySelector('.app');
    if (!app || !IX.open) return;
    if (!pageOpen()) T.items = insertApp(T.items, 'scorpion', 'left');
    relayout(); // makes the tile
    const body = $('#ix-page-body');
    if (body && app.parentNode !== body) { T.pageApp = app; T.pageHome = { parent: app.parentNode, next: app.nextSibling }; body.appendChild(app); }
    sidebarFor();
    document.body.classList.add('orb-paged');
  }
  function hidePage() {
    const T = O.tiles;
    if (T.pageApp && T.pageHome && T.pageApp.parentNode !== T.pageHome.parent) T.pageHome.parent.insertBefore(T.pageApp, T.pageHome.next && T.pageHome.next.parentNode === T.pageHome.parent ? T.pageHome.next : null);
    T.pageApp = null;
    T.pageHome = null;
    T.ro?.disconnect();
    T.ro = null;
    try { document.body.classList.toggle('sidebar-hidden', localStorage.getItem('sidebarHidden') === '1'); } catch { /* default */ }
    document.body.classList.remove('orb-paged');
    T.items = removeApp(T.items, 'scorpion');
    relayout();
  }
  function leaveOrb(open) {
    if (IX.floating) ctx.unfloat(); // a screen of Scorpion was asked for: it comes back
    if (!IX.open) { open(); return; }
    showPage();
    open();
  }

  // Back to the orb alone: Scorpion's page tile closes (the orb never left).
  function returnToOrb() {
    if (!IX.open || !pageOpen()) return false;
    hidePage();
    return true;
  }

  // "Back" / push: return from a place, or put the window you switched to away.
  async function goBack() {
    if (returnToOrb()) return;
    if (O.framed) { caption(ot('away')); await appAction('minimize', O.tiles.focus); return; }
    const front = O.windows.find((w) => w.active) || O.windows.find((w) => w.hwnd === O.lastFocused);
    if (front) {
      await api.shellWindow({ hwnd: front.hwnd, action: 'minimize' }).catch(() => {});
      await api.shellShow('desktop').catch(() => {});
    }
  }

  async function swipe(direction) {
    if (!O.windows.length) return;
    O.winIndex = nextIndex(O.winIndex, O.windows.length, direction);
    const w = O.windows[O.winIndex];
    O.lastFocused = w.hwnd;
    caption(ot('switching', { x: w.title }));
    await show(w.hwnd);
  }

  // A spoken command the orb handles itself. Returns true if it did.
  // The time, the date, the volume: done at once, without the model (also in a voice-only orb).
  function instant(text) {
    if (!IX.open) return false;
    if (S.lite && directions(text)) return true;
    return atOnce(text);
  }

  // ---------- directions: several steps, repeats, timers (shared/directions.js) ----------
  const speakOut = (line) => { caption(line); if (S.voice?.installed) speaker.say(line); };
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  // Can this be done at once, without the model? The same parsers as atOnce(), only asked.
  function canDoAtOnce(text) {
    const lang = S.settings.voiceLanguage;
    if (instantCommand(text, { lang }) || quickAnswer(text, { lang }) || parseOrders(text, { lang }) || parseQuickControl(text, { lang }) || parseMusic(text, { lang })) return true;
    if (S.settings.fileAccess === 'full' && parseLocalAsk(text, { lang })) return true;
    if (S.lite && (parseWeather(text, { lang }) || parseNews(text, { lang }))) return true;
    if (ctx.applySwitch && parseSwitch(text, { lang })) return true;
    const a = parseAction(text, { lang });
    return Boolean(a && (!a.open || bestApp(a.open, O.appList || [])));
  }
  const tasks = createDirections({
    say: speakOut,
    show: (what) => { api.liteTask?.(what)?.catch?.(() => {}); },
    changed: () => { if (!tasks.acting) setTimeout(() => { ctx.talkTurn?.(); scheduleWake(300); }, 300); },
    blocked: () => Boolean(O.resting || (O.muted && !O.autoStopped)), // the computer sleeps, or the orb was put to sleep by hand
    keep: (list) => { if (O.kept) api.liteSaved?.({ tasks: list })?.catch?.(() => {}); },
    step: doStep,
  });
  // One step, to its end: done at once when it can be, else by the model, and its answer said to the end.
  async function doStep(s, { signal, steps, index, late }) {
    freeMic();
    const heard = async () => { await nap(150); while (speaker.busy && !signal.aborted) await nap(100); };
    const cancel = () => { api.liteTask?.({ stop: true })?.catch?.(() => {}); speaker.stop(); const t = ctx.orbThread?.(); if (t && voiceBusy()) { IX.cut = true; api.stop(t.id); } if (O.asking) { O.asking = false; if (!O.approval && V.onText) { V.onText = null; ctx.recorder.stop(); api.liteControlEnd?.(); } } }; // a late "yes" counts for nothing
    signal.addEventListener('abort', cancel, { once: true });
    try {
      if (s.say) {
        while ((voiceBusy() || O.asking || speaker.busy) && !signal.aborted) await nap(200); // not over an answer
        if (signal.aborted) return { ok: false };
        const was = V.wakeTurn;
        V.wakeTurn = true; // also heard when it stopped listening by itself
        speakOut(reminder(s.say, late));
        await heard();
        if (!voiceBusy()) V.wakeTurn = was;
        return { ok: true, spoke: true };
      }
      // Something else is being answered: this waits for it.
      while ((voiceBusy() || O.asking) && !signal.aborted) await nap(200);
      if (signal.aborted) return { ok: false };
      // An app: its window comes to the front before the next step.
      const app = parseAction(s.text, { lang: S.settings.voiceLanguage })?.open;
      const found = app && !parseLocalAsk(s.text) && bestApp(app, O.appList || []);
      if (found) {
        $('#ix-you').textContent = s.text;
        const r = await api.liteControl({ steps: [{ do: 'open', name: found.name }] });
        const next = steps[index + 1];
        if (r?.ok || (/did not come to the front/.test(r?.error || '') && !(next?.text && parseOrders(next.text)))) return { ok: true };
        return { ok: false, stopped: r?.error === 'Stopped.', error: r?.error };
      }
      const mine = O.step = { spoke: false, bad: null, no: false, work: null };
      if (atOnce(s.text)) {
        await O.step.work;
        const r = mine;
        await heard();
        return { ok: !r.bad, stopped: r.no, error: r.bad, spoke: r.spoke };
      }
      O.step = null;
      // What came before is told only to a step that means it ("save it there"): otherwise a small model tells it all again.
      const before = refersBack(s.text) ? steps.slice(0, index).filter((x) => x.text).map(stepTitle) : [];
      const note = before.length ? `(Done just before this: ${before.join('; ')}. Do not repeat or mention it.)` : '';
      V.wakeTurn = true; // the answer is spoken
      const r = await sendMessage(s.text, { spoken: true, orb: true, note });
      await heard();
      return r?.ok ? { ok: !r.stopped, stopped: r.stopped, spoke: true } : { ok: false, error: r?.error || 'I could not do that.' };
    } finally { if (!signal.aborted) O.step = null; signal.removeEventListener('abort', cancel); }
  }
  // An open microphone in which nothing was said yet is closed before Scorpion speaks or asks.
  function freeMic() {
    if (O.wakeListening && !ctx.recorder.heard) stopWakeListening();
    else if (V.talk && V.onText && ctx.recorder.active && !ctx.recorder.heard) { V.onText = null; ctx.recorder.stop(); }
  }
  function directions(text) {
    const lang = S.settings.voiceLanguage;
    const en = String(lang || 'en').toLowerCase().startsWith('en');
    const c = en && parseTaskControl(text, { working: tasks.working });
    const start = (plan) => { const line = tasks.add(plan); if (line) speakOut(line); else caption('On it…'); };
    const once = (t) => ({ steps: [{ text: t }], times: 1, every: null, until: null, at: null });
    const read = (t, quick) => parseDirections(t, { lang, quick, whole: (x) => Boolean(parseOrders(x, { lang })) });
    const routine = (t) => (en ? findRoutine(O.routines, t) : null);
    // A routine inside a request ("every day at 9 start work") is put there as its steps; one inside another routine is not.
    const parse = (t) => {
      const mine = routine(t);
      if (mine) return read(mine.text, canDoAtOnce) || once(mine.text);
      const p = read(t, (x) => Boolean(routine(x)) || canDoAtOnce(x));
      if (!p) return null;
      const steps = p.steps.flatMap((s) => {
        const r = s.text && routine(s.text);
        if (!r) return [s];
        const q = read(r.text, canDoAtOnce);
        const its = q && !q.every && !q.at ? Array(Math.min(5, q.times || 1)).fill(q.steps).flat() : [{ text: r.text }];
        return Array(Math.min(5, s.times || 1)).fill(its).flat();
      });
      const only = p.steps.length === 1 && p.steps[0].text && routine(p.steps[0].text);
      return { ...p, steps: steps.slice(0, 40), ...(only ? { title: only.name } : {}) };
    };
    const asked = () => { $('#ix-you').textContent = text; return true; };
    const waiting = en && parseWaiting(text);
    if (waiting) { asked(); speakOut(aboutWaiting(waiting)); return true; }
    const about = en && !routine(text) && parseRoutine(text, { lang });
    if (about) { const line = aboutRoutine(about, parse); if (line) { asked(); speakOut(line); return true; } }
    if (c) {
      if (c.do === 'again' && !O.lastAsk) return false;
      $('#ix-you').textContent = text;
      if (c.do === 'stop') { const r = stopTasks(); speakOut(r.kept ? 'Stopped for now. To end it for good, say cancel my timers.' : 'Stopped.'); }
      else if (c.do === 'pause') { tasks.pause(); speakOut('Paused. Say continue to go on.'); }
      else if (c.do === 'resume') { tasks.resume(); caption('Going on…'); }
      else if (c.do === 'skip') { tasks.skip(); caption('Skipped.'); }
      else if (c.do === 'status') speakOut(tasks.status());
      else if (c.do === 'more') start(parse(c.text) || once(c.text));
      else { const p = parse(O.lastAsk) || once(O.lastAsk); start(p.every || p.at ? p : { ...p, times: (p.times || 1) * c.times }); }
      return true;
    }
    const plan = parse(text);
    // While a step is being done, a click or some typing waits for its turn; the volume or the time does not.
    const queued = !plan && tasks.acting && parseOrders(text, { lang }) && once(text);
    if (!plan && !queued) { O.lastAsk = text; return false; }
    if (plan) O.lastAsk = text;
    $('#ix-you').textContent = text;
    start(plan || queued);
    return true;
  }
  // ---------- reminders and timers that wait, and routines: kept in a file by the app, so they are there after a restart ----------
  const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  function aboutWaiting(q) {
    const list = tasks.waiting;
    const told = (l) => l.map((j, i) => `${l.length > 1 ? `${i + 1}: ` : ''}${j.title}, ${j.when}`).join('. ');
    if (!list.length) return 'You have no reminders or timers.';
    if (q.do === 'list') return `You have ${many(list.length, 'reminder')}: ${told(list.slice(0, 8))}.${list.length > 8 ? ` And ${list.length - 8} more.` : ''}`;
    const newest = () => list.reduce((a, b) => (b.id > a.id ? b : a));
    const found = q.which === 'all' ? list : q.which === 'last' ? [newest()] : q.which === 'one' ? list : typeof q.which === 'number' ? list.slice(q.which - 1, q.which) : matchWaiting(list, q.about);
    if (!found.length) return `I found no reminder like that. You have: ${told(list.slice(0, 8))}.`;
    if (q.which !== 'all' && found.length > 1) return `Which one? ${told(found.slice(0, 8))}. Say cancel the reminder, and what it is about.`;
    tasks.cancel(found.map((j) => j.id));
    return found.length === 1 ? `Cancelled: ${found[0].title}, ${found[0].when}.` : `Cancelled all ${found.length}.`;
  }
  // '' when it is not about a routine after all.
  function aboutRoutine(q, parse) {
    const list = O.routines || [];
    const named = (name) => list.find((r) => nameKey(r.name) === nameKey(name));
    if (!O.routines && q.do !== 'tell') return 'One moment, I am still starting. Please say that again.';
    const store = (next) => { O.routines = next; api.liteSaved?.({ routines: next })?.catch?.(() => {}); };
    if (q.do === 'list') return list.length ? `You have ${many(list.length, 'routine')}: ${list.map((r) => r.name).join(', ')}.` : 'You have no routines yet. Say, for example: when I say start work, open Chrome and set the volume to 30.';
    if (q.do === 'tell') { const r = named(q.name); return r ? `${r.name}: ${r.text}.` : ''; }
    if (q.do === 'delete') { const r = named(q.name); if (!r) return `You have no routine called ${q.name}.`; store(list.filter((x) => x !== r)); return `Deleted the routine ${r.name}.`; }
    const text = q.do === 'saveLast' ? O.lastAsk : q.text;
    if (!text || (q.do === 'saveLast' && findRoutine(list, text))) return 'First ask me for the steps, then say: save that as a routine called, and a name.';
    if (nameTaken(q.name) || parseOrders(q.name) || instantCommand(q.name, { lang: 'en' })?.volume) return `I already use the words ${q.name} for something else. Please pick another name.`;
    if (!named(q.name) && list.length >= 50) return 'You have 50 routines. Please delete one first.';
    const was = named(q.name), steps = parse(text)?.steps.length || 1;
    store(withRoutine(list, { name: q.name, text }));
    return `${was ? 'Changed' : 'Saved'}. When you say ${q.name}, I will do ${steps === 1 ? 'this' : `these ${steps} steps`}: ${text}.`;
  }
  // Once, soon after the start: what was kept goes on, and what came meanwhile is told.
  async function recall() {
    for (let i = 0; i < 100 && S.lite === undefined; i++) await nap(100);
    if (!S.lite) return;
    const kept = await Promise.resolve(api.liteSaved?.({})).catch(() => null);
    if (!kept) return; // the file could not be read: it is not written over either
    O.routines = kept.routines || [];
    await nap(4000); // it greets first
    tasks.restore(kept.tasks);
    O.kept = true;
    tasks.keep(); // with anything asked in the meantime
  }
  recall();
  function stopTasks() { return tasks.stop(); }

  // The weather and the news: from a free public service (main/daily.js), said at once.
  function dailyAsk(text, { lang, st, say, fail, work }) {
    const fresh = (x, ms) => Boolean(x && Date.now() - x.at < ms);
    const asked = !st && fresh(O.askTown, 45_000) ? O.askTown : null; // it just asked which town you are in
    const town = parseHome(text, { lang }) || (asked && !canDoAtOnce(text) ? townOnly(text) : null);
    const weather = !town && parseWeather(text, { lang });
    const news = !town && !weather && parseNews(text, { lang, after: fresh(O.news, 600_000) });
    if (!town && !weather && !news) return false;
    O.askTown = null;
    $('#ix-you').textContent = text;
    if (news?.more) { const x = O.news.items[news.more - 1]; if (x) say(x.more || x.title); else fail('There is no story with that number.'); return true; }
    caption(town ? 'Finding it…' : news ? 'Getting the news…' : 'Checking the weather…');
    const ask = (q) => Promise.resolve(api.liteDaily(q));
    // The credit is shown, not said.
    const told = (r) => { say(r.say); if (r.credit) caption(`${r.say} (${r.credit})`); };
    work((town ? ask({ home: town }) : ask(weather ? { weather } : news.open ? { open: news.open } : { news: true })).then(async (r) => {
      if (r?.needTown) {
        if (st) { fail('Tell me your town first. Say: I live in, and its name.'); return; }
        O.askTown = { at: Date.now(), weather };
        say('Which town are you in?');
        if (!V.talk && S.voice?.installed) hearNext();
        return;
      }
      if (r?.error) { if (asked) O.askTown = { ...asked, at: Date.now() }; fail(r.error); return; } // a stray sound was taken for the town: it can be said again
      if (r?.items) O.news = { at: Date.now(), items: r.items };
      if (town && asked?.weather) { const w = await ask({ weather: asked.weather }); if (w?.say) { told(w); return; } }
      told(r);
    }).catch((err) => fail(errText(err))));
    return true;
  }
  // After a question of its own: it listens once, without its name.
  function hearNext() {
    const follow = () => { if (speaker.busy) { setTimeout(follow, 120); return; } if (!O.muted && !O.resting) listen((t) => { if (t && O.askTown) run(t); else scheduleWake(150); }); }; // answered by typing meanwhile: what it still hears is not an order
    stopWakeListening();
    setTimeout(follow, 300);
  }

  function atOnce(text) {
    if (!IX.open) return false;
    // In a list of steps only the answers are said, not "Opening..." for each one, and the list waits for the work.
    const st = O.step;
    const work = (p) => { if (st) st.work = p; return p; };
    const lang = S.settings.voiceLanguage;
    const say = (line) => { if (st) st.spoke = true; speakOut(line); };
    const doing = (line) => { if (st) caption(line); else say(line); };
    const fail = (line) => { if (st) { st.bad = line; caption(line); } else say(line); };
    const no = () => { if (st) { st.no = true; st.bad = 'Okay, I left it.'; } };
    const q = instantCommand(text, { lang });
    if (q) {
      $('#ix-you').textContent = text;
      caption(q.say);
      if (q.volume) for (let i = 0; i < (q.volume === 'mute' ? 1 : IS_WINDOWS ? 5 : 2); i++) api.shellVolume(q.volume).catch(() => {});
      if (q.volume !== 'mute' && S.voice?.installed && !(st && q.volume)) { if (st) st.spoke = true; speaker.say(q.say); }
      return true;
    }
    // A sum, a unit, thanks, who are you: answered at once, without the model.
    const qa = quickAnswer(text, { lang });
    if (qa) {
      $('#ix-you').textContent = text;
      say(qa);
      return true;
    }
    if (S.lite && dailyAsk(text, { lang, st, say, fail, work })) return true;
    // Your own files: counted, measured or opened at once, without the model.
    const local = S.lite && S.settings.fileAccess === 'full' && parseLocalAsk(text, { lang });
    if (local) {
      $('#ix-you').textContent = text;
      caption('Looking…');
      work(api.localAsk(local).then((line) => say(line)).catch((err) => fail(errText(err))));
      return true;
    }
    // The mouse, the keyboard, a window to a side or the other screen: a plain order is done at once ("scroll down", "click Save", "type hello").
    const steps = S.lite && parseOrders(text, { lang });
    if (steps) {
      $('#ix-you').textContent = text;
      caption('On it…');
      const go = (more) => api.liteControl({ steps, ...more }).then((r) => {
        if (r?.ok) { if (!st) caption('Done.'); return; } // seen on the screen: not said out loud
        if (r?.ask) {
          if (!S.voice?.installed) { api.liteControlEnd(); no(); fail(`I didn't ${r.ask}: that needs a yes, and I can't hear one without the voice.`); return; }
          return new Promise((done) => confirmAloud(`Should I ${r.ask}? Say yes to confirm, or no.`, () => done(go({ from: r.at, confirmed: true })), 'Okay, I left it.', () => { api.liteControlEnd(); no(); done(); }));
        }
        // A button or an app it can't find by that name: the model looks at the screen and works out what was meant.
        if (!r?.at && /control called|Several controls|No open window matches/.test(r?.error || '')) {
          V.wakeTurn = true;
          const sent = sendMessage(text, { spoken: true, orb: true });
          if (st) { st.spoke = true; return sent.then((m) => { if (!m?.ok) st.bad = m?.error || 'I could not do that.'; }); }
          scheduleWake(800);
          return;
        }
        if (st && r?.error === 'Stopped.') st.no = true;
        fail(r?.at ? `I got as far as step ${r.at}. ${r.error}` : r?.error || "That didn't work.");
      }).catch((err) => fail(errText(err)));
      work(go({}));
      return true;
    }
    // A level or a window, at once: "set the volume to 40", "minimize Chrome". A window that is not open says so; nothing goes to the model.
    const qc = parseQuickControl(text, { lang });
    // Closing an app can lose unsaved work, so it asks first and only a plain yes closes it (without a voice to ask with, the model's own approval card does it).
    if (qc && qc.action === 'close' && !S.voice?.installed) return false;
    if (qc && qc.action === 'close') {
      $('#ix-you').textContent = text;
      work(new Promise((done) => confirmAloud(`Should I close ${qc.window}? Say yes to confirm, or no.`, () => done(api.shellVoiceControl(qc).then(() => doing(qc.say)).catch(() => fail(`I couldn't find ${qc.window} open.`))), 'Okay, I left it open.', () => { no(); done(); })));
      return true;
    }
    if (qc) {
      $('#ix-you').textContent = text;
      work(api.shellVoiceControl(qc).then(() => doing(qc.say)).catch((err) => fail(qc.window ? `I couldn't find ${qc.window} open.` : errText(err))));
      return true;
    }
    // Background noises are ignored; only when asked does Scorpion listen to the room and say what it hears.
    if (ctx.listenToRoom && parseSoundCheck(text, { lang })) {
      $('#ix-you').textContent = text;
      say('Listening to the room for a few seconds.');
      ctx.listenToRoom().then((line) => say(line)).catch(() => say("I couldn't listen to the room."));
      return true;
    }
    // Scorpion turns its own switches: "turn off hand gestures", "enable face tracking", "turn the wake word on".
    const sw = ctx.applySwitch && parseSwitch(text, { lang });
    if (sw) {
      $('#ix-you').textContent = text;
      work(ctx.applySwitch(sw.key, sw.on).then((line) => doing(line)).catch((err) => { if (st) st.bad = errText(err); toast(errText(err), 'error'); }));
      return true;
    }
    // The orb and the humanoid are two forms of the same thing: "transform into the humanoid", "show me the orb".
    const lk = ctx.switchLook && parseLook(text, { lang });
    if (lk) {
      $('#ix-you').textContent = text;
      const same = (S.settings.orbLook === 'humanoid' ? 'humanoid' : 'classic') === lk.look;
      say(same ? lk.same : lk.say);
      if (!same) ctx.switchLook(lk.look).catch((err) => toast(errText(err), 'error'));
      return true;
    }
    // Scorpion's own music player: "play some jazz", "pause the music", "next song".
    const mu = parseMusic(text, { lang });
    if (mu) {
      $('#ix-you').textContent = text;
      work(api.musicRun(mu).then((line) => caption(line)).catch((err) => { if (st) st.bad = errText(err); toast(errText(err), 'error'); }));
      return true;
    }
    // Open an app, a screenshot, dark or light mode, the battery: at once too. An app that is not in the installed list goes to the model.
    const a = parseAction(text, { lang });
    if (!a) return false;
    if (a.open) {
      const app = bestApp(a.open, O.appList);
      if (!app) return false;
      $('#ix-you').textContent = text;
      say(`Opening ${app.name}.`);
      api.shellLaunch({ id: app.id, name: app.name }).catch((err) => toast(errText(err), 'error'));
      return true;
    }
    $('#ix-you').textContent = text;
    if (a.intent) { doing(a.say); work(api.intentRun(a.intent).catch((err) => { if (st) st.bad = errText(err); toast(errText(err), 'error'); })); return true; }
    if (a.battery) {
      work(api.shellTray().then((t) => say(typeof t?.battery === 'number' ? `The battery is at ${t.battery} percent${t.charging ? ', charging' : ''}.` : 'This computer has no battery.')).catch(() => fail("I can't read the battery.")));
      return true;
    }
    return false;
  }
  function handleSpoken(text) {
    if (!IX.open) return false;
    if (instant(text)) return true;
    // "Switch to preview", "build mode": Scorpion's own places that only the person switches, so they never go to the model.
    const own = !O.approval && !S.lite && ctx.runIntent && matchSpoken(text, intentsFor(PLATFORM).filter((i) => i.id === 'preview' || i.id.startsWith('mode-')));
    if (own) { $('#ix-you').textContent = text; caption(own.label); ctx.runIntent(own); return true; }
    if (voiceOnly()) return false; // everything said is a question for Scorpion: no opening apps or running intents
    if (O.approval) { answer(O.approval.risky ? parseConfirm(text) : parseYesNo(text)); return true; }
    const m = matchShortcut(text, items());
    if (!m) {
      // Anything else Scorpion does in one step ("open Wi-Fi settings", "lock the screen").
      const it = ctx.runIntent && matchSpoken(text, intentsFor(PLATFORM, { live: Boolean(S.live) }));
      if (!it) return false;
      $('#ix-you').textContent = text;
      caption(it.label);
      ctx.runIntent(it);
      return true;
    }
    $('#ix-you').textContent = text;
    if (m.back) goBack(); else activate(m.item);
    return true;
  }

  // Camera gestures (gestures.js): point, tap to pick, swipe, push to go back.
  // The camera covers the middle of what a hand can reach, so it is stretched
  // a little to reach the edges of the view.
  // Hand positions (0..1 across the mirrored camera) on the orb's screen,
  // stretched so a hand in the middle of the camera reaches the edges. The
  // drawn fingertip and the orb's pointer use the same mapping.
  // With the hand as the mouse it is 1.7, as for the real pointer (main.js).
  const reach = () => (ctx.handIsMouse?.() ? 1.7 : 1.9);
  const toView = (p) => [Math.max(-1, Math.min(1, (p.x - 0.5) * reach())), Math.max(-1, Math.min(1, -(p.y - 0.5) * reach()))];
  const DWELL_MS = 1200;

  // Returns which of the orb's own motions it used (an app, a place, or a
  // zoom aimed at a shortcut takes them).
  // The gestures that mean the same everywhere in the orb: a held fist pauses
  // or resumes the hands (so a resting hand does nothing); sweeps, push,
  // thumbs, signs and a still palm. False while paused.
  function handleGlobals(r) {
    if (r.hold === 'fist') togglePause();
    if (O.handsPaused) return false;
    if (r.swipe === 'up') { flash(ot('home')); goHome(); }
    else if (r.swipe === 'down') { flash(ot('apps')); activate(PLACES.find((p) => p.id === 'apps') || PLACES[0]); }
    else if (r.swipe) { flash(r.swipe === 'left' ? ot('prev') : ot('next')); swipe(r.swipe); }
    if (r.push) { flash(ot('back')); goBack(); }
    if (r.thumb) thumb(r.thumb);
    if (r.sign === 'three') { const files = PLACES.find((p) => p.id === 'files'); if (files) { flash(ot('files')); activate(files); } }
    if (r.sign === 'shaka') { flash(V.talk ? ot('stopTalking') : ot('talk')); $('#ix-talk').click(); }
    if (r.hold === 'palm') { flash(ot('stop')); speaker.stop(); toggleGuide(false); }
    return true;
  }
  function togglePause() { O.handsPaused = !O.handsPaused; flash(O.handsPaused ? ot('handsPaused') : ot('handsOn')); }

  function handleGesture(r) {
    if (!IX.orb) return {};
    // The humanoid answers the hands: an open palm shown after none was a hello, a thumbs-up a nod.
    // A closed hand thrown forward swaps the orb and the humanoid, as many times as you like.
    if (r.throw && !O.handsPaused && !O.away && ctx.switchLook) {
      flash(S.settings.orbLook === 'humanoid' ? ot('toOrb') : ot('toHumanoid'));
      ctx.switchLook(S.settings.orbLook === 'humanoid' ? 'classic' : 'humanoid').catch(() => {});
    }
    if (IX.orb.react) {
      const at = performance.now();
      if (r.pose === 'open' && !O.openSeen && at - (O.lastWave || 0) > 6000) { O.lastWave = at; IX.orb.react('wave'); }
      O.openSeen = r.pose === 'open';
      if (r.thumb === 'up') IX.orb.react('nod');
    }
    if (!handleGlobals(r)) return { rotate: true, zoom: true };
    if (O.away) return ctx.pageGestures?.(r) || { rotate: true, zoom: true }; // a place is open over the orb
    return O.framed ? appGesture(r) : orbGesture(r);
  }

  // On the orb: point at a shortcut (hold to open it), tap or "zoom in" to
  // open it, both hands spread while aiming at one fly into it, two fingers
  // turn the rings.
  function orbGesture(r) {
    const now = performance.now();
    if (r.pointer) {
      const id = IX.orb.pointAt(...toView(r.pointer));
      if (id) O.lastHover = { id, at: now };
      // Dwell: keep pointing at the same shortcut to open it.
      if (id && O.dwell?.id === id) {
        O.dwellProgress = Math.min(1, (now - O.dwell.since) / DWELL_MS);
        if (O.dwellProgress >= 1 && !O.dwell.done) {
          O.dwell.done = true;
          const item = items().find((i) => i.id === id);
          if (item) { flash(item.label); activate(item); }
        }
      } else { O.dwell = id ? { id, since: now } : null; O.dwellProgress = 0; }
    } else if (r.pose && r.pose !== 'point') { IX.orb.pointAt(null); O.dwell = null; O.dwellProgress = 0; }
    const pick = r.tap || r.bloom;
    if (pick) {
      const id = IX.orb.pick(...toView(pick));
      const item = id && items().find((i) => i.id === id);
      if (item) { flash(r.bloom ? ot('zoomInto', { x: item.label }) : item.label); activate(item); }
    }
    if (r.scroll) IX.orb.spinRings(r.scroll * 0.25);
    // Both hands, spreading, right after pointing at a shortcut: fly into it
    // and open it. Without a shortcut aimed at, it zooms the orb.
    if (r.mode === 'zoom') {
      O.zoomIn ??= { target: O.lastHover && now - O.lastHover.at < 2500 ? O.lastHover.id : null, acc: 0 };
      if (O.zoomIn.target && r.zoom) {
        O.zoomIn.acc += -Math.log(r.zoom);
        if (O.zoomIn.acc < -0.25) { O.zoomIn.target = null; IX.orb.zoomToward(null); return {}; }
        IX.orb.zoomToward(O.zoomIn.target, Math.max(0, O.zoomIn.acc / 0.5));
        if (O.zoomIn.acc >= 0.5) {
          const item = items().find((i) => i.id === O.zoomIn.target);
          O.zoomIn.target = null;
          if (item) { flash(ot('zoomInto', { x: item.label })); activate(item); }
          setTimeout(() => IX.orb?.zoomToward(null), 400);
        }
      }
      return O.zoomIn.target ? { zoom: true } : {};
    }
    if (O.zoomIn) { if (O.zoomIn.target) IX.orb.zoomToward(null); O.zoomIn = null; }
    return {};
  }

  // Inside an app: the air mouse. Point to move the pointer, tap to click,
  // "zoom in" (fist, then open) to double-click, middle-finger tap to right-click, pinch
  // and move to drag, two fingers to scroll, both hands to zoom the app.
  function appGesture(r) {
    moveCursor(null);
    const send = (cmd) => api.orbMouse(cmd).catch(() => {});
    // Every frame's move (orb-frame.js sends only the newest one waiting).
    if (r.pointer && performance.now() - (O.lastMove || 0) > 12) { O.lastMove = performance.now(); send({ move: r.pointer }); }
    if (r.tap) { flash(ot('click')); send({ click: 'left', at: r.tap }); }
    if (r.rightTap) { flash(ot('rightClick')); send({ click: 'right', at: r.rightTap }); }
    if (r.bloom) { flash(ot('open')); send({ click: 'double', at: r.bloom }); }
    if (r.drag) send({ drag: r.drag.phase, at: r.drag });
    if (r.scroll) {
      O.wheel = (O.wheel || 0) + r.scroll;
      const n = Math.trunc(O.wheel);
      if (n) { O.wheel -= n; send({ wheel: n }); }
    }
    if (r.zoom) {
      // Spreading the hands (factor below 1) zooms the app in: Ctrl + wheel.
      O.zoomAcc = (O.zoomAcc || 0) - Math.log(r.zoom) * 8;
      const n = Math.trunc(O.zoomAcc);
      if (n) { O.zoomAcc -= n; flash(n > 0 ? ot('zoomIn') : ot('zoomOut')); send({ wheel: n, ctrl: true }); }
    }
    return { rotate: true, zoom: true };
  }

  // Thumb up or down: the answer to a question; otherwise start or stop talking.
  function thumb(dir) {
    if (O.approval) { flash(dir === 'up' ? ot('yes') : ot('no')); answer(dir === 'up'); return; }
    if (dir === 'up' && !V.talk) { flash(ot('talk')); $('#ix-talk').click(); }
    else if (dir === 'down' && (V.talk || speaker.busy)) { flash(ot('stop')); if (V.talk) $('#ix-talk').click(); else speaker.stop(); }
  }

  // Home: everything back to the orb (apps wait, minimized).
  async function goHome() {
    returnToOrb();
    if (O.framed) await appAction('minimizeAll');
    IX.orb?.resetView();
    caption(ot('home'));
  }

  function toggleGuide(on) {
    const el = $('#ix-guide');
    el.classList.toggle('hidden', on === undefined ? !el.classList.contains('hidden') : !on);
  }

  function flash(text) {
    const el = $('#ix-gesture-flash');
    if (!el) return;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(O.flashTimer);
    O.flashTimer = setTimeout(() => el.classList.remove('on'), 900);
  }

  function moveCursor(x, y) {
    const c = $('#ix-pointer');
    if (x == null) { c.classList.add('hidden'); return; }
    c.classList.remove('hidden');
    c.style.left = `${((x + 1) / 2) * 100}%`;
    c.style.top = `${((1 - y) / 2) * 100}%`;
  }

  // Mouse: hover highlights, a click (not a drag) picks.
  function wireMouse() {
    const stage = $('#ix-stage');
    const at = (e) => { const r = stage.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)]; };
    let down = null;
    stage.addEventListener('pointermove', (e) => { const id = IX.orb?.pointAt(...at(e)); stage.style.cursor = id ? 'pointer' : ''; });
    stage.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    stage.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const id = IX.orb?.pick(...at(e));
      if (id) activate(items().find((i) => i.id === id));
    });
  }

  // ---------- spoken approvals ----------
  function onApproval(ev) {
    if (!IX.open) return;
    returnToOrb();
    stopWakeListening(); // the microphone is needed for the answer
    O.approval = ev;
    const what = ev.name === 'run_command' ? `run the command ${ev.summary}` : ev.summary || ev.name;
    $('#ix-approval-text').textContent = `Should I ${lowerFirst(what)}?`;
    $('#ix-approval').classList.remove('hidden');
    renderInteract();
    if (!S.voice?.installed) return;
    O.tries = 0;
    // A risky one (it can lose work or cut you off): what was heard is read back, only a plain yes goes ahead, and silence or a muddle cancels.
    if (ev.risky) {
      const heard = String($('#ix-you').textContent || '').trim().slice(0, 90);
      askAloud(`${heard ? `I heard: ${heard}. ` : ''}Should I ${lowerFirst(what)}? Say yes to confirm, or no.`, { strict: true });
      return;
    }
    askAloud(`Should I ${lowerFirst(what)}? Say yes or no.`);
  }

  function askAloud(question, { strict = false } = {}) {
    if (tasks.acting) freeMic();
    O.asking = true;
    speaker.say(question);
    // Strict: no answer within 25 seconds cancels it.
    clearTimeout(O.askTimer);
    if (strict) O.askTimer = setTimeout(() => { if (O.approval) { speaker.say('No answer, so I cancelled it.'); answer(false); } }, 25000);
    const wait = () => {
      if (!O.approval) { O.asking = false; return; }
      if (!O.asking) return; // put to sleep: asked again on waking
      if (speaker.busy || V.transcribing || V.starting) { setTimeout(wait, 150); return; }
      if (O.wakeListening || V.onText) { setTimeout(wait, 150); return; } // the microphone is busy
      listen((text) => {
        if (!O.approval) return;
        const yes = strict ? parseConfirm(text) : parseYesNo(text);
        if (yes === null && O.tries++ < 1) { askAloud(strict ? 'Please say yes to confirm, or no.' : 'Please say yes or no.', { strict }); return; }
        O.asking = false;
        if (yes !== null) answer(yes);
        else if (strict) { speaker.say("I wasn't sure, so I cancelled it."); answer(false); }
      });
    };
    setTimeout(wait, 200);
  }

  // A one-off spoken question for an instant command ("close Chrome"): only a plain yes runs it; no, silence or a muddle leaves things as they are.
  function confirmAloud(question, run, no = 'Okay, I left it open.', left = () => {}) {
    if (tasks.acting) freeMic();
    O.asking = true;
    speaker.say(question);
    const wait = () => {
      if (!O.asking) { left(); return; } // put to sleep meanwhile
      if (speaker.busy || V.transcribing || V.starting || O.wakeListening || V.onText) { setTimeout(wait, 150); return; }
      listen((heard) => {
        O.asking = false;
        if (parseConfirm(heard) === true) run(); else { left(); say(no); }
      });
    };
    setTimeout(wait, 200);
  }

  function answer(yes) {
    const ev = O.approval;
    if (!ev || yes === null) return;
    api.approve({ id: ev.id, approved: yes });
    S.pending.delete(ev.id);
    clearApproval();
    caption(yes ? ot('ok') : ot('cancelled'));
  }

  function clearApproval(id) {
    if (id && O.approval?.id !== id) return;
    clearTimeout(O.askTimer);
    O.approval = null;
    O.asking = false;
    $('#ix-approval').classList.add('hidden');
    renderInteract();
  }

  // ---------- PC events ----------
  function onPcEvent(ev) {
    if (!IX.open) return;
    IX.orb?.pulse(ev.level);
    const box = $('#ix-event');
    box.textContent = ev.text;
    box.dataset.level = ev.level;
    box.classList.remove('hidden');
    clearTimeout(O.eventTimer);
    O.eventTimer = setTimeout(() => box.classList.add('hidden'), 8000);
    const busy = speaker.busy || V.transcribing || voiceBusy() || O.approval;
    if (S.settings.orbSpeakEvents && S.voice?.installed && !busy) speaker.say(ev.text);
  }

  // ---------- greeting at sign-in ----------
  function greetAtSignIn() {
    if (!S.faces?.installed || S.settings.orbGreet === false) return;
    FX.greetOnce = (person) => {
      const lang = (S.settings.voiceLanguage || 'en').toLowerCase();
      const hello = lang === 'en' ? `${GREET_BY_TIME()}, ${person.name}.` : null;
      caption(hello || `${person.name}`);
      return hello;
    };
    startFace();
    // The camera is only for the greeting: off again after a while.
    clearTimeout(O.greetTimer);
    O.greetTimer = setTimeout(() => { if (FX.greetOnce) { FX.greetOnce = null; stopFace(); } }, 30_000);
  }
  // Called by Interact once the greeting was said.
  function greeted() {
    clearTimeout(O.greetTimer);
    O.greetTimer = setTimeout(() => stopFace(), 2500);
  }

  // ---------- the wake word ----------
  // While it's on, Scorpion listens for speech; each thing said is
  // transcribed on this computer and only acted on if it starts with
  // "Scorpion". Nothing is recorded or kept.
  // Out of sight (IX.quiet: the floating voice), the microphone is only open for it when the wake word itself is on.
  const wakeOn = () => Boolean(IX.open && !O.muted && !O.resting && (S.settings.wakeWord || (voiceOnly() && !IX.quiet)) && S.voice?.installed);
  function scheduleWake(ms = 400) {
    clearTimeout(O.wakeTimer);
    if (wakeOn()) O.wakeTimer = setTimeout(wakeTick, ms);
  }
  async function wakeTick() {
    if (!wakeOn()) return;
    const busy = V.talk || V.dictating || V.starting || V.onText || V.transcribing || speaker.busy || O.approval || O.asking || (voiceBusy() && !tasks.working); // "Scorpion, stop" is heard while it works through your steps
    if (busy) { scheduleWake(700); return; }
    O.wakeListening = true;
    renderInteract();
    await listen((text) => {
      O.wakeListening = false;
      const w = parseWake(text);
      if (!w) { scheduleWake(150); return; }
      if (w.command) { run((S.lite && afterWake(text)) || w.command); return; }
      called();
    });
    // The microphone could not start (the reason was shown): stop trying.
    if (O.wakeListening && !ctx.recorder.active && !V.transcribing) { O.wakeListening = false; V.onText = null; renderInteract(); }
  }
  function stopWakeListening() {
    clearTimeout(O.wakeTimer);
    if (!O.wakeListening) return;
    O.wakeListening = false;
    V.onText = null;
    ctx.recorder.stop();
    renderInteract();
  }
  // Two claps or a finger snap: the same as hearing its name, if it is not already busy. The humanoid sways its head hello.
  function wakeBySound(how) {
    if (!IX.open || O.away || O.muted || O.resting || S.settings.wakeSounds === false) return;
    const busy = V.talk || V.dictating || V.starting || V.transcribing || speaker.busy || O.approval || O.asking || voiceBusy() || (ctx.recorder.active && !O.wakeListening);
    if (busy) return;
    IX.orb?.react?.('wave');
    called(how);
  }
  // Called by name alone: a greeting, then it listens for the request.
  function called() {
    stopWakeListening();
    if (speaker.busy) speaker.stop();
    const hello = callGreeting({ lang: S.settings.voiceLanguage });
    $('#ix-you').textContent = 'Scorpion';
    caption(hello);
    speaker.say(hello);
    const follow = () => {
      if (speaker.busy) { setTimeout(follow, 120); return; }
      listen((cmd) => { if (cmd) run(cmd); else scheduleWake(150); });
    };
    setTimeout(follow, 150);
  }
  function run(text) {
    if (handleSpoken(text)) { scheduleWake(600); return; }
    V.wakeTurn = true; // the reply is spoken
    sendMessage(text, { spoken: true, orb: true });
    scheduleWake(800);
  }
  // Hold the orb for 3 seconds (app.js): it stops listening altogether (the conversation, the wake word and the clap) until held again.
  // A tap still talks to it by hand. Not kept across a restart: it always starts listening.
  // auto: it stopped by itself (Settings → Voice, shared/auto-stop.js); then a tap wakes it too.
  function toggleMute({ auto = false } = {}) {
    O.muted = !O.muted;
    O.autoStopped = O.muted && auto;
    document.body.classList.toggle('orb-muted', O.muted);
    document.body.classList.toggle('orb-autostop', O.autoStopped);
    if (O.muted) {
      if (!auto) stopTasks(); // put to sleep by hand: nothing goes on by itself
      stopWakeListening();
      quieten();
    } else wakeAgain();
    return O.muted;
  }
  // Asleep: no talking, no listening, no question left hanging (one that waits for a yes is asked again on waking).
  function quieten() {
    clearTimeout(O.wakeTimer);
    O.asking = false;
    O.wakeListening = false;
    ctx.hush?.();
    renderInteract();
  }
  function wakeAgain() {
    if (O.muted || O.resting) return;
    O.asking = false;
    if (O.approval) onApproval(O.approval);
    scheduleWake(300);
  }
  // The computer sleeps, is locked or has its screen off (app.js: setResting). An orb that was already asleep stays asleep afterwards.
  function rest(on) {
    O.resting = Boolean(on);
    if (O.resting) { stopWakeListening(); quieten(); } else wakeAgain();
  }
  // The floating voice came or went: the same rules, looked at again, and the apps' panel with them.
  function floated() {
    if (O.wakeListening && !wakeOn()) stopWakeListening(); else scheduleWake(600);
    if (!IX.open || !IS_WINDOWS) return;
    if (IX.floating) api.orbFrame({ panel: null }).catch(() => {}); else sendPanel();
  }
  async function toggleWake(want) {
    const on = typeof want === 'boolean' ? want : !S.settings.wakeWord;
    if (on && !S.voice?.installed) { toast('The wake word needs the voice download first: Settings → Voice → Install.'); renderWake(); return; }
    S.settings = await api.updateSettings({ wakeWord: on });
    renderWake();
    if (on) { toast('Wake word on. Say "Scorpion" and then what you want.'); scheduleWake(200); }
    else stopWakeListening();
  }
  function renderWake() {
    applyVoiceOnly();
    const b = $('#orb-wake');
    if (b) b.checked = Boolean(S.settings.wakeWord);
  }

  // ---------- open / close ----------
  function onOpen({ desktop = false, signin = false } = {}) {
    O.desktop = desktop;
    O.away = false;
    $('#interact').classList.toggle('ix-desktop', desktop);
    showShortcuts();
    refreshWindows();
    clearInterval(O.pollTimer);
    if (IS_WINDOWS) O.pollTimer = setInterval(refreshWindows, 2500);
    api.pcEvents(true).catch(() => {});
    api.shellApps?.().then((list) => { O.appList = Array.isArray(list) ? list : []; }).catch(() => {}); // for "open Safari": answered at once
    sendPanel();
    renderWake();
    scheduleWake(800);
    if (signin) greetAtSignIn();
  }
  function onClose() {
    hidePage(); // the Scorpion window goes back where it was
    clearInterval(O.pollTimer);
    stopWakeListening();
    O.away = false;
    O.desktop = false;
    $('#interact').classList.remove('ix-desktop');
    toggleGuide(false);
    clearApproval();
    api.pcEvents(false).catch(() => {});
    if (IS_WINDOWS) api.orbFrame({ panel: null }).catch(() => {}); // apps get their windows back
    onFrameChanged(null);
    $('#interact').classList.remove('ix-framed');
    O.tiles.items = ['orb'];
    O.tiles.weights = null;
    O.tiles.apps.clear();
    for (const el of O.tiles.els.values()) el.remove();
    O.tiles.els.clear();
    $('#ix-tiles').classList.add('hidden');
    IX.orb?.setTile(null);
  }

  // Extra looks for the orb: waiting for the user's answer, or working on the PC.
  function state() {
    if (O.approval) return 'waiting';
    const msg = orbThread()?.messages.at(-1);
    const running = voiceBusy();
    if (running && msg?.blocks?.some((b) => b.type === 'tool' && b.status === 'running')) return 'acting';
    return null;
  }

  $('#ix-approval-yes').onclick = () => answer(true);
  // The guide is not a button on the screen; ? or H opens it.
  $('#ix-guide-close').onclick = () => toggleGuide(false);
  wireTiles();
  wireTitle();
  api.onFrameChanged?.(onFrameChanged);
  window.addEventListener('resize', () => { clearTimeout(O.resizeTimer); O.resizeTimer = setTimeout(sendPanel, 200); });
  $('#ix-approval-no').onclick = () => answer(false);
  $('#orb-wake').onchange = (e) => toggleWake(e.target.checked);
  wireMouse();
  // The orb as the desktop (Scorpion OS, or the Windows desktop): right-clicking its empty screen opens the desktop's menu, as on any
  // desktop (New, the Desktop folder, Desktop background…). Not over things that have a menu or a click of their own.
  $('#interact').addEventListener('contextmenu', (e) => {
    if (!O.desktop || O.away || !IX.open) return;
    if (e.target.closest('input, textarea, select, button, a, [contenteditable], .ix-tile:not(.ix-tile-orb), .ix-taskbar, .ix-approval, .ix-guide, .ix-facecam, .ix-cam, .ix-captions')) return;
    e.preventDefault();
    api.shellMenu?.({ kind: 'desktop' })?.catch?.(() => {});
  });
  api.onPcEvent?.(onPcEvent);
  // The orb looks calmer while another window is in front (less graphics work).
  window.addEventListener('blur', () => { if (O.desktop) IX.orb?.setFrameCap(ctx.orbFps?.('away') ?? 12); });
  window.addEventListener('focus', () => IX.orb?.setFrameCap(ctx.orbFps?.('on') ?? 60));

  return {
    onOpen, onClose, floated, wakeOn, state, handleSpoken, instant, handleGesture, onApproval, clearApproval, returnToOrb, greeted, scheduleWake, stopWake: stopWakeListening, leave: leaveOrb,
    stopTasks, get working() { return tasks.working; }, get acting() { return tasks.acting; },
    toggleGuide, goHome, handleGlobals, togglePause, toggleWake, wakeBySound, toggleMute, rest, get resting() { return Boolean(O.resting); }, get muted() { return Boolean(O.muted); }, get autoStopped() { return Boolean(O.autoStopped); },
    // For the taskbar on the orb's screen: a place (Apps, Files) over the orb, a window into a tile of the orb, the stage.
    openFolder: (dir) => leaveOrb(() => (desktopUi ? desktopUi.showFiles(dir) : api.shellLinkOpen(dir))),
    place: (id) => { const p = PLACES.find((x) => x.id === id); if (p) activate(p); else leaveOrb(() => setView('home')); },
    openWindow: (w) => { if (O.tiles.items.includes(String(w.hwnd))) appAction('focus', String(w.hwnd)); else activate({ kind: 'window', hwnd: w.hwnd, label: w.title }); },
    sendPanel,
    closePage: hidePage,
    get pageOpen() { return pageOpen(); },
    // Settings changed (the orb's bubbles among them): the rings follow.
    refreshShortcuts: () => { if (IX.open) { showShortcuts(); relayout(); } },
    applyVoiceOnly,
    get voiceOnly() { return voiceOnly(); },
    get paused() { return Boolean(O.handsPaused); },
    get wakeListening() { return O.wakeListening; },
    get desktop() { return O.desktop; },
    get framed() { return Boolean(O.framed); },
    get away() { return O.away; },
  };
}
