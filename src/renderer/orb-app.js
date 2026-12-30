// The Orb as an app (orb-app.html): the orb or the humanoid in its own window. Like the assistant bar, it shows what Scorpion's own
// window reports (orb-float.js) and passes on what is typed or clicked.
const api = window.scorpion;
const $ = (s) => document.querySelector(s);
let view = null;
let look = '';
let settings = {};
let last = { state: 'standby' };
let turn = 0;
let askId = '';

const accent = () => last.accent || getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f5c518';

async function draw() {
  const want = settings.orbLook === 'humanoid' ? 'humanoid' : 'classic';
  for (const b of document.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String(b.dataset.look === want));
  if (want === look) return;
  look = want;
  const mine = ++turn;
  const options = { accent: accent(), quality: 'low', transparent: true }; // no box behind the figure
  try {
    const make = want === 'humanoid'
      ? (await import('./humanoid.js')).createHumanoid
      : (await import('./orb.js')).createOrb;
    if (mine !== turn) return;
    view?.dispose?.();
    $('#stage').replaceChildren();
    view = make($('#stage'), want === 'humanoid' ? { ...options, lines: settings.orbLines, style: settings.orbStyle, glow: settings.orbGlow } : options);
    view.setState(last.state);
    view.setFrameCap?.(30);
    view.start();
  } catch { $('#state').textContent = 'This computer cannot draw the orb; you can still talk and type.'; }
}

const use = (s) => { if (!s) return; settings = s; if (s.theme) document.documentElement.dataset.theme = s.theme; draw(); };

api.onFloatState((m) => {
  last = m;
  askId = m.askId || '';
  view?.setState(m.state);
  view?.setLevel?.(m.level || 0);
  $('#state').textContent = m.label || 'Ready';
  for (const part of ['you', 'reply', 'ask']) $(`#${part}`).textContent = m[part] || '';
  $('#answer').hidden = !m.ask;
  $('#words').scrollTop = $('#words').scrollHeight;
});

const act = (what, id) => api.floatDo({ what, id }).catch(() => {});
$('#say').addEventListener('submit', (e) => {
  e.preventDefault();
  const said = $('#text').value.trim();
  if (!said) return;
  $('#text').value = '';
  act('say', said);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do], [data-look]');
  if (!b) return;
  if (b.dataset.look) api.updateSettings({ orbLook: b.dataset.look }).then(use).catch(() => {});
  else act(b.dataset.do, askId);
});
api.onSettingsChanged?.(use);
api.state().then((s) => use(s.settings)).catch(() => {});
api.floatNow().catch(() => {});
