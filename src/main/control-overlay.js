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
    case 'move_files': return 'moving files';
    default: return null;
  }
}

// Scorpion Voice shows every step of a task, not only the ones that act on the PC.
export function taskLabel(name, args = {}) {
  const a = args || {};
  const where = a.window ? ` in ${q(a.window)}` : '';
  switch (name) {
    case 'screen_read': return `looking at the screen${where}`;
    case 'screen_click': return `clicking ${q(a.name) || 'a button'}${where}`;
    case 'screen_type': return `typing "${q(a.text)}"${where}`;
    case 'screen_keys': return `pressing ${q(a.keys)}${where}`;
    case 'screen_mouse': {
      const on = a.target ? ` ${q(a.target)}` : '';
      return ({ scroll: `scrolling ${q(a.direction) || 'down'}`, move: `moving the mouse${a.target ? ` to${on}` : ` ${q(a.direction)}`}`.trimEnd(), double_click: `double-clicking${on}`, right_click: `right-clicking${on}`, drag: `dragging${on} to ${q(a.to)}` }[a.action] || `clicking${on}`) + where;
    }
    case 'screen_place': return `moving ${q(a.window) || 'the window'} to the ${a.where === 'other_screen' ? 'other screen' : `${q(a.where)} half`}`;
    case 'run_command': return `running ${q(a.command) || 'a command'}`;
    case 'remote_run': return `running ${q(a.command)} on ${q(a.host) || 'the other computer'}`;
    case 'list_windows': return 'looking at the open windows';
    case 'web_search': return `searching the web: ${q(a.query)}`;
    case 'research': return `researching: ${q(a.question)}`;
    case 'read_webpage': return 'reading a web page';
    case 'browser_open': return `opening ${q(a.url) || 'a website'}`;
    case 'browser_read': return 'reading the website';
    case 'browser_click': return 'clicking on the website';
    case 'browser_type': return 'typing on the website';
    case 'browser_scroll': return 'scrolling the website';
    case 'browser_back': return 'going back a page';
    case 'download_file': return 'downloading a file';
    case 'save_document': return `writing ${q(a.title) || 'a document'}`;
    case 'count_files': return 'counting your files';
    case 'list_files': case 'search_files': case 'read_file': return 'looking in your files';
    case 'find_apps': return 'looking for the app';
    case 'pc_cleaner': return 'checking what can be cleaned up';
    case 'update_plan': case 'calculator': case 'date_time': case 'convert_units': case 'remember': case 'use_internet': return null;
    default: return controlLabel(name, a) || q(String(name || '').replace(/_/g, ' '));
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
#task{position:fixed;top:14px;left:50%;transform:translate(-50%,-8px);min-width:260px;max-width:min(520px,70%);padding:12px 16px 10px;border-radius:14px;background:rgba(18,14,16,.9);color:#fff;border:1px solid rgba(255,77,46,.55);box-shadow:0 8px 30px rgba(0,0,0,.45);opacity:0;transition:opacity .25s,transform .25s}
#task.show{opacity:1;transform:translate(-50%,0)}
#task h1{margin:0 0 6px;font:600 13px system-ui,sans-serif;color:#ffb3a3}
#task div{display:flex;gap:9px;align-items:baseline;font:500 14px/1.55 system-ui,sans-serif;color:rgba(255,255,255,.72)}
#task div span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#task i{flex:0 0 14px;font-style:normal;text-align:center}
#task .now{color:#fff;font-weight:600}#task .now i{color:#ff6a4d;animation:b 1s infinite}
#task .ask i{color:#ffd166}#task .done i{color:#5ad27a}#task .bad i{color:#ff8f7a}
#task p{margin:6px 0 0;font:400 11.5px system-ui,sans-serif;color:rgba(255,255,255,.55)}
@media (prefers-reduced-motion:reduce){#task,#task .now i{transition:none;animation:none}}
@keyframes r{to{transform:scale(4);opacity:0}}@keyframes b{50%{opacity:.3}}
body.on #edge,body.on #pill{opacity:1}body.job #pill{opacity:0}
</style></head><body><div id="edge"></div><div id="pill"></div><div id="dot"></div><div id="task" role="status"></div><script>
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
// The steps of a task. Everything goes in as text, never as HTML.
window.task=(t)=>{
  const box=document.getElementById('task'),mark={now:'\u25CF',ask:'?',done:'\u2713',bad:'\u2715'};
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  box.replaceChildren(el('h1','',t.title),...t.steps.map((s)=>{const d=el('div',s.state);d.append(el('i','',mark[s.state]||''),el('span','',s.text));return d;}),...(t.foot?[el('p','',t.foot)]:[]));
  box.classList.toggle('show',!t.gone);document.body.classList.toggle('job',!t.gone);
};
</script></body></html>`;

// BrowserWindow, screen: Electron's. enabled(): the setting now. The window is made on first use and kept, hidden, afterwards.
export function createControlOverlay({ BrowserWindow, screen, enabled = () => true, hideAfterMs = 3000, near = () => null, stopKey = '', onTask = () => {} }) {
  let win = null;
  let ready = null;
  let hideTimer = null;
  let lastMove = 0;
  let job = null; // Scorpion Voice's task on the screen: { steps, plan, over }
  const area = () => { const at = near(); return (at ? screen.getDisplayMatching(at) : screen.getPrimaryDisplay()).bounds; };
  function ensure() {
    if (win && !win.isDestroyed()) return ready;
    const b = area();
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
      const b = e.bounds || area();
      win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); // the screen may have changed
      if (!win.isVisible()) win.showInactive();
      const { bounds, ...ev } = e;
      await win.webContents.executeJavaScript(`window.ev(${JSON.stringify(ev)})`, false);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!job && win && !win.isDestroyed()) win.hide(); }, (e.hold || 2500) + hideAfterMs);
    } catch { /* showing it is never worth an error */ }
  }
  // The steps on the screen, the last five of them.
  async function draw({ gone = false } = {}) {
    const t = job;
    if (!t || !enabled()) return;
    try {
      await ensure();
      if (!win || win.isDestroyed()) return;
      if (!t.placed) { t.placed = true; const b = area(); win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); }
      clearTimeout(hideTimer);
      if (!win.isVisible()) win.showInactive();
      const at = t.plan.findIndex((s) => s.status !== 'done');
      // Directions (several steps in one request): the list is the steps you gave, and the title says where it is.
      const rows = t.held && t.plan.length > 1 ? t.plan.slice(Math.max(0, Math.min(at < 0 ? t.plan.length : at - 2, t.plan.length - 5)), Math.max(5, Math.min(at < 0 ? t.plan.length : at + 3, t.plan.length))).map((s) => ({ text: s.title, state: s.status === 'done' ? 'done' : s.status })) : t.steps.slice(-5);
      const title = t.over || (t.held ? `${t.round ? `${t.round} · ` : ''}${t.plan.length > 1 ? `Step ${Math.max(0, at) + 1} of ${t.plan.length}` : q(t.plan[0]?.title || '')}` : t.plan.length && at >= 0 ? `Step ${at + 1} of ${t.plan.length}: ${q(t.plan[at].title)}` : 'Scorpion is working');
      await win.webContents.executeJavaScript(`window.task(${JSON.stringify({ title, steps: rows.map(({ text, state }) => ({ text, state })), foot: t.over || !stopKey ? '' : `${stopKey} stops it`, gone })})`, false);
    } catch { /* showing it is never worth an error */ }
  }
  const task = {
    // A step begins. Nothing shows for a task that only answers.
    step(id, name, args) {
      const text = taskLabel(name, args);
      if (!text) return;
      if (!job || job.over) { clearTimeout(job?.timer); job = { steps: [], plan: [], over: '' }; onTask(true); }
      job.steps.push({ id, text: text[0].toUpperCase() + text.slice(1), state: 'now' });
      draw();
    },
    // Directions: the whole list is known from the start, and what each step does inside it does not end it. release() does.
    begin(titles) {
      clearTimeout(job?.timer);
      job = { steps: [], plan: titles.map((title) => ({ title: title[0].toUpperCase() + title.slice(1), status: 'todo' })), over: '', held: true };
      onTask(true);
      draw();
    },
    at(i, state) { if (!job?.held || !job.plan[i]) return; if (state === 'now') for (const s of job.plan.slice(i)) s.status = 'todo'; job.plan[i].status = state; draw(); },
    round(n, of) { if (!job?.held || !(n > 1 || of > 1)) return; job.round = of ? `Round ${n} of ${of}` : `Round ${n}`; draw(); },
    release(how) { if (!job?.held) return; if (!how?.stopped && !how?.error) for (const s of job.plan) s.status = 'done'; job.releasing = true; task.end(how); },
    get held() { return Boolean(job?.held && !job.over); },
    result(id, ok) { const s = job?.steps.find((x) => x.id === id); if (s) { s.state = ok ? 'done' : 'bad'; draw(); } },
    asking(id, on) { if (job?.held) { const p = job.plan.find((x) => x.status === (on ? 'now' : 'ask')); if (p) p.status = on ? 'ask' : 'now'; }
      const s = job?.steps.find((x) => x.id === id); if (s) { s.state = on ? 'ask' : 'now'; draw(); } },
    plan(steps) { if (job && !job.held) { job.plan = Array.isArray(steps) ? steps.filter((s) => s?.title) : []; draw(); } },
    end({ stopped = false, error = false } = {}) {
      if (!job || job.over || (job.held && !job.releasing)) return;
      job.over = stopped ? 'Stopped' : error ? 'Could not finish' : 'Done';
      for (const s of job.steps) if (s.state === 'now' || s.state === 'ask') s.state = stopped || error ? 'bad' : 'done';
      onTask(false);
      draw();
      const mine = job;
      job.timer = setTimeout(async () => { if (job !== mine) return; await draw({ gone: true }); setTimeout(() => { if (job === mine) { job = null; if (win && !win.isDestroyed()) win.hide(); } }, 400); }, 2600);
    },
  };
  return {
    task,
    // Scorpion's own PC tools.
    tool(name, args) { const what = controlLabel(name, args); if (what) show({ text: `Scorpion: ${what}`, hold: 4000 }); },
    // An input command. who: 'Scorpion', 'Your hand' or the remote device's name. nx, ny: where, as fractions of the main screen.
    input(c, { who = 'Scorpion', nx, ny, moves = true, bounds } = {}) {
      const what = inputLabel(c);
      if (!what) return;
      const move = c.type === 'move' || c.move;
      if (move && !moves) return;
      if (move) { const now = Date.now(); if (now - lastMove < 60) return; lastMove = now; } // a pointer moves many times a second
      const click = c.type === 'click' || c.click ? (c.count === 2 || c.click === 'double' ? 'double' : c.button === 'right' || c.click === 'right' ? 'right' : 'left') : null;
      show({ text: `${who}: ${what}`, ...(nx !== undefined ? { nx, ny } : {}), ...(click ? { click } : {}), ...(bounds ? { bounds } : {}) });
    },
    close() { clearTimeout(hideTimer); clearTimeout(job?.timer); job = null; if (win && !win.isDestroyed()) win.destroy(); win = null; },
  };
}
