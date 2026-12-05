// Shows on screen exactly when the PC is being controlled: a glowing edge round the screen and a label at the top saying who and
// what ("Scorpion: opening Notepad", "Remote control: clicking"), a dot where the pointer is moved to and a ripple where it clicks.
// For Scorpion's own actions (its PC tools), the hands replacing the mouse (clicks only: you move the pointer yourself) and remote
// control. It never takes a click: the window lets the mouse through, and it fades out a few seconds after the last action.
// Settings → General → "Show when the PC is being controlled" (showControl, on by default).

// What a PC tool is doing, in words (null: a tool that doesn't act on the PC, nothing shown).
const q = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
export function controlLabel(name, args = {}) {
  const a = args || {};
  switch (name) {
    case 'open_app': return `opening ${q(a.name || a.app) || 'an app'}`;
    case 'close_app': return `closing ${q(a.window || a.name) || 'an app'}`;
    case 'switch_window': return `switching to ${q(a.window || a.name) || 'a window'}`;
    case 'open_path': return `opening ${q(String(a.path || '').split(/[\\/]/).pop()) || 'a file'}`;
    case 'windows_settings': return `opening settings${a.page ? `: ${q(a.page)}` : ''}`;
    case 'system_control': return `${q(String(a.action || '').replace(/_/g, ' ')) || 'changing a setting'}${a.amount !== undefined && a.amount !== '' ? ` ${q(a.amount)}` : ''}`;
    case 'wifi': return 'changing Wi-Fi';
    case 'bluetooth': return 'changing Bluetooth';
    case 'install_app': case 'install_windows_program': return `installing ${q(a.name || a.id) || 'an app'}`;
    case 'remove_app': return `removing ${q(a.name || a.id) || 'an app'}`;
    case 'music_player': return `music: ${q(a.action) || 'playing'}`;
    case 'recycle_path': return 'moving a file to the bin';
    case 'copy_path': return 'copying a file';
    case 'move_file': return 'moving a file';
    default: return null;
  }
}

// What an input command is, in words (remote control's { type, button, count, name } and the hands' { click }).
export function inputLabel(c = {}) {
  const button = c.button === 'right' || c.click === 'right' ? 'right' : 'left';
  if (c.type === 'click' || c.click) return c.count === 2 || c.click === 'double' ? 'double-clicking' : button === 'right' ? 'right-clicking' : 'clicking';
  if (c.type === 'down' || c.drag === 'start') return 'dragging';
  if (c.type === 'wheel' || c.wheel) return 'scrolling';
  if (c.type === 'text') return 'typing';
  if (c.type === 'key') return `pressing ${c.name || String(c.char || '').toUpperCase() || 'a key'}`;
  if (c.type === 'move' || c.move) return 'moving the pointer';
  return null;
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;font:600 13px system-ui,sans-serif;-webkit-user-select:none;cursor:none}
#edge{position:fixed;inset:0;border:3px solid rgba(255,77,46,.85);box-shadow:inset 0 0 24px rgba(255,77,46,.45);border-radius:6px;opacity:0;transition:opacity .35s}
#pill{position:fixed;top:10px;left:50%;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:rgba(122,29,18,.92);color:#fff;white-space:nowrap;max-width:70%;overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .35s;box-shadow:0 4px 18px rgba(0,0,0,.35)}
#pill:before{content:'';display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:#ff4d2e;animation:b 1s infinite}
#dot{position:fixed;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:2px solid #fff;background:rgba(255,77,46,.8);box-shadow:0 0 10px rgba(255,77,46,.9);opacity:0;transition:left .08s linear,top .08s linear,opacity .3s}
.rip{position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:3px solid #ff4d2e;animation:r .6s ease-out forwards;pointer-events:none}
.rip.right{border-color:#4da3ff}
@keyframes r{to{transform:scale(4);opacity:0}}@keyframes b{50%{opacity:.3}}
body.on #edge,body.on #pill{opacity:1}
</style></head><body><div id="edge"></div><div id="pill"></div><div id="dot"></div><script>
let off=0,dotOff=0;
window.ev=(e)=>{
  const b=document.body;b.classList.add('on');clearTimeout(off);off=setTimeout(()=>b.classList.remove('on'),e.hold||2500);
  if(e.text)document.getElementById('pill').textContent=e.text;
  if(e.nx===undefined)return;
  const x=e.nx*innerWidth,y=e.ny*innerHeight,d=document.getElementById('dot');
  d.style.left=x+'px';d.style.top=y+'px';d.style.opacity=1;clearTimeout(dotOff);dotOff=setTimeout(()=>{d.style.opacity=0},e.hold||2500);
  if(e.click){const r=document.createElement('div');r.className='rip'+(e.click==='right'?' right':'');r.style.left=x+'px';r.style.top=y+'px';document.body.append(r);setTimeout(()=>r.remove(),700);
    if(e.click==='double')setTimeout(()=>{const s=r.cloneNode();document.body.append(s);setTimeout(()=>s.remove(),700)},140);}
};
</script></body></html>`;

// BrowserWindow, screen: Electron's. enabled(): the setting now. The window is made on first use and kept, hidden, afterwards.
export function createControlOverlay({ BrowserWindow, screen, enabled = () => true, hideAfterMs = 3000 }) {
  let win = null;
  let ready = null;
  let hideTimer = null;
  let lastMove = 0;
  function ensure() {
    if (win && !win.isDestroyed()) return ready;
    const b = screen.getPrimaryDisplay().bounds;
    win = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height, frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, alwaysOnTop: true,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true); // every click goes through to what is underneath
    win.setVisibleOnAllWorkspaces?.(true);
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ready = win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`).catch(() => {});
    return ready;
  }
  async function show(e) {
    if (!enabled()) return;
    try {
      await ensure();
      if (!win || win.isDestroyed()) return;
      const b = screen.getPrimaryDisplay().bounds;
      win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); // the screen may have changed
      if (!win.isVisible()) win.showInactive();
      await win.webContents.executeJavaScript(`window.ev(${JSON.stringify(e)})`, false);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.hide(); }, (e.hold || 2500) + hideAfterMs);
    } catch { /* showing it is never worth an error */ }
  }
  return {
    // Scorpion's own PC tools.
    tool(name, args) { const what = controlLabel(name, args); if (what) show({ text: `Scorpion: ${what}`, hold: 4000 }); },
    // An input command. who: 'Scorpion', 'Your hand' or the remote device's name. nx, ny: where, as fractions of the main screen.
    input(c, { who = 'Scorpion', nx, ny, moves = true } = {}) {
      const what = inputLabel(c);
      if (!what) return;
      const move = c.type === 'move' || c.move;
      if (move && !moves) return;
      if (move) { const now = Date.now(); if (now - lastMove < 60) return; lastMove = now; } // a pointer moves many times a second
      const click = c.type === 'click' || c.click ? (c.count === 2 || c.click === 'double' ? 'double' : c.button === 'right' || c.click === 'right' ? 'right' : 'left') : null;
      show({ text: `${who}: ${what}`, ...(nx !== undefined ? { nx, ny } : {}), ...(click ? { click } : {}) });
    },
    close() { clearTimeout(hideTimer); if (win && !win.isDestroyed()) win.destroy(); win = null; },
  };
}
