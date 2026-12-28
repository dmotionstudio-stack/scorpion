// The orb on the desktop while apps are open (Scorpion as the Windows desktop). When apps cover the orb's screen, a small see-through
// window with the orb in it floats above them, in the free space: it moves as windows are moved, shrinks as they take room, and
// steps aside when an app fills the whole screen. Click it to bring Scorpion back. It only mirrors the orb: Scorpion's own window
// (the voice, the wake word, the gestures) keeps doing the listening and answering and tells this window what the orb is doing.
//
// Where windows are comes from the Windows helper (windows-control.windowRects); without it the orb simply stays on the desktop.
import { petPlacement, PET_MIN } from '../shared/orb-pet.js';

const POLL_MS = 800;
const TWEEN_MS = 260;
const ease = (t) => 1 - (1 - t) ** 3;

export function createOrbPet({ BrowserWindow, screen, preload, windowRects, enabled = () => true, onClick = () => {} }) {
  let win = null;
  let ready = false;
  let timer = 0;
  let tween = 0;
  let last = null; // the last placement (DIP)
  let report = { on: false }; // what Scorpion's window says: { on, state, level, accent, look, lines, style, glow }
  let pending = null;
  let polling = false;
  let started = false; // only between start() and stop() may the window exist: left behind, it would keep Scorpion running

  function make() {
    if (win && !win.isDestroyed()) return win;
    ready = false;
    win = new BrowserWindow({
      width: PET_MIN, height: PET_MIN, x: 0, y: 0, show: false, frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true,
      hasShadow: false, backgroundColor: '#00000000', title: 'Scorpion orb',
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadURL('scorpion://app/orb-pet.html').catch(() => {});
    win.webContents.once('did-finish-load', () => { ready = true; if (pending) { win?.webContents.send('pet:state', pending); pending = null; } });
    win.on('closed', () => { win = null; ready = false; last = null; });
    return win;
  }

  const send = (payload) => {
    if (win && !win.isDestroyed() && ready) win.webContents.send('pet:state', payload);
    else pending = payload;
  };

  function moveTo(next) {
    cancelAnimationTween();
    if (!win || win.isDestroyed()) return;
    const from = last && win.isVisible() ? last : next;
    last = next;
    if (from === next || (from.x === next.x && from.y === next.y && from.width === next.width)) { win.setBounds(next); return; }
    const started = Date.now();
    tween = setInterval(() => {
      if (!win || win.isDestroyed()) return cancelAnimationTween();
      const t = Math.min(1, (Date.now() - started) / TWEEN_MS);
      const k = ease(t);
      const at = (a, b) => Math.round(a + (b - a) * k);
      win.setBounds({ x: at(from.x, next.x), y: at(from.y, next.y), width: at(from.width, next.width), height: at(from.height, next.height) });
      if (t >= 1) cancelAnimationTween();
    }, 16);
  }
  function cancelAnimationTween() { if (tween) clearInterval(tween); tween = 0; }

  function hide() {
    cancelAnimationTween();
    last = null;
    if (win && !win.isDestroyed() && win.isVisible()) win.hide();
  }

  async function update() {
    if (polling || !started) return;
    polling = true;
    try {
      if (!report.on || !enabled()) return hide();
      const raw = await windowRects();
      if (!started) return; // stopped meanwhile
      if (!raw || !report.on) return hide();
      const display = screen.getPrimaryDisplay();
      // The helper's pixels are physical; the work area is in DIPs.
      const others = raw.filter((w) => w.pid !== process.pid).map((w) => screen.screenToDipRect(null, { x: w.x, y: w.y, width: w.width, height: w.height }));
      const spot = petPlacement(display.workArea, others, { previous: last });
      if (!spot) return hide();
      const w = make();
      moveTo(spot);
      if (!w.isVisible()) { w.setBounds(spot); w.showInactive(); w.setAlwaysOnTop(true, 'screen-saver'); }
    } catch { /* try again at the next beat */ } finally { polling = false; }
  }

  return {
    // Scorpion's window reports what the orb does: { on, state, level, accent, look, lines, style, glow }.
    report(next = {}) {
      const was = report.on;
      report = { ...report, ...next };
      if (report.on) send(report); // (the levels arrive often: a message each, to a window that is already there)
      if (was !== report.on) update();
      return true;
    },
    start() { started = true; clearInterval(timer); timer = setInterval(update, POLL_MS); update(); },
    stop() { started = false; clearInterval(timer); timer = 0; hide(); if (win && !win.isDestroyed()) win.destroy(); win = null; },
    clicked() { onClick(); },
    update,
  };
}
