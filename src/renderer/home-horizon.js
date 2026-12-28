// Home in the Horizon look: a "Scorpion OS" launcher with an animated sunset sky — drifting
// clouds, a glowing sun and its reflection, a faint neural constellation — a big clock, an
// AI-styled ask bar (glowing orb, suggestion chips), and floating glass cards (AI assistant,
// system load, recent chats) over a light tool dock. The sky is drawn with CSS layers (no
// photos, no canvas), so it's cheap and all motion stops for reduced-motion users. Chosen when
// the theme is "horizon" (home-ui.js). It reuses the shared #home-page ask and tool handlers.

const ico = (paths) => `<svg class="hz-ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const MIC = ico('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
const SEND = ico('<path d="M12 19V5M6 11l6-6 6 6"/>');

// The kunai mark (Scorpion's app icon), its gold following the theme accent (--accent-bright/-/-deep).
function kunaiSvg() {
  return `<svg class="hz-kunai" viewBox="0 0 100 100" aria-hidden="true"><defs>
    <linearGradient id="hz-blade" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="var(--accent-bright)"/><stop offset=".5" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-deep)"/></linearGradient></defs>
    <polygon points="20,20 30,52 42,60 26,46" fill="url(#hz-blade)"/>
    <polygon points="20,20 52,40 42,60 30,52" fill="var(--accent-deep)"/>
    <rect x="46" y="58" width="30" height="7" rx="3" transform="rotate(42 46 58)" fill="var(--accent-2)"/>
    <g stroke="var(--accent-ink)" stroke-width="2.4"><line x1="52" y1="60" x2="55" y2="66"/><line x1="58" y1="66" x2="61" y2="72"/><line x1="64" y1="72" x2="67" y2="78"/></g>
    <circle cx="80" cy="81" r="7" fill="none" stroke="url(#hz-blade)" stroke-width="4.5"/></svg>`;
}

// The sky: layered gradients, a few stars, drifting clouds, a glowing sun and reflection, a faint
// neural constellation, and two ridgelines over water. All static DOM; CSS does the motion.
function skyHtml() {
  const stars = [[8, 16], [12, 34], [7, 58], [14, 76], [18, 88], [10, 68]]
    .map(([t, l], i) => `<span class="hz-star" style="top:${t}%;left:${l}%;animation-delay:${(i * 0.6).toFixed(1)}s"></span>`).join('');
  const neural = `<svg class="hz-neural" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
    <g stroke="#9fd0ff" stroke-width="0.5"><line x1="48" y1="24" x2="102" y2="40"/><line x1="102" y1="40" x2="174" y2="20"/><line x1="174" y1="20" x2="228" y2="46"/><line x1="228" y1="46" x2="264" y2="26"/><line x1="102" y1="40" x2="150" y2="64"/></g>
    <g fill="#bfe0ff">${[[48, 24], [102, 40], [174, 20], [228, 46], [264, 26], [150, 64]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="1.6" style="animation-delay:${(i * 0.5).toFixed(1)}s"/>`).join('')}</g></svg>`;
  return `<div class="hz-sky" aria-hidden="true">
    ${stars}${neural}
    <div class="hz-cloud hz-c1"></div><div class="hz-cloud hz-c2"></div>
    <div class="hz-sunglow"></div><div class="hz-sun"></div>
    <div class="hz-ridge hz-ridge-far"></div><div class="hz-ridge hz-ridge-near"></div>
    <div class="hz-horizon-line"></div><div class="hz-water"></div><div class="hz-reflect"></div>
  </div>`;
}

export function createHorizonHome({ api, $, esc, toast, errText, S, tools, icons, openThread, openInteract, setView, showSettings }) {
  const H = { activity: [], load: null, timer: null, clock: null };
  const page = () => $('#home-page');
  const root = () => page().querySelector('.hz');
  const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
  const clockText = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const titleOf = (id) => S.threads.find((t) => t.id === id)?.title || 'a chat';
  const ago = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  const modelName = () => (S.settings.providers || []).find((p) => p.id === S.settings.chatSource)?.model || (S.models || []).find((m) => m.path === S.settings.chatModel)?.name || '';

  // An AI-flavoured status line: what's in flight, then whether it's ready / private.
  function statusLine() {
    if (S.engine?.loading) return 'Waking up the model…';
    if (!modelName()) return 'No model yet — open Models to choose one.';
    const bits = [];
    const busy = S.running.size; if (busy) bits.push(`${busy} ${busy === 1 ? 'chat' : 'chats'} working`);
    const waits = S.pending.size; if (waits) bits.push(`${waits} waiting for you`);
    const ready = S.settings.online ? 'Ready — it may use the internet.' : 'Everything stays on this computer.';
    return bits.length ? `${bits.join(' · ')} · ${ready}` : ready;
  }

  // One ring gauge, value 0–100 (null = not read yet).
  const ring = (value, label) => {
    const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
    return `<div class="hz-ring" style="--pct:${pct}"><div class="hz-ring-dial"><b>${value == null ? '…' : `${Math.round(pct)}%`}</b></div><span>${label}</span></div>`;
  };

  const CHIPS = ['Plan my day', 'Summarize a file', 'Help me write something'];
  const chipsHtml = () => CHIPS.map((c) => `<button type="button" class="hz-chip" data-hz-chip="${esc(c)}"><span class="hz-chip-ic">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}</span>${esc(c)}</button>`).join('');

  function cardsHtml() {
    const chats = S.threads.slice(0, 4);
    const busy = S.running.size;
    const wait = [...S.pending.values()][0];
    const assistant = wait
      ? `<button type="button" class="hz-ai need" data-chat="${esc(wait.threadId)}"><span class="hz-ai-orb">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}</span><span class="hz-ai-t"><b>Needs your OK</b><small>${esc(titleOf(wait.threadId))}</small></span><span class="hz-ai-go">${SEND}</span></button>`
      : busy
        ? `<button type="button" class="hz-ai" data-chat="${esc([...S.running][0])}"><span class="hz-ai-orb">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}</span><span class="hz-ai-t"><b>Working…</b><small>${esc(titleOf([...S.running][0]))}${busy > 1 ? ` and ${busy - 1} more` : ''}</small></span><span class="hz-ai-go">${SEND}</span></button>`
        : `<button type="button" class="hz-ai" data-tool="chat"><span class="hz-ai-orb">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}</span><span class="hz-ai-t"><b>AI Assistant</b><small>Ask, plan or build — start a chat</small></span><span class="hz-ai-go">${SEND}</span></button>`;
    return `<section class="hz-card hz-card-ai">${assistant}</section>
      <section class="hz-card hz-card-sys"><header>System</header><div class="hz-rings">${ring(H.load?.cpu ?? null, 'Processor')}${ring(H.load?.memory ?? null, 'Memory')}</div></section>
      <section class="hz-card hz-card-chats"><header>Recent</header><div class="hz-chats">${chats.length
        ? chats.map((t) => `<button type="button" class="hz-chat" data-chat="${esc(t.id)}"><span class="t">${esc(t.title)}</span><span class="s">${S.running.has(t.id) ? 'working' : ago(t.updatedAt || 0)}</span></button>`).join('')
        : '<p class="hz-empty">No chats yet. Your first one will be here.</p>'}</div></section>`;
  }

  const dockHtml = () => tools().map((t) => `<button type="button" class="hz-dock-item" data-tool="${t.key}" title="${esc(t.note)}">${icons[t.key] || ''}<span>${esc(t.name)}</span></button>`).join('');

  function build() {
    page().innerHTML = `<div class="hz">
      ${skyHtml()}
      <div class="hz-sheet">
        <header class="hz-top">
          <div class="hz-brand"><span class="hz-badge">${kunaiSvg()}</span><span class="hz-word">Scorpion <i>OS</i></span></div>
          <button type="button" class="hz-look" data-hz="look" title="Change the look in Settings">Change look</button>
        </header>
        <section class="hz-hero">
          <div class="hz-eyebrow">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}<span class="hz-greet"></span></div>
          <div class="hz-clock" aria-hidden="true"></div>
          <p class="hz-status" role="status"></p>
          <div class="hz-chips">${chipsHtml()}</div>
          <form class="hz-ask" id="home-ask" autocomplete="off">
            <span class="hz-ask-orb">${ico('<path d="M5 3l1.6 3.4L10 8 6.6 9.6 5 13 3.4 9.6 0 8l3.4-1.6z" transform="translate(7 5)"/>')}</span>
            <input id="home-input" placeholder="Ask Scorpion anything, or tell it what to do…" aria-label="Ask Scorpion">
            <button type="button" class="hz-mic" data-hz="mic" aria-label="Talk to Scorpion" title="Talk to Scorpion">${MIC}</button>
            <button type="submit" class="hz-send" aria-label="Ask">${SEND}</button>
          </form>
        </section>
        <div class="hz-cards"></div>
        <nav class="hz-dock" aria-label="Scorpion's tools"></nav>
      </div>
    </div>`;
  }
  const put = (sel, html) => { const el = root()?.querySelector(sel); if (el && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } return el; };

  function draw() {
    if (!root()) build();
    put('.hz-cards', cardsHtml());
    put('.hz-dock', dockHtml());
    const greet = root().querySelector('.hz-greet'); if (greet) greet.textContent = greeting();
    const st = root().querySelector('.hz-status'); if (st && st.textContent !== statusLine()) st.textContent = statusLine();
    const clk = root().querySelector('.hz-clock'); if (clk) clk.textContent = clockText();
    tick();
  }

  const shown = () => S.view === 'home' && !document.hidden && root() && document.documentElement.dataset.theme === 'horizon';
  function tick() {
    if (!shown()) { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; return; }
    if (!H.timer) {
      const read = async () => {
        if (!shown()) { clearInterval(H.timer); H.timer = null; return; }
        try { H.load = await api.homeLoad(); } catch { H.load = null; }
        const el = root()?.querySelector('.hz-rings'); if (el) el.innerHTML = `${ring(H.load?.cpu ?? null, 'Processor')}${ring(H.load?.memory ?? null, 'Memory')}`;
      };
      H.timer = setInterval(read, 3000); read();
    }
    if (!H.clock) H.clock = setInterval(() => { const clk = root()?.querySelector('.hz-clock'); if (clk) clk.textContent = clockText(); }, 30000);
  }

  document.addEventListener('visibilitychange', () => { if (root()) tick(); });

  page().addEventListener('click', (e) => {
    if (!root()) return;
    const b = e.target.closest('button'); if (!b || !root().contains(b)) return;
    const d = b.dataset;
    if (d.hz === 'mic') { openInteract(); return; }
    if (d.hz === 'look') { showSettings('look'); return; }
    if (d.hzChip != null) { const inp = root().querySelector('#home-input'); if (inp) { inp.value = d.hzChip; inp.focus(); } return; }
    if (d.chat) { openThread(d.chat).then(() => setView('chat')).catch((err) => toast(errText(err), 'error')); }
    // data-tool buttons are handled by the shared #home-page handler in home-ui.js
  });

  return {
    show() { draw(); },
    update({ activity } = {}) { if (activity) H.activity = activity; if (root()) draw(); },
    leave() { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; },
  };
}
