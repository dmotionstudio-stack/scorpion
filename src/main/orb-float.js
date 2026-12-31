// The floating voice (Settings → General → Orb). While Scorpion is minimized or in the tray (on Scorpion OS: while apps cover the
// desktop), a small orb floats over the other apps: click it to talk, drag it, wheel it bigger or smaller. A card beside it shows what
// was said, the answer, and asks for a yes when one is needed. Both only mirror Scorpion's own window, which keeps doing the listening
// and answering (app.js: the floating voice) and reports here what it does.
//
// Two windows, not one, so that the card coming and going never moves the orb, and the free space around them stays clickable.
import { CARD, barBounds, cardAbove, cardBounds, floatBounds, floatResized } from '../shared/orb-float.js';

const TITLE = 'Scorpion voice'; // Scorpion OS keeps windows with this title on top (labwc rc.xml)

// desktop: Scorpion OS's desktop assistant: a bar at the bottom centre instead of the orb, typed into (so it takes the keyboard), with
// its words and panel just above it. It stays where it is: no dragging or resizing. lift(): how far up, to clear the taskbar.
export function createOrbFloat({ getCollapsed = () => false, saveCollapsed = () => {}, BrowserWindow, screen, preload, getSaved, save, onMode, desktop = false, zoom = () => 1, lift = () => 0, mirrors = () => [] }) {
  let orb = null;
  let card = null;
  let on = false; // Scorpion is away: its window was told to go on with the voice
  let told = 'false|true';
  let last = null; // what Scorpion's window reported last
  let panel = false; // the assistant's panel is open (desktop only)
  let cardHeight = 0; // what the card's page needs; 0: nothing to show
  let saveTimer = 0;

  const alive = (w) => Boolean(w && !w.isDestroyed());
  const areaOf = (b) => screen.getDisplayMatching(b).workArea;

  let collapsed = desktop && Boolean(getCollapsed()); // the bar, put away behind its handle
  const state = (r) => ({ ...r, desktop, panel, collapsed });
  const tell = () => { for (const w of [orb, card, ...mirrors()]) if (last && alive(w) && !w.webContents.isLoading()) w.webContents.send('float:state', state(last)); };
  function make(page, title, size, focusable = false) {
    const w = new BrowserWindow({
      ...size, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, focusable, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', title,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // a click on it does not bring Scorpion forward
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    if (process.platform === 'darwin') w.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
    w.webContents.on('did-finish-load', () => { if (desktop && !w.isDestroyed()) w.webContents.setZoomFactor?.(k()); if (last && !w.isDestroyed()) w.webContents.send('float:state', state(last)); });
    w.loadURL(`scorpion://app/${page}`).catch(() => {});
    return w;
  }

  // Scorpion OS: the pages are zoomed by the interface size, so the windows are that much bigger: placed in the pages' own
  // pixels, then multiplied.
  const k = () => (desktop ? Math.max(1, Number(zoom()) || 1) : 1);
  const scaled = (b, f) => ({ x: Math.round(b.x * f), y: Math.round(b.y * f), width: Math.round(b.width * f), height: Math.round(b.height * f) });
  function startBounds() {
    if (desktop) return scaled(barBounds(scaled(screen.getPrimaryDisplay().bounds, 1 / k()), lift(), collapsed), k()); // the whole screen: the work area stops above the bar
    const saved = getSaved() || null;
    const at = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? screen.getDisplayNearestPoint({ x: Math.round(saved.x), y: Math.round(saved.y) }) : screen.getPrimaryDisplay();
    return floatBounds(at.workArea, saved);
  }
  function remember() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (alive(orb)) { const b = orb.getBounds(); save({ x: b.x, y: b.y, size: b.width }); } }, 500);
  }
  function placeCard() {
    if (!alive(card)) return;
    if (!on || !cardHeight || !alive(orb) || !orb.isVisible()) { if (card.isVisible()) card.hide(); return; }
    const b = orb.getBounds();
    card.setBounds(desktop ? scaled(cardAbove(scaled(b, 1 / k()), cardHeight, scaled(areaOf(b), 1 / k())), k()) : cardBounds(b, cardHeight, areaOf(b)));
    if (!card.isVisible()) { card.showInactive(); card.moveTop(); if (panel) card.focus(); placeAgain(placeCard); } // the panel is typed into
  }
  // On Linux the window manager places a new window itself (labwc cascades them); a move asked for once it is on
  // screen is honoured, so it is asked again (as the rail does, shell.js).
  function placeAgain(move) {
    if (process.platform !== 'linux') return;
    for (const ms of [150, 600, 1500, 4000]) setTimeout(move, ms);
  }
  // Scorpion OS's bar stays at the bottom. labwc puts a window that changed size in the middle of the screen, and a
  // move to where Chromium thinks it already is isn't sent at all: so it is moved a pixel off first.
  let strays = 0;
  let strayTimer = null;
  function placeBar() {
    if (!alive(orb)) return;
    const at = startBounds();
    if (process.platform === 'linux') orb.setBounds({ ...at, y: at.y - 1 });
    orb.setBounds(at);
    placeCard();
  }
  function dock() {
    strays = 0;
    placeBar();
    placeAgain(placeBar);
  }
  // Moved by the window manager afterwards: put back (a few times at most, so the two never chase each other).
  function strayed() {
    clearTimeout(strayTimer);
    strayTimer = setTimeout(() => {
      if (!alive(orb) || strays >= 5) return;
      const at = startBounds();
      const now = orb.getBounds();
      if (Math.abs(now.x - at.x) <= 2 && Math.abs(now.y - at.y) <= 2) return;
      strays += 1;
      placeBar();
    }, 400);
  }
  // Scorpion OS: a click outside the assistant's panel closes it (not one on the bar, whose own button opens and closes it).
  function away() {
    setTimeout(() => { if (panel && ![orb, card].some((w) => alive(w) && w.isFocused?.())) { panel = false; tell(); } }, 150);
  }
  function show() {
    if (!alive(orb)) { orb = make(desktop ? 'orb-float.html?bar' : 'orb-float.html', TITLE, startBounds(), desktop); orb.on('closed', () => { orb = null; }); if (desktop) { orb.on('blur', away); orb.on('move', strayed); orb.on('resize', strayed); } }
    if (!alive(card)) { card = make('orb-float.html?card', `${TITLE} card`, { width: CARD.width, height: CARD.minHeight }, desktop); card.on('closed', () => { card = null; }); if (desktop) card.on('blur', away); }
    if (!orb.isVisible()) {
      if (desktop) { orb.showInactive(); orb.moveTop(); dock(); return; }
      const at = startBounds();
      orb.setBounds(at); orb.showInactive(); orb.moveTop();
      placeAgain(() => { if (alive(orb)) { orb.setBounds(at); placeCard(); } });
    }
  }
  // Closed rather than hidden: nothing of it stays in memory while Scorpion itself is open.
  function close() {
    last = null;
    cardHeight = 0;
    panel = false;
    for (const w of [orb, card]) if (alive(w)) w.destroy();
  }

  return {
    get on() { return on; },
    // Scorpion went away (on) or not (any more). hidden: its window cannot be seen (minimized, in the tray). Its window is told, and
    // answers with report(). again: it was loaded anew.
    set(next, { hidden = false, again = false } = {}) {
      on = Boolean(next);
      if (!on) close();
      const key = `${on}|${!hidden}`;
      if (key === told && !(again && (on || hidden))) return;
      told = key;
      onMode({ on, hidden });
    },
    // { on, state, level, accent, label, you, reply, ask, … }: on false when there is no voice to float (not installed, locked).
    report(r = {}) {
      if (!on) return false;
      if (!r.on) { close(); return true; }
      const changed = last && last.state !== r.state;
      last = r;
      show();
      if (changed) orb.moveTop(); // another window that also stays on top may have come over it
      tell();
      return true;
    },
    // Another view of the voice (the Orb app) has just loaded: what is being said now.
    catchUp() { tell(); },
    // Puts the bar away behind its handle, or brings it back. The window shrinks with it, so clicks beside the handle reach the desktop.
    collapse(next) {
      if (!desktop || !alive(orb)) return false;
      collapsed = Boolean(next);
      saveCollapsed(collapsed);
      if (collapsed) panel = false;
      tell();
      // Collapsing waits for the bar to slide out; extending makes the room first.
      const fit = () => { if (alive(orb)) dock(); };
      if (collapsed) setTimeout(fit, 280); else fit();
      return true;
    },
    // Opens or closes the assistant's panel (open: which; left out, the other one).
    panel(open) {
      if (!desktop || !on) return false;
      panel = typeof open === 'boolean' ? open : !panel;
      tell();
      if (panel && alive(card) && card.isVisible()) card.focus();
      return panel;
    },
    move({ dx, dy } = {}) {
      if (!alive(orb) || desktop) return false;
      const b = orb.getBounds();
      const next = { ...b, x: b.x + Math.round(Number(dx) || 0), y: b.y + Math.round(Number(dy) || 0) };
      orb.setBounds(floatBounds(areaOf(next), { x: next.x, y: next.y, size: b.width }));
      placeCard();
      remember();
      return true;
    },
    resize(factor) {
      if (!alive(orb) || desktop) return false;
      const b = orb.getBounds();
      orb.setBounds(floatResized(b, factor, areaOf(b)));
      placeCard();
      remember();
      return true;
    },
    // The card's page measured its words: this high (0: nothing to show).
    card(height) { cardHeight = Math.max(0, Number(height) || 0); placeCard(); return true; },
    // A screen was added, removed or changed: both stay on it.
    keep() { if (!alive(orb) || !orb.isVisible()) return; if (desktop) dock(); else { orb.setBounds(startBounds()); placeCard(); } },
    stop() { clearTimeout(saveTimer); clearTimeout(strayTimer); on = false; close(); },
  };
}
