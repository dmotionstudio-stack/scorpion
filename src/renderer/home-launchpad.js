// Home in the Launch pad look: a "Scorpion OS" launcher — painted night scenery, the glowing
// scorpion, a greeting and clock, the ask box, Scorpion's tools as a dock, and a few live cards
// (AI assistant, system load, recent chats). The scenery and scorpion are drawn in code (no photos),
// so the look needs no image of its own. Every other look keeps its own Home; this one is chosen
// when the theme is "launchpad" (home-ui.js). It reuses the shared #home-page ask and tool handlers.

const ico = (paths) => `<svg class="lp-ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const MIC = ico('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
const SEND = ico('<path d="M12 19V5M6 11l6-6 6 6"/>');
const SEARCH = ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/>');

// SCORPION, drawn top-down with its gradient following the theme accent (--accent-bright/-/-deep).
function scorpionSvg() {
  const seg = (x, y, rx, ry, a) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${a} ${x} ${y})"/>`;
  const pts = [[100, 139], [106, 156], [120, 169], [139, 171], [155, 160], [162, 142]];
  const tail = pts.map(([x, y], i) => {
    const [px, py] = pts[Math.max(0, i - 1)]; const [nx, ny] = pts[Math.min(pts.length - 1, i + 1)];
    return seg(x, y, 10.6, 8.6 - i * 0.7, (Math.atan2(ny - py, nx - px) * 180 / Math.PI).toFixed(1));
  }).join('');
  const plates = [[88, 17, 7], [99, 18, 6.4], [109.5, 17, 6.2], [119.5, 15, 6], [129, 12, 5.6]].map(([y, rx, ry]) => seg(100, y, rx, ry, 0)).join('');
  const claw = '<path d="M0 6C-15 2-23-17-15-38C-12-45-7-50-1-53C-7-39-7-28-1-21C5-27 9-36 8-47C19-36 21-14 11 0C8 4 4 7 0 6Z"/>';
  const half = `<path class="limb" d="M91 72L70 63L60 45" stroke-width="8"/><g transform="translate(58 44) rotate(-12)">${claw}</g>
    <path class="limb" stroke-width="4.6" d="M86 84L64 74L48 84M85 93L60 89L43 105M86 103L62 107L49 126M89 113L70 124L63 145"/>`;
  return `<svg viewBox="22 -14 156 200" aria-hidden="true"><defs><linearGradient id="lp-sg" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="140" y2="180">
    <stop offset="0" style="stop-color:var(--accent-bright)"/><stop offset=".5" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--accent-deep)"/></linearGradient></defs>
    <g transform="rotate(24 100 90)" fill="url(#lp-sg)"><g>${half}</g><g transform="matrix(-1 0 0 1 200 0)">${half}</g>
    <path d="M86 80C84 67 91 60 100 60C109 60 116 67 114 80Z"/><g class="lp-plate">${plates}${tail}</g>
    <path d="M154 134C152 122 158 112 170 108C162 100 146 101 138 113C146 110 151 113 149 119C147 126 149 131 154 134Z" transform="translate(4 4)"/></g></svg>`;
}

