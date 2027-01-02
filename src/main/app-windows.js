// Scorpion OS: windows of their own, as apps have: each folder opened from the desktop gets one (folder.html). They are ordinary windows: the compositor frames them, snaps them and lists them on the tail.
const base = 'scorpion://app/';

export const folderPage = (dir) => `${base}folder.html#${encodeURIComponent(dir)}`;
// The folder a window's address shows; '' when it is not a folder window's.
export function folderOf(url) {
  const m = /\/folder\.html#(.*)$/.exec(String(url || ''));
  try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; }
}

export const contactsPage = () => `${base}contacts.html`;

export function createAppWindows({ BrowserWindow, screen, preload, background = () => '#0e0d0b', icon, onChange = () => {}, savedBounds = () => null, rememberBounds = () => {} }) {
  const folders = new Set();
  const contacts = new Set();
  const alive = (w) => Boolean(w && !w.isDestroyed());
  const all = () => [...folders, ...contacts].filter(alive);
  const front = (w) => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); return w; };

  function make(url, { title, width, height, minWidth, minHeight, key }) {
    const room = screen.getPrimaryDisplay().workAreaSize;
    // Reopen where the last folder window was left (store winBounds[key]).
    const saved = key ? savedBounds(key) : null;
    const w = new BrowserWindow({
      width: Math.min(saved?.width ?? width, room.width), height: Math.min(saved?.height ?? height, room.height),
      ...(saved ? { x: saved.x, y: saved.y } : {}), minWidth, minHeight, title, icon,
      show: false, autoHideMenuBar: true, backgroundColor: background(),
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    if (key) rememberBounds(w, key);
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
    titles: () => new Set(all().map((w) => w.getTitle())),
    // fresh: another window even if one shows this folder already ("Open in new window").
    openFolder(dir, { fresh = false } = {}) {
      const open = fresh ? null : [...folders].find((w) => alive(w) && folderOf(w.webContents.getURL()) === dir);
      if (open) return front(open);
      const w = make(folderPage(dir), { title: 'Files', width: 860, height: 560, minWidth: 420, minHeight: 300, key: 'folder' });
      folders.add(w);
      w.on('closed', () => folders.delete(w));
      return w;
    },
    // Contacts (contacts.html): one window, brought forward again if already open.
    openContacts() {
      const open = [...contacts].find(alive);
      if (open) return front(open);
      const w = make(contactsPage(), { title: 'Contacts', width: 760, height: 560, minWidth: 420, minHeight: 320, key: 'contacts' });
      contacts.add(w);
      w.on('closed', () => contacts.delete(w));
      return w;
    },
    // Which app a window by this title belongs to, for the taskbar's window list.
    kindOf: (title) => ([...contacts].some((w) => alive(w) && w.getTitle() === title) ? 'contacts' : 'folder'),
    send(channel, payload) { for (const w of all()) w.webContents.send(channel, payload); },
    close() { for (const w of all()) w.destroy(); },
  };
}
