// Notifications on Scorpion OS (the native shell host is the session's
// notification server and shows this page as a panel beside the rail):
// a card for each new one for a few seconds (urgent ones stay), and the full
// Today panel when the bell or the clock is clicked (the time, the week, and
// the day along a tail). Buttons on a card are the app's own actions.
import { bend, monthCells, sameDay, timeline, weekDays } from './today-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (at) => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.round(m / 60)}h`; };

let listOpen = false;
const pops = new Map(); // id → timer
let dismissMs = 5000; // how long a card stays before it fades (Settings → Desktop; 0: until dismissed)

// The host makes the panel as tall as what's shown, and hides it when empty.
function fit() {
  const h = Math.ceil(document.body.scrollHeight);
  api.host({ type: 'size', panel: 'notify', height: h, visible: listOpen || pops.size > 0, opened: listOpen });
}

function card(n, { list = false } = {}) {
  // Actions come as [key, label, key, label…]; "default" is a click on the card.
  const acts = [];
  for (let i = 0; i + 1 < n.actions.length; i += 2) if (n.actions[i] !== 'default') acts.push([n.actions[i], n.actions[i + 1]]);
  const icon = n.icon && /^(data:|file:)/.test(n.icon) ? `<img class="nt-icon" src="${esc(n.icon)}" alt="">` : `<span class="nt-icon nt-letter">${esc((n.app || n.summary || '?').slice(0, 1).toUpperCase())}</span>`;
  return `<div class="nt-card${n.urgency >= 2 ? ' urgent' : ''}${list ? ' in-list' : ''}" data-id="${n.id}">
    ${icon}
    <div class="nt-text"><div class="nt-top"><span class="nt-app">${esc(n.app)}</span><span class="nt-when">${ago(n.at)}</span></div>
      <div class="nt-summary">${esc(n.summary)}</div>${n.body ? `<div class="nt-body">${esc(n.body)}</div>` : ''}
      ${acts.length ? `<div class="nt-acts">${acts.map(([k, l]) => `<button data-act="${esc(k)}">${esc(l)}</button>`).join('')}</div>` : ''}</div>
    <button class="nt-x" data-close title="Dismiss">×</button>
  </div>`;
}

function showPop(n) {
  if (listOpen) { renderList(); return; }
  $('#nt-pops').insertAdjacentHTML('afterbegin', card(n));
  clearTimeout(pops.get(n.id));
  // A card that asks something (buttons) stays longer; urgent ones, and any card
  // when the timer is set to "until I dismiss them" (0), stay until closed.
  const hasAct = n.actions.some((a, i) => i % 2 === 0 && a !== 'default');
  const ms = dismissMs === 0 ? 0 : hasAct ? Math.max(dismissMs, 20000) : dismissMs;
  pops.set(n.id, (n.urgency >= 2 || ms === 0) ? null : setTimeout(() => dropPop(n.id), ms));
  while ($('#nt-pops').children.length > 3) dropPop(Number($('#nt-pops').lastElementChild.dataset.id));
  fit();
}
function dropPop(id) {
  clearTimeout(pops.get(id));
  pops.delete(id);
  $(`#nt-pops [data-id="${id}"]`)?.remove();
  fit();
}

