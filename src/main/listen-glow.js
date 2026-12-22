// Scorpion Voice: while it listens to you, the edges of the screen glow in the orb's colour and swell with your voice, so you can tell from
// anywhere on the screen that it hears you. Only when it listens for a question, not while it waits for its name. The window lets every
// click through and never takes the focus. Settings → Voice → "Light up the edges of the screen while it listens" (listenGlow).
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
body{--c:#f0a830;opacity:0;transition:opacity .3s}
body.on{opacity:1}
#line,#glow{position:fixed;inset:0}
#line{box-shadow:inset 0 0 0 4px var(--c);opacity:.95}
#glow{box-shadow:inset 0 0 130px var(--c),inset 0 0 45px var(--c);opacity:.55;transition:opacity .12s linear}
body.on #line{animation:breathe 1.8s ease-in-out infinite}
@keyframes breathe{50%{opacity:.5}}
@media (prefers-reduced-motion:reduce){body.on #line{animation:none}}
</style></head><body><div id="glow"></div><div id="line"></div><script>
window.set=(e)=>{const b=document.body;b.classList.toggle('on',e.on);if(e.color)b.style.setProperty('--c',e.color);document.getElementById('glow').style.opacity=.55+.45*(e.level||0)};
</script></body></html>`;

// What the orb's page sent, checked: { on, level 0..1, color '#rrggbb' or null }.
export function cleanGlow(e = {}) {
  const level = Number(e?.level);
  return { on: e?.on === true, level: Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0, color: /^#[0-9a-f]{6}$/i.test(e?.color || '') ? e.color : null };
}

// BrowserWindow, screen: Electron's. near(): the orb's bounds, so the screen it is on lights up.
export function createListenGlow({ BrowserWindow, screen, near = () => null, staleMs = 2500, fadeMs = 350 }) {
  let win = null;
  let ready = null;
  let on = false;
  let hideTimer = null;
  let staleTimer = null;
  function ensure(b) {
    if (win && !win.isDestroyed()) return ready;
    win = new BrowserWindow({
      ...b, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true,
      focusable: false, hasShadow: false, show: false, alwaysOnTop: true, enableLargerThanScreen: true /* a Mac keeps windows below the menu bar otherwise */, title: 'Scorpion Voice',
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    win.setVisibleOnAllWorkspaces?.(true);
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ready = win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`).catch(() => {});
    return ready;
  }
  const send = (e) => win.webContents.executeJavaScript(`window.set(${JSON.stringify(e)})`, false).catch(() => {});
  async function off() {
    clearTimeout(staleTimer);
    if (!on) return;
    on = false;
    if (!win || win.isDestroyed()) return;
    send({ on: false });
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!on && win && !win.isDestroyed()) win.hide(); }, fadeMs);
  }
  async function update(raw) {
    const e = cleanGlow(raw);
    if (!e.on) return off();
    clearTimeout(staleTimer);
    staleTimer = setTimeout(off, staleMs); // the orb went quiet without saying so (closed, crashed): never leave the screen lit
    const starting = !on;
    on = true;
    try {
      const at = near();
      const { x, y, width, height } = (at ? screen.getDisplayMatching(at) : screen.getPrimaryDisplay()).bounds;
      await ensure({ x, y, width, height });
      if (!on || !win || win.isDestroyed()) return; // it stopped listening while the window loaded
      if (starting) { clearTimeout(hideTimer); win.setBounds({ x, y, width, height }); }
      if (!win.isVisible()) win.showInactive();
      await send(e);
    } catch { /* a glow is never worth an error */ }
  }
  return { update, off, close() { clearTimeout(hideTimer); clearTimeout(staleTimer); on = false; if (win && !win.isDestroyed()) win.destroy(); win = null; } };
}
