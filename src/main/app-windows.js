// Scorpion OS: windows of their own, as apps have. Each folder opened from the desktop gets one (folder.html), and the Orb is an app
// with one (orb-app.html). They are ordinary windows: the compositor frames them, snaps them and lists them on the tail.
const base = 'scorpion://app/';

export const folderPage = (dir) => `${base}folder.html#${encodeURIComponent(dir)}`;
// The folder a window's address shows; '' when it is not a folder window's.
export function folderOf(url) {
  const m = /\/folder\.html#(.*)$/.exec(String(url || ''));
  try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; }
}

export function createAppWindows({ BrowserWindow, screen, preload, background = () => '#0e0d0b', icon, onChange = () => {} }) {
  const folders = new Set();
  let orb = null;
  const alive = (w) => Boolean(w && !w.isDestroyed());
  const all = () => [...folders, orb].filter(alive);
  const front = (w) => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); return w; };

  function make(url, { title, width, height, minWidth, minHeight }) {
    const room = screen.getPrimaryDisplay().workAreaSize;
    const w = new BrowserWindow({
      width: Math.min(width, room.width), height: Math.min(height, room.height), minWidth, minHeight, title, icon,
      show: false, autoHideMenuBar: true, backgroundColor: background(),
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    w.removeMenu?.();
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e, to) => { if (!to.startsWith(base)) e.preventDefault(); });
    for (const e of ['show', 'minimize', 'restore', 'focus', 'blur', 'closed']) w.on(e, () => onChange());
    w.once('ready-to-show', () => w.show());
    w.loadURL(url).catch(() => {});
    return w;
  }

  return {
    all,
    get orb() { return alive(orb) ? orb : null; },
    titles: () => new Set(all().map((w) => w.getTitle())),
    // fresh: another window even if one shows this folder already ("Open in new window").
    openFolder(dir, { fresh = false } = {}) {
      const open = fresh ? null : [...folders].find((w) => alive(w) && folderOf(w.webContents.getURL()) === dir);
      if (open) return front(open);
      const w = make(folderPage(dir), { title: 'Files', width: 860, height: 560, minWidth: 420, minHeight: 300 });
      folders.add(w);
      w.on('closed', () => folders.delete(w));
      return w;
    },
    openOrb() {
      if (alive(orb)) return front(orb);
      orb = make(`${base}orb-app.html`, { title: 'Orb', width: 400, height: 620, minWidth: 320, minHeight: 440 });
      orb.on('closed', () => { orb = null; });
      return orb;
    },
    send(channel, payload) { for (const w of all()) w.webContents.send(channel, payload); },
    close() { for (const w of all()) w.destroy(); },
  };
}