// ---- painted scenery: ridged value-noise mountains, a water reflection and an accent-lit sky ----
const R = new Float32Array(65536); { let s = 7; for (let i = 0; i < 65536; i++) { s = (s * 1664525 + 1013904223) >>> 0; R[i] = s / 4294967296; } }
const noise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const top = (yi & 255) << 8, low = ((yi + 1) & 255) << 8, l = xi & 255, r = (xi + 1) & 255;
  const a = R[top | l], b = R[top | r], c = R[low | l], d = R[low | r];
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
};
const ridged = (x, y, o) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { v += a * (1 - Math.abs(2 * noise(x, y) - 1)); t += a; a *= 0.5; x = x * 2.03 + 17; y = y * 2.03 + 9; } return v / t; };
const clamp = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function paint(cv) {
  const W = cv.width, H = cv.height;
  if (!W || !H) return;
  const accRaw = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim();
  const acc = (accRaw ? accRaw.split(',').map(Number) : [255, 150, 40]);
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), px = img.data;
  const horizon = Math.round(H * 0.72), sun = W * 0.52;
  const top0 = [5, 8, 17], low0 = [30, 36, 58];
  const peaks = (u, list) => Math.max(0, ...list.map(([c, w, k]) => k * (1 - Math.abs(u - c) / w)));
  const layers = [
    { s: 9, base: .02, amp: .20, f: 6, shape: () => .8, far: .6 },
    { s: 77, base: 0, amp: .56, f: 4.5, shape: (u) => peaks(u, [[.645, .24, 1.08], [.55, .16, .55], [.76, .2, .74], [.93, .16, .6], [.24, .16, .42], [.06, .2, .62], [.4, .1, .2]]), far: .1 },
  ];
  const tops = layers.map((l) => Float32Array.from({ length: W }, (_, x) => { const u = x / W; return horizon - H * (l.base + l.amp * l.shape(u) * (.62 + .38 * ridged(u * l.f * 2.4, l.s, 6))); }));
  for (let y = 0; y < horizon; y++) for (let x = 0; x < W; x++) {
    const v = y / horizon; let c = mix(top0, low0, v ** 1.8);
    const g = Math.exp(-(((x - sun) / (W * .33)) ** 2) - ((1 - v) / .3) ** 2); c = mix(c, acc, g * .55);
    c = mix(c, acc, clamp(noise(x / 190 + 5, y / 34) * noise(x / 60, y / 13) * 2 - .7) * v * .22);
    const r0 = R[(x * 7919 + y * 104729) & 65535]; if (r0 > .9991) c = mix(c, [255, 255, 255], (1 - v) * .8);
    for (let i = 0; i < layers.length; i++) { const l = layers[i], t = tops[i][x]; if (y < t) continue;
      const d = y - t, dirx = x < sun ? 1 : -1, sx = (x - dirx * d * .55) / 58, sy = (y + d * .2) / 80 + l.s, e = .05, dir = clamp((x - sun) / 90 * .5 + .5) * 2 - 1;
      const n = ridged(sx, sy, 5), slope = (ridged(sx + e, sy + e * .4, 5) - n) / e, lit = clamp(.42 + dir * slope * .34);
      let r = mix([7, 9, 16], [66, 70, 88], lit * lit);
      r = mix(r, acc, lit ** 2.4 * .95 * Math.exp(-d / (H * .24)));
      r = mix(r, mix([34, 36, 54], acc, .16), l.far + (1 - l.far) * .35 * clamp(1 - (horizon - y) / (H * .16)));
      c = r; }
    const k = (y * W + x) * 4; px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255;
  }
  for (let y = horizon; y < H; y++) { const w = (y - horizon) / (H - horizon), sy = Math.max(0, horizon - 1 - Math.round((y - horizon) * 1.7)); for (let x = 0; x < W; x++) {
    const rip = noise(x / 46, y / 2.2) - .5, sx = Math.max(0, Math.min(W - 1, Math.round(x + rip * (6 + 34 * w)))), q = (Math.max(0, Math.min(horizon - 1, sy + Math.round(rip * 14))) * W + sx) * 4;
    let c = mix([px[q], px[q + 1], px[q + 2]], [5, 8, 16], .3 + w * .45);
    const gl = Math.exp(-(((x - sun) / (W * (.04 + .07 * w))) ** 2)) * clamp(rip * 2.4 + .55) * (1 - w * .8); c = mix(c, acc, gl * .75);
    const k = (y * W + x) * 4; px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255; } }
  ctx.putImageData(img, 0, 0);
}

