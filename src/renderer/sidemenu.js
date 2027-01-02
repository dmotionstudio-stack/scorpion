// The side menu's options window (sidemenu.html): every change is saved and shown at once, here and on the desktop.
import { CHOICES, DEFAULTS, SWITCHES, TOOLS, cleanSideMenu, widthOf } from './sidemenu-core.js';
import { esc, menuMarkup, styleMenu } from './sidemenu-view.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const TABS = [['layout', 'Layout'], ['apps', 'Apps'], ['widgets', 'Widgets'], ['style', 'Style'], ['behaviour', 'Behaviour']];
let tab = 'layout';
let cfg = cleanSideMenu();
let apps = [];
let icons = {};

// Inside the Side menu options window it is as tall as what it shows, so no blank space is left under it.
const frame = window.frameElement;
if (frame) {
  document.documentElement.classList.add('framed');
  new ResizeObserver(() => { frame.style.height = `${Math.ceil(document.body.getBoundingClientRect().height)}px`; }).observe(document.body);
}

const preview = document.createElement('div');
preview.className = 'drawer preview';
preview.innerHTML = '<main class="dash"></main>';
$('#preview').append(preview);

function drawPreview() {
  styleMenu(preview, cfg);
  preview.style.zoom = String(Math.min(1, 260 / widthOf(cfg)));
  preview.firstElementChild.innerHTML = menuMarkup(cfg, icons);
  preview.querySelector('#dash-hello').textContent = 'Good evening';
}

const choice = (key) => `<div class="row"><span>${CHOICES[key].label}</span><span role="group" aria-label="${CHOICES[key].label}">${CHOICES[key].values.map(([v, label]) => `<button type="button" data-key="${key}" data-value="${v}" aria-pressed="${cfg[key] === v}">${label}</button>`).join('')}</span></div>`;
const toggle = (key) => `<label class="row"><input type="checkbox" data-switch="${key}"${cfg[key] ? ' checked' : ''}> ${SWITCHES[key][1]}</label>`;
const slider = (key, label, min, max) => `<label class="row" style="justify-content:space-between">${label}<input type="range" min="${min}" max="${max}" value="${cfg[key]}" data-range="${key}"></label>`;
const nameOf = (id) => TOOLS.find(([t]) => t === id)?.[1] || cfg.names[id] || id.slice(4);

function appList() {
  const item = (id, i) => `<div class="item"><label><input type="checkbox" data-item="${esc(id)}"${i >= 0 ? ' checked' : ''}> ${esc(nameOf(id))}</label>${i >= 0 ? `<button type="button" data-move="${esc(id)}" data-by="-1" aria-label="Move ${esc(nameOf(id))} up"${i ? '' : ' disabled'}>↑</button><button type="button" data-move="${esc(id)}" data-by="1" aria-label="Move ${esc(nameOf(id))} down"${i < cfg.items.length - 1 ? '' : ' disabled'}>↓</button>` : ''}</div>`;
  const off = TOOLS.map(([id]) => id).filter((id) => !cfg.items.includes(id));
  const more = apps.filter((a) => !cfg.items.includes(`app:${a.id}`));
  return `${cfg.items.map(item).join('')}${off.map((id) => item(id, -1)).join('')}
    <label class="row">Add an installed app <select data-add><option value="">Choose…</option>${more.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label>`;
}

function render() {
  const keys = (map, of) => Object.keys(map).filter((k) => of(map[k]) === tab);
  const body = tab === 'apps' ? appList() : [
    ...keys(CHOICES, (c) => c.tab).map(choice),
    tab === 'style' && cfg.theme === 'own' ? `<label class="row">Colour <input type="color" value="${cfg.color}" data-color></label>` : '',
    tab === 'style' ? slider('seeThrough', 'See-through', 0, 70) + slider('corners', 'Round corners', 0, 30) : '',
    ...keys(SWITCHES, (s) => s[0]).map(toggle),
  ].join('');
  $('#options').innerHTML = `<div class="tabs" role="tablist">${TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}">${label}</button>`).join('')}</div>${body}
    <div class="foot"><button type="button" data-reset>Reset</button><span>Changes apply at once</span></div>`;
  drawPreview();
}

async function save(patch) {
  cfg = cleanSideMenu({ ...cfg, ...patch });
  render();
  await api.updateSettings({ sidemenu: cfg }).catch(() => {});
}

$('#options').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; render(); } else if (b.dataset.key) save({ [b.dataset.key]: b.dataset.value });
  else if (b.dataset.move) {
    const items = [...cfg.items];
    const i = items.indexOf(b.dataset.move);
    const to = i + Number(b.dataset.by);
    [items[i], items[to]] = [items[to], items[i]];
    save({ items });
  } else if ('reset' in b.dataset) save(DEFAULTS);
});
$('#options').addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (d.switch) save({ [d.switch]: e.target.checked });
  else if (d.range) save({ [d.range]: Number(e.target.value) });
  else if ('color' in d) save({ color: e.target.value });
  else if (d.item) save({ items: e.target.checked ? [...cfg.items, d.item] : cfg.items.filter((id) => id !== d.item) });
  else if ('add' in d && e.target.value) {
    const app = apps.find((a) => a.id === e.target.value);
    save({ items: [...cfg.items, `app:${app.id}`], names: { ...cfg.names, [`app:${app.id}`]: app.name } });
  }
});

const theme = (s) => { if (s?.theme) document.documentElement.dataset.theme = s.theme; };
api.onSettingsChanged?.(theme);
const settings = (await api.state().catch(() => null))?.settings;
theme(settings);
cfg = cleanSideMenu(settings?.sidemenu);
render();
[apps, icons] = await Promise.all([api.shellApps().catch(() => []), api.shellAppIcons().catch(() => ({}))]);
render();
