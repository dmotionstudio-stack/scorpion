// The Scorpion AI bar at the bottom centre of Scorpion OS's desktop
// (search.html): type a question or tap the mic. A short answer opens in a
// card that grows upward from the bar; "Open in Scorpion AI" carries anything
// longer into the full assistant. It gives way to the installer, and to a tail
// lying along the bottom. The start menu (the tail's gold button) still has the
// app/file/settings search.
import { installerOpen, tailOptions } from './tail-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const BAR = 44; // the resting bar's height, in the page's own pixels (matches the host)

let installing = false;
let covered = false;
let open = false; // the bar is focused or showing an answer (taller, with the keyboard)
let busy = false; // a question is in flight

// The host makes the panel as tall as the page needs and, while open, gives it
// the keyboard. Hidden entirely behind the installer or a bottom-edge tail.
function place() {
  if (installing || covered) { api.host?.({ type: 'size', panel: 'search', height: BAR, visible: false }); return; }
  const h = $('#answer').hidden ? BAR : Math.min(Math.ceil(document.body.scrollHeight), 440);
  api.host?.({ type: 'size', panel: 'search', height: h, visible: true, opened: open });
}

function collapse() {
  open = false;
  busy = false;
  $('#q').value = '';
  $('#answer').hidden = true;
  $('#ans-text').textContent = '';
  $('#ans-actions').hidden = true;
  place();
}

function messageFor(error) {
  if (error === 'no-model') return 'No chat model is loaded yet — open Scorpion AI to set one up.';
  if (error === 'remote') return 'Your model answers online, so ask in Scorpion AI.';
  if (error === 'empty') return 'Ask me something.';
  return 'I could not answer that here. Try it in Scorpion AI.';
}

async function ask() {
  const text = $('#q').value.trim();
  if (!text || busy) return;
  busy = true;
  open = true;
  $('#answer').hidden = false;
  $('#ans-actions').hidden = true;
  $('#ans-text').className = 'wait';
  $('#ans-text').textContent = 'Thinking…';
  place();
  let res;
  try { res = await api.shellAsk(text); } catch { res = { ok: false, error: 'failed' }; }
  busy = false;
  if (!open) return; // closed while waiting
  $('#ans-text').className = '';
  if (res?.ok && res.answer) {
    $('#ans-text').textContent = res.answer;
  } else {
    $('#ans-text').textContent = messageFor(res?.error);
  }
  $('#ans-actions').hidden = false;
  place();
}

$('#bar').addEventListener('submit', (e) => { e.preventDefault(); ask(); });
$('#bar').addEventListener('click', (e) => { if (!e.target.closest('#mic')) $('#q').focus(); });
$('#q').addEventListener('focus', () => { if (!open) { open = true; place(); } });
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Escape') collapse(); });
$('#mic').addEventListener('click', () => { collapse(); api.shellShow?.({ view: 'orb', talk: true }).catch(() => {}); });
$('#open-ai').addEventListener('click', () => { collapse(); api.shellShow?.('ai').catch(() => {}); });
$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#ans-text').textContent); $('#copy').textContent = 'Copied'; setTimeout(() => { $('#copy').textContent = 'Copy'; }, 1200); } catch { /* no clipboard */ }
});

// The host closes the bar when the click or keyboard moves away from it.
window.scorpionPanel = { close: collapse, toggle: () => $('#q').focus() };

function use(s) {
  if (!s) return;
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  const tail = tailOptions(s.taskbar?.tail);
  covered = tail.shape === 'straight' && tail.corner.startsWith('bottom');
  place();
}
async function watchInstaller() {
  const list = await api.shellWindows().catch(() => null);
  if (!list || installerOpen(list) === installing) return;
  installing = !installing;
  if (installing) collapse();
  place();
}
api.onSettingsChanged?.(use);
api.state?.().then((st) => use(st?.settings)).catch(place);
watchInstaller();
setInterval(watchInstaller, 3000);
place();