export function createLaunchpadHome({ api, $, esc, toast, errText, S, tools, icons, openThread, openInteract, setView, showSettings }) {
  const H = { activity: [], load: null, timer: null, clock: null, raf: null, resize: null };
  const page = () => $('#home-page');
  const root = () => page().querySelector('.lp');
  const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
  const clockText = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const titleOf = (id) => S.threads.find((t) => t.id === id)?.title || 'a chat';
  const ago = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
  const modelName = () => (S.settings.providers || []).find((p) => p.id === S.settings.chatSource)?.model || (S.models || []).find((m) => m.path === S.settings.chatModel)?.name || '';

  function statusLine() {
    if (S.engine?.loading) return 'Waking up the model…';
    const model = modelName();
    if (!model) return 'No model yet — open Models to choose one.';
    return S.settings.online ? 'Ready. It may use the internet.' : 'Ready. Everything stays on this computer.';
  }

  // One ring gauge, value 0–100 (null = not read yet).
  const ring = (value, label) => {
    const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
    return `<div class="lp-ring" style="--pct:${pct}"><div class="lp-ring-dial"><b>${value == null ? '…' : `${Math.round(pct)}%`}</b></div><span>${label}</span></div>`;
  };

  function cardsHtml() {
    const chats = S.threads.slice(0, 4);
    const busy = S.running.size;
    const wait = [...S.pending.values()][0];
    const assistant = wait
      ? `<button type="button" class="lp-ai need" data-chat="${esc(wait.threadId)}"><span class="lp-ai-t"><b>Needs your OK</b><small>${esc(titleOf(wait.threadId))}</small></span><span class="lp-ai-go">${SEND}</span></button>`
      : busy
        ? `<button type="button" class="lp-ai" data-chat="${esc([...S.running][0])}"><span class="lp-ai-t"><b>Working…</b><small>${esc(titleOf([...S.running][0]))}${busy > 1 ? ` and ${busy - 1} more` : ''}</small></span><span class="lp-ai-go">${SEND}</span></button>`
        : `<button type="button" class="lp-ai" data-tool="chat"><span class="lp-ai-t"><b>AI Assistant</b><small>Ask, plan or build — start a chat</small></span><span class="lp-ai-go">${SEND}</span></button>`;
    return `<section class="lp-card lp-card-ai">${assistant}</section>
      <section class="lp-card lp-card-sys"><header>System</header><div class="lp-rings">${ring(H.load?.cpu ?? null, 'Processor')}${ring(H.load?.memory ?? null, 'Memory')}</div></section>
      <section class="lp-card lp-card-chats"><header>Recent</header><div class="lp-chats">${chats.length
        ? chats.map((t) => `<button type="button" class="lp-chat" data-chat="${esc(t.id)}"><span class="t">${esc(t.title)}</span><span class="s">${S.running.has(t.id) ? 'working' : ago(t.updatedAt || 0)}</span></button>`).join('')
        : '<p class="lp-empty">No chats yet. Your first one will be here.</p>'}</div></section>`;
  }

  const dockHtml = () => tools().map((t) => `<button type="button" class="lp-dock-item" data-tool="${t.key}" title="${esc(t.note)}">${icons[t.key] || ''}<span>${esc(t.name)}</span></button>`).join('');

  function build() {
    page().innerHTML = `<div class="lp">
      <canvas class="lp-scene" data-scene="desk" aria-hidden="true"></canvas>
      <div class="lp-sheet">
        <header class="lp-top">
          <div class="lp-brand"><span class="lp-badge">${scorpionSvg()}</span><span class="lp-word">Scorpion <i>OS</i></span></div>
          <div class="lp-top-right"><span class="lp-clock" aria-hidden="true"></span><button type="button" class="lp-look" data-lp="look" title="Change the look in Settings">Change look</button></div>
        </header>
        <section class="lp-hero">
          <h1 class="lp-greet"></h1>
          <p class="lp-status" role="status"></p>
          <form class="lp-ask" id="home-ask" autocomplete="off">
            <span class="lp-ask-ic">${SEARCH}</span>
            <input id="home-input" placeholder="Ask Scorpion anything, or tell it what to do…" aria-label="Ask Scorpion">
            <button type="button" class="lp-mic" data-lp="mic" aria-label="Talk to Scorpion" title="Talk to Scorpion">${MIC}</button>
            <button type="submit" class="lp-send" aria-label="Ask">${SEND}</button>
          </form>
        </section>
        <div class="lp-cards"></div>
        <nav class="lp-dock" aria-label="Scorpion's tools"></nav>
      </div>
    </div>`;
  }
  const put = (sel, html) => { const el = root()?.querySelector(sel); if (el && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } return el; };

  function sizeCanvas() {
    const cv = root()?.querySelector('.lp-scene'); if (!cv) return null;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(1, Math.min(1200, Math.round(rect.width)));
    const h = Math.max(1, Math.min(560, Math.round(rect.height)));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; cv.dataset.painted = ''; }
    return cv;
  }
  function scene() {
    cancelAnimationFrame(H.raf);
    H.raf = requestAnimationFrame(() => { const cv = sizeCanvas(); if (cv && cv.dataset.painted !== '1') { paint(cv); cv.dataset.painted = '1'; } });
  }

  function draw() {
    if (!root()) build();
    put('.lp-cards', cardsHtml());
    put('.lp-dock', dockHtml());
    const greet = root().querySelector('.lp-greet'); if (greet) greet.textContent = greeting();
    const st = root().querySelector('.lp-status'); if (st && st.textContent !== statusLine()) st.textContent = statusLine();
    const clk = root().querySelector('.lp-clock'); if (clk) clk.textContent = clockText();
    scene();
    tick();
  }

  const shown = () => S.view === 'home' && !document.hidden && root() && document.documentElement.dataset.theme === 'launchpad';
  function tick() {
    if (!shown()) { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; return; }
    if (!H.timer) {
      const read = async () => {
        if (!shown()) { clearInterval(H.timer); H.timer = null; return; }
        try { H.load = await api.homeLoad(); } catch { H.load = null; }
        const el = root()?.querySelector('.lp-rings'); if (el) el.innerHTML = `${ring(H.load?.cpu ?? null, 'Processor')}${ring(H.load?.memory ?? null, 'Memory')}`;
      };
      H.timer = setInterval(read, 3000); read();
    }
    if (!H.clock) H.clock = setInterval(() => { const clk = root()?.querySelector('.lp-clock'); if (clk) clk.textContent = clockText(); }, 30000);
  }

  // Painting takes a moment, so it waits until the window has stopped changing size (the picture stretches until then).
  window.addEventListener('resize', () => { clearTimeout(H.resize); H.resize = setTimeout(() => { if (shown()) scene(); }, 200); });
  document.addEventListener('visibilitychange', () => { if (root()) tick(); });

  page().addEventListener('click', (e) => {
    if (!root()) return;
    const b = e.target.closest('button'); if (!b || !root().contains(b)) return;
    const d = b.dataset;
    if (d.lp === 'mic') { openInteract(); return; }
    if (d.lp === 'look') { showSettings('look'); return; }
    if (d.chat) { openThread(d.chat).then(() => setView('chat')).catch((err) => toast(errText(err), 'error')); }
    // data-tool buttons are handled by the shared #home-page handler in home-ui.js
  });

  return {
    show() { draw(); },
    update({ activity } = {}) { if (activity) H.activity = activity; if (root()) draw(); },
    leave() { clearInterval(H.timer); clearInterval(H.clock); H.timer = H.clock = null; cancelAnimationFrame(H.raf); },
  };
}
