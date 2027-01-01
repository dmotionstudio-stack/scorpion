// Scorpion OS's Settings: a list of categories down the side, and the everyday
// controls of the computer itself (Network, Sound, Display, Devices). The rest
// opens the system's own tools.
import { SPINE, SPINE_ICONS } from './os-settings-core.js';
import { PAGES, formValue } from './os-pages.js';
import { searchSettings } from './start-core.js';
import { bars, btSub, needsPassword, wifiSub } from './quick-core.js';

export function initOsSettings({ api, $, esc, toast, errText, open }) {
  const nav = $('#os-spine');
  let state = null;
  let joining = null;
  let shown = null;
  let page = null; // what one of the five pages (os-pages.js) shows
  const ui = { form: '', micTest: false };

  function drawSpine(active, ids) {
    const items = SPINE.filter((s) => ids.includes(s.id));
    const find = nav.querySelector('input')?.value || '';
    nav.innerHTML = `<div class="os-user">Settings</div><input type="search" class="text-input os-find" placeholder="Find a setting" aria-label="Find a setting">
      ${items.map((s) => `<button type="button" class="os-node${s.id === active ? ' active' : ''}" data-spine="${s.id}"${s.id === active ? ' aria-current="page"' : ''}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SPINE_ICONS[s.id]}"/></svg><span class="os-label">${s.label}</span></button>`).join('')}`;
    nav.querySelector('input').value = find;
    filter();
  }
  function filter() {
    const q = (nav.querySelector('input')?.value || '').trim().toLowerCase();
    for (const b of nav.querySelectorAll('.os-node')) {
      const s = SPINE.find((x) => x.id === b.dataset.spine);
      b.hidden = Boolean(q) && !`${s.label} ${s.sections.join(' ')}`.toLowerCase().includes(q) && !searchSettings(q).some((x) => s.sections.includes(x.section));
    }
  }
  nav.addEventListener('input', filter);
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-spine]');
    if (b) open(b.dataset.spine);
  });

  const row = (label, sub, control) => `<div class="os-row"><span><b>${label}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span>${control}</div>`;
  const toggle = (action, on, label) => `<button type="button" class="os-switch" role="switch" aria-checked="${on === true}" aria-label="${label}" data-os="${action}" data-on="${on ? '' : '1'}"></button>`;
  const tool = (page, label) => `<button type="button" class="btn small" data-tool="${page}">${label}</button>`;

  const PANELS = {
    network({ wifi }) {
      const nets = wifi.networks || [];
      return row('Wi-Fi', esc(wifiSub(wifi)), wifi.adapter ? toggle('wifi', wifi.on, 'Wi-Fi') : '')
        + (wifi.wired ? row('Cable', esc(wifi.wired), '') : '')
        + nets.map((n) => row(esc(n.ssid), `${'▮'.repeat(bars(n.signal))}${n.secure ? ' · secured' : ''}${n.connected ? ' · connected' : ''}`,
          `<button type="button" class="btn small" data-net="${esc(n.ssid)}">${n.connected ? 'Disconnect' : 'Join'}</button>`)
          + (joining === n.ssid ? `<form class="os-join row" data-join="${esc(n.ssid)}"><input class="text-input" type="password" placeholder="Password" autocomplete="off" aria-label="Password for ${esc(n.ssid)}" required><button class="btn small primary">Join</button></form>` : '')).join('')
        + `<div class="row wrap os-tools">${tool('network', 'Advanced network settings')}</div>`;
    },
    devices({ bluetooth: bt }) {
      return row('Bluetooth', esc(btSub(bt)), bt.adapter ? toggle('bluetooth', bt.on, 'Bluetooth') : '')
        + (bt.on ? (bt.devices || []).map((d) => row(esc(d.name), d.connected ? 'Connected' : '', `<button type="button" class="btn small" data-mac="${esc(d.mac)}" data-connected="${d.connected ? 1 : ''}">${d.connected ? 'Disconnect' : 'Connect'}</button>`)).join('') : '')
        + `<div class="row wrap os-tools">${tool('bluetooth', 'Add a Bluetooth device')}${tool('printers', 'Printers')}</div>`;
    },
  };

  function draw() {
    const box = shown && $(`[data-os-panel="${shown}"]`);
    if (!box) return;
    if (PAGES[shown]) {
      box.classList.add('os-page');
      box.innerHTML = !page ? '<p class="muted">One moment…</p>' : page.supported ? PAGES[shown](page, ui) : '<p class="muted">These controls work on Scorpion OS itself.</p>';
      return;
    }
    box.innerHTML = state?.supported ? PANELS[shown](state) : '<p class="muted">These controls work on Scorpion OS itself.</p>';
    if (joining) box.querySelector('.os-join input')?.focus();
  }
  async function call(arg = {}) {
    try {
      state = await api.shellQuick({ wifiScan: shown === 'network', ...arg });
      if (state?.error) toast(state.error, 'error');
    } catch (err) { toast(errText(err), 'error'); }
    draw();
  }

  const act = (action, value) => call({ action, value });

  // The microphone test's live level meter (renderer-only; needs a real mic). It reads the default input with Web Audio
  // and moves the bar. Everything else on the Sound page goes through wpctl/pactl in the main process.
  let micStream = null, micCtx = null, micRaf = 0;
  function stopMeter() {
    cancelAnimationFrame(micRaf); micRaf = 0;
    if (micStream) { micStream.getTracks().forEach((tr) => tr.stop()); micStream = null; }
    if (micCtx) { micCtx.close().catch(() => {}); micCtx = null; }
  }
  async function toggleMeter() {
    stopMeter();
    if (!ui.micTest) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micCtx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = micCtx.createAnalyser();
      analyser.fftSize = 512;
      micCtx.createMediaStreamSource(micStream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        const bar = $('[data-os-panel="sound"] [data-mic-bar]');
        if (bar) bar.style.width = `${Math.min(100, Math.round((peak / 128) * 140))}%`;
        micRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch { ui.micTest = false; draw(); toast("Couldn't open the microphone.", 'error'); }
  }

  // A screen setting that is being tried: the seconds left, then the page as it is once the screens went back.
  let ticking = 0;
  function countDown() {
    clearInterval(ticking);
    if (shown !== 'display' || typeof page?.trying !== 'number') return;
    const end = performance.now() + page.trying;
    ticking = setInterval(() => {
      const left = end - performance.now();
      const el = $('[data-os-panel="display"] [data-left]');
      if (el) el.textContent = Math.max(0, Math.ceil(left / 1000));
      if (left > -1500) return; // a moment for the screens to change
      clearInterval(ticking);
      if (shown === 'display') change();
    }, 250);
  }

  // ---------- the five pages ----------
  async function change(action, value) {
    const asked = shown;
    const box = $(`[data-os-panel="${asked}"]`);
    box.setAttribute('aria-busy', 'true');
    try {
      const next = await api.osPage({ page: asked, action, value });
      if (next.error) toast(next.error, 'error'); else if (next.result) toast(next.result);
      if (!next.error) ui.form = '';
      if (shown !== asked) return;
      // A refused form keeps what was typed.
      if (next.error && box.querySelector('.os-form')) { page = next; return; }
      page = next;
      draw();
      countDown();
    } catch (err) { toast(errText(err), 'error'); if (shown === asked) draw(); } finally { box.removeAttribute('aria-busy'); }
  }
  const valueOf = (el) => JSON.parse(el.dataset.value || '{}');
  function pageClick(t) {
    if (t.dataset.show !== undefined) {
      ui.form = ui.form === t.dataset.show ? '' : t.dataset.show;
      draw();
      $(`[data-os-panel="${shown}"] .os-form input`)?.focus();
    } else if (t.dataset.mictest !== undefined) { ui.micTest = !ui.micTest; draw(); toggleMeter(); }
    else if (t.dataset.folder) api.filesOpen(t.dataset.folder).catch((err) => toast(errText(err), 'error'));
    else if (t.dataset.profile) act('profile', { profile: t.dataset.profile }).then(() => change());
    else if (t.dataset.do && t.matches('button') && (!t.dataset.confirm || confirm(t.dataset.confirm))) change(t.dataset.do, valueOf(t));
  }
  function pageChange(el) {
    if (!el.dataset.do || !el.dataset.as) return;
    const picked = el.matches('select') ? JSON.parse(el.value) : Number(el.value);
    if (picked === null) return;
    const value = valueOf(el);
    change(el.dataset.do, el.dataset.as === 'add' ? { list: [...value.list, picked] } : { ...value, [el.dataset.as]: picked });
  }
  function pageSubmit(f) {
    const { value, problem } = formValue(f.dataset.form, [...new FormData(f)]);
    if (problem) { toast(problem, 'error'); return; }
    if (f.dataset.form === 'clean' && value.what.includes('bin') && !confirm('Empty the Recycle Bin? What is in it is deleted for good.')) return;
    change(f.dataset.form, value);
  }
  for (const box of document.querySelectorAll('[data-os-panel]')) {
    box.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || box.hasAttribute('aria-busy')) return;
      if (PAGES[shown]) { pageClick(t); return; }
      if (t.dataset.os === 'mute') act('mute');
      else if (t.dataset.os) act(t.dataset.os, { on: t.dataset.on === '1' });
      else if (t.dataset.tool) api.shellQuick({ action: 'settings', value: { page: t.dataset.tool } }).then((r) => { if (r?.error) toast(r.error, 'error'); }).catch((err) => toast(errText(err), 'error'));
      else if (t.dataset.output) act('output', { id: Number(t.dataset.output) });
      else if (t.dataset.profile) act('profile', { profile: t.dataset.profile });
      else if (t.dataset.mac) act(t.dataset.connected ? 'btDisconnect' : 'btConnect', { mac: t.dataset.mac });
      else if (t.dataset.net !== undefined && !t.closest('form')) {
        const net = state.wifi.networks.find((n) => n.ssid === t.dataset.net);
        if (net.connected) act('wifiDisconnect');
        else if (needsPassword(net, state.wifi.known)) { joining = net.ssid; draw(); } else act('wifiConnect', { ssid: net.ssid });
      }
    });
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      if (PAGES[shown]) { if (!box.hasAttribute('aria-busy')) pageSubmit(e.target); return; }
      const form = e.target.closest('[data-join]');
      const password = form.querySelector('input').value;
      joining = null;
      act('wifiConnect', { ssid: form.dataset.join, password });
    });
    box.addEventListener('change', (e) => { if (PAGES[shown]) pageChange(e.target); else if (e.target.dataset.level) act(e.target.dataset.level, { level: Number(e.target.value) }); });
  }

  return {
    // The panel of a tab is filled when it opens (null: none of these is open).
    show(section) {
      const next = PANELS[section] || PAGES[section] ? section : null;
      if (next === shown) return;
      stopMeter();
      ui.micTest = false;
      shown = next;
      clearInterval(ticking);
      joining = null;
      page = null;
      ui.form = '';
      if (shown) { draw(); if (PAGES[shown]) change(); else call(); }
    },
    spine: drawSpine,
  };
}
