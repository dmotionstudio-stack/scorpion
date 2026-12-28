// Home in the Control room look: the glowing scorpion and the ask box, and only the panels you choose. It starts with no panels;
// Customize adds them left or right, moves them (drag, or the arrows), and picks the shortcuts. What a layout may hold is in
// shared/home-layout.js. The other looks keep the original Home (home-ui.js), and Customize switches back to it.
import { PANELS, PRESETS, MAX_SHORTCUTS, cleanLayout, defaultLayout, sideOf, placePanel, movePanel, toggleShortcut, applyPreset, presetOf, chatsByDay } from '/shared/home-layout.js';

const ico = (paths) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const MIC = ico('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
const SEND = ico('<path d="M12 19V5M6 11l6-6 6 6"/>');
const SLIDERS = ico('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>');
const UP = ico('<path d="M6 15l6-6 6 6"/>');
const DOWN = ico('<path d="M6 9l6 6 6-6"/>');
// SCORPION, drawn, so it needs no font of its own.
const LETTERS = { S: 'M56 0H10Q0 0 0 10V22Q0 32 10 32H46Q56 32 56 42V54Q56 64 46 64H0', C: 'M56 0H10Q0 0 0 10V54Q0 64 10 64H56', O: 'M10 0H46Q56 0 56 10V54Q56 64 46 64H10Q0 64 0 54V10Q0 0 10 0Z', R: 'M0 64V0H46Q56 0 56 10V28Q56 38 46 38H0M32 38L56 64', P: 'M0 64V0H46Q56 0 56 10V30Q56 40 46 40H0', I: 'M0 0V64', N: 'M0 64V0L56 64V0' };
const wordmark = () => { let x = 8; const d = [...'SCORPION'].map((c) => { const p = `<path transform="translate(${x} 8)" d="${LETTERS[c]}"/>`; x += c === 'I' ? 26 : 82; return p; }).join(''); return `<svg class="hc-name" viewBox="0 0 ${x - 18} 80" role="img" aria-label="Scorpion">${d}</svg>`; };
const RINGS = `<svg class="hc-rings" viewBox="125 0 410 400" aria-hidden="true"><defs><linearGradient id="hc-ring" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="hc-c"/><stop offset=".5" class="hc-g"/><stop offset="1" class="hc-c"/></linearGradient></defs>${[[150, 1], [510, -1]].map(([x, s]) => `<g transform="translate(${x} 200) scale(${s} 1)"><path class="a" d="M50 -138A190 190 0 0 0 50 138"/><path class="b" d="M-15 0H-92L-110 -22H-150"/><circle class="c" cx="50" cy="-138" r="6"/><circle class="c" cx="50" cy="138" r="6"/><circle class="g" cx="-9" cy="0" r="6"/><circle class="d" cx="-60" cy="0" r="3.5"/></g>`).join('')}</svg>`;

export function createControlHome({ api, $, esc, toast, errText, S, tools, icons, openThread, openInteract, setView, showSettings, switchLook }) {
  const H = { layout: defaultLayout(), activity: [], load: null, editing: false, allTools: false, timer: null, dragging: null };
  const page = () => $('#home-page');
  const root = () => page().querySelector('.hc');
  const titleOf = (id) => S.threads.find((t) => t.id === id)?.title || 'a chat';
  const ago = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  const empty = (text) => `<p class="hc-empty">${text}</p>`;
  const row = (attrs, main, side = '') => `<button type="button" class="hc-row" ${attrs}><span class="t" title="${main}">${main}</span>${side ? `<span class="s">${side}</span>` : ''}</button>`;
  const short = (text) => String(text || '').replace(/(?:[A-Za-z]:|~)?[\\/](?:[^\\/\n]+[\\/])+(?=[^\\/\s])/g, ''); // a file's name says enough here, not where it is
  const modelName = () => (S.settings.providers || []).find((p) => p.id === S.settings.chatSource)?.model || (S.models || []).find((m) => m.path === S.settings.chatModel)?.name || '';

  // ---- the panels, each from what Scorpion really knows ----
  const gauge = (value, label, cls) => `<div class="hc-gauge ${cls}"><div class="dial"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="bg" cx="40" cy="40" r="33"/><circle class="fg" cx="40" cy="40" r="33" stroke-dasharray="${((value || 0) * 2.0735).toFixed(1)} 300"/></svg><b>${value == null ? '…' : `${value}%`}</b></div>${label}</div>`;
  const layer = (y, on) => `<g class="${on ? 'on' : ''}"><path class="face" d="M66 ${y - 24}L126 ${y}L66 ${y + 24}L6 ${y}Z"/><path d="M36 ${y}L66 ${y - 12}L96 ${y}L66 ${y + 12}ZM36 ${y}H6M96 ${y}H126M66 ${y - 12}V${y - 24}M66 ${y + 12}V${y + 24}"/></g>`;
  const BODY = {
    chats: () => S.threads.slice(0, 5).map((t) => row(`data-chat="${esc(t.id)}"`, esc(t.title), S.running.has(t.id) ? '<b class="on">working</b>' : ago(t.updatedAt || 0))).join('') || empty('No chats yet. Your first one will be here.'),
    done: () => H.activity.filter((a) => a.kind !== 'chat').slice(0, 5).map((a) => row(a.threadId ? `data-chat="${esc(a.threadId)}"` : 'disabled', esc(short(a.title)), a.error ? '<b class="bad">failed</b>' : ago(a.at))).join('') || empty('Files it makes, jobs it runs and things it learns show up here.'),
    touch: () => {
      const full = S.settings.fileAccess === 'full'; const net = Boolean(S.settings.online); const auto = Boolean(S.settings.autoApprove);
      return `<svg class="hc-layers" viewBox="0 0 132 108" aria-hidden="true">${layer(82, net)}${layer(54, auto)}${layer(26, full)}</svg>
        ${row('data-go="files"', 'Your files', full ? '<b class="on">All of them</b>' : 'Asks first')}
        ${row('data-go="commands"', 'Changes and commands', auto ? '<b class="warn">Without asking</b>' : 'Asks first')}
        ${row(`data-go="online" aria-pressed="${net}"`, 'The internet', net ? '<b class="on">On</b>' : 'Off')}`;
    },
    memory: () => {
      const list = S.memories || [];
      return `<svg class="hc-cell" viewBox="0 0 246 84" aria-hidden="true"><path class="l" d="M123 42C96 36 70 30 30 16M123 42C94 52 66 58 34 70M123 42C150 36 178 28 214 14M123 42C150 52 180 60 212 72M84 32C74 22 70 14 66 6M80 54C74 64 70 72 72 80M164 30C170 20 178 14 180 5M166 54C172 64 178 70 176 80"/><path class="m" d="M123 18Q136 27 149 29Q145 42 149 55Q134 57 123 66Q112 57 97 55Q101 42 97 29Q112 27 123 18Z"/><text x="123" y="48" text-anchor="middle">${list.length}</text></svg>
        ${list.slice(0, 3).map((m) => row('data-go="memory"', esc(m.text))).join('') || empty('Nothing yet. Say “remember that…” in a chat.')}`;
    },
    pc: () => `<div class="hc-gauges">${gauge(H.load?.memory ?? null, 'Memory', 'g1')}${gauge(H.load?.cpu ?? null, 'Processor', 'g2')}</div>`,
    checks: () => {
      const model = modelName(); const busy = S.running.size;
      return `${row('data-go="models"', 'Model', S.engine?.loading ? 'Waking up' : model ? `<b class="on">${esc(model)}</b>` : '<b class="warn">None yet</b>')}
        ${row('data-go="online"', 'Internet', S.settings.online ? 'On' : '<b class="on">Not used</b>')}
        ${row('disabled', 'Working on', busy ? `<b class="on">${busy} ${busy === 1 ? 'chat' : 'chats'}</b>` : 'Nothing now')}`;
    },
    week: () => {
      const days = chatsByDay(S.threads); const top = Math.max(1, ...days.map((d) => d.count));
      const pts = days.map((d, i) => [12 + i * 37, 70 - (d.count / top) * 56]);
      const line = pts.map(([x, y], i) => (i ? `C${pts[i - 1][0] + 18} ${pts[i - 1][1]} ${x - 18} ${y} ${x} ${y}` : `M${x} ${y}`)).join('');
      const total = days.reduce((a, d) => a + d.count, 0);
      return `<svg class="hc-week" viewBox="0 0 246 94" role="img" aria-label="${esc(days.map((d) => `${d.label} ${d.count}`).join(', '))}"><path class="ax" d="M12 14H234M12 42H234M12 70H234"/><path class="fill" d="${line}V70H12Z"/><path class="ln" d="${line}"/>${pts.map(([x], i) => `<text x="${x}" y="90" text-anchor="middle">${days[i].label.slice(0, 2)}</text>`).join('')}</svg><p class="hc-note">${total} ${total === 1 ? 'chat' : 'chats'} in 7 days, ${days[6].count} today</p>`;
    },
    schedules: () => (S.schedules || []).filter((s) => s.enabled).slice(0, 5).map((s) => row('data-go="schedules"', esc(s.name), s.lastRunAt ? `ran ${ago(s.lastRunAt)} ago` : 'not run yet')).join('') || `${empty('Nothing runs by itself yet.')}${row('data-go="schedules"', 'Set one up', '›')}`,
  };

  const panel = (id) => {
    const p = PANELS.find((x) => x.id === id);
    return `<section class="hc-panel" data-panel="${id}"${H.editing ? ' draggable="true"' : ''}><header><h2>${p.name}</h2></header><div class="hc-body">${BODY[id]()}</div></section>`;
  };
  const column = (side) => `${H.layout[side].map(panel).join('')}${H.editing ? `<p class="hc-drop">Drag a panel here</p>` : ''}`;

  // ---- the middle ----
  function sentence() {
    const model = modelName();
    if (S.engine?.loading) return 'Waking up the model';
    if (!model) return '<button type="button" data-go="models">Choose a model to begin</button>';
    return S.settings.online ? 'Ready. It may use the internet.' : 'Ready. Everything stays on this computer.';
  }
  // What needs you, then what is being worked on: one line, only when there is something to say.
  function alertHtml() {
    const wait = [...S.pending.values()][0];
    if (wait) return `<button type="button" class="hc-alert need" data-chat="${esc(wait.threadId)}"><span><b>Needs your OK:</b> ${esc(titleOf(wait.threadId))}</span><span class="go">Open</span></button>`;
    const id = [...S.running][0];
    if (id) return `<button type="button" class="hc-alert" data-chat="${esc(id)}"><span><i class="hc-pulse" aria-hidden="true"></i>Working on ${esc(titleOf(id))}${S.running.size > 1 ? ` and ${S.running.size - 1} more` : ''}</span><span class="go">Open</span></button>`;
    return '';
  }
  const shortcutsHtml = () => {
    const all = tools();
    const chosen = H.layout.shortcuts.map((k) => all.find((t) => t.key === k)).filter(Boolean);
    return `${chosen.map((t) => `<button type="button" data-tool="${t.key}" title="${esc(t.note)}">${icons[t.key] || ''}${esc(t.name)}</button>`).join('')}<button type="button" class="more" data-all aria-expanded="${H.allTools}">${H.allTools ? 'Fewer tools' : 'All tools'}</button>`;
  };
  const allToolsHtml = () => (H.allTools ? tools().map((t) => `<button type="button" data-tool="${t.key}">${icons[t.key] || ''}<span><b>${esc(t.name)}</b><small>${esc(t.note)}</small></span></button>`).join('') : '');

  // ---- Customize ----
  const seg = (attr, now, options) => `<span class="hc-seg">${options.map(([v, l]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === now}">${l}</button>`).join('')}</span>`;
  function drawerHtml() {
    const L = H.layout; const full = L.shortcuts.length >= MAX_SHORTCUTS;
    return `<header><h2>Customize Home</h2><button type="button" class="hc-done" data-done>Done</button></header>
      <div class="hc-scroll">
      <h3>Start from</h3>${seg('data-preset', presetOf(L), Object.entries(PRESETS).map(([k, p]) => [k, p.name]))}
      <h3>Panels</h3><p class="hc-note">Choose a side for each. Change the order with the arrows, or by dragging them in the preview.</p>
      ${PANELS.map((p) => `<div class="hc-pick"><span><b>${p.name}</b><small>${p.note}</small></span>${sideOf(L, p.id) === 'off' ? '' : `<span class="hc-edit"><button type="button" data-move="-1" data-id="${p.id}" aria-label="Move ${p.name} up" title="Up">${UP}</button><button type="button" data-move="1" data-id="${p.id}" aria-label="Move ${p.name} down" title="Down">${DOWN}</button></span>`}<span class="hc-seg" role="group" aria-label="${p.name}">${[['off', 'Off'], ['left', 'Left'], ['right', 'Right']].map(([v, l]) => `<button type="button" data-side="${v}" data-id="${p.id}" aria-pressed="${sideOf(L, p.id) === v}">${l}</button>`).join('')}</span></div>`).join('')}
      <h3>The scorpion</h3>${seg('data-scorpion', L.scorpion, [['large', 'Large'], ['small', 'Small'], ['off', 'Off']])}
      <label class="hc-check"><input type="checkbox" data-flag="title"${L.title ? ' checked' : ''}>Show the name</label>
      <label class="hc-check"><input type="checkbox" data-flag="motion"${L.motion ? ' checked' : ''}>Glow and movement</label>
      <h3>Shortcuts</h3><p class="hc-note">Up to ${MAX_SHORTCUTS}, under the ask box.</p>
      <div class="hc-keys">${tools().map((t) => { const on = L.shortcuts.includes(t.key); return `<label class="hc-check"><input type="checkbox" data-shortcut="${t.key}"${on ? ' checked' : ''}${!on && full ? ' disabled' : ''}>${esc(t.name)}</label>`; }).join('')}</div>
      <h3>The whole look</h3>
      <button type="button" class="hc-wide" data-original>Switch to the original look</button>
      <p class="hc-note">Your layout is kept. You can come back from the original Home, or in Settings → General → Look.</p>
      <button type="button" class="hc-wide quiet" data-reset>Start Home over</button>
      </div>`;
  }

  // ---- drawing: the page is built once, and then only its parts change, so what you are typing stays ----
  function build() {
    page().innerHTML = `<div class="hc"><button type="button" class="hc-customize" data-customize aria-expanded="false">${SLIDERS}Customize</button>
      <div class="hc-grid"><aside class="hc-col left" data-col="left" aria-label="Left panels"></aside>
      <section class="hc-mid"><h1 class="hc-title">${wordmark()}</h1><p class="hc-status" role="status"></p>
        <div class="hc-stage">${RINGS}<img src="home-scorpion.webp" alt="" draggable="false"></div>
        <div class="hc-alerts" aria-live="polite"></div>
        <form class="hc-ask" id="home-ask" autocomplete="off"><input id="home-input" placeholder="Tell Scorpion what to do" aria-label="Tell Scorpion what to do"><button type="button" class="mic" data-mic aria-label="Talk to Scorpion" title="Talk to Scorpion">${MIC}</button><button type="submit" class="send" aria-label="Send">${SEND}</button></form>
        <nav class="hc-short" aria-label="Shortcuts"></nav><div class="hc-all"></div></section>
      <aside class="hc-col right" data-col="right" aria-label="Right panels"></aside></div>
      <aside class="hc-drawer" aria-label="Customize Home" hidden></aside></div>`;
  }
  const put = (sel, html) => { const el = root()?.querySelector(sel); if (el && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } return el; };
  // A redraw replaces the buttons: the keyboard stays on the one that was used.
  const focusKey = () => { const a = document.activeElement; if (!a || !root()?.contains(a) || a.id === 'home-input') return null; const k = ['data-preset', 'data-side', 'data-move', 'data-scorpion', 'data-flag', 'data-shortcut', 'data-all', 'data-chat', 'data-go'].find((n) => a.hasAttribute(n)); if (!k) return null; const area = a.closest('.hc-drawer, .hc-col, .hc-mid'); return `.${area?.classList[0]} [${k}="${CSS.escape(a.getAttribute(k))}"]${a.dataset.id ? `[data-id="${a.dataset.id}"]` : ''}`; };
  function draw() {
    if (!root()) build();
    const L = H.layout; const r = root(); const keep = focusKey();
    r.dataset.scorpion = L.scorpion;
    r.classList.toggle('no-title', !L.title); r.classList.toggle('still', !L.motion); r.classList.toggle('editing', H.editing);
    r.classList.toggle('has-left', H.editing || L.left.length > 0); r.classList.toggle('has-right', H.editing || L.right.length > 0);
    put('.hc-col.left', column('left')); put('.hc-col.right', column('right'));
    put('.hc-status', sentence()); put('.hc-alerts', alertHtml()); put('.hc-short', shortcutsHtml()); put('.hc-all', allToolsHtml());
    r.classList.toggle('tools-open', H.allTools);
    const drawer = r.querySelector('.hc-drawer');
    const top = drawer.querySelector('.hc-scroll')?.scrollTop || 0;
    drawer.hidden = !H.editing;
    // While customizing, Home is shown smaller beside the choices: the whole page, as it will be.
    const wide = r.clientWidth; r.style.setProperty('--hc-zoom', H.editing && wide > 640 ? ((wide - 372) / wide).toFixed(3) : 1);
    if (H.editing) { put('.hc-drawer', drawerHtml()); drawer.querySelector('.hc-scroll').scrollTop = top; }
    r.querySelector('[data-customize]').setAttribute('aria-expanded', String(H.editing));
    if (keep && !document.activeElement?.closest?.('.hc')) r.querySelector(keep)?.focus();
    tick();
  }
  async function save(next) {
    H.layout = cleanLayout(next);
    S.settings.homeLayout = H.layout;
    draw();
    try { await api.updateSettings({ homeLayout: H.layout }); } catch (err) { toast(errText(err), 'error'); }
  }
  // The gauges are read only while their panel is on screen.
  const shown = () => S.view === 'home' && !document.hidden && root() && (H.layout.left.includes('pc') || H.layout.right.includes('pc'));
  function tick() {
    if (!shown()) { clearInterval(H.timer); H.timer = null; return; }
    if (H.timer) return;
    const read = async () => {
      if (!shown()) { clearInterval(H.timer); H.timer = null; return; }
      try { H.load = await api.homeLoad(); } catch { H.load = null; }
      const body = root()?.querySelector('[data-panel="pc"] .hc-body'); if (body) body.innerHTML = BODY.pc();
    };
    H.timer = setInterval(read, 3000); read();
  }
  window.addEventListener('resize', () => { if (root() && H.editing) draw(); });
  document.addEventListener('visibilitychange', () => { if (root()) tick(); });

  function go(where) {
    if (where === 'online') $('#online-badge').click();
    else if (where === 'files') showSettings('privacy');
    else if (where === 'commands') { $('#auto-approve').click(); setTimeout(draw, 400); } // the switch in the message box, with its own warning
    else setView(where);
  }
  function close(focus) { H.editing = false; draw(); if (focus) root().querySelector('[data-customize]').focus(); }

  page().addEventListener('click', (e) => {
    if (!root()) return;
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if ('customize' in d) { H.editing = !H.editing; H.allTools = false; draw(); if (H.editing) root().querySelector('[data-done]').focus(); }
    else if ('done' in d) close();
    else if ('mic' in d) openInteract();
    else if ('all' in d) { H.allTools = !H.allTools; draw(); if (H.allTools) root().querySelector('.hc-all').scrollIntoView({ block: 'nearest' }); }
    else if ('original' in d) { H.editing = false; switchLook(); }
    else if ('reset' in d) save(defaultLayout());
    else if (d.preset) save(applyPreset(H.layout, d.preset));
    else if (d.scorpion) save({ ...H.layout, scorpion: d.scorpion });
    else if (d.move) save(movePanel(H.layout, d.id, Number(d.move)));
    else if (d.side) save(placePanel(H.layout, d.id, d.side));
    else if (d.chat) { openThread(d.chat).then(() => setView('chat')).catch((err) => toast(errText(err), 'error')); }
    else if (d.go) go(d.go);
  });
  page().addEventListener('change', (e) => {
    if (!root()) return;
    if (e.target.dataset.flag) save({ ...H.layout, [e.target.dataset.flag]: e.target.checked });
    else if (e.target.dataset.shortcut) save(toggleShortcut(H.layout, e.target.dataset.shortcut));
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && H.editing && S.view === 'home' && root()) { e.preventDefault(); close(true); } });
  // Drag a panel onto another (it goes before it), or onto a side.
  page().addEventListener('dragstart', (e) => { const p = H.editing && e.target.closest?.('.hc-panel'); if (!p) return; H.dragging = p.dataset.panel; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', H.dragging); p.classList.add('dragging'); });
  page().addEventListener('dragover', (e) => { const col = H.dragging && e.target.closest?.('.hc-col'); if (!col) return; e.preventDefault(); for (const x of page().querySelectorAll('.over')) x.classList.remove('over'); (e.target.closest('.hc-panel') || col).classList.add('over'); });
  page().addEventListener('drop', (e) => { const col = H.dragging && e.target.closest?.('.hc-col'); if (!col) return; e.preventDefault(); const id = H.dragging; H.dragging = null; save(placePanel(H.layout, id, col.dataset.col, e.target.closest('.hc-panel')?.dataset.panel || null)); });
  page().addEventListener('dragend', () => { H.dragging = null; for (const x of page().querySelectorAll('.over, .dragging')) x.classList.remove('over', 'dragging'); });

  return {
    show() { H.layout = cleanLayout(S.settings.homeLayout); H.editing = false; H.allTools = false; draw(); },
    update({ activity } = {}) { if (activity) H.activity = activity; if (root()) draw(); },
    leave() { clearInterval(H.timer); H.timer = null; H.editing = false; },
  };
}
