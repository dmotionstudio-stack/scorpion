// The floating voice's two small windows (src/main/orb-float.js): the orb (on Scorpion OS's desktop, "?bar": the assistant's bar), and with "?card" the card beside it. They show what
// Scorpion's own window reports (listening, thinking, the words) and pass clicks on to it.
import { cardShows } from '../shared/orb-float.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const isCard = location.search === '?card';
const isBar = location.search === '?bar';
$(isCard ? '#card' : isBar ? '#bar' : '#orb').hidden = false;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) api.floatDo({ what: b.dataset.do, id: b.dataset.id }); });
const setAccent = (m) => {
  if (m.accent) document.documentElement.style.setProperty('--accent', m.accent);
  document.body.classList.toggle('desktop', Boolean(m.desktop)); // Scorpion OS: the armored look
};

if (isCard) card(); else if (isBar) bar(); else orb();

// The glowing bar: type to Scorpion or talk. It glows in the theme's colour and pulses while Scorpion is busy.
function bar() {
  api.onFloatState((m) => {
    setAccent(m);
    const busy = m.state !== 'standby' || Boolean(m.talk);
    document.body.classList.toggle('busy', busy);
    $('#bar-text').placeholder = busy && m.label ? m.label : 'Ask Scorpion anything';
    put(Boolean(m.collapsed));
  });
  // The handle, as on the desktop's side menu: it puts the bar away and brings it back.
  const handle = $('#bar-handle');
  function put(away) {
    document.body.classList.toggle('collapsed', away);
    handle.querySelector('span').textContent = away ? '\u2039' : '\u203a'; // turned a quarter: up, and down
    handle.title = away ? 'Show the assistant bar' : 'Hide the assistant bar';
    handle.setAttribute('aria-label', handle.title);
    handle.setAttribute('aria-expanded', String(!away));
    $('#bar-say').inert = away;
  }
  put(false);
  handle.addEventListener('click', () => {
    const away = !document.body.classList.contains('collapsed');
    put(away);
    api.floatDo({ what: 'collapse', id: away ? '1' : '' });
  });
  $('#bar-say').addEventListener('submit', (e) => {
    e.preventDefault();
    const said = $('#bar-text').value.trim();
    if (!said) return;
    $('#bar-text').value = '';
    api.floatDo({ what: 'say', id: said });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.floatDo({ what: 'close' }); });
}

function orb() {
  const stage = $('#stage');
  let view = null;
  let building = null;
  let state = '';
  let accent = '';
  // Always the orb, also when the big screen shows the humanoid: that figure needs a whole screen (this small it is one white glow).
  function build(m) {
    building ??= import('./orb.js').then(({ createOrb }) => {
      accent = m.accent;
      view = createOrb(stage, { accent, quality: 'low', transparent: true }); // small, and the graphics card is shared with the model
      view.start();
      return view;
    });
    return building;
  }
  const born = Date.now();
  api.onFloatState(async (m) => {
    setAccent(m);
    $('#label').textContent = m.label || '';
    $('#label').classList.toggle('on', m.state !== 'standby' || Date.now() - born < 8000); // waiting quietly, the words show with the pointer on it
    const v = await build(m).catch(() => null);
    if (!v) return;
    if (m.accent && m.accent !== accent) { accent = m.accent; v.setAccent?.(accent); }
    if (m.state !== state) { state = m.state; v.setState(state); v.setFrameCap?.(state === 'standby' ? 15 : state === 'thinking' || state === 'acting' ? 20 : 30); }
    v.setLevel?.(m.level || 0);
  });
  setTimeout(() => { if (state === 'standby') $('#label').classList.remove('on'); }, 8200);
  // On Scorpion OS's desktop a click opens the assistant's panel, and there is no hiding it.
  let desktop = false;
  api.onFloatState((m) => {
    desktop = Boolean(m.desktop);
    $('[data-do="hide"]').hidden = desktop;
  });

  // A click talks, a drag moves it, the wheel makes it bigger or smaller.
  let drag = null;
  stage.addEventListener('pointerdown', (e) => { if (e.button === 0) { drag = { x: e.screenX, y: e.screenY, far: false }; stage.setPointerCapture(e.pointerId); } });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
    if (!drag.far && Math.hypot(dx, dy) < 5) return;
    drag = { x: e.screenX, y: e.screenY, far: true };
    api.floatMove({ dx, dy });
  });
  stage.addEventListener('pointerup', () => { if (drag && !drag.far) api.floatDo({ what: desktop ? 'panel' : 'talk' }); drag = null; });
  stage.addEventListener('pointercancel', () => { drag = null; });
  window.addEventListener('wheel', (e) => { e.preventDefault(); api.floatResize(e.deltaY < 0 ? 1.08 : 0.92); }, { passive: false });
}

function card() {
  const box = $('#card');
  let m = {};
  let words = '';
  let quietSince = Date.now();
  let over = false;
  let sent = -1;
  const text = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  function draw() {
    const { you = '', reply = '', ask = '', say = {} } = m;
    text('#you', you);
    text('#reply', reply);
    text('#ask', ask);
    text('#ask-title', say.waiting || '');
    $('#you-part').hidden = !you;
    $('#reply-part').hidden = !reply || Boolean(ask);
    $('#ask-part').hidden = !ask;
    for (const b of document.querySelectorAll('.row button')) {
      const what = b.dataset.do;
      text(`.row [data-do="${what}"]`, say[what] || '');
      b.hidden = what === 'yes' || what === 'no' ? !ask : what === 'stop' ? Boolean(ask) || m.state === 'standby' && !m.talk : false;
      if (what === 'yes' || what === 'no') b.dataset.id = m.askId || ''; // the answer goes to the question that was on the card
    }
    const panel = Boolean(m.panel);
    $('#panel').hidden = $('#panel-head').hidden = !panel;
    text('#panel-state', m.state && m.state !== 'standby' ? `Scorpion · ${m.label || m.state}` : 'Scorpion');
    if (panel) $('.row [data-do="open"]').hidden = true; // "Full view" is in the panel
    const shows = over || cardShows({ ask, you, reply, state: m.talk ? 'talk' : m.state, quietFor: Date.now() - quietSince, panel });
    const height = shows && (panel || ask || you || reply) ? Math.ceil(box.getBoundingClientRect().height) + 24 : 0;
    if (height !== sent) { sent = height; api.floatCard(height); }
  }
  api.onFloatState((next) => {
    m = next;
    setAccent(m);
    const now = `${m.you}\n${m.reply}\n${m.ask}`;
    if (now !== words || m.state !== 'standby') { words = now; quietSince = Date.now(); }
    draw();
  });
  $('#say').addEventListener('submit', (e) => {
    e.preventDefault();
    const said = $('#say-text').value.trim();
    if (!said) return;
    $('#say-text').value = '';
    api.floatDo({ what: 'say', id: said });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.floatDo({ what: 'close' }); });
  box.addEventListener('pointerenter', () => { over = true; }); // being read: it stays
  box.addEventListener('pointerleave', () => { over = false; quietSince = Date.now(); });
  setInterval(draw, 1000);
}
