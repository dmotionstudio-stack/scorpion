// Scorpion Voice's browser: Voice is only a small orb, with no chat to put a page beside, so the pages it works in show in a window of
// their own. The same rules as Scorpion's browser (preview.js): its own cookies, never those of the everyday browser; no device
// permissions, and nothing downloads by itself. Has what agent-browser.js needs of a pane.
const PARTITION = 'persist:scorpion-preview';
export function createVoiceBrowser({ BrowserWindow, session, icon }) {
  let win = null;
  const open = () => Boolean(win && !win.isDestroyed());
  function make() {
    const s = session.fromPartition(PARTITION);
    win = new BrowserWindow({ width: 1100, height: 780, title: 'Scorpion Voice browser', icon, autoHideMenuBar: true, webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    const web = (url) => /^https?:/i.test(url);
    win.webContents.setWindowOpenHandler(({ url }) => { if (web(url) && open()) win.webContents.loadURL(url).catch(() => {}); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!web(url)) e.preventDefault(); });
    s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    s.removeAllListeners('will-download');
    s.on('will-download', (e) => e.preventDefault());
    win.on('closed', () => { win = null; });
  }
  return {
    async ensure() { if (!open()) make(); return win.webContents; },
    isOpen: open,
    show() { if (open()) win.show(); },
    close() { if (open()) win.close(); },
    clearData: () => session.fromPartition(PARTITION).clearStorageData(),
  };
}
