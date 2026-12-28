// The floating voice (Settings → General → Orb). While Scorpion is minimized or in the tray (on Scorpion OS: while apps cover the
// desktop), a small orb floats over the other apps: click it to talk, drag it, wheel it bigger or smaller. A card beside it shows what
// was said, the answer, and asks for a yes when one is needed. Both only mirror Scorpion's own window, which keeps doing the listening
// and answering (app.js: the floating voice) and reports here what it does.
//
// Two windows, not one, so that the card coming and going never moves the orb, and the free space around them stays clickable.
import { CARD, cardBounds, floatBounds, floatResized } from '../shared/orb-float.js';

const TITLE = 'Scorpion voice'; // Scorpion OS keeps windows with this title on top (labwc rc.xml)

export function createOrbFloat({ BrowserWindow, screen, preload, getSaved, save, onMode }) {
  let orb = null;
  let card = null;
  let on = false; // Scorpion is away: its window was told to go on with the voice
  let told = 'false|true';
  let last = null; // what Scorpion's window reported last
  let cardHeight = 0; // what the card's page needs; 0: nothing to show
  let saveTimer = 0;

  const alive = (w) => Boolean(w && !w.isDestroyed());
  const areaOf = (b) => screen.getDisplayMatching(b).workArea;

  function make(page, title, size) {
    const w = new BrowserWindow({
      ...size, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', title,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // a click on it does not bring Scorpion forward
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    if (process.platform === 'darwin') w.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
    w.webContents.on('did-finish-load', () => { if (last && !w.isDestroyed()) w.webContents.send('float:state', last); });
    w.loadURL(`scorpion://app/${page}`).catch(() => {});
    return w;
  }

  function startBounds() {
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
    card.setBounds(cardBounds(b, cardHeight, areaOf(b)));
    if (!card.isVisible()) { card.showInactive(); card.moveTop(); }
  }
  function show() {
    if (!alive(orb)) { orb = make('orb-float.html', TITLE, startBounds()); orb.on('closed', () => { orb = null; }); }
    if (!alive(card)) { card = make('orb-float.html?card', `${TITLE} card`, { width: CARD.width, height: CARD.minHeight }); card.on('closed', () => { card = null; }); }
    if (!orb.isVisible()) { orb.setBounds(startBounds()); orb.showInactive(); orb.moveTop(); }
  }
  // Closed rather than hidden: nothing of it stays in memory while Scorpion itself is open.
  function close() {
    last = null;
    cardHeight = 0;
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
      for (const w of [orb, card]) if (alive(w) && !w.webContents.isLoading()) w.webContents.send('float:state', r);
      return true;
    },
    move({ dx, dy } = {}) {
      if (!alive(orb)) return false;
      const b = orb.getBounds();
      const next = { ...b, x: b.x + Math.round(Number(dx) || 0), y: b.y + Math.round(Number(dy) || 0) };
      orb.setBounds(floatBounds(areaOf(next), { x: next.x, y: next.y, size: b.width }));
      placeCard();
      remember();
      return true;
    },
    resize(factor) {
      if (!alive(orb)) return false;
      const b = orb.getBounds();
      orb.setBounds(floatResized(b, factor, areaOf(b)));
      placeCard();
      remember();
      return true;
    },
    // The card's page measured its words: this high (0: nothing to show).
    card(height) { cardHeight = Math.max(0, Number(height) || 0); placeCard(); return true; },
    // A screen was added, removed or changed: both stay on it.
    keep() { if (alive(orb) && orb.isVisible()) { orb.setBounds(startBounds()); placeCard(); } },
    stop() { clearTimeout(saveTimer); on = false; close(); },
  };
}