// The time, the date, this week and (when opened) the month.
let month = null; // the month shown, or null while it's closed
function renderClock() {
  const now = new Date();
  $('#nt-time').textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('#nt-date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  $('#nt-week').innerHTML = weekDays(now).map((d) => `<span${sameDay(d, now) ? ' class="today"' : ''}><small>${esc(d.toLocaleDateString([], { weekday: 'narrow' }))}</small>${d.getDate()}</span>`).join('');
  $('#nt-week').setAttribute('aria-expanded', String(Boolean(month)));
  $('#nt-month').hidden = !month;
  if (!month) return;
  $('#nt-month').innerHTML = `<div class="nt-month-head"><button data-month="-1" aria-label="The month before">‹</button><b>${esc(month.toLocaleDateString([], { month: 'long', year: 'numeric' }))}</b><button data-month="1" aria-label="The month after">›</button></div>`
    + `<div class="nt-grid">${weekDays(now).map((d) => `<small>${esc(d.toLocaleDateString([], { weekday: 'narrow' }))}</small>`).join('')}${monthCells(month).map((d) => (d ? `<span${sameDay(d, now) ? ' class="today"' : ''}>${d.getDate()}</span>` : '<span></span>')).join('')}</div>`;
}

const at = (t) => esc(new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
// One line through every step's dot, ending in the stinger.
function drawTail() {
  const box = $('#nt-items');
  box.querySelector('.nt-tail')?.remove();
  const dots = [...box.querySelectorAll('.nt-step')].map((s) => [s.offsetLeft + 7, s.offsetTop + s.offsetHeight / 2]);
  if (!dots.length) return;
  const [x, y] = dots.at(-1);
  const end = [x + 4, y + 20];
  box.insertAdjacentHTML('afterbegin', `<svg class="nt-tail" width="60" height="${end[1] + 10}" aria-hidden="true"><path class="nt-tail-line" d="M${[...dots, end].map((d) => d.join(' ')).join(' L')}"/><path class="nt-tail-sting" d="M${end[0] - 6} ${end[1] - 5}l15 11-18 3z"/></svg>`);
}
async function renderList() {
  const [{ list = [] }, schedules] = await Promise.all([api.notifications().catch(() => ({})), api.listSchedules?.().catch(() => []) ?? []]);
  const { past, upcoming } = timeline(list, schedules);
  const steps = [
    ...(past.length ? past.map((n) => card(n, { list: true })) : ['<div class="nt-empty">No notifications</div>']),
    '<div class="nt-now">Now</div>',
    ...upcoming.map((s) => `<div class="nt-next"><b>${esc(s.name)}</b><span>${at(s.at)}</span></div>`),
  ];
  $('#nt-items').innerHTML = steps.map((html, i) => `<div class="nt-step${html.includes('class="nt-now"') ? ' now' : ''}" style="margin-left:${bend(i, steps.length)}px">${html}</div>`).join('');
  renderClock();
  drawTail();
  fit();
  $('#nt-items .now')?.scrollIntoView({ block: 'nearest' });
}
setInterval(() => { if (listOpen) renderClock(); }, 15000);
async function toggleList(on = !listOpen) {
  listOpen = on;
  $('#nt-list').hidden = !on;
  if (!on) month = null;
  for (const id of [...pops.keys()]) dropPop(id);
  if (on) await renderList(); else fit();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#nt-week')) { month = month ? null : new Date(); renderClock(); fit(); return; }
  const turn = e.target.closest('[data-month]');
  if (turn) { month = new Date(month.getFullYear(), month.getMonth() + Number(turn.dataset.month), 1); renderClock(); fit(); return; }
  if (e.target.id === 'nt-settings') { api.shellMenu({ kind: 'clock' }); return; }
  const c = e.target.closest('.nt-card');
  if (e.target.id === 'nt-clear') { api.notificationAct({ action: 'clear' }).then(renderList); api.host({ type: 'notifyCloseAll' }); return; }
  if (!c) return;
  const id = Number(c.dataset.id);
  const act = e.target.closest('[data-act]');
  if (act) { api.host({ type: 'notifyAction', id, key: act.dataset.act }); dropPop(id); return; }
  if (e.target.closest('[data-close]')) { api.host({ type: 'notifyClose', id }); api.notificationAct({ action: 'dismiss', id }).then(() => listOpen && renderList()); dropPop(id); return; }
  api.host({ type: 'notifyAction', id, key: 'default' }); // the card itself: the app's default action
  dropPop(id);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && listOpen) toggleList(false); });

api.onNotify((n) => showPop(n));
api.onNotificationsChanged(() => { if (listOpen) renderList(); });
// The host relays the bell (edge.js) as a toggle.
window.scorpionPanel = { toggle: () => toggleList(), close: () => toggleList(false) };
function applySettings(s) {
  if (!s) return;
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  if (Number.isFinite(s.notifyTimeout)) dismissMs = Math.max(0, s.notifyTimeout);
}
api.state().then((st) => applySettings(st?.settings)).catch(() => {});
api.onSettingsChanged(applySettings);
// The panel is only as tall as its content, so "vh" would mean that height:
// the list's limit comes from the screen instead.
document.documentElement.style.setProperty('--screen-h', `${screen.availHeight || 900}px`);
fit();
