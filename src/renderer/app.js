import { createCaptionFader, fadeSeconds } from './caption-fade.js';
import { marked } from '/vendor/marked.js';
import DOMPurify from '/vendor/purify.js';
import { applyEvent } from '/shared/events.js';
import { stepTitle, stepResult } from '/shared/steps.js';
import { canReuse, Recorder, Speaker } from './voice.js';
import { FaceCam, drawFaces } from './facecam.js';
import { initLibrary } from './library-ui.js';
import { initExtras } from './extras-ui.js';
import { initHome } from './home-ui.js';
// Security Lab (Decepticon) is a local build only — loaded on demand in setView,
// so its module is absent from released builds (see src/main/sectools.js).
import { initDesktop } from './desktop-ui.js';
import { createPredictor, firstWord } from './predict.js';
import { initOrbSystem } from './orb-system.js';
import { orbT, orbHint } from './orb-text.js';
import { initHandControl } from './hand-control.js';
import { HandTracker, cameraError } from './gestures.js';
import { initWelcome } from './welcome.js';
import { initLookSettings } from './settings-look.js';
import { cleanFonts } from './fonts-core.js';
import { initInteractTaskbar } from './interact-taskbar.js';
import { initPanelResize } from './panel-resize.js';
import { initPalette } from './palette.js';
import { initLauncher } from './launcher.js';
import { initSystemSettings } from './settings-system.js';
import { initAppUpdates } from './settings-app-updates.js';
import { initMusicPlayer } from './music-player.js';
import { initClockSettings } from './settings-clock.js';
import { initVoiceCopy } from './voice-copy-ui.js';
import { createOrbSounds, soundFor } from './orb-sounds.js';
import { SoundWake } from './clap-detector.js';
import { initBuildDock } from './build-dock.js';
import { AI_GROUPS, aiEntryOf, pageOf } from './pages-core.js';
import { initModelScan } from './model-scan-ui.js';
import { commandOf, parseAgentCommand, suggestAgents } from './agent-commands.js';
import { ENGINE_FIELDS, groupsFor, sectionsFor, groupOf } from './settings-nav.js';
import { SPINE, spineOf } from './os-settings-core.js';
import { initOsSettings } from './os-settings.js';
import { voiceTalkModelId } from '/shared/voice-model.js';
import { autoStopDue, autoStopMinutes, isUse } from '/shared/auto-stop.js';

// Every settings change that goes through here says "Saved" in the Settings header.
// (A copy, not a Proxy: the object the preload exposes is read-only, and a Proxy
// that returns another function for one of its properties is refused.)
const api = {
  ...window.scorpion,
  updateSettings: async (...args) => {
    const saved = await window.scorpion.updateSettings(...args);
    document.dispatchEvent(new Event('settings-saved'));
    return saved;
  },
};
let savedFlashTimer = 0;
function flashSaved() {
  const el = document.getElementById('save-flash');
  if (!el) return;
  el.textContent = '✓ Saved';
  el.classList.add('on');
  clearTimeout(savedFlashTimer);
  savedFlashTimer = setTimeout(() => el.classList.remove('on'), 1600);
}
document.addEventListener('settings-saved', flashSaved);
const $ = (sel) => document.querySelector(sel);
const S = {
  closedThoughts: new Set(), // reasoning blocks the person closed (they stay closed; the others are always open)
  settings: {}, models: [], catalog: [], threads: [], documents: [], memories: [], agents: [], tools: [], schedules: [], engine: {},
  thread: null, running: new Set(), pending: new Map(), downloads: {}, modelStatus: null, queue: new Map(), view: 'chat',
  newChatAgent: 'scorpion', newChatMode: savedMode(), editingAgent: null, editingSchedule: null,
};
function savedMode() {
  try { const m = localStorage.getItem('scorpion.mode'); return ['chat', 'plan', 'build'].includes(m) ? m : 'build'; } catch { return 'build'; }
}
const agentById = (id) => S.agents.find((a) => a.id === id) || S.agents[0] || { id: 'scorpion', name: 'Scorpion' };
// Line icons (drawn in the theme colour) for the few icon-only buttons.
const svg = (paths) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON = {
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  speaker: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  speakerOff: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>'),
};
const VIEWS = ['home', 'chat', 'library', 'apps', 'files', 'models', 'docs', 'memory', 'agents', 'skills', 'personality', 'schedules', 'people', 'connections', 'security', 'settings'];

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = (text) => DOMPurify.sanitize(marked.parse(text || '', { breaks: true, gfm: true }));
const base = (p) => String(p || '').split(/[\\/]/).pop();
const modelName = (p) => S.models.find((m) => m.path === p)?.name || base(p).replace(/\.gguf$/i, '').replace(/^hf_[^_]+_/, '');
const gb = (bytes) => (bytes / 1024 ** 3 >= 1 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

// toast(text), toast(text, ms), or toast(text, 'error'): an error stays up longer and is marked as one. (Before, 'error' was taken as
// the number of milliseconds, which is none, so every error notice vanished the moment it appeared.)
function toast(text, ms = 4000) {
  const t = $('#toast');
  const error = ms === 'error';
  if (typeof ms !== 'number' || !(ms > 0)) ms = error ? 8000 : 4000;
  t.textContent = text;
  t.classList.toggle('toast-error', error);
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
  if (IX.floating) $('#ix-reply').textContent = text; // out of sight: on the floating card instead
}

// Scorpion Voice: the small orb (compact) or the opened-up window for Settings.
function liteMode(expanded) {
  document.body.classList.toggle('lite-compact', !expanded);
  document.body.classList.toggle('lite-expanded', expanded);
  $('#lite-bar').hidden = false;
  $('#lite-back').hidden = !expanded;
  $('#lite-settings').hidden = expanded;
  $('#lite-hide').title = expanded ? 'Close Settings and go back to the orb' : 'Hide the orb (Scorpion Voice stays in the tray)';
}

async function refresh() {
  Object.assign(S, await api.state());
  document.documentElement.dataset.perf = S.perf || 'full';
  document.body.classList.toggle('lite', S.lite === true);
  { const sec = document.getElementById('open-security'); if (sec) sec.hidden = S.sectools !== true; } // a local build only
  applyOrbColor();
  renderOrbLook();
  // Scorpion Voice installs its own voice the first time it opens: there is no Install button to find.
  if (S.lite === true && S.voice && !S.voice.installed && !V.download && !V.autoInstall) { V.autoInstall = true; installVoice(); }
  // ...and the small model it thinks with (shared/voice-model.js), when the computer has none.
  if (S.lite === true && S.voice && Array.isArray(S.models) && !S.models.some((m) => m.kind === 'chat') && !V.autoModel) {
    V.autoModel = true; V.modelDl = true; renderInteract();
    api.downloadModel(voiceTalkModelId(S.hardware, S.settings.voiceLanguage)).catch((err) => toast(`The model download failed: ${errText(err)}`, 8000)).finally(async () => { V.modelDl = false; try { await refresh(); } catch { /* next start */ } renderInteract(); api.warmOrb?.().catch(() => {}); /* the first question is answered at once, not after reading its prompt */ });
  } // Scorpion Voice: the heavy screens are not shown
  if (S.lite && !document.body.classList.contains('lite-compact') && !document.body.classList.contains('lite-expanded')) liteMode(false);
  renderAll();
  // Scorpion Voice: now it is the orb, the window may show (main.js keeps it hidden until then).
  if (S.lite && !V.liteReadySent) { V.liteReadySent = true; requestAnimationFrame(() => requestAnimationFrame(() => { Promise.resolve(api.liteReady?.()).catch(() => {}); })); }
}

// ---------- sidebar ----------
// The chats by when they were last used: Today, Yesterday, The last 7 days, Older (by the calendar here, not by 24 hours).
function chatWhen(at, now = Date.now()) {
  const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  const ago = day(now) - day(at || 0);
  return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago < 7 ? 'The last 7 days' : 'Older';
}
function renderThreads() {
  let last = '';
  const head = (t) => { const w = chatWhen(t.updatedAt); if (w === last) return ''; last = w; return `<div class="threads-when">${w}</div>`; };
  $('#threads').innerHTML = S.threads.map((t) => `${head(t)}
    <div class="thread ${S.thread?.id === t.id ? 'active' : ''}" data-id="${t.id}">
      ${S.running.has(t.id) ? '<span class="dot"></span>' : ''}
      <span class="t" title="${esc(t.title)}">${esc(t.title)}</span>
      <button class="x" data-del="${t.id}" title="Delete chat">✕</button>
    </div>`).join('') || '<div class="muted small" style="padding:8px">No chats yet</div>';
}

// Everything except the chat lives under Settings, as tabs.
// Home, chat and Library are the main places; everything else is a Settings tab.
// Set in a page's own window (Scorpion OS): which one it is.
const PAGE = new URLSearchParams(location.search).get('page');
const MAIN_VIEWS = ['home', 'chat', 'library', 'apps', 'files', 'security'];
function setView(view) {
  if (S.pageWindows && !PAGE && view === 'home') view = 'chat'; // Scorpion AI has no Home: that was the desktop's
  // Scorpion OS: a page that belongs in another window opens there.
  const page = S.pageWindows ? pageOf(view, S.generalSection || (PAGE ? generalSection() : '')) : null;
  if (S.pageWindows && (PAGE ? page !== PAGE : page)) {
    api.shellShow(view === 'settings' ? { view, section: S.generalSection } : view);
    if (PAGE || page !== 'settings') S.generalSection = ''; // the next "Settings" is the computer's
    return;
  }
  S.view = view;
  const inSettings = !MAIN_VIEWS.includes(view);
  if (inSettings) S.lastSettingsView = view; else S.lastMainView = view;
  for (const v of VIEWS) $(`#view-${v}`).classList.toggle('hidden', v !== view);
  $('#settings-header').classList.toggle('hidden', !inSettings);
  if (inSettings) renderSettingsNav(view);
  $('#open-settings').classList.toggle('active', inSettings);
  $('#open-library').classList.toggle('active', view === 'library');
  $('#open-home').classList.toggle('active', view === 'home');
  $('#open-security')?.classList.toggle('active', view === 'security');
  // Library, Apps and Files have no top bar of their own: this one carries the Home button (the chat and the settings have theirs).
  const bar = ['library', 'apps', 'files'].includes(view);
  $('#homebar').classList.toggle('hidden', !bar);
  if (bar) $('#homebar-title').textContent = { library: 'Library', apps: 'Apps', files: 'Files' }[view];
  $('#threads').classList.toggle('off-chat', view !== 'chat'); // the open chat is highlighted only in the chat view
  if (S.scorpionOs && !PAGE) markAi();
  if (view === 'home') home?.show();
  if (view === 'security') showSecurityLab();
  if (view === 'settings') { desktopUi?.renderSettings(); voiceCopyUi?.refresh(); } else voiceCopyUi?.leave();
  if (S.scorpionOs && !inSettings) leaveOsSettings();
  extras?.show(view);
}
// The tab bar shows a few groups; a group with several pages shows them in a second
// row. A group's tab opens the page you last had open in it.
function renderSettingsNav(view) {
  const groups = groupsFor(S.lite === true);
  const group = groups.find((g) => g.views.some(([v]) => v === view)) || null;
  if (group) (S.groupView ||= {})[group.id] = view;
  $('#settings-groups').innerHTML = groups.map((g) =>
    `<button class="stab${g === group ? ' active' : ''}" data-view="${S.groupView?.[g.id] || g.views[0][0]}">${g.label}</button>`).join('');
  const pages = group && group.views.length > 1 ? group.views : [];
  // General is one page with a tab for each part of it.
  const sections = view === 'settings' ? allSections() : [];
  $('#settings-pages').innerHTML = sections.length
    ? sections.map(([id, label]) => `<button class="stab${id === generalSection() ? ' active' : ''}" data-section="${id}">${label}</button>`).join('')
    : pages.map(([v, label]) => `<button class="stab${v === view ? ' active' : ''}" data-view="${v}">${label}</button>`).join('');
  $('#settings-pages').classList.toggle('hidden', !pages.length && !sections.length);
  if (view === 'settings') applyGeneralSection();
  if (S.scorpionOs) showOsSettings(view, sections);
}
// Scorpion OS: the tail spine beside every settings page, and the computer's own panels.
let osSettings = null;
// With windows of their own, each shows only its settings: the computer's, the side menu's, or (the main window) Scorpion AI's.
const allSections = () => sectionsFor(S.lite === true, S.sectools === true, S.scorpionOs === true).filter(([id]) => !S.pageWindows || pageOf('settings', id) === (PAGE ? (PAGE === 'sidemenu' ? 'sidemenu' : 'settings') : null));
function showOsSettings(view, sections) {
  osSettings ||= initOsSettings({ api, $, esc, toast, errText, open: (id) => {
    const first = SPINE.find((s) => s.id === id).sections.find((sec) => allSections().some(([x]) => x === sec));
    S.generalSection = first;
    setView('settings');
    showGeneralSection(first);
  } });
  const have = allSections().map(([id]) => id);
  const open = view === 'settings' ? generalSection() : null;
  const active = spineOf(view, open);
  document.body.classList.add('os-settings');
  $('#os-spine').hidden = false;
  osSettings.spine(active, SPINE.filter((s) => s.sections.some((x) => have.includes(x))).map((s) => s.id));
  // The row of tabs shows the pages of this segment only.
  const mine = SPINE.find((s) => s.id === active).sections;
  if (view === 'settings') {
    const tabs = sections.filter(([id]) => mine.includes(id));
    $('#settings-pages').innerHTML = tabs.length > 1 ? tabs.map(([id, label]) => `<button class="stab${id === open ? ' active' : ''}" data-section="${id}">${label}</button>`).join('') : '';
    $('#settings-pages').classList.toggle('hidden', tabs.length < 2);
    $('#view-settings h1').textContent = SPINE.find((s) => s.id === active).label;
  }
  $('#settings-groups').classList.toggle('hidden', active !== 'scorpion');
  osSettings.show(open);
}
function leaveOsSettings() {
  document.body.classList.remove('os-settings');
  $('#os-spine').hidden = true;
  osSettings?.show(null);
}
// General's tab: the last one you had open (kept on this computer).
function generalSection() {
  const list = allSections();
  const has = (sec) => list.some(([id]) => id === sec);
  if (has(S.generalSection)) return S.generalSection;
  let kept = '';
  try { kept = localStorage.getItem('generalSection') || ''; } catch { /* default */ }
  return has(kept) ? kept : list[0][0];
}
// Shows only the fields of the open tab.
function applyGeneralSection() {
  const open = generalSection();
  for (const f of document.querySelectorAll('#view-settings .field[data-sec]')) f.classList.toggle('sec-off', f.dataset.sec !== open);
}
// Opens a tab of General (also from outside: the taskbar's Customize, the update notice).
function showGeneralSection(id) {
  S.generalSection = id;
  if (pageOf('settings', id) === null) S.aiSection = id;
  if (!S.pageWindows || pageOf('settings', id) === 'settings') { try { localStorage.setItem('generalSection', id); } catch { /* not kept */ } }
  if (S.view === 'settings') renderSettingsNav('settings');
  if (id === 'orb') showOrbModel();
}
// The model the orb answers with: a small fast one when the chat model is a big one.
function showOrbModel() {
  const el = document.getElementById('orb-model');
  if (!el) return;
  api.orbModel?.().then((r) => {
    el.textContent = r?.name ? `The orb answers with ${r.name}, smaller and faster than your chat model (${r.chat}). Settings → Voice → Voice model changes this.` : r?.chat ? `The orb answers with your chat model, ${r.chat}.` : '';
  }).catch(() => {});
}
let extras = null; // Skills, Personality, Connections and the Memory page extras
let home = null; // the home screen (home-ui.js)
let desktopUi = null; // Apps, Files and Settings → Windows desktop (desktop-ui.js)
let securityLab = null; // Security Lab (Decepticon) — a local build only, loaded on demand
let securityLabLoading = null;
// Load the Security Lab module the first time the view is opened (only reachable in a
// local build, where its nav entry shows), then render it.
async function showSecurityLab() {
  if (!securityLab) {
    securityLabLoading ||= import('./security-lab.js').then((m) => { securityLab = m.initSecurityLab({ api, toast, errText }); });
    try { await securityLabLoading; } catch { toast('The Security Lab is not part of this build.'); return; }
  }
  securityLab?.show();
}
let orbSys = null; // the orb as the whole system (orb-system.js)
let hands = null; // hand gestures on Scorpion's own screens (hand-control.js)
let welcome = null; // the spoken first start (welcome.js)
let lookSettings = null; // Settings → General: Performance, the orb's look (settings-look.js)
let interactBar = null; // Scorpion's taskbar inside the orb's screen (interact-taskbar.js)
let palette = null; // the command palette, Ctrl+K (palette.js)
let launcher = null; // the launcher panel, on the quick shortcut (launcher.js)
let systemSettings = null; // Settings → This computer on Scorpion OS (settings-system.js)
let musicPlayer = null; // Scorpion's own music player (music-player.js)
let appUpdatesUi = null; // Settings → Updates on Windows and macOS (settings-app-updates.js)
let voiceCopyUi = null; // Settings → Copy my voice (voice-copy-ui.js)
let clockUi = null; // Settings → Date and time (settings-clock.js)
let openPageView = null; // a page window: shows what it was opened for
let buildDock = null; // Build's side panel: Preview and Terminal, and the Trust chip (build-dock.js)
let modelScanUi = null; // Models → Scan this computer (model-scan-ui.js)

// ---------- top bar ----------
function renderTopbar() {
  renderModelSwitch();
  $('#chat-title').textContent = (S.thread && S.threads.find((t) => t.id === S.thread.id)?.title) || S.thread?.title || 'New chat';
  const ws = S.thread?.workspace || S.settings.workspace;
  $('#workspace-chip').innerHTML = `${ICON.folder}<span>${esc(ws ? base(ws) : 'No workspace')}</span>`;
  $('#workspace-chip').title = ws ? `${ws}\nThis chat's workspace. Click to choose another folder.` : 'Choose a folder the agent can work in';
  $('#auto-approve').checked = !!S.settings.autoApprove;
  renderModes();
  // Agents are run with a slash in the chat box, so the bar only says who is answering
  // when it isn't the general Scorpion.
  const current = S.thread?.agentId || (S.thread ? 'scorpion' : S.newChatAgent);
  const agent = agentById(current);
  const tag = $('#agent-tag');
  tag.classList.toggle('hidden', agent.id === 'scorpion');
  tag.innerHTML = `${esc(agent.name)} <span>/scorpion to go back</span>`;
  tag.title = agent.description || '';
}

// Model switcher: every chat model in Scorpion's library (and bundled ones).
function renderModelSwitch() {
  // A strip across the top while Unrestricted mode is on, so it is never forgotten.
  let banner = document.getElementById('unrestricted-banner');
  if (!banner) { banner = document.createElement('div'); banner.id = 'unrestricted-banner'; banner.className = 'unrestricted-banner hidden'; document.body.append(banner); }
  const chatOnly = S.settings.unrestricted !== true && S.thread?.unrestricted === true;
  // The sidebar's blinking red dot says Unrestricted mode is on; the strip across the top is only for a single chat made unrestricted.
  banner.classList.toggle('hidden', !chatOnly);
  banner.textContent = 'Unrestricted for this chat: Scorpion downloads and runs things without asking. Click here to stop.';
  banner.style.cursor = chatOnly ? 'pointer' : '';
  banner.onclick = chatOnly ? async () => { await api.threadUnrestricted({ threadId: S.thread.id, on: false }); S.thread.unrestricted = false; renderModelSwitch(); toast('This chat asks again.'); } : null;
  buildDock?.renderTrust();
  const st = S.modelStatus;
  const selected = S.settings.chatModel;
  const chatModels = S.models.filter((m) => m.kind === 'chat');
  // The active model may live outside the scanned folders; list it anyway so
  // the picker never shows a different model than the one actually in use.
  if (selected && !chatModels.some((m) => m.path === selected)) {
    chatModels.unshift({ path: selected, name: modelName(selected), bytes: 0, source: 'other' });
  }
  // Other model sources (Ollama, LM Studio, a cloud server) from Connections.
  const sources = S.settings.providers || [];
  const remoteId = sources.some((p) => p.id === S.settings.chatSource) ? S.settings.chatSource : null;
  let cls = '', note = '';
  if (remoteId) { cls = 'ready'; note = ''; }
  else if (st?.loading) { cls = 'loading'; note = st.progress != null ? `loading ${Math.round(st.progress * 100)}%` : 'loading…'; }
  else if (st?.error) { cls = 'error'; note = 'failed to load'; }
  else if (S.engine?.chatModel && S.engine.chatModel === selected) cls = 'ready';
  else if (selected) note = 'not loaded';
  const sel = $('#model-picker');
  const auto = S.settings.modelAuto !== false;
  const local = chatModels.map((m) => `<option value="${esc(m.path)}"${!remoteId && m.path === selected ? ' selected' : ''}>${esc(m.name)}${m.bytes ? ` · ${gb(m.bytes)}` : ''}${speedLabel(m.path) ? ` · ${speedLabel(m.path)}` : ''}${auto && m.path === selected && !remoteId ? ' · automatic' : ''}</option>`).join('');
  const remote = sources.map((p) => `<option value="source:${esc(p.id)}"${p.id === remoteId ? ' selected' : ''}>${esc(p.model || '(choose a model)')} · ${esc(p.name)}</option>`).join('');
  sel.innerHTML = chatModels.length || sources.length
    ? (sources.length ? `<optgroup label="On this computer">${local}</optgroup><optgroup label="Other sources">${remote}</optgroup>` : local)
      + (chatModels.length > 1 && !auto ? '<option value="__auto">Automatic: the best for this computer</option>' : '')
      + '<option value="__manage">Manage models…</option>'
    : '<option value="__manage">No models — get one…</option>';
  sel.disabled = Boolean(st?.loading) || S.running.size > 0;
  sel.title = st?.error || (S.running.size ? 'Wait for the answer to finish before switching models' : 'Switch the model used for chatting');
  $('#model-status').className = `status ${cls}`;
  $('#model-note').textContent = note;
  const think = ['off', 'low', 'medium', 'high'].includes(S.settings.thinking) ? S.settings.thinking : 'auto';
  if ($('#thinking-picker').value !== think) $('#thinking-picker').value = think;
}
// How fast a model answers here, about ("Good · about 12 words/s"), from the computer's own speed (speed.js).
function speedLabel(path) {
  const r = (S.speed?.rows || []).find((x) => x.path === path);
  return r && r.label ? r.label : '';
}

// Modes are per chat; a chat that hasn't been created yet uses the composer's choice.
const MODE_HINTS = {
  chat: 'Talks, looks things up, runs your apps. No commands.',
  plan: 'Read-only. Scorpion explores and writes a plan.',
  build: 'Scorpion builds it: writes files, runs and fixes them.',
};
function currentMode() {
  return S.thread?.mode || S.newChatMode;
}
function renderModes() {
  const mode = currentMode();
  document.querySelectorAll('#modes [data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
  const needsWs = mode !== 'chat' && !S.settings.workspace && S.settings.fileAccess !== 'full';
  $('#mode-hint').textContent = needsWs ? `${MODE_HINTS[mode]} Scorpion asks for a folder when it needs one.` : MODE_HINTS[mode];
  // The drop-down's face: the mode, and that Auto-approve is on.
  $('#mode-label').textContent = { chat: 'Chat', plan: 'Plan', build: 'Build' }[mode] || mode;
  $('#mode-trigger').dataset.mode = mode;
  $('#mode-auto').hidden = !S.settings.autoApprove;
}

// Spell the plan out so the model starts building instead of assuming the
// steps it proposed are already finished.
function buildPlanMessage() {
  const plans = (S.thread?.messages || []).flatMap((m) => (m.blocks || []).filter((b) => b.type === 'plan'));
  const steps = plans.at(-1)?.steps || [];
  const list = steps.map((s, i) => `${i + 1}. ${s.title}`).join('\n');
  return `Build the plan now. None of these steps are done yet:\n${list}\n\nWork through every step with your tools: write the files, run and test them, fix any errors, and mark each step done as you finish it.`;
}

async function setMode(mode) {
  if (S.thread && S.running.has(S.thread.id)) { toast('Wait for the current answer to finish.'); return; }
  S.newChatMode = mode;
  try { localStorage.setItem('scorpion.mode', mode); } catch { /* storage unavailable */ }
  if (S.thread) S.thread = { ...S.thread, ...(await api.setThreadMode({ id: S.thread.id, mode })) };
  renderModes();
  renderMessages(true);
}

// "Please wait" window while a model loads. Loading has two parts: reading
// the file into memory (with progress), then setting up the model's working
// memory (no progress available, so the bar sweeps instead).
S.wait = { start: 0, timer: 0, hidden: false };
// While a chat model loads, the chat says so above the message box (and the orb next to its model's name) until it is ready, even with
// the "Please wait" window put away; a message sent meanwhile waits for it (main.js runAgentTurn).
function modelLoadingText(st) {
  if (!st?.loading) return '';
  const pct = typeof st.progress === 'number' && st.progress < 0.999 ? ` ${Math.round(st.progress * 100)}%` : '';
  return `Loading ${st.name || 'the model'}…${pct} You can keep typing: your message is answered once it is ready.`;
}
function renderModelLoading(st) {
  const note = $('#model-loading-note');
  const text = modelLoadingText(st);
  note.textContent = text;
  note.classList.toggle('hidden', !text);
  renderInteract();
}

function renderWait(st) {
  const box = $('#wait');
  if (!st?.loading) {
    clearInterval(S.wait.timer);
    S.wait = { start: 0, timer: 0, hidden: false };
    box.classList.add('hidden');
    return;
  }
  if (!S.wait.start) {
    S.wait.start = Date.now();
    S.wait.timer = setInterval(() => { $('#wait-time').textContent = `${Math.round((Date.now() - S.wait.start) / 1000)}s`; }, 1000);
    $('#wait-time').textContent = '0s';
  }
  $('#wait-model').textContent = st.name || 'model';
  const p = typeof st.progress === 'number' ? st.progress : null;
  const reading = p !== null && p < 0.999;
  $('#wait-bar').style.width = `${Math.round((p ?? 0) * 100)}%`;
  document.querySelector('.wait-progress').classList.toggle('indeterminate', !reading);
  $('#wait-step').textContent = reading ? `Reading the model into memory… ${Math.round(p * 100)}%` : p === null ? 'Starting…' : 'Preparing the model to chat…';
  $('#wait-hint').textContent = st.bytes > 3 * 1024 ** 3 ? `This is a large model (${gb(st.bytes)}), so it can take a minute or more.` : '';
  // The first start (the welcome) carries on while the model loads; the
  // welcome says it's getting ready. Afterwards the wait shows as usual.
  if (!S.wait.hidden && S.settings.welcomeDone) box.classList.remove('hidden');
}

// ---------- messages ----------
const TOOL_LABEL = {
  remember: 'remembered', forget: 'forgot', search_past_chats: 'past chats', search_documents: 'documents',
  run_code: 'run code', calculator: 'calculator', read_spreadsheet: 'spreadsheet', read_document: 'document', move_file: 'move', move_files: 'move',
  research: 'research', save_document: 'document', web_search: 'web search', read_webpage: 'web page', use_internet: 'internet', install_package: 'install', own_code: 'own code', restart_scorpion: 'restart',
  list_apps: 'apps', open_app: 'open app', list_windows: 'windows', switch_window: 'switch window', close_app: 'close app',
  open_path: 'open', recycle_path: 'Recycle Bin', copy_path: 'copy', windows_settings: 'Windows Settings', system_control: 'PC control', system_info: 'PC info',
};

function approvalHtml(b) {
  const detail = b.name === 'write_file' ? b.args.content
    : b.name === 'edit_file' ? `- ${b.args.find}\n+ ${b.args.replace}`
    : b.name === 'run_code' ? b.args.code
    : b.name === 'save_skill' ? `${b.args.name}: ${b.args.description}\n\n${b.args.instructions}`
    : b.name === 'command_session' ? b.args.text
    : b.summary;
  const mcpServer = /^mcp_/.test(b.name) ? b.name.split('_')[1] : null;
  const q = mcpServer ? `Let the ${mcpServer} server do this?`
    : b.name.startsWith('browser_') ? 'Let Scorpion do this in its browser?'
      : b.name === 'use_internet' ? 'Allow Scorpion to use the internet for this?'
      : b.name === 'command_session' && b.args.action === 'type' ? 'Type this into the running command?'
      : b.name === 'install_package' ? 'Install this package?'
      : b.name === 'install_app' ? 'Install this program?'
      : b.name === 'remove_app' ? 'Remove this program?'
      : b.name === 'download_file' ? 'Download this file?'
      : b.name === 'restart_scorpion' ? 'Restart Scorpion now?'
      : ['close_app', 'open_path', 'recycle_path', 'copy_path', 'system_control'].includes(b.name) ? 'Let Scorpion do this on your PC?'
      : b.access === 'exec' ? (b.name === 'run_code' ? 'Run this program?' : 'Run this command?') : 'Allow this change?';
  return `<div class="approval"><strong>${q}</strong>
    <div class="muted small">${esc(b.name)} · ${esc(b.args.path || b.args.subdir || b.args.language || '')}</div>
    <pre>${esc(detail)}</pre>
    <div class="row"><button class="btn primary small" data-approve="${b.id}">Allow</button>${b.name === 'run_command' ? `<button class="btn small" data-approve="${b.id}" data-always="1" title="Run this exact command from now on without asking (remove it in Settings → General)">Always allow this command</button>` : ''}<button class="btn small" data-deny="${b.id}">Deny</button></div>
    <div class="row approval-more"><span class="muted small">Ask once:</span><button class="btn small" data-approve="${b.id}" data-scope="chat" title="Allow this and everything else in this chat, without asking again (downloads, commands, installs)">Allow for this chat</button><button class="btn small" data-approve="${b.id}" data-scope="unrestricted" title="Turn on Unrestricted mode for every chat (Settings, Privacy turns it off)">Always (Unrestricted mode)</button></div></div>`;
}

function toolHtml(b, live) {
  const approval = S.pending.get(b.id);
  const running = b.status === 'running';
  const title = b.name === 'ask_agent' ? `Asked ${b.args?.agent || 'an agent'}: ${String(b.args?.task || '').slice(0, 160)}` : stepTitle(b.name, b.args);
  // A helper agent's own steps and answer render nested inside its card.
  const inner = b.children?.length
    ? `<div class="helper">${renderBlockList(b.children, live && b.status === 'running', `h${b.id}`)}</div>`
    : `<div class="tool-args muted small">${esc(b.name)} ${esc(JSON.stringify(b.args || {}).slice(0, 400))}</div>${b.output ? `<pre>${esc(b.output)}</pre>` : ''}`;
  const open = b.children?.length && (running || hasPending(b.children)) ? ' open' : '';
  // What came out of it (or how far it is) shows without opening the step; a click on it shows everything.
  const note = approval ? 'Waiting for your OK below' : running ? b.progress || 'Working…' : b.output === 'Denied by user' ? 'You said no' : stepResult(b.output);
  const took = !running && b.at && b.until - b.at >= 1000 ? fmtSecs(b.until - b.at) : '';
  const side = approval ? 'waiting' : running ? `<span class="live-t" data-live-since="${b.at || Date.now()}">${fmtSecs(Date.now() - (b.at || Date.now()))}</span>` : `${b.output === 'Denied by user' ? 'not allowed' : b.status === 'error' ? 'did not work' : 'done'}${took ? ` · ${took}` : ''}`;
  return `<details class="tool ${b.status} ${b.name === 'ask_agent' ? 'delegate' : ''}"${open}><summary><span class="mark" aria-hidden="true">${running ? '<i class="spin"></i>' : b.status === 'error' ? '✕' : '✓'}</span><span class="what"><span class="title">${esc(title)}</span>${note ? `<span class="note">${esc(note)}</span>` : ''}</span><span class="st">${side}</span></summary>${inner}</details>${approval ? approvalHtml(b) : ''}`;
}

function hasPending(blocks) {
  return (blocks || []).some((x) => S.pending.has(x.id) || hasPending(x.children));
}

// How long, in words: 8 s, 1 min 05 s.
const fmtSecs = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
// The reasoning: open and growing with a blinking bar and a running timer while the model thinks; "Thought for 8 s" after.
function thoughtHtml(b, thinkingNow, key = '') {
  const took = b.at && b.until && b.until - b.at >= 1000 ? fmtSecs(b.until - b.at) : '';
  const label = thinkingNow ? `Thinking… <span class="live-t" data-live-since="${b.at || Date.now()}">${b.at ? fmtSecs(Date.now() - b.at) : ''}</span>` : took ? `Thought for ${took}` : 'Thinking';
  // The reasoning is shown, never folded away: open while it grows and open after the answer (a click on its title closes it, and it stays closed).
  const open = thinkingNow || !S.closedThoughts.has(key);
  return `<details class="thought${thinkingNow ? ' thinking' : ''}" data-key="${esc(key)}"${open ? ' open' : ''}><summary>${label}</summary><div class="body${thinkingNow ? ' cursor' : ''}">${esc(b.text)}</div></details>`;
}
// The line under a live answer: a moving bar, what it is doing, and for how long.
function liveStatus(msg) {
  const blocks = msg.blocks || [];
  const last = blocks.at(-1);
  const waiting = last?.type === 'tool' && S.pending.has(last.id);
  const what = waiting ? 'Waiting for your OK'
    : last?.type === 'tool' && last.status === 'running' ? stepTitle(last.name, last.args)
      : msg.status && msg.statusAt >= (last?.until || last?.at || 0) ? msg.status // what it is getting ready, newer than the last thing it wrote
        : last?.type === 'text' && last.text?.trim() ? 'Writing'
          : last?.type === 'tool' ? 'Deciding the next step' : blocks.length ? 'Thinking' : 'Getting ready';
  const since = msg.startedAt || blocks[0]?.at || Date.now();
  return `<div class="live-status" aria-live="polite"><span class="live-bar" aria-hidden="true"></span><span class="what">${esc(what)}</span><span class="live-t" data-live-since="${since}">${fmtSecs(Date.now() - since)}</span></div>`;
}
function renderBlockList(blocks, live, keyPrefix = '') {
  return blocks.map((b, i, arr) => {
    const now = live && i === arr.length - 1;
    if (b.type === 'text') return b.text.trim() || now ? `<div class="md">${md(b.text)}</div>` : '';
    // (A model that is not meant to think still leaves an empty or one-word thought before each step: nothing to read there.)
    if (b.type === 'thought' && !now && b.text.trim().length < 12) return '';
    if (b.type === 'thought') return thoughtHtml(b, live && i === arr.length - 1, `${keyPrefix}:${i}`);
    if (b.type === 'plan') return `<div class="plan-block"><div class="title">PLAN</div>${renderPlanSteps(b.steps)}</div>`;
    if (b.type === 'tool') return toolHtml(b, live);
    return '';
  }).join('');
}

function renderPlanSteps(steps) {
  const mark = { done: '✓', in_progress: '●', pending: '○' };
  return `<ol>${(steps || []).map((s) => `<li class="step ${esc(s.status)}"><span class="mark">${mark[s.status] || '○'}</span><span>${esc(s.title)}</span></li>`).join('')}</ol>`;
}

function renderBlocks(msg, live, index = 0) {
  const blocks = msg.blocks || [];
  let html = renderBlockList(blocks, live, `${S.thread?.id || ''}:${index}`);
  if (live && !blocks.length) html += '<div class="md cursor muted"></div>';
  else if (live && blocks.at(-1)?.type === 'text') html = html.replace(/<div class="md">(?![\s\S]*<div class="md">)/, '<div class="md cursor">');
  if (live && !msg.error) html += liveStatus(msg);
  if (msg.error) html += `<div class="err">Error: ${esc(msg.error)}</div>`;
  if (msg.stopped) html += '<div class="muted small">Stopped.</div>';
  return html;
}

function messageHtml(m, i, msgs) {
  // Your messages: Copy, and Edit (back into the message box, to change and send again). They show when the pointer is over one.
  if (m.role === 'user') return `<div class="msg user" data-msg="${i}"><div class="bubble">${esc(m.text)}</div><div class="msg-tools"><button type="button" class="msg-tool" data-copy-msg="${i}" title="Copy this message">Copy</button><button type="button" class="msg-tool" data-edit-msg="${i}" title="Put it in the message box to change and send again">Edit</button></div></div>`;
  const live = S.running.has(S.thread.id) && i === msgs.length - 1;
  const a = agentById(m.agentId || S.thread.agentId || 'scorpion');
  const modeTag = m.mode && m.mode !== 'build' ? ` <span class="mode-tag">${m.mode === 'plan' ? 'plan' : 'chat'}</span>` : '';
  // After a plan is written in Plan mode, offer to build it in one click.
  const offerBuild = !live && i === msgs.length - 1 && m.mode === 'plan' && (m.blocks || []).some((b) => b.type === 'plan');
  return `<div class="msg assistant"><div class="meta">${esc(a.name)}${m.model ? ` · ${esc(m.model)}` : ''}${modeTag}</div>${renderBlocks(m, live, i)}${offerBuild ? '<div class="build-plan"><button class="btn primary small" data-build-plan="1">Build this plan</button></div>' : ''}</div>`;
}

// One click: Build mode, and the start of the request in the message box for the person to finish.
const STARTERS = [
  { id: 'webpage', label: 'Build a webpage', title: 'Switches to Build and starts the request: Scorpion writes the page and shows it in the preview', text: 'Build a webpage for ' },
  { id: 'app', label: 'Build an app', title: 'Switches to Build and starts the request: Scorpion writes, installs, runs and fixes it', text: 'Build an app that ' },
];
const SUGGESTIONS = [
  'Explain how a neural network learns, simply.',
  'List the files in my workspace and summarize the project.',
  'Write a Python script that renames photos by date, and save it to the workspace.',
  'Summarize my documents and list the key points.',
];

// A short first line with more under it is the answer itself: it stands out. Not while it is written (it would jump), not a line that
// only introduces what follows ("Here is the list:").
function markLead(box) {
  for (const msg of box.querySelectorAll('.msg.assistant')) {
    if (msg.querySelector('.live-status')) continue;
    const md = [...msg.children].filter((el) => el.classList.contains('md')).at(-1);
    const p = md?.firstElementChild;
    const text = p?.textContent.trim() || '';
    if (p?.tagName === 'P' && p.nextElementSibling && text.length >= 12 && text.length <= 170 && !/[:：,;]$/.test(text) && !p.querySelector('br, img')) p.classList.add('lead');
  }
}
function renderMessages(keepScroll) {
  const box = $('#messages');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  if (!S.thread || !S.thread.messages.length) {
    box.innerHTML = `<div class="empty"><h2>What should we work on?</h2>
      <div>Everything runs on your computer. The internet is used only when you allow it.</div>
      <div class="starters">${STARTERS.map((s) => `<button class="starter" data-starter="${esc(s.id)}" title="${esc(s.title)}">${esc(s.label)}</button>`).join('')}</div>
      <div class="suggestions">${SUGGESTIONS.map((s) => `<button class="suggestion">${esc(s)}</button>`).join('')}</div></div>`;
  } else {
    box.innerHTML = S.thread.messages.map(messageHtml).join('') + queued(S.thread.id).map((m, i) => `<div class="msg user queued"><div class="bubble">${esc(m.text)}</div><div class="msg-queued">Queued: sent when this answer ends <button type="button" class="msg-tool" data-unqueue="${i}" title="Don't send it">×</button></div></div>`).join('');
    box.querySelectorAll('.md pre').forEach((pre) => {
      const b = document.createElement('button');
      b.className = 'copy'; b.textContent = 'Copy'; b.type = 'button';
      b.onclick = () => { navigator.clipboard.writeText(pre.querySelector('code')?.innerText ?? pre.innerText); b.textContent = 'Copied'; };
      pre.appendChild(b);
    });
  }
  markLead(box);
  box.querySelectorAll('.thought.thinking .body').forEach((el) => { el.scrollTop = el.scrollHeight; });
  if (!keepScroll || nearBottom) box.scrollTop = box.scrollHeight;
  renderPlanPanel();
  const busy = S.thread && S.running.has(S.thread.id);
  $('#send').classList.toggle('hidden', !!busy);
  $('#stop').classList.toggle('hidden', !busy);
}

function renderPlanPanel() {
  const plans = (S.thread?.messages || []).flatMap((m) => (m.blocks || []).filter((b) => b.type === 'plan'));
  const latest = plans.at(-1);
  $('#plan-list').outerHTML = latest ? renderPlanSteps(latest.steps).replace('<ol>', '<ol id="plan-list">') : '<ol id="plan-list"><li class="muted">The agent\'s step-by-step plan appears here for multi-step tasks.</li></ol>';
  const steps = latest?.steps || [];
  const done = steps.filter((s) => s.status === 'done').length;
  $('#plan-progress').textContent = steps.length ? `${done} of ${steps.length} done${done === steps.length ? ' ✓' : ''}` : '';
  $('#plan-work').innerHTML = backgroundWorkHtml();
  // Plan and Build show their panel as soon as they work (a plan, or anything running in the background).
  const working = S.thread && (S.running.has(S.thread.id) && S.thread.mode !== 'chat');
  if ((latest || working) && !renderPlanPanel.shown) { $('#plan-panel').classList.remove('hidden'); renderPlanPanel.shown = true; }
}

// The panel's "Working now": everything going on for this chat while it answers (the tools running, helper agents and what they
// are doing, a step waiting for your OK, what Scorpion is busy with), the servers it started, and messages waiting their turn.
function backgroundWorkHtml() {
  const rows = [];
  const live = S.thread && S.running.has(S.thread.id) ? S.thread.messages.at(-1) : null;
  const walk = (blocks, depth) => {
    for (const b of blocks || []) {
      if (b.type !== 'tool' || b.status !== 'running') continue;
      const waiting = S.pending.has(b.id);
      const what = b.name === 'ask_agent' ? `${esc(b.args?.agent || 'An agent')} is working on: ${esc(String(b.args?.task || '').slice(0, 120))}` : `${esc(stepTitle(b.name, b.args))}${b.progress ? ` · ${esc(b.progress)}` : ''}`;
      rows.push(`<li class="work ${waiting ? 'waiting' : 'running'}" style="margin-left:${depth * 12}px"><span class="dot"></span><span>${what}${waiting ? ' <em>(waiting for your OK)</em>' : ''}</span></li>`);
      walk(b.children, depth + 1);
    }
  };
  if (live?.role === 'assistant') {
    walk(live.blocks, 0);
    if (!rows.length) rows.push(`<li class="work running"><span class="dot"></span><span>${esc(live.status || (live.blocks?.at(-1)?.type === 'thought' ? 'Thinking…' : 'Writing the answer…'))}</span></li>`);
  }
  for (const p of (S.procs || []).filter((x) => x.running)) rows.push(`<li class="work server"><span class="dot"></span><span>Running: ${esc(p.id)}${p.url ? ` · ${esc(p.url)}` : ''}</span></li>`);
  const waitingMsgs = S.thread ? queued(S.thread.id).length : 0;
  if (waitingMsgs) rows.push(`<li class="work queued"><span class="dot"></span><span>${waitingMsgs} message${waitingMsgs === 1 ? '' : 's'} queued, sent when this answer ends</span></li>`);
  return `<div class="plan-work-title">Working now</div><ul>${rows.join('') || '<li class="muted">Nothing running in the background.</li>'}</ul>`;
}
// Servers and terminal processes (Build's start_server, the terminal panel): checked every few seconds while the panel is open.
async function refreshProcs() {
  try { S.procs = await api.devList(); } catch { S.procs = []; }
  if (!$('#plan-panel').classList.contains('hidden')) $('#plan-work').innerHTML = backgroundWorkHtml();
}
setInterval(() => { if (document.visibilityState === 'visible' && !$('#plan-panel').classList.contains('hidden')) refreshProcs(); }, 4000);

let frame = 0;
function scheduleRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; renderMessages(true); });
}
// The running times ("Thinking… 12 s") count every second without redrawing the chat.
setInterval(() => {
  for (const el of document.querySelectorAll('[data-live-since]')) el.textContent = fmtSecs(Date.now() - Number(el.dataset.liveSince));
}, 500);

// ---------- models page ----------
const FIT = {
  fast: ['fit-fast', 'Fast here', 'Fits entirely in the graphics memory of this PC.'],
  ok: ['fit-ok', '✓ Runs here', 'Fits in shared graphics memory.'],
  slow: ['fit-slow', 'Slower here', 'Too big for the graphics card, so part of it runs on the CPU.'],
  'too-big': ['fit-big', 'Too big', 'Likely too large for the memory of this PC.'],
};
const SKILL = {
  agent: ['skill-agent', 'Agent-ready', 'Passed the calculator and Build-mode file tests: can plan, write files and run code.'],
  tools: ['skill-tools', 'Simple tools', 'Uses simple tools (like the calculator) but struggles with multi-step Build tasks.'],
  chat: ['skill-chat', 'Chat only', 'Did not use tools reliably in testing. Best for conversation.'],
};
const skillTag = (skill) => (SKILL[skill] ? `<span class="tag ${SKILL[skill][0]}" title="${SKILL[skill][2]}">${SKILL[skill][1]}</span>` : '');
const speedTag = (path) => {
  const r = (S.speed?.rows || []).find((x) => x.path === path);
  return r?.label ? `<span class="tag speed-${r.level}" title="About ${r.tps > 0 ? `${Math.round(r.tps)} words a second` : 'none: it does not fit in this computer\'s memory'}, worked out from this computer's memory speed, processor and graphics card.">${esc(r.label)}${r.tps > 0 ? ` · ~${Math.round(r.tps)}/s` : ''}</span>` : '';
};
const fitTag = (fit) => (FIT[fit] ? `<span class="tag ${FIT[fit][0]}" title="${FIT[fit][2]}">${FIT[fit][1]}</span>` : '');

function renderSpeedCard() {
  const hw = S.hardware;
  const box = $('#speed-card');
  if (!hw) { box.hidden = true; return; }
  box.hidden = false;
  const gpu = hw.dedicatedVram ? `graphics card with ${(hw.dedicatedVram / 1024 ** 3).toFixed(0)} GB` : hw.gpu === 'metal' ? 'Apple graphics (shared memory)' : hw.sharedVram ? 'integrated graphics' : 'no graphics card used';
  const chat = S.models.filter((m) => m.kind === 'chat');
  const best = S.speed?.pick && chat.find((m) => m.path === S.speed.pick);
  const auto = S.settings.modelAuto !== false;
  box.innerHTML = `<div><b>This computer</b>: ${hw.cores || '?'} processor cores · ${(hw.ram / 1024 ** 3).toFixed(0)} GB memory${hw.memGBs ? ` (about ${Math.round(hw.memGBs)} GB/s)` : ''} · ${esc(gpu)}${hw.cpu ? `<div class="muted small">${esc(hw.cpu)}</div>` : ''}</div>
    <div class="muted small">How fast a model answers depends mostly on how fast this computer reads its memory and how big the model is. The tags below are estimates.</div>
    <div class="row">${best ? `<span>Best for this computer: <b>${esc(best.name)}</b>${auto ? ' (in use, automatically)' : ''}</span>` : '<span class="muted">No installed model fits this computer well.</span>'}${!auto && best ? '<button class="btn small primary" id="auto-model" type="button">Choose it automatically</button>' : ''}</div>`;
  const b = $('#auto-model');
  if (b) b.onclick = () => setSetting({ modelAuto: true });
}
function renderModels() {
  const e = S.engine || {};
  renderSpeedCard();
  $('#engine-info').innerHTML = e.error ? `<span class="err">Engine error: ${esc(e.error)}</span>` : `Hardware acceleration: <strong>${esc(e.gpu === 'cpu' ? 'CPU only' : String(e.gpu).toUpperCase())}</strong>${e.totalLayers ? ` · ${e.gpuLayers} of ${e.totalLayers} layers on GPU · ${e.contextSize} token context${e.flashAttention ? ' · flash attention' : ''}` : ''}${S.hardware?.dedicatedVram ? ` · ${gb(S.hardware.dedicatedVram)} graphics memory` : ''}`;
  const sources = S.settings.providers || [];
  const remoteInUse = sources.some((p) => p.id === S.settings.chatSource);
  $('#source-models').innerHTML = sources.map((p) => {
    const inUse = p.id === S.settings.chatSource;
    const here = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(p.baseUrl);
    return `<div class="card ${inUse ? 'selected' : ''}">
      <div class="title">${esc(p.model || '(no model chosen)')}</div>
      <div><span class="tag">chat</span><span class="tag">${esc(p.name)}</span><span class="tag">${here ? 'this computer' : 'online service'}</span>${inUse ? '<span class="tag on">in use</span>' : ''}</div>
      <div class="row">${inUse ? '' : `<button class="btn small primary" data-use-source="${esc(p.id)}">Use</button>`}</div></div>`;
  }).join('') || '<div class="muted">None yet. Add Ollama, LM Studio or another server in Connections.</div>';
  $('#local-models').innerHTML = S.models.map((m) => {
    const selected = (m.path === S.settings.chatModel && !remoteInUse) || m.path === S.settings.embedModel;
    return `<div class="card ${selected ? 'selected' : ''}">
      <div class="title">${esc(m.name)}</div>
      <div><span class="tag">${m.kind === 'embedding' ? 'documents' : 'chat'}</span><span class="tag">${gb(m.bytes)}</span><span class="tag">${m.source}</span>${fitTag(m.fit)}${speedTag(m.path)}${skillTag(m.skill)}${selected ? '<span class="tag on">in use</span>' : ''}</div>
      <div class="row">${selected ? '' : `<button class="btn small primary" data-use="${esc(m.path)}" data-kind="${m.kind}">Use</button>`}
      ${m.source === 'library' ? `<button class="btn small" data-delmodel="${esc(m.path)}" data-size="${m.bytes}">Uninstall</button>` : m.source === 'linked' ? `<button class="btn small" data-unlink="${esc(m.path)}" title="${esc(m.path)}">Remove from list</button><span class="muted small" title="${esc(m.path)}">Used where it is</span>` : '<span class="muted small">Comes with the installer</span>'}</div></div>`;
  }).join('') || '<div class="muted">No models installed. Download one below ("Fast here" runs best on this PC) or import a .gguf file.</div>';

  const installed = (c) => {
    const want = (c.file || c.uri.split('/').pop()).replace(/\.gguf$/i, '').toLowerCase();
    return S.models.find((m) => m.source === 'library' && m.name.toLowerCase() === want);
  };
  $('#catalog').innerHTML = S.catalog.map((c) => {
    const d = S.downloads[c.id];
    const pct = d?.totalSize ? Math.round((d.downloadedSize / d.totalSize) * 100) : 0;
    const local = installed(c);
    return `<div class="card${local ? ' selected' : ''}"><div class="title">${esc(c.name)}</div>
      <div>${c.voiceLabel ? `<span class="tag">${esc(c.voiceLabel)}</span>` : ''}<span class="tag">${c.kind === 'embedding' ? 'documents' : 'chat'}</span><span class="tag">${esc(c.size)}</span>${fitTag(c.fit)}${skillTag(c.skill)}</div>
      <div class="muted small">${esc(c.note)}</div>
      ${d ? `<div class="progress"><div style="width:${pct}%"></div></div><div class="row"><span class="small muted">${pct}% of ${d.totalSize ? gb(d.totalSize) : '…'}</span><button class="btn small" data-cancel="${c.id}">Cancel</button></div>`
        : local ? `<div class="row"><span class="small installed">✓ Installed</span><button class="btn small" data-uninstall="${c.id}" data-size="${local.bytes}">Uninstall</button><button class="btn small" data-reinstall="${c.id}" title="Delete and download a fresh copy">Reinstall</button></div>`
        : `<div class="row"><button class="btn small primary" data-download="${c.id}">Download</button></div>`}
    </div>`;
  }).join('');
}

// ---------- documents page ----------
function renderDocs() {
  $('#doc-list').innerHTML = S.documents.map((d) => `<div class="card"><div class="title">${esc(d.name)}</div>
    <div class="muted small">${d.chunks} passages · ${Math.round(d.chars / 1000)}k characters · added ${new Date(d.addedAt).toLocaleDateString()}</div>
    <div class="row"><button class="btn small" data-deldoc="${d.id}">Remove</button></div></div>`).join('')
    || `<div class="muted">No documents yet.${S.settings.embedModel ? '' : ' First download “Nomic Embed” in Models.'}</div>`;
}

// ---------- memory page ----------
function renderMemory() {
  const list = [...S.memories].reverse();
  $('#memory-list').innerHTML = list.map((m) => `<div class="memory" data-id="${m.id}">
      <div class="text" contenteditable="true" spellcheck="false" title="Click to edit">${esc(m.text)}</div>
      <span class="meta" title="${new Date(m.createdAt).toLocaleString()}">${m.source === 'agent' ? 'learned in chat' : m.source === 'dream' ? 'learned while dreaming' : 'added by you'}</span>
      <button data-delmem="${m.id}" title="Delete memory">✕</button></div>`).join('')
    || '<div class="muted">Nothing remembered yet. Tell Scorpion about yourself in a chat, or add a memory above.</div>';
  $('#clear-memory').classList.toggle('hidden', !list.length);
}

async function reloadMemories() {
  S.memories = await api.listMemories();
  renderMemory();
}

// ---------- agents page ----------
const ACCESS_LABEL = { read: 'reads', write: 'changes files', exec: 'runs programs', memory: 'memory', plan: 'planning', agent: 'teamwork' };

function renderAgents() {
  $('#agent-list').innerHTML = S.agents.map((a) => {
    const tools = a.tools.includes('*') ? 'All tools' : `${a.tools.length} tools`;
    return `<div class="card agent-card">
      <div class="title">${esc(a.name)} ${a.builtin ? '' : '<span class="tag">custom</span>'}</div>
      <div class="muted small">${esc(a.description)}</div>
      <div class="small muted">${esc(tools)}</div>
      <div class="row">
        <button class="btn small primary" data-chat-agent="${esc(a.id)}">Chat</button>
        ${a.builtin ? `<button class="btn small" data-dup-agent="${esc(a.id)}">Duplicate</button>`
          : `<button class="btn small" data-edit-agent="${esc(a.id)}">Edit</button><button class="btn small" data-del-agent="${esc(a.id)}">Delete</button>`}
      </div></div>`;
  }).join('');
  renderAgentEditor();
}

function renderAgentEditor() {
  const a = S.editingAgent;
  $('#agent-editor').classList.toggle('hidden', !a);
  if (!a) return;
  $('#agent-editor-title').textContent = a.id ? `Edit ${a.name}` : 'New agent';
  $('#ae-name').value = a.name || '';
  $('#ae-description').value = a.description || '';
  $('#ae-instructions').value = a.instructions || '';
  $('#ae-temp').value = a.temperature ?? 0.6;
  $('#ae-temp-val').textContent = a.temperature ?? 0.6;
  const all = a.tools?.includes('*');
  $('#ae-all-tools').checked = !!all;
  $('#ae-tools').innerHTML = S.tools.map((t) => `<label class="toggle tool-choice" title="${esc(t.description)}">
      <input type="checkbox" value="${esc(t.name)}"${all || a.tools?.includes(t.name) ? ' checked' : ''}${all ? ' disabled' : ''}>
      <span><code>${esc(t.name)}</code> <span class="muted small">${esc(ACCESS_LABEL[t.access] || t.access)}</span></span></label>`).join('');
}

function readAgentEditor() {
  const all = $('#ae-all-tools').checked;
  return {
    id: S.editingAgent?.id,
    name: $('#ae-name').value,
    description: $('#ae-description').value,
    instructions: $('#ae-instructions').value,
    temperature: Number($('#ae-temp').value),
    tools: all ? ['*'] : [...document.querySelectorAll('#ae-tools input:checked')].map((i) => i.value),
  };
}

// ---------- schedules page ----------
function describeTrigger(t) {
  if (t.type === 'interval') return t.minutes % 60 === 0 ? `Every ${t.minutes / 60} hour${t.minutes === 60 ? '' : 's'}` : `Every ${t.minutes} minutes`;
  if (t.type === 'daily') return `Every day at ${t.time}`;
  return `When files change in ${base(t.folder)}`;
}

function renderSchedules() {
  $('#schedule-list').innerHTML = S.schedules.map((s) => {
    const a = agentById(s.agentId);
    const status = s.lastStatus === 'running' ? '<span class="tag on">running…</span>'
      : s.lastStatus?.startsWith('error') ? `<span class="tag err-tag" title="${esc(s.lastStatus)}">last run failed</span>`
      : s.lastRunAt ? `<span class="tag">last run ${esc(new Date(s.lastRunAt).toLocaleString())}</span>` : '<span class="tag">never run</span>';
    const next = s.nextRunAt && s.enabled ? `<span class="tag">next ${esc(new Date(s.nextRunAt).toLocaleString())}</span>` : '';
    return `<div class="card schedule ${s.enabled ? '' : 'disabled'}">
      <div class="title">${esc(s.name)}</div>
      <div class="small">${esc(a.name)} · ${esc(describeTrigger(s.trigger))}${s.allowChanges ? ' · may change files' : ' · read-only'}</div>
      <div class="muted small clamp">${esc(s.prompt)}</div>
      <div>${status}${next}</div>
      <div class="row">
        <button class="btn small primary" data-run-sched="${s.id}"${s.lastStatus === 'running' ? ' disabled' : ''}>Run now</button>
        ${s.threadId ? `<button class="btn small" data-open-sched="${s.threadId}">Results</button>` : ''}
        <button class="btn small" data-edit-sched="${s.id}">Edit</button>
        <label class="toggle small"><input type="checkbox" data-toggle-sched="${s.id}"${s.enabled ? ' checked' : ''}><span>On</span></label>
        <button class="btn small" data-del-sched="${s.id}">Delete</button>
      </div></div>`;
  }).join('') || '<div class="muted">No scheduled agents yet.</div>';
  $('#open-at-login').checked = S.loginStart !== 'off';
  renderScheduleEditor();
}

function renderScheduleEditor() {
  const s = S.editingSchedule;
  $('#schedule-editor').classList.toggle('hidden', !s);
  if (!s) return;
  $('#schedule-editor-title').textContent = s.id ? `Edit ${s.name}` : 'New scheduled agent';
  $('#se-name').value = s.name || '';
  $('#se-agent').innerHTML = S.agents.map((a) => `<option value="${esc(a.id)}"${a.id === (s.agentId || 'scorpion') ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
  $('#se-prompt').value = s.prompt || '';
  const t = s.trigger || { type: 'daily', time: '08:00' };
  $('#se-trigger').value = t.type;
  $('#se-minutes').value = t.minutes || 60;
  $('#se-time').value = t.time || '08:00';
  $('#se-folder').textContent = t.folder || 'No folder chosen';
  $('#se-folder').dataset.path = t.folder || '';
  $('#se-workspace').textContent = s.workspace || 'Same as Settings';
  $('#se-workspace').dataset.path = s.workspace || '';
  $('#se-allow').checked = !!s.allowChanges;
  showTriggerFields();
}

function showTriggerFields() {
  const type = $('#se-trigger').value;
  $('#se-interval-row').classList.toggle('hidden', type !== 'interval');
  $('#se-daily-row').classList.toggle('hidden', type !== 'daily');
  $('#se-folder-row').classList.toggle('hidden', type !== 'folder');
  $('#se-workspace-row').classList.toggle('hidden', type === 'folder');
}

function readScheduleEditor() {
  const type = $('#se-trigger').value;
  return {
    id: S.editingSchedule?.id,
    name: $('#se-name').value,
    agentId: $('#se-agent').value,
    prompt: $('#se-prompt').value,
    trigger: type === 'interval' ? { type, minutes: Number($('#se-minutes').value) }
      : type === 'daily' ? { type, time: $('#se-time').value }
      : { type, folder: $('#se-folder').dataset.path },
    workspace: $('#se-workspace').dataset.path || null,
    allowChanges: $('#se-allow').checked,
    enabled: S.editingSchedule?.enabled ?? true,
  };
}

async function reloadSchedules() {
  S.schedules = await api.listSchedules();
  if (S.view === 'schedules') renderSchedules();
}

const errText = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- voice ----------
// The microphone button listens for one message and sends it when you pause.
// The conversation button is hands-free: listen → send → speak the reply →
// listen again. The speaker button reads
// replies aloud. Whisper and Kokoro run in the main process, offline.
const speaker = new Speaker((text) => api.speak(text));
const recorder = new Recorder();
const V = { talk: false, transcribing: false, replyDone: true, download: null, onText: null };
const IS_MAC = navigator.userAgent.includes('Macintosh');

function voiceReady() {
  if (S.voice?.installed) { api.warmVoice(); return true; }
  if (IX.open) { installVoice(); return false; }
  toast('Voice needs a one-time download first: Settings → Voice → Install.');
  setView('settings');
  return false;
}
const speaksReplies = () => Boolean(S.voice?.installed && (S.settings.voiceSpeak || V.talk || V.wakeTurn || (IX.open && S.settings.orbVoiceOnly !== false)));

// The orb has a conversation of its own (a hidden chat): what is said or typed in the orb goes there, never into the open chat,
// and what happens in a chat never shows or speaks in the orb. While the orb is open its conversation is the voice thread.
const OT = { id: null, thread: null, loading: null };
const MAX_ORB_MESSAGES = 80; // a longer one starts afresh
function ensureOrbThread() {
  if (OT.thread && OT.thread.messages.length < MAX_ORB_MESSAGES) return Promise.resolve(OT.thread);
  OT.loading ??= (async () => {
    let t = OT.thread ? null : S.settings.orbThread ? await api.getThread(S.settings.orbThread).catch(() => null) : null;
    if (!t || t.messages.length >= MAX_ORB_MESSAGES) {
      t = await api.createThread({ orb: true });
      S.settings = await api.updateSettings({ orbThread: t.id });
    }
    OT.thread = t;
    OT.id = t.id;
    return t;
  })().finally(() => { OT.loading = null; });
  return OT.loading;
}
const voiceThreadId = () => (IX.open ? OT.id : S.thread?.id);
const voiceBusy = () => { const id = voiceThreadId(); return Boolean(id && S.running.has(id)); };

function voiceOnChatEvent(ev) {
  const orb = Boolean(OT.id) && ev.threadId === OT.id;
  const chat = ev.threadId === S.thread?.id;
  if (!orb && !chat) return;
  if (orb && ev.type === 'start') IX.cut = false;
  if (orb && ev.type === 'text' && IX.cut) return; // stopped or skipped: a late word does not come back over what is said next
  if (orb) interactOnChatEvent(ev); // only the orb's own conversation shows in the orb
  if (orb && ev.type === 'text' && !ev.parent && String(ev.delta || '').trim() && !TM.token && TM.sent) { TM.token = performance.now(); stopFillers(); }
  if (orb && ev.type === 'done') stopFillers();
  if (orb && ev.type === 'done') setTimeout(timingReport, 4000); // reported once the voice has started (or not at all)
  // While the orb is open it is the voice, and only for its own conversation: a chat is never read aloud then (Read aloud
  // speaks chats again once the orb is closed).
  const voice = orb || !IX.open;
  const speaks = orb ? speaksReplies() : IX.open ? false : speaksReplies();
  if (ev.type === 'start') { if (voice) V.replyDone = false; if (speaks) speaker.stop(); }
  if (!speaks) {
    if (ev.type === 'done' && voice) V.replyDone = true;
    return;
  }
  if (ev.type === 'text' && !ev.parent) speaker.feed(ev.delta);
  if (ev.type === 'done') {
    if (voice) V.replyDone = true;
    if ((ev.error || ev.stopped) && !(orb && IX.cut)) speaker.stop();
    speaker.flush(); // continues the conversation once the reply is spoken
  }
}
speaker.onIdle = () => { if (V.replyDone) { V.wakeTurn = false; talkTurn(); orbSys?.scheduleWake(300); } };
speaker.onChange = () => { if (speaker.playing && TM.token && !TM.audio) { TM.audio = performance.now(); timingReport(); } renderVoiceButtons(); };

let toldVoice = 'idle';
function renderVoiceButtons() {
  renderInteract();
  const listening = recorder.active;
  // Scorpion OS's tail shows it on its stinger.
  const voiceNow = speaker.playing ? 'speaking' : listening ? 'listening' : V.transcribing ? 'thinking' : 'idle';
  if (voiceNow !== toldVoice && S.scorpionOs) { toldVoice = voiceNow; api.voiceState?.(voiceNow); }
  $('#mic').classList.toggle('listening', listening && !V.talk);
  $('#mic').classList.toggle('busy', V.transcribing && !V.talk);
  $('#mic').setAttribute('aria-pressed', String(listening && !V.talk));
  $('#talk').setAttribute('aria-pressed', String(V.talk));
  $('#talk').classList.toggle('listening', V.talk && listening);
  $('#talk').title = V.talk ? 'Stop the conversation' : 'Conversation: talk hands-free, Scorpion answers aloud';
  $('#read-aloud').setAttribute('aria-pressed', String(Boolean(S.settings.voiceSpeak)));
  $('#read-aloud').innerHTML = S.settings.voiceSpeak ? ICON.speaker : ICON.speakerOff;
  $('#read-aloud').classList.toggle('speaking', speaker.playing);
  $('#read-aloud').title = speaker.playing ? 'Stop speaking' : 'Read replies aloud';
}

async function listen(onText) {
  if (V.starting || quietNow()) return;
  if (V.dictating) stopDictation(); // the microphone is wanted for Scorpion itself
  V.starting = true;
  V.onText = onText;
  try {
    if (!(await api.micAccess())) throw Object.assign(new Error('Microphone access denied'), { name: 'NotAllowedError' });
    // Scorpion waits until you have finished (voice.js endPause): a pause to think does not end your turn. What was heard so far is
    // transcribed at each pause, which also tells it whether the sentence is finished.
    await recorder.start({ vad: true, voiceFocus: S.settings.blockNoise !== false, onEnd: heard, onLevel: (l) => { V.micLevel = l; }, onPause: speculate, hint: () => V.specText ?? null, pauseMs: talkPauseMs() });
  } catch (err) {
    micError(err);
    return;
  } finally {
    V.starting = false;
  }
  // Stopped, or put to sleep, while the microphone was still opening: it must not stay on.
  if (quietNow() || V.onText !== onText) recorder.stop();
  renderVoiceButtons();
}

// Where the time goes in a spoken answer in the orb: after you stop talking, the transcript, the model's first word, the voice.
const TM = { t0: 0, text: 0, sent: 0, token: 0, audio: 0, shown: true, fill1: 0, fill2: 0 };
const stopFillers = () => { clearTimeout(TM.fill1); clearTimeout(TM.fill2); };
const secs = (a, b) => (a && b ? `${((b - a) / 1000).toFixed(1)} s` : 'n/a');
function timingReport() {
  if (TM.shown || !TM.sent || !TM.token) return;
  TM.shown = true;
  const line = `Last answer: transcript ${secs(TM.t0, TM.text)}, model's first word ${secs(TM.sent, TM.token)}, first sound ${secs(TM.token, TM.audio)}; ${secs(TM.t0 || TM.sent, TM.audio || TM.token)} in all.`;
  console.log('[orb timing]', line);
  const el = document.getElementById('orb-timing');
  if (el) el.textContent = line;
}
// At a short pause the speech so far is transcribed already; if the turn then ends, that transcript is used (voice.js canReuse).
function speculate(pcm) {
  V.specText = null;
  const spec = { samples: pcm.length, promise: api.transcribe(pcm).catch(() => null) };
  V.spec = spec;
  spec.promise.then((text) => { if (V.spec === spec) V.specText = text; });
}
async function heard(pcm, meta) {
  Object.assign(TM, { t0: performance.now(), text: 0, sent: 0, token: 0, audio: 0, shown: false });
  V.transcribing = true;
  renderVoiceButtons();
  let text = '';
  const spec = V.spec;
  V.spec = null;
  try {
    // The snapshot's transcript stands when only quiet came after it.
    const early = spec && (meta ? meta.specOk : canReuse(spec.samples, pcm.length)) ? await spec.promise : null;
    text = early != null ? early : await api.transcribe(pcm);
  } catch (err) { toast(errText(err)); }
  V.transcribing = false;
  TM.text = performance.now();
  renderVoiceButtons();
  const done = V.onText;
  V.onText = null;
  done?.(text);
}

function micMessage(err) {
  const blocked = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
  return err?.name === 'MicMuted'
    ? `Your microphone is muted. Unmute it (the mic key on your keyboard, or ${IS_MAC ? 'System Settings → Sound → Input' : 'Windows Settings → System → Sound → Input'}) and try again.`
    : blocked
    ? (IS_MAC
      ? 'Scorpion can\'t use the microphone. Allow it in System Settings → Privacy & Security → Microphone.'
      : 'Scorpion can\'t use the microphone. In Windows Settings → Privacy & security → Microphone, turn on microphone access and "Let desktop apps access your microphone".')
    : err?.name === 'NotFoundError' ? 'No microphone found. Plug one in and try again.' : `Microphone error: ${err?.message || err}`;
}
function micError(err) {
  toast(micMessage(err), 9000);
  V.talk = false;
  renderVoiceButtons();
}

async function talkTurn() {
  if (!V.talk || V.dictating || V.starting || recorder.active || V.transcribing || speaker.busy) return;
  if (voiceBusy()) return; // resumes when the reply is spoken
  if (orbSys?.acting) return; // a step is being done: the orb calls this again after it (its own voice must not be heard as yours)
  await listen((text) => {
    if (!V.talk) return;
    if (!text) { talkTurn(); return; } // silence or noise: keep listening
    if (!(orbSys?.working && /^stop/i.test(text.trim())) && /^(stop|goodbye|bye|end (the )?conversation)[.!]?$/i.test(text.trim())) { IX.orb?.react?.('bow'); stopTalk(); toast('Conversation ended.'); return; }
    if (orbSys?.handleSpoken(text)) { setTimeout(talkTurn, 400); return; }
    sendMessage(text, { spoken: true, orb: IX.open });
  });
}

// Starts the hands-free conversation. Returns false if it can't start yet.
function startTalk() {
  if (V.talk) return true;
  if (!voiceReady()) return false;
  if (S.lite === true && !S.settings.chatModel) {
    // Scorpion Voice picks its model itself: nothing to choose, only to wait for while the first one downloads.
    if (!(S.models || []).some((m) => m.kind === 'chat')) { toast('Still getting the model ready; I can talk as soon as it is done.'); return false; }
  } else if (!S.settings.chatModel) {
    closeInteract();
    toast('Pick or download a chat model first.');
    setView('models');
    return false;
  }
  orbSys?.stopWake(); // the conversation takes the microphone over
  V.talk = true;
  renderVoiceButtons();
  talkTurn();
  return true;
}

async function installFastVoice() {
  if (V.fastDownload) return;
  if (!confirm(`Download the faster voice? It is about ${gb(S.voice?.fastBytes || 0)} (the voice you have now is smaller but slower than speech on many computers).`)) return;
  V.fastDownload = { loaded: 0, total: S.voice?.fastBytes };
  renderVoiceSettings();
  try {
    S.voice = await api.installFastVoice();
    toast('The faster voice is on.');
  } catch (err) {
    toast(`The faster voice could not be downloaded: ${errText(err)}`, 8000);
  }
  V.fastDownload = null;
  renderVoiceSettings();
}

async function installVoice() {
  if (V.download) return;
  V.download = { loaded: 0, total: S.voice?.bytes };
  renderVoiceSettings();
  renderInteract();
  try {
    S.voice = await api.installVoice();
    if (S.lite !== true) toast('Voice installed. Use the microphone button to speak a message, or the conversation button to talk hands-free.');
  } catch (err) {
    toast(`Voice download failed: ${errText(err)}`, 8000);
  }
  V.download = null;
  renderVoiceSettings();
  renderInteract();
}

// Type what I say (Windows): each sentence you say is transcribed here and
// typed into the app in front (main/dictation.js), until you say "stop
// typing", stay quiet for 20 seconds, or press Win+Alt+T (or make the thumb
// and little finger sign) again. The main process shows a pill meanwhile.
const DICTATION_QUIET_MS = 20000;
const D = { watch: 0, queue: Promise.resolve() };
function toggleDictation() { if (V.dictating) stopDictation(); else startDictation(); }
async function startDictation() {
  if (V.dictating) return;
  if (!S.voice?.installed) { api.dictation({ state: 'error', message: 'Voice needs a one-time download first: Settings → Voice → Install.' }); return; }
  if (V.talk) stopTalk();
  orbSys?.stopWake();
  if (recorder.active) recorder.stop();
  V.dictating = true;
  api.warmVoice();
  dictateTurn();
}
function stopDictation(message = '') {
  if (!V.dictating) return;
  V.dictating = false;
  clearInterval(D.watch);
  if (recorder.active) recorder.stop();
  api.dictation({ state: message ? 'error' : 'off', message });
  orbSys?.scheduleWake(600);
}
// The microphone stays open the whole time: each pause hands that sentence
// over (typed in order, while the next one is being said), so nothing said
// right after a pause is lost to reopening it.
async function dictateTurn() {
  if (!V.dictating) return;
  let lastSound = performance.now();
  try {
    if (!(await api.micAccess())) throw Object.assign(new Error('Microphone access denied'), { name: 'NotAllowedError' });
    await recorder.start({
      vad: true,
      voiceFocus: S.settings.blockNoise !== false,
      keepOpen: true,
      onEnd: (pcm) => { D.queue = D.queue.then(() => dictateHeard(pcm)); },
      onLevel: (l) => { if (l > 0.03) lastSound = performance.now(); },
    });
  } catch (err) {
    stopDictation(micMessage(err));
    return;
  }
  api.dictation({ state: 'listening' });
  clearInterval(D.watch);
  D.watch = setInterval(() => { if (recorder.active && performance.now() - lastSound > DICTATION_QUIET_MS) stopDictation(); }, 1000);
}
async function dictateHeard(pcm) {
  if (!V.dictating) return;
  api.dictation({ state: 'typing' });
  try {
    const text = await api.transcribe(pcm);
    if (!V.dictating) return;
    const r = text ? await api.dictation({ text }) : {};
    if (r?.stop) { stopDictation(); return; }
  } catch (err) {
    stopDictation(errText(err));
    return;
  }
  if (V.dictating) api.dictation({ state: 'listening' });
}

// Scorpion Voice asleep: the orb was held to sleep (or stopped by itself), or the computer itself sleeps, is locked or has its screen off (main:
// watchRest). Nothing is said and nothing is heard. While only the orb sleeps, talking to it by hand (a tap) still works.
let resting = false;
const quietNow = () => S.lite === true && (resting || Boolean(orbSys?.muted && !V.talk && !V.wakeTurn && document.body.classList.contains('lite-compact')));
speaker.quiet = quietNow;
// Going to sleep: what is being said stops in the middle, and what was just heard is dropped, not answered. A running task finishes in silence.
function hush() {
  stopFillers();
  V.talk = false;
  V.wakeTurn = false;
  V.onText = null;
  recorder.stop();
  speaker.stop();
  if (voiceBusy()) speaker.missed = true; // the rest of the answer being written stays silent too
  renderVoiceButtons();
}
function setResting(on) {
  if (resting === on) return;
  resting = on;
  orbSys?.rest(on);
  syncSoundWake();
}

function stopTalk() {
  V.talk = false;
  V.onText = null;
  recorder.stop();
  speaker.stop();
  renderVoiceButtons();
  orbSys?.scheduleWake(600); // back to listening for "Scorpion", if that's on
}

// The Stop button (the orb's, the humanoid's and the chat's): the conversation ends, but what you had already said is answered
// (before 0.1.94 it was thrown away). Speech still being recorded is transcribed now, without waiting for the pause; a transcript on
// its way is sent when it comes. With nothing said, it just stops.
function endTalk() {
  // The answer is spoken, as in the conversation (V.wakeTurn: one spoken reply, then it is quiet).
  const answer = (text) => { if (text && !orbSys?.handleSpoken(text)) { V.wakeTurn = true; sendMessage(text, { spoken: true, orb: IX.open }); } };
  const said = recorder.active && recorder.heard;
  if (!said && !(V.transcribing && V.onText)) { stopTalk(); return; }
  V.talk = false;
  V.onText = answer;
  speaker.stop();
  if (said) heard(recorder.stop(), null);
  renderVoiceButtons();
  orbSys?.scheduleWake(600);
}

// ---- languages ----
// What the voice test says, in each language.
const SAMPLE = {
  en: "Hi, I'm Scorpion. This is how I sound. I run entirely on your computer.",
  fr: "Bonjour, je suis Scorpion. Voici ma voix. Je fonctionne entièrement sur votre ordinateur.",
  es: "Hola, soy Scorpion. Así suena mi voz. Funciono por completo en tu ordenador.",
  it: "Ciao, sono Scorpion. Questa è la mia voce. Funziono interamente sul tuo computer.",
  pt: "Olá, eu sou o Scorpion. Esta é a minha voz. Funciono inteiramente no seu computador.",
  hi: "नमस्ते, मैं स्कॉर्पियन हूँ। यह मेरी आवाज़ है। मैं पूरी तरह आपके कंप्यूटर पर चलता हूँ।",
  ht: "Bonjou, mwen se Scorpion. Men vwa m. Mwen mache nèt sou òdinatè ou.",
  de: "Hallo, ich bin Scorpion. So klinge ich. Ich laufe vollständig auf deinem Computer.",
  ru: "Здравствуйте, я Scorpion. Вот мой голос. Я работаю полностью на вашем компьютере.",
  ar: "مرحبا، أنا سكوربيون. هذا هو صوتي. أعمل بالكامل على جهاز الكمبيوتر الخاص بك.",
  vi: "Xin chào, tôi là Scorpion. Đây là giọng của tôi. Tôi chạy hoàn toàn trên máy tính của bạn.",
  ko: "안녕하세요, 저는 스콜피온입니다. 이것이 제 목소리입니다. 저는 완전히 당신의 컴퓨터에서 실행됩니다.",
  ro: "Bună, sunt Scorpion. Aceasta este vocea mea. Rulez în întregime pe calculatorul tău.",
  yo: "Báwo ni, èmi ni Scorpion. Èyí ni ohùn mi. Mo ń ṣiṣẹ́ pátápátá lórí kọ̀ǹpútà rẹ.",
  zh: "你好，我是Scorpion。这是我的声音。我完全在你的电脑上运行。",
  ja: "こんにちは、私はScorpionです。これが私の声です。私は完全にあなたのコンピューター上で動いています。",
  nl: "Hallo, ik ben Scorpion. Dit is mijn stem. Ik draai volledig op jouw computer.",
  pl: "Cześć, jestem Scorpion. To jest mój głos. Działam w całości na twoim komputerze.",
  tr: "Merhaba, ben Scorpion. Bu benim sesim. Tamamen senin bilgisayarında çalışıyorum.",
  uk: "Привіт, я Scorpion. Це мій голос. Я працюю повністю на вашому комп'ютері.",
  id: "Halo, saya Scorpion. Ini suara saya. Saya berjalan sepenuhnya di komputer Anda.",
  sw: "Habari, mimi ni Scorpion. Hii ni sauti yangu. Ninafanya kazi kabisa kwenye kompyuta yako.",
  el: "Γεια σου, είμαι ο Scorpion. Αυτή είναι η φωνή μου. Λειτουργώ εξ ολοκλήρου στον υπολογιστή σου.",
  he: "שלום, אני Scorpion. זה הקול שלי. אני פועל כולו במחשב שלך.",
  th: "สวัสดี ฉันคือ Scorpion นี่คือเสียงของฉัน ฉันทำงานทั้งหมดบนคอมพิวเตอร์ของคุณ",
  bn: "হ্যালো, আমি Scorpion। এটি আমার কণ্ঠস্বর। আমি সম্পূর্ণ আপনার কম্পিউটারে চলি।",
  ur: "ہیلو، میں Scorpion ہوں۔ یہ میری آواز ہے۔ میں مکمل طور پر آپ کے کمپیوٹر پر چلتا ہوں۔",
  fa: "سلام، من Scorpion هستم. این صدای من است. من کاملاً روی رایانه شما اجرا می‌شوم.",
  cs: "Ahoj, jsem Scorpion. Tohle je můj hlas. Běžím celý na vašem počítači.",
  sv: "Hej, jag är Scorpion. Det här är min röst. Jag körs helt på din dator.",
  da: "Hej, jeg er Scorpion. Det er min stemme. Jeg kører helt på din computer.",
  no: "Hei, jeg er Scorpion. Dette er stemmen min. Jeg kjører helt på datamaskinen din.",
  fi: "Hei, olen Scorpion. Tämä on minun ääneni. Toimin kokonaan tietokoneellasi.",
  hu: "Szia, én Scorpion vagyok. Ez az én hangom. Teljesen a számítógépeden futok.",
  ca: "Hola, sóc Scorpion. Aquesta és la meva veu. Funciono completament al teu ordinador.",
  ta: "வணக்கம், நான் Scorpion. இது என் குரல். நான் முழுவதும் உங்கள் கணினியில் இயங்குகிறேன்.",
  tl: "Kumusta, ako si Scorpion. Ito ang boses ko. Tumatakbo ako nang buo sa computer mo.",
  ms: "Hai, saya Scorpion. Ini suara saya. Saya berjalan sepenuhnya di komputer anda.",
};
function currentLanguage() {
  const langs = S.voice?.languages || [];
  const v = String(S.settings.voiceLanguage || 'en').toLowerCase();
  return langs.find((l) => l.id === v || l.name.toLowerCase() === v) || langs[0] || { id: 'en', name: 'English', native: 'English', speech: 'kokoro', voiceReady: true };
}
function languageOptions() {
  const cur = currentLanguage().id;
  return (S.voice?.languages || []).map((l) => {
    const tag = l.speech === 'system' ? ' · computer voice' : l.approximate ? ' · approximate voice' : l.speech !== 'kokoro' && !l.voiceReady ? ' · voice download' : '';
    return `<option value="${l.id}"${l.id === cur ? ' selected' : ''}>${esc(l.native)}${l.native !== l.name ? ` (${esc(l.name)})` : ''}${tag}</option>`;
  }).join('');
}
function languageNote(l) {
  if (V.langDownload) return `Downloading the ${l.name} voice… ${Math.min(100, Math.round(((V.langDownload.loaded || 0) / (V.langDownload.total || 1)) * 100))}%`;
  if (l.id === 'en') return 'Scorpion listens, replies and speaks in English.';
  const base = `Scorpion listens to ${l.name} and replies in ${l.name}.`;
  if (l.id === 'ht') return `${base} Haitian Creole has no voice of its own anywhere, so Scorpion reads it with a French voice, saying Creole sounds (not French spelling): understandable, with a French accent.${!/qwen3\.5/i.test(S.settings.chatModel || '') ? ' Tip: Qwen3.5 4B (Models) writes the best Creole of the models here.' : ''}`;
  if (l.speech === 'kokoro') return `${base} Its voice is built in, nothing to download.`;
  if (l.speech === 'system') return `${base} It speaks with your computer's ${l.name} voice, if one is installed (Windows: Settings → Time & language → Speech).`;
  const tip = l.id === 'ht' && !/qwen3\.5/i.test(S.settings.chatModel || '') ? ' Tip: Qwen3.5 4B (Models) writes the best Creole of the models here.' : '';
  if (l.approximate) return `${base} There is no ${l.name} voice yet, so the French voice reads the replies: understandable, but with a French accent.${tip}`;
  return `${base} ${l.voiceReady ? `Its ${l.name} voice is installed.` : `Its ${l.name} voice is a one-time download of about ${gb(S.voice?.languageVoiceBytes || 0)}.`}`;
}
async function setLanguage(id) {
  speaker.stop();
  S.settings = await api.updateSettings({ voiceLanguage: id });
  const lang = currentLanguage();
  renderVoiceSettings();
  renderInteract();
  if (S.voice?.installed && lang.speech !== 'kokoro' && lang.speech !== 'system' && !lang.voiceReady) {
    V.langDownload = { loaded: 0, total: S.voice.languageVoiceBytes };
    renderVoiceSettings();
    try {
      S.voice = await api.installLanguageVoice(id);
      toast(`${lang.name} voice installed.`);
    } catch (err) {
      toast(`The ${lang.name} voice could not be downloaded: ${errText(err)}`, 8000);
    }
    V.langDownload = null;
    renderVoiceSettings();
    renderInteract();
  }
  api.warmVoice();
}
speaker.onNoVoice = (lang) => {
  if (V.warnedNoVoice === lang) return;
  V.warnedNoVoice = lang;
  toast(`Your computer has no voice for this language, so replies are shown but not spoken. Windows: Settings → Time & language → Speech → Add voices.`, 9000);
};

// How long you must be quiet before Scorpion answers while you talk with it (Settings → Voice and hands): 2.5 s unless changed; 0 is automatic.
const talkPauseMs = () => { const s = Number(S.settings.talkPauseSec ?? 2.5); return Number.isFinite(s) && s > 0 ? Math.round(Math.min(10, s) * 1000) : 0; };
function renderVoiceSettings() {
  const v = S.voice || {};
  const d = V.download;
  const fastRow = !v.installed ? '' : v.fast ? '<div class="muted small">The faster voice is on: replies start sooner and flow without pauses.</div>'
    : V.fastDownload ? `<div class="progress"><div style="width:${Math.min(100, Math.round(((V.fastDownload.loaded || 0) / (V.fastDownload.total || 1)) * 100))}%"></div></div><span class="muted small">Downloading the faster voice… ${gb(V.fastDownload.loaded || 0)} of about ${gb(V.fastDownload.total || v.fastBytes)}</span>`
    : `<div class="row"><button class="btn" id="voice-fast" type="button">Faster voice (${gb(v.fastBytes || 0)} download)</button><span class="muted small">Speaks about twice as fast, so replies start sooner and flow without pauses.</span></div>`;
  $('#voice-setup').innerHTML = v.installed
    ? `<span class="muted small">Installed: Whisper (listening) and Kokoro (speaking).</span>${fastRow}`
    : d
      ? `<div class="progress"><div style="width:${Math.min(100, Math.round(((d.loaded || 0) / (d.total || 1)) * 100))}%"></div></div><span class="muted small">Downloading voice… ${gb(d.loaded || 0)} of about ${gb(d.total || v.bytes)}</span>`
      : `<button class="btn primary" id="voice-install" type="button">Install voice (${gb(v.bytes || 0)} download)</button>`;
  $('#voice-options').classList.toggle('hidden', !v.installed);
  if (!v.installed) return;
  $('#voice-speak').checked = Boolean(S.settings.voiceSpeak);
  $('#assistant-mode').checked = S.settings.assistantMode === true;
  const here = currentLanguage();
  const voices = v.languageVoices?.[here.id] || v.voices; // the voices for this language (English: Kokoro's English ones)
  const chosen = here.id === 'en' ? S.settings.voiceName : S.settings.languageVoices?.[here.id] || voices[0]?.id;
  $('#voice-name').innerHTML = voices.map((o) => `<option value="${o.id}"${o.id === chosen ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
  const speed = Number(S.settings.voiceSpeed ?? 1);
  $('#voice-speed').value = String(speed);
  $('#voice-speed-val').textContent = `${speed.toFixed(2)}×`;
  $('#voice-language').innerHTML = languageOptions();
  const listenNow = S.settings.listenQuality === 'small' && v.listeners?.small?.ready ? 'small' : 'base';
  $('#voice-listen').value = V.listenDownload ? 'small' : listenNow;
  $('#voice-listen').disabled = Boolean(V.listenDownload);
  { const sel = $('#voice-pause'); const want = String(Number(S.settings.talkPauseSec ?? 2.5)); sel.value = [...sel.options].some((o) => o.value === want) ? want : '2.5'; }
  $('#voice-listen-note').textContent = V.listenDownload
    ? `Downloading the better listener… ${gb(V.listenDownload.loaded || 0)} of about ${gb(V.listenDownload.total || v.listeners?.small?.bytes || 0)}`
    : listenNow === 'small' ? 'Better listening is on: fewer mistakes, in every language, and about three times as long to understand a sentence.' : 'Standard listening is quick. Better listening makes fewer mistakes, most of all in Haitian Creole, French and Spanish.';
  const lang = currentLanguage();
  $('#voice-name-row').classList.toggle('hidden', !(lang.id === 'en' || (v.languageVoices?.[lang.id]?.length > 1)));
  $('#voice-language-note').textContent = languageNote(lang);
}

function wireVoice() {
  $('#mic').onclick = async () => {
    if (V.talk) return;
    if (orbSys?.wakeListening) orbSys.stopWake();
    if (recorder.active) { heard(recorder.stop()); return; } // stop early: use what was said
    if (!voiceReady()) return;
    speaker.stop();
    await listen((text) => {
      if (text) sendMessage(text, { spoken: true, orb: IX.open });
      else toast('Didn\'t catch that. Try again a little closer to the microphone.');
    });
  };
  $('#talk').onclick = () => {
    if (V.talk) { endTalk(); return; }
    if (startTalk()) toast('Conversation on. Just talk; say "stop" or click the conversation button to end.');
  };
  $('#read-aloud').onclick = async () => {
    if (speaker.playing) { speaker.stop(); return; } // first click just stops the current speech
    const on = !S.settings.voiceSpeak;
    if (on && !voiceReady()) return;
    if (!on) speaker.stop();
    S.settings = await api.updateSettings({ voiceSpeak: on });
    renderVoiceButtons();
    renderVoiceSettings();
  };
  $('#voice-setup').onclick = async (e) => {
    if (e.target.closest('#voice-install')) installVoice();
    if (e.target.closest('#voice-fast')) installFastVoice();
  };
  api.onVoiceDownload((p) => {
    if (p.listener) { V.listenDownload = p.done ? null : p; if (S.view === 'settings') renderVoiceSettings(); return; }
    if (p.fast) { V.fastDownload = p.done ? null : p; if (S.view === 'settings') renderVoiceSettings(); return; }
    if (p.lang) {
      if (p.done || !V.langDownload) return;
      V.langDownload = p;
      if (S.view === 'settings') renderVoiceSettings();
      renderInteract();
      return;
    }
    if (p.done || !V.download) return;
    V.download = p;
    if (S.view === 'settings') renderVoiceSettings();
    renderInteract();
  });
  // The voice assistant: the orb at sign-in, the wake word and spoken replies, as one switch (and back off together).
  $('#assistant-mode').onchange = async (e) => {
    const on = e.target.checked;
    S.settings = await api.updateSettings({ assistantMode: on, wakeWord: on, voiceSpeak: on });
    if (on) S.loginStart = await api.setLoginStart('orb');
    else if (S.loginStart === 'orb') S.loginStart = await api.setLoginStart('off');
    if (!on) speaker.stop();
    renderVoiceButtons();
    renderVoiceSettings();
    if (S.view === 'settings') { const a = $('#open-at-login'); if (a) a.checked = S.loginStart !== 'off'; const l = $('#login-start'); if (l) l.value = S.loginStart || 'off'; }
  };
  $('#voice-speak').onchange = async (e) => {
    if (!e.target.checked) speaker.stop();
    S.settings = await api.updateSettings({ voiceSpeak: e.target.checked });
    renderVoiceButtons();
  };
  $('#auto-stop').onchange = async (e) => { lastUse = Date.now(); S.settings = await api.updateSettings({ autoStopMin: autoStopMinutes(e.target.value) }); };
  $('#listen-glow').onchange = async (e) => { S.settings = await api.updateSettings({ listenGlow: e.target.checked }); };
  $('#voice-pause').onchange = async (e) => { S.settings = await api.updateSettings({ talkPauseSec: Number(e.target.value) }); };
  $('#voice-listen').onchange = async (e) => {
    const level = e.target.value;
    if (level === 'small' && !S.voice?.listeners?.small?.ready) {
      if (!confirm(`Download the better listener? It is about ${gb(S.voice?.listeners?.small?.bytes || 0)}, one time. It makes about a quarter of the mistakes in French, Spanish, Haitian Creole and the other languages, but takes about three times as long to understand a sentence.`)) { renderVoiceSettings(); return; }
      V.listenDownload = { loaded: 0, total: S.voice?.listeners?.small?.bytes };
      renderVoiceSettings();
      try {
        S.voice = await api.installListener('small');
        toast('The better listener is on.');
      } catch (err) {
        V.listenDownload = null;
        toast(`The better listener could not be downloaded: ${errText(err)}`, 8000);
        renderVoiceSettings();
        return;
      }
      V.listenDownload = null;
    }
    S.settings = await api.updateSettings({ listenQuality: level });
    api.warmVoice?.();
    renderVoiceSettings();
  };
  $('#voice-name').onchange = async (e) => {
    const lang = currentLanguage();
    S.settings = await api.updateSettings(lang.id === 'en' ? { voiceName: e.target.value } : { languageVoices: { ...(S.settings.languageVoices || {}), [lang.id]: e.target.value } });
    speaker.say(SAMPLE[lang.id] || SAMPLE.en);
  };
  $('#voice-speed').oninput = (e) => { $('#voice-speed-val').textContent = `${Number(e.target.value).toFixed(2)}×`; };
  $('#voice-speed').onchange = async (e) => { S.settings = await api.updateSettings({ voiceSpeed: Number(e.target.value) }); };
  $('#voice-language').onchange = (e) => setLanguage(e.target.value);
  $('#voice-test').onclick = () => speaker.say(SAMPLE[currentLanguage().id] || SAMPLE.en);
  $('#voice-uninstall').onclick = async () => {
    if (!confirm('Remove the voice models (about 230 MB)? You can install them again any time.')) return;
    stopTalk();
    S.voice = await api.uninstallVoice();
    S.settings = await api.updateSettings({ voiceSpeak: false });
    renderVoiceSettings();
    renderVoiceButtons();
  };
}

// ---------- interact (full-screen orb) ----------
// A holographic orb (orb.js, adapted from ULTRON Orb UI) that shows what
// Scorpion is doing: standby, listening (pulses with your voice), thinking, and
// speaking (surges with its voice). Three.js loads only when this opens, and
// the orb stops rendering when it closes, so chat and the model lose nothing.
const IX = { open: false, orb: null, loading: null, timer: 0, reply: '' };
// The accent as a plain #rrggbb (themes may define it as a colour mix), read
// inside Interact so its own accent wins. Canvas normalizes any CSS colour.
const accentProbe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
// Scorpion Voice: the orb's colour (and the accent of its Settings) from the choice in Settings → Voice; empty keeps the theme's gold.
const ORB_COLORS = ['#f0a830', '#4aa8ff', '#3ddc97', '#b07cff', '#ff5d73', '#30d5e6', '#f2f2f2'];
function renderOrbLook() {
  const box = document.getElementById('orb-colors');
  if (!box || S.lite !== true) return;
  const now = (S.settings?.orbColor || ORB_COLORS[0]).toLowerCase();
  box.innerHTML = ORB_COLORS.map((c) => `<button type="button" role="radio" aria-checked="${c === now}" data-color="${c}" style="background:${c}" title="${c}"></button>`).join('');
  const custom = document.getElementById('orb-color-custom'); if (custom) custom.value = /^#[0-9a-f]{6}$/i.test(now) ? now : ORB_COLORS[0];
  const size = document.getElementById('orb-size'); if (size) { size.value = S.settings?.orbSize || 220; document.getElementById('orb-size-val').textContent = `${size.value} px`; }
}
function applyOrbColor() {
  const c = S.lite === true && /^#[0-9a-f]{6}$/i.test(S.settings?.orbColor || '') ? S.settings.orbColor : '';
  if (c) document.documentElement.style.setProperty('--accent', c); else document.documentElement.style.removeProperty('--accent');
  IX.orb?.setAccent?.(accentColor());
}
const accentColor = () => {
  const probe = document.createElement('i');
  probe.style.cssText = 'display:none;color:var(--accent)';
  (document.getElementById('interact') || document.body).appendChild(probe);
  const css = getComputedStyle(probe).color;
  probe.remove();
  // Paint one pixel and read it back: plain RGB whatever the CSS colour format.
  accentProbe.clearRect(0, 0, 1, 1);
  accentProbe.fillStyle = '#f0a830';
  accentProbe.fillStyle = css || '#f0a830';
  accentProbe.fillRect(0, 0, 1, 1);
  const [r, g, b] = accentProbe.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
// The orb screen's own words follow the language chosen for Scorpion's voice (orb-text.js).
const ot = (key, vars) => orbT(S.settings.voiceLanguage, key, vars);
const STATE_LABEL = { standby: 'standby', listening: 'listening', thinking: 'thinking', speaking: 'speaking', acting: 'working', waiting: 'waiting' };
function applyOrbText() {
  const input = $('#ix-input');
  if (input) input.placeholder = ot('placeholder');
  const send = document.querySelector('#ix-ask .ix-send');
  if (send) send.textContent = ot('send');
  const hint = $('#ix-hint');
  const voiceOnly = document.body.classList.contains('ix-voice-only');
  const stamp = `${S.settings.voiceLanguage}|${voiceOnly}`;
  if (hint && hint.dataset.lang !== stamp) { hint.innerHTML = orbHint(S.settings.voiceLanguage, voiceOnly); hint.dataset.lang = stamp; }
  for (const id of ['#ix-you', '#ix-reply', '#ix-hint']) $(id)?.setAttribute('dir', 'auto');
}

// The orb and the humanoid are two forms of one thing: switch between them while the orb is open (a spoken "transform
// into the humanoid" / "show me the orb"). The new one is made on top of the old, the old fades out as it fades in.
// Scorpion turns its own switches on and off ("turn off hand gestures", "enable face tracking", "turn the wake word on"; the
// words are parsed in orb-commands.js). Each says what it did, or why it could not.
const SWITCHES = {
  gestures: { name: 'Hand gestures', plural: true, get: () => G.on || G.wanted === true, set: (on) => toggleHands(on) },
  face: {
    name: 'Face tracking',
    get: () => FX.on,
    set: async (on) => {
      if (on && !S.faces?.installed) return 'Face tracking needs the face recognition download first: Settings, People, Install.';
      if (on) await startFace(); else stopFace();
    },
  },
  talk: {
    name: 'Talk mode',
    get: () => V.talk,
    set: async (on) => {
      if (on && !S.voice?.installed) return 'Talk mode needs the voice download first: Settings, Voice, Install.';
      if (on) startTalk(); else stopTalk();
    },
  },
  voice: {
    name: 'Spoken replies',
    plural: true,
    get: () => S.settings.voiceSpeak === true,
    set: async (on) => {
      if (on && !S.voice?.installed) return 'Spoken replies need the voice download first: Settings, Voice, Install.';
      S.settings = await api.updateSettings({ voiceSpeak: on });
      if (!on) speaker.stop();
      renderAll();
    },
  },
  text: {
    name: 'The typing box',
    get: () => S.settings.orbVoiceOnly === false || !S.voice?.installed,
    set: async (on) => {
      if (!on && !S.voice?.installed) return 'The orb needs the voice download before the typing box can be turned off: Settings, Voice, Install.';
      S.settings = await api.updateSettings({ orbVoiceOnly: !on });
      orbSys?.applyVoiceOnly();
      if (!on) orbSys?.scheduleWake(300);
      renderAll();
    },
  },
  wake: {
    name: 'The wake word',
    get: () => S.settings.wakeWord === true,
    set: async (on) => {
      if (on && !S.voice?.installed) return 'The wake word needs the voice download first: Settings, Voice, Install.';
      await orbSys?.toggleWake(on);
    },
  },
  sounds: {
    name: 'Soft sounds',
    plural: true,
    get: () => S.settings.orbSounds !== false,
    set: async (on) => { S.settings = await api.updateSettings({ orbSounds: on }); },
  },
  camview: {
    name: 'The camera view',
    get: () => S.settings.trackingShown !== false,
    set: async (on) => { S.settings = await api.updateSettings({ trackingShown: on }); applyTrackingView(); renderAll(); },
  },
  claps: {
    name: 'Waking by claps and snaps',
    get: () => S.settings.wakeSounds !== false,
    set: async (on) => { S.settings = await api.updateSettings({ wakeSounds: on }); syncSoundWake(); },
  },
  noise: {
    name: 'Background noise blocking',
    get: () => S.settings.blockNoise !== false,
    set: async (on) => { S.settings = await api.updateSettings({ blockNoise: on }); },
  },
  lines: {
    name: 'The background lines',
    plural: true,
    get: () => S.settings.orbLines !== 'off',
    set: async (on) => {
      S.settings = await api.updateSettings({ orbLines: on ? (S.settings.orbLines === 'full' ? 'full' : 'subtle') : 'off' });
      IX.orb?.setLines?.(S.settings.orbLines);
    },
  },
};
async function applySwitch(key, on) {
  const sw = SWITCHES[key];
  if (!sw) return "I can't switch that.";
  const is = sw.plural ? 'are' : 'is';
  const word = on ? 'on' : 'off';
  if (Boolean(sw.get()) === on) return `${sw.name} ${is} already ${word}.`;
  const problem = await sw.set(on);
  return typeof problem === 'string' ? problem : `${sw.name} ${is} ${word}.`;
}

// Anything can flip a switch too: document.dispatchEvent(new CustomEvent('orb:switch', { detail: { key: 'lines', on: false } })).
document.addEventListener('orb:switch', (e) => { applySwitch(e.detail?.key, e.detail?.on === true).then((line) => { $('#ix-reply').textContent = line; }).catch((err) => toast(errText(err), 'error')); });

const HEART_AT = '50% 81%'; // where the humanoid's heart is on the screen: the point everything folds into and grows from
async function switchLook(look) {
  if (!IX.open || IX.switching) return;
  if (IX.orb && (S.settings.orbLook === 'humanoid' ? 'humanoid' : 'classic') === (look === 'humanoid' ? 'humanoid' : 'classic')) return; // already that form
  IX.switching = true;
  try {
    S.settings = await api.updateSettings({ orbLook: look === 'humanoid' ? 'humanoid' : 'classic' });
    const strong = (IS_MAC || (S.hardware?.dedicatedVram || 0) >= 2 * 1024 ** 3) && S.perf !== 'light';
    const stage = $('#ix-stage');
    const old = IX.orb;
    const before = [...stage.querySelectorAll('canvas')];
    const options = { accent: accentColor(), quality: strong ? 'high' : 'low' };
    const toHumanoid = look === 'humanoid';
    const started = performance.now();
    // 1. The old form folds into its heart, in slow motion: the orb breathes in, then shrinks to a point of light; the
    //    humanoid folds back into the seed of light on its chest.
    const OUT = toHumanoid ? 2400 : 2700;
    if (toHumanoid) {
      for (const c of before) {
        c.style.transformOrigin = HEART_AT;
        c.style.mixBlendMode = 'screen'; // the black of the picture does not show as the orb shrinks
        c.animate([
          { transform: 'scale(1)', filter: 'brightness(1)', opacity: 1, offset: 0 },
          { transform: 'scale(1.07)', filter: 'brightness(1.6)', offset: 0.18 },
          { transform: 'scale(0.3)', filter: 'brightness(2)', offset: 0.75 },
          { transform: 'scale(0.04)', filter: 'brightness(2.4)', opacity: 1, offset: 0.97 },
          { transform: 'scale(0.02)', filter: 'brightness(2.4)', opacity: 0, offset: 1 },
        ], { duration: OUT, easing: 'ease-in-out', fill: 'forwards' });
      }
    } else old?.outro?.(OUT / 1000);
    // The point of light: it is there from before the orb has quite gone, and stays, glowing, until the next form starts to grow.
    const seed = document.createElement('div');
    seed.className = 'ix-seed';
    stage.appendChild(seed);
    const glow = seed.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1)', offset: 0.3 }, { opacity: 0.8, transform: 'scale(0.8)', offset: 0.65 }, { opacity: 1, transform: 'scale(1)' }], { duration: 1400, delay: toHumanoid ? OUT * 0.62 : 0, iterations: Infinity, direction: 'alternate', fill: 'backwards' });
    void glow;
    // 2. The new form is made meanwhile (nothing shows of it yet)
    const fresh = look === 'humanoid'
      ? await import('./humanoid.js').then(({ createHumanoid }) => createHumanoid(stage, { ...options, lines: S.settings.orbLines, style: S.settings.orbStyle, glow: S.settings.orbGlow }))
      : await import('./orb.js').then(({ createOrb }) => createOrb(stage, options));
    const added = [...stage.querySelectorAll('canvas')].filter((c) => !before.includes(c));
    IX.orb = fresh;
    IX.look = `${look === 'humanoid' ? 'humanoid' : 'classic'}:${strong ? 'high' : 'low'}`;
    fresh.setState(interactState());
    applyOrbCap();
    fresh.start();
    orbSys?.refreshShortcuts();
    // 3. The new form grows out of that point of light: the humanoid from its seed, slowly; the orb from a spark that
    //    swells past its size and settles.
    const wait = Math.max(0, OUT - 500 - (performance.now() - started));
    setTimeout(() => { seed.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, fill: 'forwards' }); setTimeout(() => seed.remove(), 750); }, wait + (toHumanoid ? 250 : OUT + 100));
    if (toHumanoid) {
      fresh.introduce?.(10, { slow: 1.8, delay: wait / 1000 });
      setTimeout(() => fresh.pulse?.('info'), wait); // a ring of light goes out as the growing begins
      setTimeout(() => { for (const c of before) c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: 'forwards' }); }, wait + 200); // the point of light becomes the seed
    }
    else {
      for (const c of added) {
        c.style.transformOrigin = HEART_AT;
        c.style.mixBlendMode = 'screen';
        c.animate([
          { transform: 'scale(0.02)', filter: 'brightness(2.4)', opacity: 0, offset: 0 },
          { opacity: 1, offset: 0.12 },
          { transform: 'scale(0.35)', filter: 'brightness(2)', offset: 0.4 },
          { transform: 'scale(1.1)', filter: 'brightness(1.5)', offset: 0.75 },
          { transform: 'scale(1)', filter: 'brightness(1)', opacity: 1, offset: 1 },
        ], { duration: 3400, delay: wait, easing: 'ease-out', fill: 'both' });
      }
    }
    orbSys?.refreshShortcuts();
    setTimeout(() => { try { old?.dispose(); } catch {} }, Math.max(wait + 900, OUT + 150));
    setTimeout(() => { IX.switching = false; for (const c of added) c.style.mixBlendMode = ''; }, wait + (toHumanoid ? 6400 : 3600));
  } catch (err) {
    IX.switching = false;
    throw err;
  }
}

// Anything can ask for a form: document.dispatchEvent(new CustomEvent('orb:look', { detail: 'humanoid' | 'classic' })).
document.addEventListener('orb:look', (e) => { switchLook(e.detail).catch((err) => toast(errText(err), 'error')); });

// The humanoid introduces itself the first time it appears in a run of Scorpion: said aloud when the voice is
// installed, always shown as words under it.
const HUMANOID_INTRO = "Hello, I'm Scorpion. I'm your assistant, and I run entirely on this computer: your questions, your voice and your files never leave it. Ask me anything, show me with your hands, or just talk.";
function introduceHumanoid() {
  // It draws itself in every time; the words (and the voice) at most once every ten minutes.
  if (Date.now() - (IX.introducedAt || 0) < 10 * 60 * 1000) return;
  IX.introducedAt = Date.now();
  setTimeout(() => {
    if (!IX.open || speaker.playing || recorder.active) return;
    $('#ix-reply').textContent = HUMANOID_INTRO;
    IX.orb?.pulse?.('ok');
    if (S.voice?.installed) { api.warmVoice(); speaker.say(HUMANOID_INTRO); }
    setTimeout(() => { if ($('#ix-reply').textContent === HUMANOID_INTRO) $('#ix-reply').textContent = ''; }, 16000);
  }, 2200);
}

// opts.desktop: the orb as the Windows desktop (under the taskbar, quiet until
// spoken to); opts.signin: just signed in, so greet the person.
async function openInteract(opts = {}) {
  if (IX.open) return;
  IX.open = true;
  // Only the voice (the floating orb, below): the orb's conversation runs, its screen stays closed.
  if (opts?.silent) {
    IX.silent = IX.quiet = true;
    $('#ix-you').textContent = '';
    $('#ix-reply').textContent = '';
    IX.timer = setInterval(tickInteract, 50);
    orbSys?.onOpen({});
    syncSoundWake();
    if (S.settings.chatModel) api.warmOrb?.().catch(() => {});
    return;
  }
  const desktop = opts?.desktop === true && !S.pageWindows; // on Scorpion OS the Orb is in Scorpion AI's window, not the desktop
  if (!desktop && !opts?.keep && !S.pageWindows) api.setFullScreen(true);
  if (S.pageWindows) markAi(S.settings.orbLook === 'humanoid' ? 'humanoid' : 'orb');
  $('#interact').classList.remove('hidden');
  $('#interact').dataset.state = '';
  if (!opts?.keep) { $('#ix-you').textContent = ''; $('#ix-reply').textContent = ''; }
  renderInteract();
  IX.timer = setInterval(tickInteract, 50);
  try {
    // The orb's screen: the 3D orb sphere, or the orb humanoid (a hologram figure with the orb as its heart), chosen in
    // Settings → General → Orb look.
    const look = S.settings.orbLook === 'humanoid' ? 'humanoid' : 'classic';
    // Full detail needs a graphics card with its own memory (or a Mac), and
    // not Performance → Light.
    const strong = (IS_MAC || (S.hardware?.dedicatedVram || 0) >= 2 * 1024 ** 3) && S.perf !== 'light';
    const kind = `${look}:${strong ? 'high' : 'low'}`;
    if (IX.orb && IX.look !== kind) { IX.orb.dispose(); IX.orb = null; IX.loading = null; }
    if (!IX.orb) {
      IX.look = kind;
      IX.loading ??= look === 'classic'
        ? import('./orb.js').then(({ createOrb }) => createOrb($('#ix-stage'), { accent: accentColor(), quality: strong ? 'high' : 'low', transparent: S.lite === true }))
        : import('./humanoid.js').then(({ createHumanoid }) => createHumanoid($('#ix-stage'), { accent: accentColor(), quality: strong ? 'high' : 'low', lines: S.settings.orbLines, style: S.settings.orbStyle, glow: S.settings.orbGlow }));
      IX.orb = await IX.loading;
      applyOrbCap();
    } else {
      IX.orb.setAccent(accentColor());
      IX.orb.setLines?.(S.settings.orbLines);
      IX.orb.setLook?.({ style: S.settings.orbStyle, glow: S.settings.orbGlow });
    }
    if (IX.open) IX.orb.start();
  } catch (err) {
    toast(`The orb's view couldn't start: ${errText(err)}`, 8000);
  }
  if (!IX.open) return;
  orbSys?.onOpen({ desktop, signin: opts?.signin === true });
  syncSoundWake();
  if (S.settings.chatModel || S.lite === true) api.warmOrb?.().catch(() => {}); // its prompt and tools are read now, so the first question is not slowed by them
  // A fresh install (no chats yet): the spoken first start, once.
  if (!S.settings.welcomeDone && !S.threads?.length) welcome?.start();
  else if (S.settings.orbLook === 'humanoid') introduceHumanoid();
  // Hands and listening only when asked for (G, the Gestures and Talk
  // buttons), or from the start when Settings says so.
  if (G.wanted) startGestures();
  if (S.settings.talkAtStart === true && S.voice?.installed && !desktop && !opts?.keep) startTalk();
  else $('#ix-input').focus();
}

function closeInteract() {
  if (!IX.open) return;
  if (IX.floating) unfloat(); // a screen of Scorpion is needed: it comes back
  if (!IX.open) return;
  IX.open = false;
  soundWake.stop();
  if (IX.silent) {
    IX.silent = false;
    clearInterval(IX.timer);
    if (V.talk) stopTalk();
    speaker.stop();
    orbSys?.onClose();
    return;
  }
  api.setFullScreen(false);
  clearInterval(IX.timer);
  glowSync('standby', 0);
  IX.orb?.stop();
  if (V.talk) stopTalk();
  if (!handIsMouse()) stopGestures(); // as the mouse, hands keep working everywhere
  stopFace();
  orbSys?.onClose();
  $('#interact').classList.add('hidden');
  if (S.pageWindows) markAi();
  $('#input').focus();
}

function interactState() {
  if (speaker.playing) return 'speaking';
  const extra = orbSys?.state(); // waiting for a yes/no, or working on the PC
  if (extra) return extra;
  // Listening for the wake word looks like standby: it isn't a conversation.
  const waking = orbSys?.wakeListening;
  if ((V.transcribing && !waking) || voiceBusy()) return 'thinking';
  if (recorder.active && !waking) return 'listening';
  return 'standby';
}

// Performance (Settings → General): the orb's frames per second, in front,
// while the model writes, and behind other windows.
const PERF_FPS = { full: { on: 60, thinking: 30, away: 12 }, balanced: { on: 40, thinking: 24, away: 10 }, light: { on: 24, thinking: 15, away: 8 } };
// While the hands are followed, the orb leaves room on the graphics chip for
// the hand model: at most the camera's own 30 frames a second, and fewer
// pixels. Behind a full orb (2880×1800 on a laptop's built-in graphics) each
// hand frame took 3 to 6 times longer, and a hand seen late is a slow pointer.
const HANDS_ORB_FPS = 30;
const HANDS_ORB_DETAIL = 2 / 3;
const handsTracked = () => G.on && !G.paused && G.phase === 'on';
const orbFps = (when = 'on') => {
  const fps = (PERF_FPS[S.perf] || PERF_FPS.full)[when];
  return handsTracked() ? Math.min(fps, HANDS_ORB_FPS) : fps;
};
// The orb's pace and detail for now (gestures started or stopped).
function applyOrbCap() {
  const when = !document.hasFocus() && orbSys?.desktop ? 'away' : interactState() === 'thinking' ? 'thinking' : 'on';
  IX.orb?.setFrameCap?.(orbFps(when));
  IX.orb?.setMaxDetail?.(handsTracked() ? HANDS_ORB_DETAIL : 1);
}
// Hand tracking: which camera frames are looked at, with a hand in view and without.
// With no hand in view, every second frame at Full (a hand coming in is seen at once).
const PERF_STRIDE = { full: { active: 1, idle: 2 }, balanced: { active: 1, idle: 3 }, light: { active: 2, idle: 6 } };
function applyPerf(level) {
  S.perf = PERF_FPS[level] ? level : 'full';
  document.documentElement.dataset.perf = S.perf;
  IX.orb?.setFrameCap?.(orbFps(document.hasFocus() ? 'on' : 'away'));
  if (G.tracker) G.tracker.stride = PERF_STRIDE[S.perf];
  if (S.view === 'settings') renderSettings();
}

const orbSounds = createOrbSounds();
// Two claps or a finger snap wake the orb (clap-detector.js). The microphone is open, with its filters off, only while the orb is.
const soundWake = new SoundWake((how) => orbSys?.wakeBySound(how));
async function syncSoundWake() {
  const want = IX.open && !resting && !orbSys?.muted && S.settings.wakeSounds !== false && Boolean(S.voice?.installed) && (!IX.quiet || S.settings.wakeWord);
  if (!want) { soundWake.stop(); return; }
  if (soundWake.active) return;
  try { if (await api.micAccess()) await soundWake.start(); } catch { /* no microphone: no waking by sound */ }
  if (!IX.open || resting || orbSys?.muted) soundWake.stop(); // asleep while it was opening
}
function tickInteract() {
  const state = interactState();
  const el = $('#interact');
  if (el.dataset.state !== state) {
    if (S.settings.orbSounds !== false && el.dataset.state && !quietNow()) orbSounds.play(soundFor(el.dataset.state, state));
    el.dataset.state = state;
    IX.orb?.setState(state);
    // The model shares the graphics card: fewer orb frames while it writes.
    IX.orb?.setFrameCap(orbFps(state === 'thinking' ? 'thinking' : 'on'));
    renderInteract();
  }
  const level = state === 'speaking' ? speaker.level() : state === 'listening' ? Math.min(1, (V.micLevel || 0) * 8) : 0;
  IX.orb?.setLevel(level);
  petSync(state, level);
  floatSync(state, level);
  glowSync(state, level);
  autoStop(state);
}

// Scorpion Voice: the edges of the screen glow while it listens to you (main: listen-glow.js), swelling with your voice.
let glowOn = false;
let glowAt = 0;
function glowSync(state, level) {
  if (S.lite !== true) return;
  const on = state === 'listening' && S.settings.listenGlow !== false;
  const now = performance.now();
  if (on ? glowOn && now - glowAt < 100 : !glowOn) return; // about ten times a second, and one last time when it ends
  const color = on && !glowOn ? accentColor() : undefined;
  glowOn = on; glowAt = now;
  api.liteGlow({ on, level, color }).catch(() => {});
}

// Scorpion Voice: nobody has talked to it for a while (Settings → Voice): the microphone closes, as when the orb is held.
let lastUse = Date.now();
function autoStop(state) {
  if (S.lite !== true || !orbSys) return;
  if (isUse(state) || orbSys.muted) { lastUse = Date.now(); return; }
  if (!autoStopDue({ minutes: S.settings.autoStopMin, lastUse, now: Date.now(), state: orbSys?.working ? 'acting' : state })) return;
  orbSys.toggleMute({ auto: true });
  syncSoundWake();
}

// The orb that floats over open apps on the desktop (orb-pet.js, its own window) copies what this orb does. Not while apps sit inside
// the orb's own tiles: the orb is on the screen then.
let petSent = '';
let petAt = 0;
function petSync(state, level) {
  const on = Boolean(IX.open && orbSys?.desktop && !orbSys?.framed && !IX.floating && S.settings.orbPet !== false);
  const look = S.settings.orbLook === 'humanoid' ? 'humanoid' : 'classic';
  const key = `${on}|${state}|${look}`;
  const now = performance.now();
  if (key === petSent && (!on || now - petAt < 80)) return; // the level, a dozen times a second
  if (!on && !petSent.startsWith('true')) { petSent = key; return; }
  petSent = key; petAt = now;
  api.petReport?.({ on, state, level, look, accent: on ? accentColor() : undefined, lines: S.settings.orbLines, style: S.settings.orbStyle, glow: S.settings.orbGlow }).catch?.(() => {});
}

// The floating voice (main: orb-float.js). While Scorpion is minimized, in the tray or (Scorpion as the Linux desktop) covered by apps, its small orb and
// card show what this window does. IX.floating: they are up. IX.quiet: this window cannot be seen, so the microphone opens only for a
// click on the orb or the wake word switched on in Settings. IX.silent: the orb's screen was closed, and only its voice runs.
function onFloatMode({ on, hidden, desktop }) {
  IX.quiet = hidden || Boolean(IX.silent);
  if (on && !S.voice?.installed) on = false; // nothing to talk to
  if (!on && hidden && desktop && V.talk) stopTalk(); // Scorpion AI was put away on Scorpion OS: no open microphone without its window
  if (Boolean(IX.floating) !== Boolean(on)) (on ? startFloat : endFloat)(hidden);
  if (!on) IX.quiet = hidden;
  if (IX.open) { orbSys?.floated(); syncSoundWake(); }
}
let floatSent = '';
let floatAt = 0;
let floatOld = ''; // the words from before: not shown again on the card
function startFloat(hidden) {
  IX.floating = true;
  IX.unseen = hidden;
  floatSent = '';
  if (hidden) { pauseGestures(); stopFace(); IX.orb?.stop(); document.body.classList.add('unseen'); } // nothing is drawn or watched for a window nobody sees
  if (!IX.open) openInteract({ silent: true });
  floatOld = `${$('#ix-you').textContent}\n${$('#ix-reply').textContent}`;
  floatSync(interactState(), 0);
}
// back in sight (or hidden with its ✕, or switched off: then the talking ends too).
function endFloat(hidden) {
  const busy = V.talk || orbSys?.working || interactState() !== 'standby';
  IX.floating = false;
  if (IX.unseen) { document.body.classList.remove('unseen'); if (!hidden) resumeGestures(); }
  IX.unseen = false;
  if (hidden) { if (busy) { orbSys?.stopTasks(); hush(); } if (IX.silent) closeInteract(); }
  else if (IX.silent && busy) { // in the middle of something: it goes on, on the orb's screen
    clearInterval(IX.timer);
    IX.silent = IX.open = false;
    openInteract({ keep: true });
    return;
  } else if (IX.silent) closeInteract();
  if (IX.open) IX.orb?.start();
}
function unfloat() {
  endFloat(false);
  IX.quiet = false;
  api.floatDo({ what: 'open' }).catch(() => {});
}
function floatSync(state, level) {
  if (!IX.floating) return;
  let you = $('#ix-you').textContent, reply = $('#ix-reply').textContent;
  if (floatOld && floatOld === `${you}\n${reply}`) you = reply = ''; else floatOld = '';
  const whole = captionText(IX.reply); // the orb's screen shows the end of a long answer; the card scrolls, so it gets all of it
  if (reply && whole.endsWith(reply)) reply = whole.slice(0, 4000);
  // A yes is needed: the orb's own question, or one from a chat that works on.
  const own = !$('#ix-approval').classList.contains('hidden');
  const other = own ? null : [...S.pending.values()][0];
  const ask = own ? $('#ix-approval-text').textContent : other ? `Should I ${other.name === 'run_command' ? `run the command ${other.summary}` : other.summary || other.name}?` : '';
  if (ask) state = 'waiting';
  const key = [state, you, reply, ask, V.talk, orbSys?.wakeListening].join('|');
  const now = performance.now();
  if (key === floatSent && (level ? now - floatAt < 80 : now - floatAt < 1000)) return; // the voice's level about a dozen times a second
  floatSent = key; floatAt = now;
  const label = state === 'standby' ? (V.talk ? ot('ready') : orbSys?.muted ? ot('standby') : orbSys?.wakeOn() ? ot('sayName') : ot('talk')) : ot(STATE_LABEL[state] || 'standby');
  api.floatReport({
    on: true, state, level, label, you, reply, ask: ask.slice(0, 600), askId: own ? 'orb' : other?.id || '', talk: Boolean(V.talk),
    say: { yes: ot('yes'), no: ot('no'), stop: ot('stop'), open: `${ot('open')} Scorpion`, waiting: ot('waiting') },
    accent: accentColor(),
  }).catch(() => {});
}
// What was clicked on the small orb or its card.
function onFloatAction({ what, id }) {
  if (!IX.floating) return;
  if (what === 'say') {
    if (!S.settings.chatModel) { unfloat(); setView('models'); return; }
    speaker.stop();
    if (!orbSys?.instant(id)) sendMessage(id, { spoken: speaksReplies(), orb: true });
  } else if (what === 'talk') {
    if (!S.settings.chatModel) { unfloat(); setView('models'); return; }
    if (!S.voice?.installed) { unfloat(); showGeneralSection('orb'); setView('settings'); return; }
    if (orbSys?.muted) { orbSys.toggleMute(); syncSoundWake(); }
    if (V.talk && speaker.playing) { speaker.stop(); talkTurn(); } // talking over it interrupts it
    else if (V.talk) endTalk(); else startTalk();
  } else if (what === 'stop') {
    orbSys?.stopTasks();
    if (voiceBusy()) { IX.cut = true; api.stop(OT.id); }
    hush();
    orbSys?.scheduleWake(600);
  } else if (what === 'yes' || what === 'no') {
    if (id === 'orb') $(what === 'yes' ? '#ix-approval-yes' : '#ix-approval-no').click();
    else if (S.pending.has(id)) { api.approve({ id, approved: what === 'yes' }); S.pending.delete(id); scheduleRender(); }
  }
  floatSync(interactState(), 0);
}

function renderInteract() {
  if (!IX.open) return;
  const state = $('#interact').dataset.state || 'standby';
  const d = V.download;
  $('#ix-state').textContent = V.modelDl && !d ? 'Getting the model ready…' : d
    ? ot('downloading', { n: Math.min(100, Math.round(((d.loaded || 0) / (d.total || 1)) * 100)) })
    : state === 'standby' && V.talk ? ot('ready') : state === 'standby' && orbSys?.wakeListening ? ot('sayName') : ot(STATE_LABEL[state] || 'standby');
  $('#ix-model').textContent = S.modelStatus?.loading ? `· loading ${S.modelStatus.name || ''}${typeof S.modelStatus.progress === 'number' && S.modelStatus.progress < 0.999 ? ` ${Math.round(S.modelStatus.progress * 100)}%` : '…'}` : S.engine?.chatModelName ? `· ${S.engine.chatModelName}` : '';
  if (V.langDownload) $('#ix-state').textContent = ot('downloading', { n: Math.min(100, Math.round(((V.langDownload.loaded || 0) / (V.langDownload.total || 1)) * 100)) });
  const talk = $('#ix-talk');
  talk.setAttribute('aria-pressed', String(V.talk));
  talk.textContent = V.talk ? `■ ${ot('stop')}` : S.voice?.installed ? `● ${ot('talk')}` : d ? ot('installing') : ot('install');
  applyOrbText();
  talk.disabled = Boolean(d);
  document.body.classList.toggle('lite-busy', Boolean(d || V.langDownload || V.modelDl)); // Scorpion Voice shows words under the orb only while it is downloading
  musicPlayer?.duck(state === 'listening' || state === 'speaking'); // the music goes quiet while Scorpion listens or speaks
  renderOrbControls();
  if (FX.on && FX.speaker && !V.download && !V.langDownload) $('#ix-model').textContent = '· with ' + FX.speaker.name + ($('#ix-model').textContent ? ' ' + $('#ix-model').textContent : '');
}
// The orb's switches in Settings → General → Orb: the camera features that are on right now, and the wake word.
function renderOrbControls() {
  const set = (id, on) => { const el = $(id); if (el) el.checked = Boolean(on); };
  set('#orb-face', FX.on);
  set('#orb-hands', G.on);
  set('#orb-wake', S.settings.wakeWord);
  set('#orb-camview', S.settings.trackingShown !== false);
  set('#orb-pet', S.settings.orbPet !== false);
  set('#orb-float', S.settings.orbFloat !== false);
}

// Hand tracking (gestures.js): on Windows, gestures on means the hand is the
// mouse everywhere, whenever Scorpion is open; on a Mac they work in the orb
// (orb-system.js) and the places over it (hand-control.js). G or Settings →
// General turns them off, remembered. Nothing of the hand is drawn on screen,
// only a small status line. It pauses while Scorpion is minimized. The hand
// model is a one-time ~8 MB download.
// wanted: on for this session (asked for with G or a button, or from the start by Settings).
const G = { on: false, wanted: false, phase: '', tracker: null, error: '', download: null, hands: 0, mode: 'idle' };
const GESTURE_MODE = { spin: 'Pinch', zoom: 'Zoom' };
const GESTURE_POSE = { point: 'Pointing', two: 'Scroll', open: 'Open hand', fist: 'Fist', thumbUp: 'Thumb up', thumbDown: 'Thumb down', other: 'Hand' };
const GESTURE_MODEL_URL = '/gestures/hand_landmarker.task';

async function startGestures() {
  if (PAGE) return; // the camera belongs to the main window
  if (G.on) return;
  Object.assign(G, { on: true, error: '', hands: 0, mode: 'idle' });
  try {
    if (!S.gestures?.downloaded) {
      G.phase = 'download';
      G.download = { loaded: 0, total: S.gestures?.bytes || 8 * 1024 ** 2 };
      renderGestures();
      try {
        S.gestures = await api.installGestures();
      } catch (err) {
        throw new Error(`HAND MODEL DOWNLOAD FAILED (${errText(err)}). Gestures need a one-time 8 MB download: connect to the internet, then press G.`);
      } finally {
        G.download = null;
      }
    }
    if (!G.on) return;
    G.phase = 'loading';
    renderGestures();
    G.tracker ??= new HandTracker($('#ix-cam-video'), $('#ix-cam-overlay'), { onFrame: onGestureFrame });
    G.tracker.stride = PERF_STRIDE[S.perf] || PERF_STRIDE.full;
    G.tracker.preview = false; // the camera's picture isn't shown
    G.tracker.color = accentColor();
    try {
      await G.tracker.load(GESTURE_MODEL_URL);
    } catch (err) {
      // A model that never loaded is downloaded again next time.
      if (!S.gestures.installed) S.gestures = await api.uninstallGestures();
      throw new Error(`HAND TRACKER FAILED TO LOAD (${errText(err)}).`);
    }
    if (!S.gestures.installed) S.gestures = await api.gesturesLoaded();
    if (!G.on) return;
    G.phase = 'camera';
    renderGestures();
    try {
      if (!(await api.gesturesCamera(true))) throw Object.assign(new Error('Camera access denied'), { name: 'NotAllowedError' });
      await G.tracker.startCamera();
    } catch (err) {
      throw new Error(cameraError(err));
    }
    if (!G.on) { G.tracker.stopCamera(); api.gesturesCamera(false); return; }
    G.phase = 'on';
    renderGestures();
    if (document.hidden) pauseGestures(); // started in the tray: wait until Scorpion is on screen
  } catch (err) {
    if (G.on) stopGestures(errText(err));
  }
}

function stopGestures(error = '') {
  if (!G.on && !G.error && !error) return;
  Object.assign(G, { on: false, phase: '', error, paused: false });
  G.tracker?.stopCamera();
  api.gesturesCamera(false);
  hands?.hideCursor();
  renderGestures();
  // With gestures off, the camera's box goes away: a problem is shown for a
  // few seconds (G or the Gestures button tries again), not left in the corner.
  clearTimeout(G.errorTimer);
  if (error) G.errorTimer = setTimeout(() => { if (!G.on && G.error === error) { G.error = ''; renderGestures(); } }, 8000);
}

// The G key, the orb's Gestures button and Off: on or off until Scorpion is
// closed. The Settings switch (keep) also decides how they start next time.
async function toggleHands(on = !G.on, { keep = false } = {}) {
  G.wanted = on;
  if (keep) { S.settings = await api.updateSettings({ handsAlwaysOn: on }); $('#hands-always').checked = on; }
  if (on) startGestures(); else stopGestures();
}

// Off screen (minimized, in the tray): the camera rests until Scorpion is back.
function pauseGestures() {
  if (!G.on || G.paused || G.phase !== 'on') return;
  G.paused = true;
  G.tracker.stopCamera();
  api.gesturesCamera(false);
  hands?.hideCursor();
  renderGestures();
}
async function resumeGestures() {
  if (!G.paused) return;
  G.paused = false;
  if (!G.on) return;
  try {
    if (!(await api.gesturesCamera(true))) throw Object.assign(new Error('Camera access denied'), { name: 'NotAllowedError' });
    await G.tracker.startCamera();
  } catch (err) { stopGestures(cameraError(err)); return; }
  renderGestures();
}
document.addEventListener('visibilitychange', () => (document.hidden || IX.unseen ? pauseGestures() : resumeGestures()));

// Hand gestures never drive the real mouse: on Windows and on a Mac alike they work on the orb, inside the apps it opens and in Scorpion's own
// screens, while Scorpion is open (not as a mouse over the whole desktop).
const handIsMouse = () => false;

function onGestureFrame(r) {
  // The orb (with the apps inside it) when it is on screen, else Scorpion's
  // own screens. What the orb doesn't use turns it.
  const used = (IX.open && !orbSys?.away ? orbSys?.handleGesture(r) : hands?.handle(r)) || {};
  if (r.rotate && !used.rotate) IX.orb?.rotateBy(...r.rotate);
  if (r.zoom && !used.zoom) IX.orb?.zoomBy(r.zoom);
  // The guide says "no hands" only once the hand has been gone for half a second (a frame the model misses is not a hand leaving).
  const now = performance.now();
  if (r.hands) G.lastHandAt = now;
  const hold = r.hands === 0 && G.hands > 0 && now - (G.lastHandAt || 0) < 500;
  if (!hold && (r.hands !== G.hands || r.mode !== G.mode || r.pose !== G.pose)) {
    Object.assign(G, { hands: r.hands, mode: r.mode, pose: r.pose });
    renderGestures();
  }
}

// Hand gestures and face tracking can run without showing anything: the camera view and the status stay on, out of sight, so the
// tracking still sees (Settings → General → Orb). An error still shows, so a camera that does not work is not a silent failure.
function applyTrackingView() {
  document.body.classList.toggle('tracking-hidden', S.settings.trackingShown === false);
}
document.addEventListener('settings-saved', () => applyTrackingView());
function renderGestures() {
  applyTrackingView();
  applyOrbCap();
  renderOrbControls();
  const cam = $('#ix-cam');
  cam.classList.toggle('hidden', (!G.on && !G.error) || G.paused);
  cam.toggleAttribute('data-error', Boolean(G.error));
  const d = G.download;
  $('#ix-cam-status').textContent = G.error
    || (G.phase === 'download' ? `DOWNLOADING HAND MODEL ${Math.min(100, Math.round(((d?.loaded || 0) / (d?.total || 1)) * 100))}%`
      : G.phase === 'loading' ? 'Loading hand tracker…'
        : G.phase === 'camera' ? 'Starting camera…'
          : G.hands ? `${G.hands} HAND${G.hands > 1 ? 'S' : ''} · ${GESTURE_MODE[G.mode] || GESTURE_POSE[G.pose] || 'Hand'}`
            : `NO HANDS · SHOW ONE HAND TO THE CAMERA · ? FOR THE GESTURE GUIDE${trackerNote()}`);
}
// With no hand in view, what the tracker is doing: the way to tell "sees nothing" from "is not working" (the camera box says it).
function trackerNote() {
  const h = G.tracker?.health?.();
  if (!h || G.phase !== 'on') return '';
  const bits = [h.delegate, h.fps != null ? `${h.fps} fps` : '', h.modelMs ? `${h.modelMs} ms` : '', h.gamma < 0.97 ? 'dark picture lifted' : ''].filter(Boolean);
  if (h.healed) bits.push('switched to CPU');
  if (h.errors || (h.lastError && !h.everSeen)) bits.push(`problem: ${h.lastError || 'frames failing'}`);
  return bits.length ? ` · [${bits.join(' · ')}]` : '';
}
setInterval(() => { if (G.on && G.phase === 'on' && !G.hands && !G.paused) renderGestures(); }, 2000);

// Markdown reads badly as a caption: keep the words.
const captionText = (text) => text
  .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
  .replace(/```[\s\S]*?(```|$)/g, ' [code] ')
  .replace(/[*_#>`~|]+/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function interactOnChatEvent(ev) {
  if (!IX.open) return;
  if (ev.type === 'start') IX.reply = '';
  if (ev.type === 'text' && !ev.parent) IX.reply += ev.delta;
  if (ev.type === 'start' || ev.type === 'text') $('#ix-reply').textContent = captionText(IX.reply).slice(-420);
  if (ev.type === 'done' && ev.error) $('#ix-reply').textContent = `Error: ${ev.error}`;
}

function wireInteract() {
  $('#open-interact').onclick = openInteract;
  $('#ix-talk').onclick = () => (V.talk ? endTalk() : startTalk());
  // The conversation text fades away after a quiet while (Settings → General → Orb → Hide it after), never while Scorpion listens, thinks or speaks.
  const captionFader = createCaptionFader({ box: $('#ix-captions'), lines: [$('#ix-you'), $('#ix-reply')], seconds: () => fadeSeconds(S.settings.orbCaptionsFade), busy: () => interactState() !== 'standby' });
  new MutationObserver(() => captionFader.touched()).observe($('#ix-captions'), { childList: true, characterData: true, subtree: true });
  document.addEventListener('settings-saved', () => captionFader.touched());
  // The orb's own settings live in Settings → General → Orb.
  $('#remote-hosts').onchange = async (e) => { S.settings = await api.updateSettings({ sshHostsText: e.target.value }); renderSettings(); };
  for (const [id, key] of [['#orb-captions', 'orbCaptions'], ['#orb-captions-fade', 'orbCaptionsFade'], ['#orb-title', 'orbTitle'], ['#orb-tiles', 'orbTiles'], ['#orb-thinking', 'orbThinking']]) $(id).onchange = async (e) => { await setSetting({ [key]: e.target.value }); orbSys?.refreshShortcuts(); };
  $('#orb-hands').onchange = (e) => toggleHands(e.target.checked);
  $('#orb-pet').onchange = (e) => setSetting({ orbPet: e.target.checked });
  $('#orb-float').onchange = (e) => setSetting({ orbFloat: e.target.checked });
  api.onFloatMode(onFloatMode);
  api.onFloatAction(onFloatAction);
  $('#orb-camview').onchange = async (e) => { await setSetting({ trackingShown: e.target.checked }); applyTrackingView(); };
  const viewControl = (what) => () => { if (IX.orb) IX.orb[what]?.(); else toast('Open the orb first: the view applies to the orb on its screen.'); };
  $('#orb-zoom-in').onclick = viewControl('zoomIn');
  $('#orb-zoom-out').onclick = viewControl('zoomOut');
  $('#orb-reset-view').onclick = viewControl('resetView');
  $('#hand-off').onclick = () => toggleHands(false);
  $('#hands-always').onchange = (e) => toggleHands(e.target.checked, { keep: true });
  $('#talk-at-start').onchange = async (e) => { S.settings = await api.updateSettings({ talkAtStart: e.target.checked }); };
  // Settings → General → Security tools: the Decepticon tab, off by default and gated behind the risk warning.
  $('#decepticon-ack').onchange = async (e) => {
    const patch = { decepticonAck: e.target.checked };
    if (!e.target.checked && S.settings.decepticon) patch.decepticon = false; // dropping the acknowledgement also switches it off
    S.settings = await api.updateSettings(patch);
    reflectDecepticon();
  };
  $('#decepticon-on').onchange = async (e) => {
    if (e.target.checked && !S.settings.decepticonAck) { e.target.checked = false; toast('Tick the understanding box above first.'); return; }
    S.settings = await api.updateSettings({ decepticon: e.target.checked });
    reflectDecepticon();
  };
  // Remember the local server address (rejected by the main process if it is not a loopback address).
  $('#decepticon-url').onchange = async (e) => {
    try { await api.decepticonSave(e.target.value); } catch (err) { toast(err.message || 'That address will not work.'); }
  };
  $('#decepticon-connect-btn').onclick = async () => {
    const state = $('#decepticon-conn-state'); const list = $('#decepticon-graphs');
    const url = $('#decepticon-url').value;
    state.textContent = 'Looking for Decepticon…'; list.innerHTML = '';
    try {
      await api.decepticonSave(url);
      const r = await api.decepticonConnect(url);
      if (!r.reachable) { state.textContent = `Nothing is answering at ${r.url}. Start Decepticon on this computer, then try again.`; return; }
      state.textContent = r.graphs.length
        ? `Connected to Decepticon at ${r.url}. It offers ${r.graphs.length} red-team ${r.graphs.length === 1 ? 'agent' : 'agents'}:`
        : `Connected to Decepticon at ${r.url}.`;
      for (const g of r.graphs) { const li = document.createElement('li'); li.textContent = g.name === g.id ? g.id : `${g.name} (${g.id})`; list.appendChild(li); }
    } catch (err) { state.textContent = err.message || 'Could not connect.'; }
  };
  $('#decepticon-open-btn').onclick = async () => {
    try { await api.decepticonOpen($('#decepticon-url').value); } catch (err) { toast(err.message || 'Could not open it.'); }
  };
  api.onGesturesDownload((p) => {
    if (G.phase !== 'download') return;
    G.download = p.done ? null : p;
    renderGestures();
  });
  $('#ix-ask').onsubmit = (e) => {
    e.preventDefault();
    const text = $('#ix-input').value.trim();
    if (!text) return;
    $('#ix-input').value = '';
    if (!S.settings.chatModel) closeInteract();
    speaker.stop();
    if (orbSys?.instant(text)) return;
    sendMessage(text, { spoken: V.talk || speaksReplies(), orb: true });
  };
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); IX.open ? closeInteract() : openInteract(); return; }
    if (!IX.open || orbSys?.away) return;
    // Typing and pressing buttons in Scorpion's page or the taskbar is theirs (Esc outside them closes the page tile).
    if (e.target.closest?.('#ix-page-body, #ix-taskbar')) return;
    if (e.key === 'Escape' && orbSys?.pageOpen) { e.preventDefault(); orbSys.closePage(); return; }
    if (e.key === 'Escape' && IX.orb?.handleEscape?.()) { e.preventDefault(); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      // Full mode: Esc twice leaves full screen (main.js), so one Esc closes
      // the orb only if a second doesn't follow.
      if (S.fullMode) {
        if (IX.escTimer) { clearTimeout(IX.escTimer); IX.escTimer = 0; return; }
        IX.escTimer = setTimeout(() => { IX.escTimer = 0; closeInteract(); }, 450);
        return;
      }
      closeInteract();
      return;
    }
    if (e.target.closest?.('input, textarea, select')) return;
    if (IX.orb?.takesTyping && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    if (e.key === ' ') {
      e.preventDefault();
      // Talking over Scorpion interrupts it, like in a real conversation.
      if (V.talk && speaker.playing) { speaker.stop(); talkTurn(); return; }
      $('#ix-talk').click();
    }
    else if (e.key === 'r' || e.key === 'R') IX.orb?.resetView();
    else if (e.key === 'g' || e.key === 'G') toggleHands();
    else if (e.key === 'f' || e.key === 'F') (FX.on ? stopFace() : startFace());
    else if (e.key === '?' || e.key === 'h' || e.key === 'H') orbSys?.toggleGuide();
    else if (e.key === '+' || e.key === '=') IX.orb?.zoomIn();
    else if (e.key === '-' || e.key === '_') IX.orb?.zoomOut();
  });
}

// ---------- faces: people, Interact, face lock ----------
// Face recognition runs in the main process (YuNet + SFace, see faces.js);
// facecam.js grabs camera frames and tracks faces between them.
const FX = { on: false, cam: null, speaker: null, greeted: new Map(), download: null };
const GREETING = { en: 'Hi', fr: 'Bonjour', ht: 'Bonjou', es: 'Hola', pt: 'Olá', de: 'Hallo', it: 'Ciao', ro: 'Salut', nl: 'Hoi' };

function faceCameraError(err) {
  if (err?.name === 'NotAllowedError') return IS_MAC
    ? 'Scorpion may not use the camera. Allow it in System Settings → Privacy & Security → Camera.'
    : 'Scorpion may not use the camera. In Windows Settings → Privacy & security → Camera, turn on camera access for desktop apps.';
  if (err?.name === 'NotFoundError') return 'No camera found.';
  if (err?.name === 'NotReadableError') return 'The camera is busy in another app.';
  return 'Camera error: ' + (err?.message || err);
}

function facesReady() {
  if (S.faces?.installed) return true;
  toast('Face recognition needs a one-time download first: Settings → People → Install.');
  closeInteract();
  setView('people');
  return false;
}

// Interact: track faces, turn the orb toward the person, know who is talking.
async function startFace() {
  if (FX.on || !facesReady()) return;
  FX.on = true;
  FX.cam = new FaceCam();
  $('#ix-facecam').classList.remove('hidden');
  $('#ix-face-status').textContent = 'Starting camera…';
  renderInteract();
  try {
    await FX.cam.start({
      // Full camera resolution: DeepFace's age, gender and expression need a sharp face.
      video: $('#ix-face-video'), reason: 'faces', fps: 6, frameSize: { width: 640, height: 480 },
      analyze: (frame) => api.faceFrame(frame),
      onUpdate: (tracks) => {
        drawFaces($('#ix-face-overlay'), tracks, { color: accentColor(), ...FX.cam.size });
        const main = tracks.slice().sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0];
        if (main) {
          const { width, height } = FX.cam.size;
          // Mirror x: the preview is a mirror, and the orb should face the person.
          IX.orb?.setGaze(-((main.box[0] + main.box[2] / 2) / width * 2 - 1), (main.box[1] + main.box[3] / 2) / height * 2 - 1);
        } else IX.orb?.setGaze(0, 0);
        setSpeaker(main?.person || null, tracks.length);
        renderFaceInfo(main, tracks);
        // The speaker's expression (from DeepFace), so Scorpion can match its tone.
        FX.mood = main?.expression && main.expression.score >= 0.5 ? main.expression.label : null;
      },
    });
  } catch (err) {
    stopFace();
    toast(faceCameraError(err), 9000);
  }
}

function stopFace() {
  if (!FX.cam && !FX.on) return;
  FX.cam?.stop();
  FX.cam = null;
  FX.on = false;
  FX.speaker = null;
  IX.orb?.setGaze(0, 0);
  $('#ix-facecam').classList.add('hidden');
  renderInteract();
}

// The panel under Interact's face camera: everything DeepFace knows about the
// main face (like its stream view), and one line per other face.
const EMOTION_ORDER = ['happy', 'neutral', 'surprise', 'sad', 'angry', 'fear', 'disgust'];
let faceInfoAt = 0;
function renderFaceInfo(main, tracks) {
  const box = $('#ix-face-info');
  if (!box || performance.now() - faceInfoAt < 250) return; // a few updates a second is plenty
  faceInfoAt = performance.now();
  const st = S.insights || {};
  const pct = (v) => `${Math.round(v * 100)}%`;
  const row = (k, v, bad = false) => `<div class="fi-row"><b>${k}</b><span${bad ? ' class="fi-bad"' : ''}>${v}</span></div>`;
  let html = '';
  if (main) {
    const person = main.person && (S.faces?.people || []).find((p) => p.id === main.person.id);
    html += `<div class="fi-head">${person?.thumb ? `<img src="${person.thumb}" alt="">` : ''}<span>${main.person ? `${esc(main.person.name)}<br>${pct(main.person.similarity)} match` : 'Unknown person'}</span></div>`;
    if (main.liveness) html += row('Liveness', main.liveness.real ? `Real face ${pct(main.liveness.score)}` : `Photo or screen ${pct(main.liveness.score)}`, !main.liveness.real);
    if (main.age != null) html += row('Age', `~${main.age}`);
    // DeepFace's gender model can be unsure (short hair, angle, light): say so.
    if (main.gender) html += row('Gender', `${main.gender.label} ${pct(main.gender.score)}${main.gender.score < 0.75 ? ' (guess)' : ''}`);
    if (main.expression) {
      html += row('Expression', `${main.expression.label[0].toUpperCase()}${main.expression.label.slice(1)} ${pct(main.expression.score)}`);
      html += `<div class="fi-bars">${EMOTION_ORDER.map((k) => { const v = main.expression.scores[k] || 0; return `<div class="fi-bar${k === main.expression.label ? ' top' : ''}"><span>${k}</span><i style="width:${Math.max(1, Math.round(v * 100))}%"></i><span>${pct(v)}</span></div>`; }).join('')}</div>`;
    }
    if (main.quality) html += row('Quality', main.quality.ok ? 'Good' : esc(main.quality.issues.join(', ')), !main.quality.ok);
    html += row('In view', `${tracks.length} face${tracks.length === 1 ? '' : 's'}`);
    const others = tracks.filter((t) => t !== main);
    if (others.length) html += `<div class="fi-others">${others.slice(0, 4).map((t) => [t.person ? esc(t.person.name) : 'unknown', t.expression?.label, t.age != null ? `~${t.age}` : null, t.gender ? t.gender.label.toLowerCase() : null, t.liveness && !t.liveness.real ? 'photo?' : null].filter(Boolean).join(' · ')).join('<br>')}</div>`;
  }
  // Missing models: install them right here.
  const missing = [];
  if (!st.insights?.installed) missing.push(['insights', `Expressions + liveness (${gb(st.insights?.bytes || 0)})`]);
  if (!st.demography?.installed) missing.push(['demography', `Age + gender (${gb(st.demography?.bytes || 0)})`]);
  if (S.settings.faceInsightsLive === false) html += '<div class="fi-others">Expression, age and gender are turned off in Settings → People.</div>';
  else if (missing.length) html += `<div class="fi-install">${missing.map(([k, label]) => INSIGHT_DL[k] ? `<span>Downloading ${label}… ${gb(INSIGHT_DL[k].loaded || 0)}</span>` : `<button type="button" class="ix-btn" data-ix-insight="${k}">Install ${label}</button>`).join('')}</div>`;
  box.innerHTML = html;
}

function setSpeaker(person, count) {
  const before = FX.speaker?.id;
  FX.speaker = person;
  $('#ix-face-status').textContent = !count ? 'No face in view' : person ? 'Talking with ' + person.name : (count > 1 ? count + ' people · not recognized' : 'Not recognized · add them in People');
  if (person && person.id !== before) {
    renderInteract();
    // Greet someone new to the conversation, once per Interact session.
    const last = FX.greeted.get(person.id) || 0;
    if ((V.talk || FX.greetOnce) && !speaker.playing && Date.now() - last > 10 * 60 * 1000) {
      FX.greeted.set(person.id, Date.now());
      const custom = FX.greetOnce?.(person);
      const signin = Boolean(FX.greetOnce);
      FX.greetOnce = null;
      speaker.say(custom || (GREETING[currentLanguage().id] || 'Hi') + ' ' + person.name + '!');
      if (signin) orbSys?.greeted();
    }
  } else if (!person && before) renderInteract();
}

// People page.
function renderPeople() {
  if (!$('#faces-setup')) return;
  const f = S.faces || {};
  const d = FX.download;
  $('#faces-setup').innerHTML = f.installed ? '' : d
    ? '<div class="progress"><div style="width:' + Math.min(100, Math.round(((d.loaded || 0) / (d.total || 1)) * 100)) + '%"></div></div><p class="muted small">Downloading face recognition… ' + gb(d.loaded || 0) + ' of ' + gb(d.total || f.bytes || 0) + '</p>'
    : '<button class="btn primary" type="button" id="faces-install">Install face recognition (' + gb(f.bytes || 0) + ' download)</button><p class="muted small">YuNet finds faces and SFace recognizes them (open models from OpenCV). One download, then it works offline.</p>';
  $('#faces-body').classList.toggle('hidden', !f.installed);
  if (!f.installed) return;
  const people = f.people || [];
  $('#people-list').innerHTML = people.map((p) => '<div class="person" data-person="' + esc(p.id) + '">'
    + (p.thumb ? '<img src="' + p.thumb + '" alt="">' : '<div class="noface"></div>')
    + '<div class="who"><b>' + esc(p.name) + '</b><span class="muted small">' + p.samples + ' face sample' + (p.samples === 1 ? '' : 's') + (p.owner ? ' · owner' : '') + '</span>'
    + '<div class="acts"><button class="btn small" data-act="photos">Add photos</button><button class="btn small" data-act="camera">Camera</button>'
    + '<button class="btn small" data-act="owner">' + (p.owner ? 'Not owner' : 'Make owner') + '</button><button class="btn small" data-act="rename">Rename</button><button class="btn small" data-act="remove">Remove</button></div></div></div>').join('')
    || '<div class="muted">Nobody added yet. Start with yourself.</div>';
  renderInsights();
  const lockState = S.lock || {};
  $('#lock-enabled').checked = Boolean(lockState.enabled);
  $('#lock-pin-note').textContent = lockState.hasPin ? 'A PIN is set.' : 'No PIN yet.';
}

// Face insights, from DeepFace: two optional downloads.
const INSIGHT_DL = {};
function renderInsights() {
  const st = S.insights || {};
  const row = (key, what) => {
    const p = st[key] || {};
    const d = INSIGHT_DL[key];
    if (d) return `<div class="row"><b>${esc(p.label)}</b><span class="muted small">downloading… ${gb(d.loaded || 0)} of ${gb(d.total || p.bytes || 0)}</span></div>`;
    return `<div class="row"><b>${esc(p.label)}</b><span class="muted small">${esc(what)} (${gb(p.bytes || 0)})</span>${p.installed ? `<span class="tag on">installed</span><button class="btn small" data-insight-remove="${key}">Remove</button>` : `<button class="btn small primary" data-insight-install="${key}">Install</button>`}</div>`;
  };
  $('#insights-setup').innerHTML = row('insights', 'facial expression, and a liveness check so face lock refuses photos and screens')
    + row('demography', 'apparent age and gender');
  $('#insights-live').checked = S.settings.faceInsightsLive !== false;
  $('#lock-liveness').checked = S.settings.lockLiveness !== false;
  $('#lock-liveness').disabled = !st.insights?.installed;
}

async function refreshFaces() {
  const st = await api.state();
  S.faces = st.faces;
  S.insights = st.insights;
  S.lock = st.lock;
  renderPeople();
}

function reportEnroll(r, name) {
  const skipped = r.skipped?.length ? ' Skipped: ' + r.skipped.slice(0, 3).join('; ') + (r.skipped.length > 3 ? '…' : '') : '';
  if (!r.person) toast('No usable face for ' + name + '.' + skipped, 9000);
  else toast('Added ' + r.added + ' sample' + (r.added === 1 ? '' : 's') + ' for ' + r.person.name + '.' + skipped, 7000);
}

async function enrollFromPhotos(id, name) {
  const files = await api.pickFacePhotos();
  if (!files.length) return;
  toast('Reading ' + files.length + ' photo' + (files.length === 1 ? '' : 's') + '…', 2000);
  try { reportEnroll(await api.enrollFace({ id, name, files }), name); } catch (err) { toast(errText(err), 8000); }
  refreshFaces();
}

// Camera capture window: live face boxes, then 5 shots a moment apart.
async function enrollFromCamera(id, name) {
  const cam = new FaceCam();
  const box = $('#face-capture');
  box.classList.remove('hidden');
  $('#face-capture-title').textContent = 'Add ' + name + ' with the camera';
  $('#capture-status').textContent = 'Starting camera…';
  let quality = null;
  const close = () => { cam.stop(); box.classList.add('hidden'); };
  $('#capture-cancel').onclick = close;
  try {
    await cam.start({
      video: $('#capture-video'), reason: 'enroll', fps: 4,
      analyze: (frame) => api.faceFrame(frame),
      onUpdate: (tracks) => {
        drawFaces($('#capture-overlay'), tracks, { color: accentColor() });
        quality = tracks[0]?.quality || null;
        $('#capture-status').textContent = !tracks.length ? 'No face yet: look at the camera.' : tracks.length > 1 ? 'Only one person in view, please.'
          : quality && !quality.ok ? 'Face ' + quality.issues.join(', ') + '.' : 'Good. Press "Take 5 photos" and keep looking at the camera.';
      },
    });
  } catch (err) {
    close();
    toast(faceCameraError(err), 9000);
    return;
  }
  $('#capture-go').onclick = async () => {
    $('#capture-go').disabled = true;
    $('#capture-status').textContent = 'Hold still…';
    try {
      const frames = await cam.shots(5, 450);
      close();
      reportEnroll(await api.enrollFace({ id, name, frames }), name);
    } catch (err) { close(); toast(errText(err), 8000); }
    $('#capture-go').disabled = false;
    refreshFaces();
  };
}

function wirePeople() {
  $('#faces-setup').onclick = async (e) => {
    if (!e.target.closest('#faces-install')) return;
    FX.download = { loaded: 0, total: S.faces?.bytes };
    renderPeople();
    try {
      S.faces = await api.installFaces();
      toast('Face recognition installed. Add yourself first.');
    } catch (err) { toast('Face recognition could not be downloaded: ' + errText(err), 9000); }
    FX.download = null;
    renderPeople();
  };
  api.onFacesDownload((p) => { if (!p.done && FX.download) { FX.download = p; renderPeople(); } });
  const newName = () => {
    const n = $('#person-name').value.trim();
    if (!n) { toast('Type the person\'s name first.'); $('#person-name').focus(); }
    return n;
  };
  $('#person-photos').onclick = async () => { const n = newName(); if (n) { await enrollFromPhotos(null, n); $('#person-name').value = ''; } };
  $('#person-camera').onclick = () => { const n = newName(); if (n) { enrollFromCamera(null, n); $('#person-name').value = ''; } };
  $('#people-list').onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-person]').dataset.person;
    const p = (S.faces?.people || []).find((x) => x.id === id);
    if (!p) return;
    const act = btn.dataset.act;
    if (act === 'photos') return enrollFromPhotos(id, p.name);
    if (act === 'camera') return enrollFromCamera(id, p.name);
    if (act === 'owner') S.faces = await api.setFaceOwner({ id, owner: !p.owner });
    if (act === 'rename') {
      const name = prompt('New name for ' + p.name, p.name);
      if (name && name.trim()) S.faces = await api.renamePerson({ id, name });
    }
    if (act === 'remove' && confirm('Remove ' + p.name + ' and their face samples?')) S.faces = await api.removePerson(id);
    renderPeople();
  };
  $('#lock-set-pin').onclick = async () => {
    try { S.lock = await api.setLockPin($('#lock-pin').value); $('#lock-pin').value = ''; toast('PIN saved.'); } catch (err) { toast(errText(err), 6000); }
    renderPeople();
  };
  $('#lock-enabled').onchange = async (e) => {
    try { S.lock = await api.enableLock(e.target.checked); toast(e.target.checked ? 'Face lock on. Scorpion will open locked next time (or press Ctrl+L).' : 'Face lock off.'); }
    catch (err) { e.target.checked = false; toast(errText(err), 7000); }
    renderPeople();
  };
  $('#lock-now').onclick = lockNow;
  // Face insights (DeepFace): install / remove, and the two switches.
  $('#insights-setup').onclick = async (e) => {
    const install = e.target.closest('[data-insight-install]')?.dataset.insightInstall;
    const remove = e.target.closest('[data-insight-remove]')?.dataset.insightRemove;
    if (install) {
      INSIGHT_DL[install] = { loaded: 0, total: S.insights?.[install]?.bytes };
      renderInsights();
      try { S.insights = await api.insightsInstall(install); toast(`${S.insights[install].label} installed.`); } catch (err) { toast(errText(err), 8000); }
      delete INSIGHT_DL[install];
      renderInsights();
    } else if (remove && confirm(`Remove ${S.insights?.[remove]?.label}? You can install it again any time.`)) {
      S.insights = await api.insightsUninstall(remove);
      renderInsights();
    }
  };
  api.onInsightsDownload((p) => { if (!p.done && INSIGHT_DL[p.pack]) { INSIGHT_DL[p.pack] = p; renderInsights(); } });
  $('#insights-live').onchange = (e) => setSetting({ faceInsightsLive: e.target.checked });
  $('#ix-face-info').onclick = async (e) => {
    const pack = e.target.closest('[data-ix-insight]')?.dataset.ixInsight;
    if (!pack) return;
    INSIGHT_DL[pack] = { loaded: 0 };
    faceInfoAt = 0;
    try { S.insights = await api.insightsInstall(pack); } catch (err) { toast(errText(err), 8000); }
    delete INSIGHT_DL[pack];
    faceInfoAt = 0;
  };
  $('#lock-liveness').onchange = (e) => setSetting({ lockLiveness: e.target.checked });
  $('#faces-uninstall').onclick = async () => {
    if (!confirm('Remove the face recognition models? The people you added are kept.')) return;
    stopFace();
    S.faces = await api.uninstallFaces();
    renderPeople();
  };
  $('#orb-face').onchange = (e) => (e.target.checked ? startFace() : stopFace());
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); lockNow(); }
  });
}

async function lockNow() {
  if (!S.lock?.enabled) { toast('Turn on face lock first: Settings → People.'); return; }
  closeInteract();
  await api.lockNow();
  location.reload();
}

// Lock screen: shown before anything else loads; resolves once unlocked.
function showLockScreen() {
  return new Promise((resolve) => {
    $('#lock-screen').classList.remove('hidden');
    const cam = new FaceCam();
    const done = () => { cam.stop(); $('#lock-screen').classList.add('hidden'); resolve(); };
    cam.start({
      video: $('#lock-video'), reason: 'lock', fps: 4,
      analyze: (frame) => api.lockFace(frame),
      onUpdate: (tracks, res) => {
        drawFaces($('#lock-overlay'), tracks.map((t) => ({ ...t, person: null })), { color: '#d9a630' });
        if (res?.unlocked) { done(); return; }
        $('#lock-status').textContent = !tracks.length ? 'Look at the camera.' : res?.fake ? 'That looks like a photo or a screen. Show your real face, or type your PIN.' : 'Checking…';
      },
    }).catch((err) => { $('#lock-status').textContent = faceCameraError(err) + ' Type your PIN instead.'; });
    $('#lock-form').onsubmit = async (e) => {
      e.preventDefault();
      const r = await api.lockPin($('#lock-input').value);
      $('#lock-input').value = '';
      if (r.unlocked) done(); else $('#lock-status').textContent = 'Wrong PIN.';
    };
    $('#lock-input').focus();
  });
}

function renderOnlineBadge() {
  const on = Boolean(S.settings.online);
  const b = $('#online-badge');
  b.textContent = on ? '● Online: web search on' : '● Offline & private';
  b.classList.toggle('online', on);
  home?.live();
  b.title = on ? 'Scorpion may search the web and read pages. Click to go offline.' : 'Scorpion makes no network requests while you chat. Click to go online.';
  // Unrestricted mode, one click below it.
  const free = S.settings.unrestricted === true;
  const u = $('#unrestricted-badge');
  // On: a big red dot that blinks, so it is never overlooked; off: the small quiet dot.
  u.innerHTML = free ? '<span class="ur-dot" aria-hidden="true"></span>Unrestricted: ON' : '● Unrestricted: off';
  u.classList.toggle('unrestricted', free);
  document.body.classList.toggle('orb-free', free); // Scorpion Voice: a red dot on the orb
  u.title = free ? 'Scorpion downloads and runs things without asking, in chats you start. Click to turn it off.' : 'Click to let Scorpion use the internet freely and download and run things without asking (you confirm first).';
}
async function toggleUnrestricted() {
  const turnOn = S.settings.unrestricted !== true;
  if (turnOn && !confirm('Unrestricted mode: in chats you start, Scorpion will use the internet freely, download models, agents and apps, and run commands, all without asking you.\n\nA web page it reads could try to trick it into running something harmful. Every action is written to an activity log you can read.\n\nTurn it on?')) return;
  await setSetting({ unrestricted: turnOn });
  toast(turnOn ? 'Unrestricted mode is on.' : 'Unrestricted mode is off.');
}

// ---------- settings page ----------
// Keeps the Security tools tab in step with the store: the switch is disabled until the risk is acknowledged.
function reflectDecepticon() {
  const a = $('#decepticon-ack'); const o = $('#decepticon-on'); const s = $('#decepticon-state');
  if (!a || !o) return;
  const ack = Boolean(S.settings.decepticonAck); const on = Boolean(S.settings.decepticon);
  a.checked = ack;
  o.checked = on;
  o.disabled = !ack;
  if (s) s.textContent = on
    ? 'On. You are responsible for every system you point it at.'
    : ack ? 'Off. You can turn it on now.'
      : 'Off. Tick the understanding box first to turn it on.';
  const panel = $('#decepticon-connect');
  if (panel) {
    panel.hidden = !on;
    const url = $('#decepticon-url');
    if (on && url && !url.value) url.value = S.settings.decepticonUrl || 'http://127.0.0.1:2024';
  }
}

function renderSettings() {
  lookSettings?.render();
  renderOrbControls();
  renderVoiceSettings();
  reflectDecepticon();
  $('#ws-path').textContent = S.settings.workspace || 'Not set';
  $('#online-mode').checked = $('#lite-online').checked = Boolean(S.settings.online);
  $('#unrestricted-mode').checked = $('#lite-unrestricted').checked = S.settings.unrestricted === true;
  $('#orb-voice-only').checked = S.settings.orbVoiceOnly !== false;
  $('#show-control').checked = S.settings.showControl !== false;
  $('#predict-text').checked = S.settings.predictText !== false;
  $('#auto-continue').checked = S.settings.autoContinue !== false;
  $('#orb-captions').value = S.settings.orbCaptions || 'below';
  $('#orb-captions-fade').value = String(fadeSeconds(S.settings.orbCaptionsFade));
  $('#orb-thinking').value = ['low', 'medium'].includes(S.settings.orbThinking) ? S.settings.orbThinking : 'off';
  $('#auto-stop').value = String(autoStopMinutes(S.settings.autoStopMin));
  $('#listen-glow').checked = S.settings.listenGlow !== false;
  if (document.activeElement !== $('#remote-hosts')) $('#remote-hosts').value = S.settings.sshHostsText || '';
  { const n = (S.settings.sshHosts || []).length; $('#remote-hosts-note').dataset.n = String(n); $('#remote-hosts-note').textContent = `${n ? `${n} saved: ${(S.settings.sshHosts || []).map((h) => h.name).join(', ')}. ` : ''}One per line: name = user@address. It signs in with your own SSH keys (no passwords are stored), and a computer you haven't connected to yet must be trusted once: run ssh to it yourself and accept its key.`; }
  $('#orb-title').value = S.settings.orbTitle || 'left';
  $('#orb-tiles').value = S.settings.orbTiles || 'auto';
  renderOnlineBadge();
  const full = S.settings.fileAccess === 'full';
  $('#file-access').value = full ? 'full' : 'ask';
  $('#login-start').value = S.loginStart || 'off';
  $('#full-at-start').checked = S.settings.fullModeAtStart !== false;
  const wall = S.settings.fullWallpaper ?? 'system';
  $('#full-wall-pick').value = ['system', 'theme', 'none'].includes(wall) ? wall : 'custom';
  $('#hands-always').checked = S.settings.handsAlwaysOn === true;
  $('#talk-at-start').checked = S.settings.talkAtStart === true;
  $('#file-access-hint').textContent = full
    ? 'Scorpion can read, create, edit and move files anywhere on this computer. Changes and commands still ask first unless Auto-approve is on. System folders (Windows, Program Files) stay read-only.'
    : 'Scorpion works in the workspace folder and asks before touching files anywhere else.';
  $('#file-privacy-row').classList.toggle('hidden', !IS_MAC || !full);
  $('#allowed-folders-field').classList.toggle('hidden', full);
  const allowed = S.settings.allowedFolders || [];
  $('#allowed-folders').innerHTML = allowed.length
    ? allowed.map((f) => `<div class="row"><code>${esc(f)}</code><button class="btn small" data-unallow="${esc(f)}">Remove</button></div>`).join('')
    : '<span class="muted small">None</span>';
  const commands = S.settings.commandAllowlist || [];
  $('#allowed-commands').innerHTML = commands.length
    ? commands.map((c) => `<div class="row"><code>${esc(c)}</code><button class="btn small" data-unallow-command="${esc(c)}">Remove</button></div>`).join('')
    : '<span class="muted small">None</span>';
  $('#precise-answers').checked = S.settings.preciseAnswers !== false;
  $('#thinking').value = ['off', 'low', 'medium', 'high'].includes(S.settings.thinking) ? S.settings.thinking : 'auto';
  const chatModels = S.models.filter((m) => m.kind === 'chat');
  const vm = S.settings.voiceModel || 'auto';
  $('#voice-model').innerHTML = `<option value="auto">Automatic: a small, quick model just for talking</option><option value="same">Same as the chat model</option>${chatModels.map((m) => `<option value="${esc(m.path)}">${esc(m.name)}</option>`).join('')}`;
  $('#voice-model').value = vm === 'auto' || vm === 'same' || chatModels.some((m) => m.path === vm) ? vm : 'auto';
  // Automatic: the small model just for talking (main.js voiceModelPath): the one installed, or a button to get one.
  const GB3 = 3 * 1024 ** 3;
  const chatOne = chatModels.find((m) => m.path === S.settings.chatModel);
  const talkOne = chatModels.filter((m) => m.path !== S.settings.chatModel && m.bytes && m.bytes <= GB3 && ['fast', 'ok'].includes(m.fit))
    .sort((x, y) => (x.fit === 'fast' ? 0 : 1) - (y.fit === 'fast' ? 0 : 1) || x.bytes - y.bytes)[0];
  const talkId = S.lite === true ? voiceTalkModelId(S.hardware, S.settings.voiceLanguage) : 'lfm3-1.7b';
  const getting = S.downloads?.[talkId];
  $('#voice-model-note').innerHTML = vm !== 'auto' ? 'Voice and Interact replies come from this model; typed chats keep the chat model.'
    : chatOne && chatOne.bytes <= GB3 ? `Your chat model, ${esc(chatOne.name)}, is small enough to talk quickly: voice and Interact use it.`
      : talkOne ? `Voice and Interact use ${esc(talkOne.name)}, a small model just for talking, so spoken replies start quickly. Typed chats keep ${esc(chatOne?.name || 'your chat model')}.`
        : `Spoken replies come from your chat model, which is big. A small model just for talking answers much sooner: <button type="button" class="btn small" id="get-talk-model"${getting ? ' disabled' : ''}>${getting ? 'Downloading…' : (talkId === 'qwen3.5-4b' ? 'Get Qwen3.5 4B (2.7 GB)' : 'Get LFM3 1.7B (1.1 GB)')}</button>`;
  // Scorpion Voice: what the model runs on, so a slow computer can be told from a fast one.
  if (S.lite === true) {
    const on = { metal: "the Mac's graphics (Metal)", vulkan: 'the graphics card (Vulkan)', cuda: 'the graphics card (CUDA)', cpu: 'the processor only: slower, and the small model fits it best' }[S.hardware?.gpu];
    if (on) $('#voice-model-note').insertAdjacentHTML('beforeend', ` <span class="muted">The model runs on ${on}.</span>`);
  }
  $('#ctx-size').value = String(S.settings.contextSize);
  $('#parallel-chats').value = String(S.settings.parallelChats ?? 2);
  $('#idle-unload').value = String(S.settings.idleUnloadMinutes ?? 0);
  renderMods();
  $('#parallel-note').textContent = S.engine?.parallelChats ? `This model answers ${S.engine.parallelChats} chat${S.engine.parallelChats === 1 ? '' : 's'} at once on this computer. Each needs its own working memory; the others wait their turn. Changing it reloads the model.` : 'Each chat answering needs its own working memory. Scorpion uses as many as fit and the others wait their turn. Changing it reloads the model.';
  $('#gpu-layers').value = String(S.settings.gpuLayers ?? 'auto');
  $('#glass').value = S.settings.glass === 'off' ? 'off' : 'auto';
  $('#glass-hint').textContent = S.nativeGlass
    ? 'Uses your system\'s real glass effect: the desktop shows through, blurred.'
    : 'Your system has no native glass effect, so Scorpion draws a frosted look itself.';
  $('#temperature').value = S.settings.temperature;
  $('#temp-val').textContent = S.settings.temperature;
  $('#memory-enabled').checked = !!S.settings.memoryEnabled;
  $('#recall-enabled').checked = !!S.settings.recallEnabled;
  $('#recall-enabled').disabled = !S.settings.memoryEnabled;
  if (document.activeElement !== $('#system-prompt')) $('#system-prompt').value = S.settings.systemPrompt || '';
}

// Theme palettes for the picker previews (the real colours live in themes.css).
const THEMES = [
  { id: 'control', name: 'Control room', note: 'glowing green', bg: '#04181a', side: '#08282a', accent: '#5dfc9a', text: '#dcfff1' },
  { id: 'launchpad', name: 'Launch pad', note: 'night & amber', bg: '#080c16', side: '#10151f', accent: '#ff9a1f', text: '#eef2fb' },
  { id: 'horizon', name: 'Horizon', note: 'sunset & gold', bg: '#201546', side: '#2a1f50', accent: '#f7b733', text: '#f3eefb' },
  { id: 'canvas', name: 'Canvas', note: 'endless board', bg: '#0b0e1c', side: '#111528', accent: '#f5b321', text: '#eaf0fb' },
  { id: 'classic', name: 'Classic', note: 'yellow & black', bg: '#0e0d0b', side: '#161512', accent: '#f5c518', text: '#f2eee2' },
  { id: 'hellfire', name: 'Hellfire', note: 'fire orange', bg: '#0f0807', side: '#170d0b', accent: '#ff6a1a', text: '#f7ece6' },
  { id: 'bloodmoon', name: 'Blood Moon', note: 'crimson', bg: '#0d0709', side: '#160b0f', accent: '#e0243c', text: '#f5e9ec' },
  { id: 'smoke', name: 'Smoke', note: 'steel & amber', bg: '#101214', side: '#171a1d', accent: '#f0a830', text: '#e8ecef' },
  { id: 'molten', name: 'Molten', note: 'bronze & copper', bg: '#100c08', side: '#18120c', accent: '#e08a32', text: '#f4ece2' },
  { id: 'bone', name: 'Bone', note: 'light', bg: '#f3eee3', side: '#fbf8f1', accent: '#d4a20f', text: '#1d1a14' },
  { id: 'clean', name: 'Clean', note: 'white & red', bg: '#ffffff', side: '#f6f3f1', accent: '#c23a21', text: '#1a1614' },
];

// Scorpion OS: the main window is Scorpion AI, an app with a menu of its own down the side; the chats are listed in it.
function osDesktopLayout() {
  if (!S.scorpionOs || document.body.classList.contains('os-desktop')) return;
  document.body.classList.add('os-desktop');
  for (const id of ENGINE_FIELDS) { const f = document.getElementById(id)?.closest('.field'); if (f) f.dataset.sec = 'engine'; }
  if (PAGE) return;
  document.body.classList.add('ai-app');
  $('#ai-chats').append($('#threads'));
  const nav = $('#ai-nav');
  nav.hidden = false;
  nav.addEventListener('click', (e) => { const id = e.target.closest('[data-ai]')?.dataset.ai; if (id) openAi(id).catch((err) => toast(errText(err), 'error')); });
  $('#threads').addEventListener('click', closeOrbApp, true);
}
// The Orb's screen is closed for another of the app's places.
function closeOrbApp() {
  if (!IX.open) return;
  orbSys?.returnToOrb?.();
  closeInteract();
}
async function openAi(id) {
  if (['voice', 'orb', 'humanoid'].includes(id)) {
    const look = id === 'voice' ? S.settings.orbLook : id === 'humanoid' ? 'humanoid' : 'classic';
    if (look !== S.settings.orbLook) { closeOrbApp(); await setSetting({ orbLook: look }); }
    if (IX.open) orbSys.returnToOrb(); else await openInteract();
    if (id === 'voice') { if (!S.voice?.installed) $('#ix-input').focus(); else if (!V.talk) startTalk(); } else if (V.talk) endTalk();
    markAi(id);
    return;
  }
  closeOrbApp();
  if (id === 'chat') setView('chat');
  else if (id === 'new') { $('#new-chat').click(); setView('chat'); }
  else if (id === 'settings') { S.generalSection = pageOf('settings', S.aiSection || 'voice') === null ? S.aiSection || 'voice' : 'voice'; setView('settings'); }
  else setView(S.groupView?.[id] || AI_GROUPS[id][0]);
}
function markAi(id = aiEntryOf(S.view)) {
  for (const b of document.querySelectorAll('#ai-nav [data-ai]')) { if (b.dataset.ai === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
}
function applyTheme() {
  osDesktopLayout();
  // Scorpion OS: the fonts chosen in Settings.
  if (S.scorpionOs) {
    document.documentElement.toggleAttribute('data-contrast', S.settings.access?.contrast === true);
    document.documentElement.toggleAttribute('data-still', S.settings.access?.stillness === true);
    const f = cleanFonts(S.settings.fonts);
    for (const [prop, name] of [['--font-ui', f.body], ['--font-display', f.body], ['--font-title', f.title]]) document.documentElement.style.setProperty(prop, `"${name}", Ubuntu, system-ui, sans-serif`);
  }
  const theme = THEMES.some((t) => t.id === S.settings.theme) && !(S.lite && (S.settings.theme === 'control' || S.settings.theme === 'launchpad' || S.settings.theme === 'horizon' || S.settings.theme === 'canvas')) ? S.settings.theme : 'classic';
  const changed = document.documentElement.dataset.theme !== theme;
  document.documentElement.dataset.theme = theme;
  if (changed && S.view === 'home') home?.show(); // the Control room has a Home of its own
}
// One click between the Control room and the look you had before it; both Homes have the button.
async function switchAppLook() {
  const back = S.settings.theme === 'control';
  await chooseTheme(back ? (THEMES.some((t) => t.id === S.settings.themeBefore && t.id !== 'control') ? S.settings.themeBefore : 'classic') : 'control');
  toast(back ? 'This is the original look. The Control room button on Home brings the other one back.' : 'This is the Control room. Customize on Home adds panels, or switches back.', 6000);
}
async function chooseTheme(id) {
  const patch = { theme: id };
  if (id === 'control' && S.settings.theme !== 'control') patch.themeBefore = S.settings.theme;
  Object.assign(S.settings, patch);
  applyTheme();
  renderThemePicker();
  await setSetting(patch);
}

function renderThemePicker() {
  const current = document.documentElement.dataset.theme;
  $('#theme-grid').innerHTML = THEMES.map((t) => `<button class="theme-card${t.id === current ? ' active' : ''}" data-theme-id="${t.id}" type="button" aria-pressed="${t.id === current}">
      <div class="theme-preview" style="background:${t.bg}">
        <div class="side" style="background:${t.side}"><i style="background:${t.accent}"></i><i style="background:${t.text}"></i><i style="background:${t.text}"></i></div>
        <div class="content"><i style="background:${t.text};opacity:.35;width:80%"></i><i style="background:${t.text};opacity:.35;width:55%"></i><i style="background:${t.accent};width:35%;align-self:flex-end"></i></div>
      </div>
      <div class="label">${t.name}<small>${t.note}</small></div></button>`).join('');
}

function applyGlass() {
  const root = document.documentElement;
  root.classList.toggle('glass-native', S.glass === 'native');
  root.classList.toggle('glass-css', S.glass === 'css');
}

function renderAll() {
  applyTheme();
  applyGlass();
  renderThemePicker();
  renderThreads(); renderTopbar(); renderModels(); renderDocs(); renderMemory(); renderAgents(); renderSchedules(); renderSettings(); renderMessages(); renderVoiceButtons(); renderPeople();
}

// ---------- actions ----------
// The mods list in Settings → System (and the notice after a safe-mode start).
async function renderMods() {
  let m;
  try { m = await api.modsState(); } catch { return; }
  $('#mods-notice').classList.toggle('hidden', !m.notice && !m.safe);
  $('#mods-notice').innerHTML = m.notice
    ? `<strong>Scorpion started in safe mode.</strong> ${esc(m.notice.reason)}${m.notice.recovered?.length ? ` Changed back: ${esc(m.notice.recovered.join('; '))}.` : ''} <button class="btn small" data-dismiss type="button">Got it</button>`
    : m.safe ? '<strong>Safe mode:</strong> no mod is loaded in this start.' : '';
  $('#mods-list').innerHTML = m.mods.length ? m.mods.map((x) => `<div class="mod-row">
      <div class="mod-main"><strong>${esc(x.name)}</strong> <span class="muted small">${['main', 'renderer', 'css'].filter((p) => x.parts[p]).map((p) => ({ main: 'main part', renderer: 'screens', css: 'style' })[p]).join(', ')}${x.versions ? ` · ${x.versions} earlier version${x.versions === 1 ? '' : 's'}` : ''}</span>
        ${x.description ? `<div class="muted small">${esc(x.description)}</div>` : ''}${x.error ? `<div class="err small">Turned off after an error: ${esc(x.error)}</div>` : ''}</div>
      <div class="mod-buttons">
        <button class="btn small" type="button" data-mod="${esc(x.name)}" data-act="${x.enabled ? 'off' : 'on'}">${x.enabled ? 'Turn off' : 'Turn on'}</button>
        ${x.versions ? `<button class="btn small ghost" type="button" data-mod="${esc(x.name)}" data-act="rollback" title="Back to the version before the last change">Roll back</button>` : ''}
      </div></div>`).join('') : '<p class="muted small">No mods yet. Ask the Scorpion Developer agent for one, for example a different look for the sidebar.</p>';
}

async function openThread(id) {
  S.thread = await api.getThread(id);
  renderPlanPanel.shown = false;
  setView('chat');
  renderThreads();
  renderTopbar();
  renderMessages();
}

async function newThread(agentId, workspaceId = null) {
  S.thread = await api.createThread({ agentId: typeof agentId === 'string' ? agentId : S.newChatAgent, mode: S.newChatMode, workspaceId });
  if (workspaceId) S.settings = (await api.state()).settings;
  renderTopbar();
  S.threads.unshift({ id: S.thread.id, title: S.thread.title, updatedAt: Date.now() });
  renderPlanPanel.shown = false;
  setView('chat'); renderThreads(); renderMessages();
  $('#input').focus();
}

// Makes `agent` this chat's agent (or the next chat's, when no chat has started).
async function setChatAgent(agent) {
  if (!S.thread || !S.thread.messages.length) S.newChatAgent = agent.id;
  if (S.thread) {
    if (S.running.has(S.thread.id)) { toast('Wait for the current answer to finish.'); return false; }
    S.thread = await api.setThreadAgent({ id: S.thread.id, agentId: agent.id });
  }
  renderTopbar();
  return true;
}

// orb: said or typed in the orb: it goes to the orb's own conversation, and the chats stay as they are.
// Messages sent while Scorpion is still answering in that chat wait in a queue (shown under the chat as "Queued", each with a ×),
// and go one by one as each answer ends, even if you have moved to another chat meanwhile. Before 0.1.97 they were ignored.
const STOP_HOLD_MS = 3000; // how long Stop is held to stop an answer
const queued = (threadId) => S.queue.get(threadId) || [];
function sendNextQueued(threadId) {
  const q = queued(threadId);
  if (!q.length || S.running.has(threadId)) return;
  const next = q.shift();
  if (!q.length) S.queue.delete(threadId);
  if (next.orb || S.thread?.id === threadId) { sendMessage(next.text, { spoken: next.spoken, orb: next.orb, fromQueue: true }); return; }
  // A chat that is not open: sent as it is (it shows when the chat is opened).
  S.running.add(threadId);
  renderThreads();
  api.send({ threadId, text: next.text }).catch(() => { S.running.delete(threadId); renderThreads(); });
}

async function sendMessage(text, { spoken = false, orb = false, fromQueue = false, note = '' } = {}) {
  text = text.trim();
  if (!text) return;
  if (!spoken && !orb) learnTyped(text);
  // "/coder fix this" runs that agent; "/coder" alone just switches to it.
  const command = orb ? null : parseAgentCommand(text, S.agents);
  if (command) {
    if (!(await setChatAgent(command.agent))) return;
    if (!command.rest) {
      $('#input').value = ''; autosize(); renderSlashMenu();
      toast(`${command.agent.name} is answering in this chat.${command.agent.id === 'scorpion' ? '' : ' Type /scorpion to go back.'}`, 3500);
      return;
    }
    text = command.rest;
  }
  if (orb) { $('#ix-you').textContent = text; if (TM.sent) Object.assign(TM, { t0: 0, text: 0, token: 0, audio: 0 }); TM.shown = false; TM.sent = performance.now();
    // An answer that takes a while: the orb says it is working (written after 1.2 s; spoken, in English, after 3 s).
    stopFillers();
    TM.fill1 = setTimeout(() => { if (!TM.token && IX.open) $('#ix-reply').textContent = 'Working on it…'; }, 1200);
    TM.fill2 = setTimeout(() => { if (!TM.token && IX.open && spoken && S.voice?.installed && String(S.settings.voiceLanguage || 'en').toLowerCase().startsWith('en') && !speaker.busy) speaker.enqueue('One moment.'); }, 3000);
  }
  if (!S.settings.chatModel) { stopFillers(); toast('Pick or download a chat model first.'); setView('models'); return; }
  if (!orb && !S.thread) await newThread();
  const thread = orb ? await ensureOrbThread() : S.thread;
  if (S.running.has(thread.id)) {
    if (orb) stopFillers();
    S.queue.set(thread.id, [...queued(thread.id), { text, spoken, orb }]);
    if (!orb) { $('#input').value = ''; autosize(); renderSlashMenu(); renderMessages(); }
    toast('Queued: it is sent as soon as this answer ends.', 2500);
    return;
  }
  thread.messages.push({ role: 'user', text }, { role: 'assistant', startedAt: Date.now(), blocks: [], agentId: thread.agentId, model: S.engine?.chatModelName || modelName(S.settings.chatModel) });
  S.running.add(thread.id);
  if (orb) renderInteract();
  else { if (!fromQueue) { $('#input').value = ''; autosize(); renderSlashMenu(); } renderThreads(); renderModelSwitch(); renderMessages(); } // what you are typing meanwhile stays
  // In Interact with FACE on, the reply knows who is talking.
  const speakerName = orb && FX.on ? FX.speaker?.name || null : null;
  const mood = orb && FX.on ? FX.mood || null : null;
  try { return await api.send({ threadId: thread.id, text, spoken, speaker: speakerName, mood, ...(note ? { note } : {}) }); } catch (err) {
    S.running.delete(thread.id);
    const message = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    thread.messages.at(-1).error = message;
    if (orb) { $('#ix-reply').textContent = `Error: ${message}`; renderInteract(); } else renderMessages();
    return { ok: false, error: message };
  }
}

function applyChatEvent(ev) {
  voiceOnChatEvent(ev);
  if (ev.type === 'done') home?.refresh(); // recent activity
  if (['start', 'approval', 'tool-result'].includes(ev.type)) setTimeout(() => home?.live(), 0); // what needs you, what is being worked on
  if (ev.type === 'approval') { S.pending.set(ev.id, ev); if (OT.id && ev.threadId === OT.id) orbSys?.onApproval(ev); }
  if (ev.type === 'tool-result') orbSys?.clearApproval(ev.id);
  if (ev.type === 'done' && OT.id && ev.threadId === OT.id) orbSys?.clearApproval();
  if (ev.type === 'memory') { reloadMemories(); return; }
  if (ev.type === 'done') {
    S.running.delete(ev.threadId);
    setTimeout(() => sendNextQueued(ev.threadId), 0); // the next queued message, if any
    for (const [id, p] of S.pending) if (p.threadId === ev.threadId) S.pending.delete(id);
    const t = S.threads.find((x) => x.id === ev.threadId);
    if (t && ev.title) t.title = ev.title;
    renderThreads();
    api.state().then((s) => { S.engine = s.engine; renderTopbar(); });
  }
  if (ev.type === 'tool-result') S.pending.delete(ev.id);
  if (ev.type === 'start') {
    // Runs started elsewhere (scheduled agents) show up live too.
    S.running.add(ev.threadId);
    renderThreads();
    renderModelSwitch();
    if (S.thread?.id === ev.threadId && S.thread.messages.at(-1)?.role !== 'assistant') {
      api.getThread(ev.threadId).then((t) => { if (S.thread?.id === t.id) { S.thread = t; renderMessages(); } });
    }
    return;
  }
  if (OT.thread && OT.id === ev.threadId) {
    const last = OT.thread.messages.at(-1);
    if (last?.role === 'assistant' && ev.type !== 'done') applyEvent(last.blocks, ev);
    return;
  }
  if (S.thread?.id !== ev.threadId) return;
  const msg = S.thread.messages.at(-1);
  if (!msg || msg.role !== 'assistant') return;
  if (ev.type === 'status') { msg.status = ev.text; msg.statusAt = Date.now(); scheduleRender(); return; } // what Scorpion is busy with (loading, remembering, reading)
  if (ev.type === 'done') {
    if (ev.error) msg.error = ev.error;
    if (ev.stopped) msg.stopped = true;
  } else applyEvent(msg.blocks, ev);
  if (ev.type === 'tool-result' || ev.type === 'done') refreshProcs(); // a server may have started or stopped
  scheduleRender();
}

// ---- Prediction text (predict.js): the faded rest of what you are typing, after the cursor ----
const guess = { predict: createPredictor([]), typed: [], text: '', hidden: null };
async function loadTyped() {
  try { guess.typed = await api.typedMessages(); guess.predict = createPredictor(guess.typed); } catch { /* no history: common words only */ }
}
function learnTyped(text) { guess.typed = [text, ...guess.typed].slice(0, 600); guess.predict = createPredictor(guess.typed); }
function showGuess() {
  const box = $('#input');
  const ghost = $('#input-ghost');
  const v = box.value;
  const atEnd = document.activeElement === box && box.selectionStart === v.length && box.selectionEnd === v.length;
  const slashOpen = !$('#slash-menu').classList.contains('hidden');
  guess.text = S.settings.predictText !== false && atEnd && !slashOpen && guess.hidden !== v ? guess.predict(v) : '';
  if (guess.hidden !== null && guess.hidden !== v) guess.hidden = null;
  ghost.innerHTML = guess.text ? `${esc(v)}<span class="guess">${esc(guess.text)}</span><span class="guess-key">Tab</span>` : '';
  // The faded copy sits exactly over the box (the box itself is left as it was): same place and size, and its scroll bar's width,
  // so the lines wrap at the same place.
  Object.assign(ghost.style, { left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.offsetWidth}px`, height: `${box.offsetHeight}px`, paddingRight: `${12 + box.offsetWidth - box.clientWidth}px` });
  ghost.scrollTop = box.scrollTop;
}
// Tab takes the whole guess, → (at the end) its next word, Esc hides it. True when the key was used.
function guessKey(e) {
  if (!guess.text || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return false;
  const box = $('#input');
  let take = '';
  if (e.key === 'Tab' && !e.shiftKey) take = guess.text;
  else if (e.key === 'ArrowRight' && !e.shiftKey && box.selectionStart === box.value.length) take = firstWord(guess.text);
  else if (e.key === 'Escape') { e.preventDefault(); guess.hidden = box.value; showGuess(); return true; }
  if (!take) return false;
  e.preventDefault();
  box.value += take;
  box.selectionStart = box.selectionEnd = box.value.length;
  autosize();
  showGuess();
  return true;
}

function autosize() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = `${Math.min(t.scrollHeight, 220)}px`;
  try { showGuess(); } catch { /* before the prediction text is set up */ }
}

// The menu of agents that opens above the chat box while a "/command" is typed.
const slash = { items: [], index: 0, dismissed: false };
function renderSlashMenu() {
  const menu = $('#slash-menu');
  const items = slash.dismissed ? null : suggestAgents($('#input').value, S.agents);
  slash.items = items || [];
  if (!items) { menu.classList.add('hidden'); return; }
  slash.index = Math.min(slash.index, Math.max(0, items.length - 1));
  menu.innerHTML = items.length
    ? items.map((a, i) => `<div class="slash-item${i === slash.index ? ' active' : ''}" role="option" aria-selected="${i === slash.index}" data-i="${i}"><b>/${esc(commandOf(a))}</b><span>${esc(a.description || a.name)}</span></div>`).join('')
    : '<div class="slash-empty">No agent has that name. Enter sends it as plain text.</div>';
  menu.classList.remove('hidden');
}
function pickSlash(i) {
  const agent = slash.items[i];
  if (!agent) return;
  $('#input').value = `/${commandOf(agent)} `;
  autosize(); renderSlashMenu();
  $('#input').focus();
}

async function setSetting(patch) {
  S.settings = await api.updateSettings(patch);
  renderAll();
}

// ---------- wiring ----------
function wire() {
  $('#new-chat').onclick = newThread;
  $('#settings-header').addEventListener('click', (e) => {
    const b = e.target.closest('.stab');
    if (!b) return;
    if (b.dataset.section) showGeneralSection(b.dataset.section); else setView(b.dataset.view);
  });
  $('#open-settings').onclick = () => (MAIN_VIEWS.includes(S.view) ? setView(S.lastSettingsView || 'settings') : setView(S.lastMainView || 'home'));
  $('#back-to-chat').onclick = () => setView(S.lastMainView || 'home');
  $('#open-home').onclick = () => setView('home');
  $('#open-security').onclick = () => setView('security');
  // A click on a reasoning block's title closes or opens it, and that is remembered across redraws.
  $('#messages').addEventListener('toggle', (e) => { const d = e.target; if (d?.matches?.('details.thought') && d.dataset.key && !d.classList.contains('thinking')) { if (d.open) S.closedThoughts.delete(d.dataset.key); else S.closedThoughts.add(d.dataset.key); } }, true);
  for (const id of ['#topbar-home', '#settings-home', '#homebar-home']) $(id).onclick = () => setView('home');
  document.addEventListener('keydown', (e) => { if (e.altKey && e.key === 'Home') { e.preventDefault(); setView('home'); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !MAIN_VIEWS.includes(S.view)) setView(S.lastMainView || 'home'); });
  $('#threads').onclick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (!confirm('Delete this chat?')) return;
      await api.deleteThread(del.dataset.del);
      S.threads = S.threads.filter((t) => t.id !== del.dataset.del);
      if (S.thread?.id === del.dataset.del) S.thread = null;
      renderThreads(); renderMessages();
      return;
    }
    const row = e.target.closest('.thread');
    if (row) openThread(row.dataset.id);
  };

  $('#composer').onsubmit = (e) => { e.preventDefault(); sendMessage($('#input').value); };
  $('#input').addEventListener('keydown', (e) => {
    const open = slash.items.length && !$('#slash-menu').classList.contains('hidden');
    if (!open && guessKey(e)) return;
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      slash.index = (slash.index + (e.key === 'ArrowDown' ? 1 : slash.items.length - 1)) % slash.items.length;
      renderSlashMenu();
      return;
    }
    if (open && e.key === 'Tab') { e.preventDefault(); pickSlash(slash.index); return; }
    if (open && e.key === 'Escape') { e.preventDefault(); slash.dismissed = true; renderSlashMenu(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      // Enter on a half-typed command completes it; on a whole one, it runs.
      const picked = open && slash.items[slash.index];
      if (picked && $('#input').value.trim().toLowerCase() !== `/${commandOf(picked)}`) pickSlash(slash.index);
      else sendMessage($('#input').value);
    }
  });
  $('#input').addEventListener('input', () => { autosize(); slash.dismissed = false; slash.index = 0; renderSlashMenu(); showGuess(); });
  for (const ev of ['click', 'keyup', 'select', 'blur', 'focus']) $('#input').addEventListener(ev, () => showGuess());
  $('#input').addEventListener('scroll', () => { $('#input-ghost').scrollTop = $('#input').scrollTop; });
  loadTyped();
  $('#slash-menu').addEventListener('mousedown', (e) => {
    e.preventDefault(); // keep the cursor in the chat box
    const item = e.target.closest('.slash-item');
    if (item) pickSlash(Number(item.dataset.i));
  });
  // Stop is held down for 3 seconds, so a stray click never cuts an answer short (the button fills while it is held).
  const stopBtn = $('#stop');
  let stopTimer = 0;
  const stopNow = () => { stopRelease(); speaker.stop(); if (S.thread && S.running.has(S.thread.id)) api.stop(S.thread.id); };
  const stopRelease = () => { clearTimeout(stopTimer); stopTimer = 0; stopBtn.classList.remove('holding'); stopBtn.querySelector('.hold-label').textContent = 'Hold to stop'; };
  const stopHold = () => {
    if (stopTimer) return;
    stopBtn.classList.add('holding');
    stopBtn.querySelector('.hold-label').textContent = 'Keep holding…';
    stopTimer = setTimeout(stopNow, STOP_HOLD_MS);
  };
  stopBtn.addEventListener('pointerdown', (e) => { if (e.button === 0) { stopBtn.setPointerCapture?.(e.pointerId); stopHold(); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) stopBtn.addEventListener(ev, () => { if (stopTimer) { stopRelease(); toast('Hold Stop down for 3 seconds to stop the answer.'); } });
  stopBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); stopHold(); } });
  stopBtn.addEventListener('keyup', (e) => { if ((e.key === ' ' || e.key === 'Enter') && stopTimer) { stopRelease(); toast('Hold Stop down for 3 seconds to stop the answer.'); } });
  stopBtn.addEventListener('click', (e) => e.preventDefault());
  wireVoice();
  wireInteract();
  wirePeople();
  const libraryView = initLibrary({ api, $, esc, toast, errText, gb });
  desktopUi = initDesktop({ api, $, esc, toast, errText, setView, S });
  orbSys = initOrbSystem({ hush, unfloat, talkTurn: () => talkTurn(), voiceBusy, orbThread: () => OT.thread, api, $, S, IX, V, speaker, recorder, toast, errText, listen, sendMessage, setView, closeInteract, openInteract, startFace, stopFace, FX, desktopUi, renderInteract, insets: () => interactBar?.insets() || { top: 0, right: 0, bottom: 0, left: 0 }, pageGestures: (r) => hands?.handle(r, { globals: false }), switchLook, applySwitch, listenToRoom: async () => (await import('./voice-focus.js')).listenToRoom(), handIsMouse, orbFps, runIntent: (it) => palette?.run(it) });
  home = initHome({ api, $, esc, toast, errText, S, setView, newThread, sendMessage, openThread, openInteract, desktopUi, switchLook: switchAppLook, showSettings: (section) => { setView('settings'); showGeneralSection(section); } });
  api.onLiteStop?.(() => orbSys?.stopTasks());
  api.onLiteRest?.(({ on } = {}) => setResting(Boolean(on)));
  hands = initHandControl({ api, $, S, V, IX, orbSys, setView, desktopUi });
  welcome = initWelcome({ api, $, S, speaker, listen, toast, errText, installVoice,
    liteWindow: async (expanded) => { if (S.lite !== true) return; await api.liteWindow(expanded ? 'expanded' : 'compact').catch(() => {}); liteMode(expanded);
      document.body.classList.toggle('lite-welcome', expanded);
      if (!expanded && !IX.open) await openInteract({ desktop: true, signin: true }); } }); // started from Settings: back to the orb // Scorpion Voice: the welcome needs room
  interactBar = initInteractTaskbar({
    api, $, S, isOpen: () => IX.open && !orbSys?.away,
    go: {
      home: () => orbSys.place('home'),
      apps: () => orbSys.place('apps'),
      files: () => orbSys.place('files'),
      link: (l) => (l.dir ? orbSys.openFolder(l.path) : api.shellLinkOpen(l.path).catch((err) => toast(errText(err), 'error'))),
      settings: () => orbSys.leave(() => { showGeneralSection('orb'); setView('settings'); }),
    },
    openWindow: (w) => orbSys.openWindow(w),
    onChange: () => orbSys?.sendPanel(),
    save: (patch) => setSetting({ taskbar: { ...(S.settings.taskbar || {}), ...patch } }),
  });
  lookSettings = initLookSettings({ $, api, S, setSetting, toast, IX, startWelcome: () => welcome.start({ force: true }) });
  systemSettings = initSystemSettings({ $, esc, api, toast, errText });
  appUpdatesUi = initAppUpdates({ $, api, S, toast, errText });
  musicPlayer = initMusicPlayer({ api });
  voiceCopyUi = initVoiceCopy({ $, api, S, esc, gb, toast, errText, beforeRecording: () => { if (V.talk) stopTalk(); speaker.stop(); } });
  clockUi = initClockSettings({ $, api, toast, errText });
  buildDock = initBuildDock({ $, api, S, toast, errText, setSetting });
  // A web link opened from anywhere (a chat, the orb, the taskbar) shows in Scorpion's own browser: the chat view has its place.
  // The agent's browser opens here too, so the chat has to be showing: in the orb, as its tile.
  api.onPreviewOpen?.(() => {
    if (IX.open && !orbSys?.away) { if (!orbSys.pageOpen || S.view !== 'chat') orbSys.leave(() => setView('chat')); return; }
    if (S.view !== 'chat') setView('chat');
  });
  modelScanUi = initModelScan({ api, $, esc, toast, errText, refresh });
  // The taskbar's buttons and folders opened while Scorpion is the Windows desktop.
  const onNav = ({ view, dir, select, signin, search, talk, query, section }) => {
    // Typing on the taskbar: the command palette, with what was typed.
    if (view === 'palette') { palette.open(query || ''); return; }
    // The quick shortcut, from any app: the launcher.
    if (view === 'launcher') { launcher?.open(); return; }
    // The "Updates ready" notice and "Software updates": Settings → This computer.
    // The taskbar's Customize…: Settings → Windows and taskbar.
    if (view === 'settings' && section === 'layout') { const go = () => { showGeneralSection('desktop'); setView('settings'); requestAnimationFrame(() => $('#layout-field')?.scrollIntoView({ block: 'start' })); }; if (IX.open && !orbSys.away) orbSys.leave(go); else go(); return; }
    if (view === 'settings' && section === 'system') { const go = () => { showGeneralSection('system'); setView('settings'); systemSettings?.show(); }; if (IX.open && !orbSys.away) orbSys.leave(go); else go(); return; }
    // The taskbar clock's "Set the date and time…": Settings → General → System → Date and time.
    if (view === 'settings' && section === 'clock') { const go = () => { showGeneralSection('system'); setView('settings'); clockUi?.show(); requestAnimationFrame(() => $('#clock-field')?.scrollIntoView({ block: 'start' })); }; if (IX.open && !orbSys.away) orbSys.leave(go); else go(); return; }
    // The taskbar's Orb settings.
    if (view === 'settings' && section === 'orb') { const go = () => { showGeneralSection('orb'); setView('settings'); }; if (IX.open && !orbSys.away) orbSys.leave(go); else go(); return; }
    // The orb, listening (Talk).
    if (view === 'orb' && talk) {
      const ready = () => { if (!S.voice?.installed) $('#ix-input').focus(); else if (!V.talk) startTalk(); };
      if (IX.open) { orbSys.returnToOrb(); ready(); } else openInteract({ desktop: true, signin }).then(ready);
      return;
    }
    if (view === 'orb' && search) {
      const ready = () => IX.orb?.focusSearch?.();
      if (IX.open) { orbSys.returnToOrb(); ready(); } else openInteract({ desktop: true, signin }).then(ready);
      return;
    }
    // The desktop: the orb (Settings → Windows desktop), or the Home page.
    if (view === 'orb') { if (IX.open) orbSys.returnToOrb(); else openInteract({ desktop: true, signin }); return; }
    if (view === 'desktop') {
      if (S.settings.orbDesktop === false) { if (orbSys.desktop) closeInteract(); setView('home'); }
      else if (IX.open) orbSys.returnToOrb();
      else openInteract({ desktop: true, signin });
      return;
    }
    const open = () => {
      if (view === 'apps') desktopUi.showApps();
      else if (view === 'files') desktopUi.showFiles(dir, select);
      else if (view === 'library') $('#open-library').click();
      else if (view === 'settings' && section) { showGeneralSection(section); setView(view); }
      else if (VIEWS.includes(view)) setView(view);
    };
    // Over the orb desktop the place opens on top of it; "back" returns.
    if (IX.open && !orbSys.away) orbSys.leave(open); else open();
  };
  api.onNavView?.(onNav);
  // Scorpion Voice: the window is a small orb; ⚙ opens it up for Settings, "Orb" brings the small orb back, × hides it in the tray.
  {
    $('#lite-settings').onclick = async () => { await api.liteWindow('expanded'); liteMode(true); orbSys?.returnToOrb?.(); if (IX.open) closeInteract(); setView('settings'); }; // the plain Settings screen, not the orb's
    // Back to the orb from Settings: the button, Esc, closing the window (×, Alt+F4) and the tray icon all do it. Not in the middle of the welcome.
    let goingBack = false;
    const backToOrb = async () => {
      if (goingBack || !document.body.classList.contains('lite-expanded') || document.body.classList.contains('lite-welcome')) return;
      goingBack = true;
      try { document.activeElement?.blur?.(); await api.liteWindow('compact'); liteMode(false); if (!IX.open) await openInteract({ desktop: true, signin: false }); } finally { goingBack = false; }
    };
    $('#lite-back').onclick = backToOrb;
    api.onLiteBack(() => { if (document.body.classList.contains('lite-welcome')) api.liteHide(); else backToOrb(); });
    // Esc first closes what is open (a list, a dialog) or leaves a text box; the next one goes back.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !document.body.classList.contains('lite-expanded')) return;
      e.stopImmediatePropagation();
      if (document.querySelector('dialog[open]')) return;
      if (e.target?.matches?.('textarea, select, input:not([type=checkbox], [type=range], [type=color], [type=radio], [type=button])')) { e.target.blur(); return; }
      backToOrb();
    }, { capture: true });
    // Scorpion Voice: the scroll wheel over the orb makes the little window bigger or smaller (it can't be dragged by its edges).
  $('#interact').addEventListener('wheel', (e) => { if (!document.body.classList.contains('lite-compact')) return; e.preventDefault(); e.stopPropagation(); api.liteResize(e.deltaY < 0 ? 1.08 : 0.92); }, { capture: true, passive: false });
  // ...and the orb itself is a handle: drag it anywhere on the desktop.
  { let drag = null; const st = $('#ix-stage');
    // Hold the orb for 3 seconds (without moving it) and it stops listening, the conversation, the wake word and the clap; hold again to turn it back on.
    const holdStart = (d) => { d.holdUi = setTimeout(() => st.classList.add('holding'), 500); d.hold = setTimeout(() => { st.classList.remove('holding'); d.held = true; orbSys?.toggleMute(); syncSoundWake(); }, 3000); };
    const holdStop = (d) => { clearTimeout(d.hold); clearTimeout(d.holdUi); st.classList.remove('holding'); };
    st.addEventListener('pointerdown', (e) => { if (document.body.classList.contains('lite-compact') && e.button === 0) { drag = { x: e.screenX, y: e.screenY, moved: 0 }; st.setPointerCapture(e.pointerId); holdStart(drag); } });
    st.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.screenX - drag.x, dy = e.screenY - drag.y; if (dx || dy) { drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.screenX; drag.y = e.screenY; if (drag.moved > 4) { holdStop(drag); api.liteMove({ dx, dy }); } } });
    // A click on the orb (not a drag) is how you talk to it by hand: it listens, or stops.
    st.addEventListener('pointerup', () => { if (drag) holdStop(drag); if (drag && drag.moved <= 4 && !drag.held && S.voice?.installed) $('#ix-talk').click(); });
    // It had stopped listening by itself: a tap wakes it (a hold already did, above), then talks.
    st.addEventListener('pointerup', () => { lastUse = Date.now(); if (drag && drag.moved <= 4 && !drag.held && orbSys?.autoStopped) { orbSys.toggleMute(); syncSoundWake(); } }, { capture: true });
    const end = () => { if (drag) holdStop(drag); drag = null; }; st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end); }
  $('#orb-colors').onclick = async (e) => { const b = e.target.closest('button[data-color]'); if (!b) return; S.settings = await api.updateSettings({ orbColor: b.dataset.color }); applyOrbColor(); renderOrbLook(); };
  $('#orb-color-custom').oninput = async (e) => { S.settings = await api.updateSettings({ orbColor: e.target.value }); applyOrbColor(); renderOrbLook(); };
  $('#orb-size').onchange = async (e) => { S.settings = await api.updateSettings({ orbSize: Number(e.target.value) }); renderOrbLook(); };
  $('#lite-hide').onclick = () => (document.body.classList.contains('lite-expanded') && !document.body.classList.contains('lite-welcome') ? $('#lite-back').onclick() : api.liteHide());
  }
  api.onDictationToggle?.(toggleDictation);
  // Settings → Voice: how to start it, with the shortcut Windows gave Scorpion.
  api.dictation?.({ ask: true }).then((d) => {
    if (!d?.supported) return;
    $('#dictation-help').hidden = false;
    if (d.key) $('#dictation-key').textContent = d.key.replace('Super', 'Win').replace('Control', 'Ctrl');
    // From Settings, the app in front is Scorpion: a moment to switch to the one to type into.
    $('#dictation-try').onclick = () => { toast('Click where the words should go: typing starts in 3 seconds.'); setTimeout(startDictation, 3000); };
  }).catch(() => {});
  palette = initPalette({
    $, esc, api, toast, errText, nav: onNav, live: () => Boolean(S.live),
    ask: (text) => { setView('chat'); sendMessage(text); },
    ui: {
      newChat: () => { if (IX.open && !orbSys.away) orbSys.leave(() => newThread()); else newThread(); },
      preview: () => { const show = () => { setView('chat'); buildDock.open('preview'); }; if (IX.open && !orbSys.away) orbSys.leave(show); else show(); },
      ...Object.fromEntries(['chat', 'plan', 'build'].map((m) => [`mode${m[0].toUpperCase()}${m.slice(1)}`, async () => { await setMode(m); if (S.newChatMode === m) toast(`${m[0].toUpperCase()}${m.slice(1)} mode is on.`); }])),
      talk: () => onNav({ view: 'orb', talk: true }),
      sidebar: () => $('#sidebar-toggle').click(),
      welcome: () => welcome.start({ force: true }),
    },
  });
  launcher = initLauncher({
    $, esc, api, toast, errText,
    ask: async (text) => {
      const go = async () => { await newThread(); await sendMessage(text); };
      if (IX.open && !orbSys?.away) orbSys.leave(() => go()); else go();
    },
    openApp: (app) => api.shellLaunch(app),
    places: () => [
      { key: 'chat', name: 'New chat', svg: '<path d="M4 5h16v11H9l-5 4z"/>', run: () => { if (IX.open && !orbSys?.away) orbSys.leave(() => newThread()); else newThread(); } },
      ...(navigator.userAgent.includes('Windows') ? [
        { key: 'apps', name: 'Apps', svg: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>', run: () => desktopUi.showApps() },
        { key: 'files', name: 'Files', svg: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', run: () => desktopUi.showFiles() },
      ] : []),
      { key: 'library', name: 'Library', svg: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>', run: () => $('#open-library').click() },
      { key: 'settings', name: 'Settings', svg: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', run: () => setView('settings') },
    ],
  });
  // Anything asked for before this page was ready (the desktop at sign-in).
  if (!PAGE) api.navReady?.().then((pending) => pending && onNav(pending)).catch(() => {});
  else openPageView = () => onNav(JSON.parse(new URLSearchParams(location.search).get('nav') || '{}'));
  extras = initExtras({ api, $, esc, toast, errText, S, setView, reloadMemories, renderAll: () => renderAll() });
  $('#open-library').onclick = () => { setView('library'); libraryView.show(); };
  // The sidebar can be hidden for more room (Ctrl+B); remembered on this computer.
  const setSidebar = (hidden) => {
    document.body.classList.toggle('sidebar-hidden', hidden);
    const b = $('#sidebar-toggle');
    b.setAttribute('aria-pressed', String(hidden));
    b.title = hidden ? 'Show the sidebar (Ctrl+B)' : 'Hide the sidebar for more room (Ctrl+B)';
    b.setAttribute('aria-label', hidden ? 'Show the sidebar' : 'Hide the sidebar');
    try { localStorage.setItem('sidebarHidden', hidden ? '1' : ''); } catch { /* not kept */ }
  };
  let sidebarHidden = false;
  try { sidebarHidden = localStorage.getItem('sidebarHidden') === '1'; } catch { /* default */ }
  setSidebar(sidebarHidden);
  // Dragged narrow, the sidebar tucks away by itself, and comes back when
  // there's room again (unless it was hidden by hand).
  let tucked = false;
  const fitSidebar = () => {
    const narrow = innerWidth < 760;
    if (narrow && !document.body.classList.contains('sidebar-hidden')) { tucked = true; document.body.classList.add('sidebar-hidden'); }
    else if (!narrow && tucked) { tucked = false; document.body.classList.remove('sidebar-hidden'); }
  };
  addEventListener('resize', fitSidebar);
  fitSidebar();
  $('#sidebar-toggle').onclick = () => { tucked = false; setSidebar(!document.body.classList.contains('sidebar-hidden')); };
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b' && !IX.open) { e.preventDefault(); $('#sidebar-toggle').click(); } });

  $('#messages').onclick = (e) => {
    const unq = e.target.closest('[data-unqueue]');
    if (unq && S.thread) {
      const q = queued(S.thread.id).filter((_, i) => i !== Number(unq.dataset.unqueue));
      if (q.length) S.queue.set(S.thread.id, q); else S.queue.delete(S.thread.id);
      renderMessages(true);
      return;
    }
    const copy = e.target.closest('[data-copy-msg]');
    const edit = e.target.closest('[data-edit-msg]');
    if (copy || edit) {
      const text = S.thread?.messages?.[Number((copy || edit).dataset.copyMsg ?? (copy || edit).dataset.editMsg)]?.text ?? '';
      if (copy) { navigator.clipboard.writeText(text).then(() => toast('Copied.', 1500), () => toast('Could not copy.', 'error')); return; }
      const box = $('#input');
      box.value = text;
      box.focus();
      box.setSelectionRange(text.length, text.length);
      box.dispatchEvent(new Event('input', { bubbles: true })); // the box grows to fit
      return;
    }
    const st = e.target.closest('[data-starter]');
    if (st) {
      const starter = STARTERS.find((x) => x.id === st.dataset.starter);
      if (starter) setMode('build').then(() => { const box = $('#input'); box.value = starter.text; box.focus(); box.setSelectionRange(box.value.length, box.value.length); box.dispatchEvent(new Event('input', { bubbles: true })); });
      return;
    }
    const s = e.target.closest('.suggestion');
    if (s) return sendMessage(s.textContent);
    if (e.target.closest('[data-build-plan]')) {
      setMode('build').then(() => sendMessage(buildPlanMessage()));
      return;
    }
    const ok = e.target.closest('[data-approve]');
    const no = e.target.closest('[data-deny]');
    const id = ok?.dataset.approve || no?.dataset.deny;
    if (id) {
      const scope = ok?.dataset.scope;
      if (scope === 'unrestricted' && !confirm('Always: Unrestricted mode for every chat you start.\n\nScorpion will use the internet freely, download models, agents and apps, and run commands without asking. A web page it reads could try to trick it into running something harmful. Every action is written to an activity log, and Settings → Privacy turns it off.\n\nTurn it on?')) return;
      api.approve({ id, approved: scope || (ok?.dataset.always ? 'always' : !!ok) });
      if (scope === 'chat' && S.thread) { S.thread.unrestricted = true; renderModelSwitch(); }
      if (scope === 'unrestricted') S.settings.unrestricted = true;
      S.pending.delete(id); scheduleRender();
    }
  };

  $('#workspace-chip').onclick = async () => {
    S.settings = await api.chooseWorkspace(S.thread?.id);
    if (S.thread) S.thread = await api.getThread(S.thread.id);
    renderAll();
  };
  $('#choose-ws').onclick = $('#workspace-chip').onclick;
  $('#open-ws').onclick = () => api.openWorkspace();
  // The mode and Auto-approve: one drop-down in the message box.
  const closeModeMenu = () => { $('#modes').classList.add('hidden'); $('#mode-trigger').setAttribute('aria-expanded', 'false'); };
  $('#mode-trigger').onclick = (e) => { e.stopPropagation(); const open = $('#modes').classList.toggle('hidden') === false; $('#mode-trigger').setAttribute('aria-expanded', String(open)); };
  $('#modes').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) { setMode(b.dataset.mode); closeModeMenu(); } };
  document.addEventListener('click', (e) => { if (!e.target.closest('#mode-menu')) closeModeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModeMenu(); });
  initPanelResize({ $ }); // the Preview, Terminal and Plan panels: drag their edge; the chat keeps its room
  $('#thinking-picker').onchange = (e) => setSetting({ thinking: e.target.value });
  $('#model-picker').onchange = async (e) => {
    const value = e.target.value;
    if (value === '__auto') { S.modelStatus = { loading: true, name: 'the best model' }; await setSetting({ modelAuto: true }); toast('Choosing the best model for this computer…', 2500); return; }
    if (value === '__manage') { renderModelSwitch(); setView('models'); return; }
    if (value.startsWith('source:')) {
      const p = (S.settings.providers || []).find((x) => x.id === value.slice(7));
      await setSetting({ chatSource: p.id });
      const onThisPc = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(p.baseUrl);
      toast(`Chats now use ${p.model || 'a model'} on ${p.name}.${onThisPc ? '' : ' Your messages go to that service.'}`, 3500);
      return;
    }
    S.modelStatus = { loading: true, name: modelName(value) };
    renderModelLoading(S.modelStatus);
    await setSetting({ chatModel: value, chatSource: 'local' });
    toast(`Switching to ${modelName(value)}…`, 2500);
  };
  $('#auto-approve').onchange = (e) => {
    if (e.target.checked && !confirm('Auto-approve lets the agent edit files and run commands in your workspace without asking. Turn it on?')) { e.target.checked = false; return; }
    setSetting({ autoApprove: e.target.checked }).then(renderModes);
  };
  $('#toggle-plan').onclick = () => $('#plan-panel').classList.toggle('hidden');

  $('#import-model').onclick = async () => {
    const file = await api.importModel().catch((err) => toast(err.message));
    if (file) { toast(`Imported ${base(file)}`); refresh(); }
  };
  $('#view-models').onclick = async (e) => {
    const t = e.target;
    if (t.dataset.useSource) {
      await setSetting({ chatSource: t.dataset.useSource });
      toast('Chats now use this model. Switch back any time in the model menu at the top of a chat.', 4000);
    } else if (t.id === 'open-connections') {
      setView('connections');
    } else if (t.dataset.use) {
      await setSetting(t.dataset.kind === 'embedding' ? { embedModel: t.dataset.use } : { chatModel: t.dataset.use, chatSource: 'local' });
    } else if (t.dataset.unlink) {
      if (!confirm(`Stop listing ${modelName(t.dataset.unlink)}?\n\nThe file stays where it is: only Scorpion forgets it.`)) return;
      try { await api.unlinkModel(t.dataset.unlink); toast('Removed from the list. The file was not touched.'); } catch (err) { toast(errText(err)); }
      refresh();
    } else if (t.dataset.delmodel || t.dataset.uninstall) {
      const name = t.dataset.delmodel ? modelName(t.dataset.delmodel) : S.catalog.find((c) => c.id === t.dataset.uninstall)?.name;
      const size = Number(t.dataset.size) ? ` and free ${gb(Number(t.dataset.size))}` : '';
      if (!confirm(`Uninstall ${name}${size}? You can download it again any time.`)) return;
      try {
        await (t.dataset.delmodel ? api.deleteModel(t.dataset.delmodel) : api.uninstallCatalogModel(t.dataset.uninstall));
        toast(`${name} uninstalled.`);
      } catch (err) { toast(errText(err)); }
      refresh();
    } else if (t.dataset.download || t.dataset.reinstall) {
      const id = t.dataset.download || t.dataset.reinstall;
      const item = S.catalog.find((c) => c.id === id);
      if (t.dataset.reinstall && !confirm(`Reinstall ${item.name}? It will be deleted and downloaded again (${item.size}).`)) return;
      S.downloads[id] = { downloadedSize: 0, totalSize: 0 }; renderModels();
      try {
        await (t.dataset.reinstall ? api.reinstallModel(id) : api.downloadModel(id));
        toast(`${item.name} ${t.dataset.reinstall ? 'reinstalled' : 'installed'}.`);
      } catch (err) { if (!/abort/i.test(err.message)) toast(`Download failed: ${errText(err)}`); }
      delete S.downloads[id];
      refresh();
    } else if (t.dataset.cancel) api.cancelDownload(t.dataset.cancel);
  };

  $('#add-docs').onclick = async () => {
    if (!S.settings.embedModel) { toast('Download or choose an embedding model (Nomic Embed) in Models first.'); return; }
    const { added, errors } = await api.addDocuments();
    if (added.length) toast(`Added ${added.length} document${added.length > 1 ? 's' : ''}.`);
    if (errors.length) toast(errors.join('\n'), 8000);
    refresh();
  };
  $('#doc-list').onclick = async (e) => {
    const id = e.target.dataset.deldoc;
    if (id) { await api.removeDocument(id); refresh(); }
  };

  $('#memory-form').onsubmit = async (e) => {
    e.preventDefault();
    const text = $('#memory-input').value.trim();
    if (!text) return;
    await api.addMemory(text);
    $('#memory-input').value = '';
    reloadMemories();
  };
  $('#memory-list').onclick = async (e) => {
    const id = e.target.dataset.delmem;
    if (id) { await api.deleteMemory(id); reloadMemories(); }
  };
  $('#memory-list').addEventListener('focusout', async (e) => {
    const row = e.target.closest('.memory');
    if (!row || !e.target.classList.contains('text')) return;
    const text = e.target.innerText.trim();
    const m = S.memories.find((x) => x.id === row.dataset.id);
    if (!m || text === m.text) return;
    if (!text) await api.deleteMemory(m.id); else await api.updateMemory({ id: m.id, text });
    reloadMemories();
  });
  $('#memory-list').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('text')) { e.preventDefault(); e.target.blur(); }
  });
  $('#clear-memory').onclick = async () => {
    if (!confirm('Delete everything Scorpion remembers about you? Past chats are not deleted.')) return;
    await api.clearMemories();
    reloadMemories();
  };
  $('#memory-enabled').onchange = (e) => setSetting({ memoryEnabled: e.target.checked });
  $('#recall-enabled').onchange = (e) => setSetting({ recallEnabled: e.target.checked });

  $('#ctx-size').onchange = (e) => setSetting({ contextSize: Number(e.target.value) });
  $('#parallel-chats').onchange = (e) => setSetting({ parallelChats: Number(e.target.value) });
  $('#idle-unload').onchange = (e) => setSetting({ idleUnloadMinutes: Number(e.target.value) });
  // Mods (Settings → System): turn one off, roll it back a version, open the folder, restart in safe mode.
  $('#mods-open').onclick = () => api.modsOpen();
  $('#mods-safe').onclick = () => { if (confirm('Restart Scorpion once with every mod off?')) api.modsSafeMode(); };
  $('#mods-notice').onclick = async (e) => { if (e.target.closest('[data-dismiss]')) { await api.modsDismissNotice(); renderMods(); } };
  $('#mods-list').onclick = async (e) => {
    const b = e.target.closest('[data-mod]');
    if (!b) return;
    try {
      const r = b.dataset.act === 'rollback' ? await api.modsRollback({ name: b.dataset.mod }) : await api.modsSet({ name: b.dataset.mod, enabled: b.dataset.act === 'on' });
      if (r.needsRestart) toast('This mod has a part that loads when Scorpion restarts.');
    } catch (err) { toast(errText(err), 'error'); }
    renderMods();
  };
  $('#theme-grid').onclick = async (e) => {
    const card = e.target.closest('[data-theme-id]');
    if (!card) return;
    await chooseTheme(card.dataset.themeId);
  };
  $('#glass').onchange = async (e) => {
    await setSetting({ glass: e.target.value });
    S.glass = (await api.state()).glass;
    applyGlass();
  };
  $('#gpu-layers').onchange = (e) => { const v = e.target.value; setSetting({ gpuLayers: v === 'auto' || v === 'max' ? v : Number(v) }); toast('Reloading the model…'); };
  $('#temperature').oninput = (e) => { $('#temp-val').textContent = e.target.value; };
  $('#temperature').onchange = (e) => setSetting({ temperature: Number(e.target.value) });
  $('#precise-answers').onchange = (e) => setSetting({ preciseAnswers: e.target.checked });
  $('#thinking').onchange = (e) => setSetting({ thinking: e.target.value });
  $('#voice-model').onchange = (e) => setSetting({ voiceModel: e.target.value });
  // The small model just for talking, from the catalog (the download shows in Models, as any other).
  $('#voice-model-note').addEventListener('click', async (e) => {
    if (e.target.id !== 'get-talk-model') return;
    e.target.disabled = true; e.target.textContent = 'Downloading…';
    const lite = S.lite === true;
    const talkId = lite ? voiceTalkModelId(S.hardware, S.settings.voiceLanguage) : 'lfm3-1.7b';
    toast(talkId === 'qwen3.5-4b' ? 'Downloading Qwen3.5 4B (2.7 GB), the model for talking. It is used as soon as it is ready.' : 'Downloading LFM3 1.7B (1.1 GB), the model for talking. It is used as soon as it is ready.', 8000);
    try { await api.downloadModel(talkId); toast('The model for talking is ready: voice and Interact use it now.'); } catch (err) { toast(`Download failed: ${errText(err)}`, 8000); }
    renderSettings?.();
  });
  // Custom instructions are kept as you type (a moment after you pause, and when you click away).
  let promptTimer = 0;
  const savePrompt = async () => {
    clearTimeout(promptTimer);
    promptTimer = 0;
    try { await setSetting({ systemPrompt: $('#system-prompt').value }); $('#prompt-state').textContent = 'Saved.'; } catch (err) { $('#prompt-state').textContent = errText(err); }
  };
  $('#system-prompt').oninput = () => { $('#prompt-state').textContent = 'Saving…'; clearTimeout(promptTimer); promptTimer = setTimeout(savePrompt, 700); };
  $('#system-prompt').onblur = () => { if (promptTimer) savePrompt(); };

  $('#view-agents').onclick = async (e) => {
    const d = e.target.dataset;
    if (d.chatAgent) { S.newChatAgent = d.chatAgent; await newThread(d.chatAgent); }
    else if (d.dupAgent) { const a = agentById(d.dupAgent); S.editingAgent = { ...a, id: undefined, builtin: false, name: `${a.name} copy` }; renderAgentEditor(); $('#ae-name').focus(); }
    else if (d.editAgent) { S.editingAgent = structuredClone(agentById(d.editAgent)); renderAgentEditor(); }
    else if (d.delAgent) {
      if (!confirm(`Delete the agent "${agentById(d.delAgent).name}"? Chats that use it switch to Scorpion.`)) return;
      await api.deleteAgent(d.delAgent); refresh();
    }
  };
  $('#new-agent').onclick = () => { S.editingAgent = { name: '', description: '', instructions: '', tools: ['*'], temperature: 0.6 }; renderAgentEditor(); $('#ae-name').focus(); };
  $('#ae-all-tools').onchange = (e) => document.querySelectorAll('#ae-tools input').forEach((i) => { i.disabled = e.target.checked; if (e.target.checked) i.checked = true; });
  $('#ae-temp').oninput = (e) => { $('#ae-temp-val').textContent = e.target.value; };
  $('#ae-cancel').onclick = () => { S.editingAgent = null; renderAgentEditor(); };
  $('#agent-editor').onsubmit = async (e) => {
    e.preventDefault();
    try { await api.saveAgent(readAgentEditor()); S.editingAgent = null; toast('Agent saved.'); refresh(); } catch (err) { toast(errText(err)); }
  };

  $('#new-schedule').onclick = () => { S.editingSchedule = { agentId: 'scorpion', trigger: { type: 'daily', time: '08:00' } }; renderScheduleEditor(); $('#se-name').focus(); };
  $('#se-trigger').onchange = showTriggerFields;
  $('#se-pick-folder').onclick = async () => { const f = await api.chooseFolder(); if (f) { $('#se-folder').textContent = f; $('#se-folder').dataset.path = f; } };
  $('#se-pick-workspace').onclick = async () => { const f = await api.chooseFolder(); if (f) { $('#se-workspace').textContent = f; $('#se-workspace').dataset.path = f; } };
  $('#se-cancel').onclick = () => { S.editingSchedule = null; renderScheduleEditor(); };
  $('#schedule-editor').onsubmit = async (e) => {
    e.preventDefault();
    const data = readScheduleEditor();
    if (data.allowChanges && !S.editingSchedule?.allowChanges && !confirm('This agent will change files and run programs on its own, without asking. Allow that?')) return;
    try { await api.saveSchedule(data); S.editingSchedule = null; toast('Schedule saved.'); reloadSchedules(); renderScheduleEditor(); } catch (err) { toast(errText(err)); }
  };
  $('#schedule-list').addEventListener('click', async (e) => {
    const d = e.target.dataset;
    if (d.runSched) { await api.runSchedule(d.runSched); toast('Started. Results appear in its chat.'); setTimeout(reloadSchedules, 500); }
    else if (d.openSched) openThread(d.openSched);
    else if (d.editSched) { S.editingSchedule = structuredClone(S.schedules.find((s) => s.id === d.editSched)); renderScheduleEditor(); }
    else if (d.delSched) { if (confirm('Delete this scheduled agent? Its results chat is kept.')) { await api.deleteSchedule(d.delSched); reloadSchedules(); } }
  });
  $('#schedule-list').addEventListener('change', async (e) => {
    const id = e.target.dataset.toggleSched;
    if (!id) return;
    const s = S.schedules.find((x) => x.id === id);
    try { await api.saveSchedule({ ...s, enabled: e.target.checked }); } catch (err) { toast(errText(err)); }
    reloadSchedules();
  });
  // Scheduled agents need Scorpion running: this starts it in the tray (or keeps "Open the orb").
  $('#open-at-login').onchange = async (e) => { S.loginStart = await api.setLoginStart(e.target.checked ? (S.loginStart === 'orb' ? 'orb' : 'tray') : 'off'); $('#login-start').value = S.loginStart; };
  api.onPerfChanged?.(applyPerf);
  $('#full-at-start').onchange = async (e) => { S.settings = await api.updateSettings({ fullModeAtStart: e.target.checked }); };
  $('#full-now').onclick = () => api.setFullMode(true);
  // Full mode always shows its way out (the keys are in the button's tip).
  // Full mode's desktop background: the picture behind Scorpion's screens,
  // which turn to tinted glass over it (styles.css: html.full-wall).
  const applyWall = async () => {
    const on = S.fullMode && (S.settings.fullWallpaper ?? 'system') !== 'none';
    const url = on ? await api.desktopWallpaper?.().catch(() => null) : null;
    document.documentElement.classList.toggle('full-wall', Boolean(on));
    document.documentElement.style.setProperty('--wall', url ? `url("${url}")` : 'none');
  };
  $('#full-wall-pick').onchange = async (e) => {
    if (e.target.value === 'custom') S.settings = await api.pickWallpaper();
    else S.settings = await api.updateSettings({ fullWallpaper: e.target.value });
    renderSettings();
    applyWall();
  };
  const fullModeChanged = () => applyWall();
  fullModeChanged();
  // Full mode can change before this page hears of it (Scorpion OS's first
  // start), so the main process is also asked at start and whenever the
  // window changes size (which every change of full mode does).
  const askFullMode = () => api.isFullMode?.().then((on) => { S.fullMode = Boolean(on); fullModeChanged(); }).catch(() => {});
  askFullMode();
  addEventListener('resize', () => { clearTimeout(askFullMode.t); askFullMode.t = setTimeout(askFullMode, 250); });
  api.onFullMode?.((on) => {
    S.fullMode = on;
    fullModeChanged();
    if (on) toast('Full screen. To leave: Ctrl+Esc, or press Esc twice. F11 brings it back.', 6000);
  });
  $('#login-start').onchange = async (e) => { S.loginStart = await api.setLoginStart(e.target.value); e.target.value = S.loginStart; $('#open-at-login').checked = S.loginStart !== 'off'; };

  api.onThreadsChanged(async () => { S.threads = (await api.state()).threads; renderThreads(); });
  api.onSchedulesChanged(reloadSchedules);
  api.onOpenThread((id) => openThread(id));
  // The agent can set the workspace or allow a folder mid-chat.
  api.onSettingsChanged((settings) => { S.settings = settings; if (S.pageWindows && !PAGE && IX.open) { syncSoundWake(); if (orbSys?.wakeOn()) orbSys.scheduleWake(600); else orbSys?.stopWake(); } // changed in the Orb settings window
    applyTheme(); interactBar?.apply(settings); renderTopbar(); renderModes(); renderSettings(); renderVoiceButtons(); IX.orb?.refreshSettings?.(); orbSys?.refreshShortcuts?.(); });
  const setOnline = async (on) => {
    S.settings = await api.updateSettings({ online: on });
    renderSettings();
    toast(on ? 'Online mode on: Scorpion can search the web and read pages.' : 'Offline: Scorpion makes no network requests while you chat.');
  };
  $('#online-mode').onchange = (e) => setOnline(e.target.checked);
  $('#unrestricted-mode').onchange = async (e) => {
    if (e.target.checked && !confirm('Unrestricted mode: in chats you start, Scorpion will use the internet freely, download models, agents and apps, and run commands, all without asking you.\n\nA web page it reads could try to trick it into running something harmful. Every action is written to an activity log you can read.\n\nTurn it on?')) { e.target.checked = false; return; }
    await setSetting({ unrestricted: e.target.checked });
    toast(e.target.checked ? 'Unrestricted mode is on.' : 'Unrestricted mode is off.');
  };
  $('#unrestricted-log').onclick = () => api.unrestrictedLog().catch((err) => toast(errText(err), 'error'));
  // The same switches in Scorpion Voice (Settings → Voice).
  $('#lite-online').onchange = (e) => setOnline(e.target.checked);
  $('#lite-unrestricted').onchange = async () => { await toggleUnrestricted(); renderSettings(); };
  $('#lite-log').onclick = () => $('#unrestricted-log').onclick();
  $('#online-badge').onclick = () => setOnline(!S.settings.online);
  $('#unrestricted-badge').onclick = toggleUnrestricted;
  $('#show-control').onchange = (e) => setSetting({ showControl: e.target.checked });
  $('#predict-text').onchange = (e) => { setSetting({ predictText: e.target.checked }); showGuess(); };
  $('#auto-continue').onchange = (e) => setSetting({ autoContinue: e.target.checked });
  $('#orb-voice-only').onchange = async (e) => { await setSetting({ orbVoiceOnly: e.target.checked }); orbSys?.applyVoiceOnly(); if (e.target.checked) orbSys?.scheduleWake(300); };
  $('#file-access').onchange = async (e) => {
    const full = e.target.value === 'full';
    if (full && !confirm('Give Scorpion access to every file on this computer?\n\nIt can then read, create, edit and move any of your files. Changes and commands still ask for your approval unless Auto-approve is on. System folders stay read-only.')) {
      e.target.value = 'ask';
      return;
    }
    S.settings = await api.updateSettings({ fileAccess: full ? 'full' : 'ask' });
    renderSettings();
    renderModes();
  };
  $('#file-privacy').onclick = () => api.openFilePrivacy().catch((err) => toast(errText(err), 'error'));
  $('#allowed-folders').onclick = async (e) => {
    const f = e.target.closest('[data-unallow]')?.dataset.unallow;
    if (!f) return;
    S.settings = await api.updateSettings({ allowedFolders: (S.settings.allowedFolders || []).filter((x) => x !== f) });
    renderSettings();
  };
  $('#allowed-commands').onclick = async (e) => {
    const c = e.target.closest('[data-unallow-command]')?.dataset.unallowCommand;
    if (c === undefined) return;
    S.settings = await api.updateSettings({ commandAllowlist: (S.settings.commandAllowlist || []).filter((x) => x !== c) });
    renderSettings();
  };
  api.onChatEvent(applyChatEvent);
  api.onModelStatus((st) => {
    const wasLoading = S.modelStatus?.loading;
    S.modelStatus = st;
    if (st.info) S.engine = st.info;
    if (st.error) toast(`Could not load model: ${st.error}`, 8000);
    else if (wasLoading && !st.loading && st.info?.chatModelName) toast(`${st.info.chatModelName} is ready.`, 2500);
    // Light mode runs the smaller model instead of the one chosen: said once for each pair.
    if (st.lightSwap && !st.loading) {
      const key = `${st.lightSwap.chosen}|${st.lightSwap.using}`;
      if (S.lightWarned !== key) { S.lightWarned = key; toast(`Light mode: Scorpion is using ${st.lightSwap.using} (smaller and faster) and won't load ${st.lightSwap.chosen}. Set Performance to Full or Balanced to use it.`, 12000); }
    }
    renderWait(st);
    renderModelLoading(st);
    renderTopbar();
    if (!st.loading) renderModels();
  });
  $('#wait-hide').onclick = () => { S.wait.hidden = true; $('#wait').classList.add('hidden'); };
  api.onDownload((p) => { S.downloads[p.id] = p; if (S.view === 'models') renderModels(); });
  api.onDocsProgress((p) => { $('#docs-progress').textContent = p ? `Indexing ${p.name}: ${p.done}/${p.total}` : ''; });
}

if ((await api.lockStatus()).locked) await showLockScreen();
wire();
await refresh();
if (PAGE) { // one page in its own window: no chat, no voice, no camera
  document.body.classList.add('page-window', `page-${PAGE}`);
  if (PAGE === 'sidemenu') { $('#sidemenu-field').classList.remove('hidden'); $('#sidemenu-frame').src = 'sidemenu.html'; }
  for (const b of document.querySelectorAll('#orb-face, #orb-hands')) { b.disabled = true; b.title = 'Turn this on from the Orb itself'; }
  openPageView?.();
} else {
  // Start on the home screen; the latest chat is loaded behind it for the chat view.
  if (S.threads[0]) await openThread(S.threads[0].id);
  setView('home');
  if (S.settings.chatModel && !S.engine?.chatModel) api.loadModel().catch(() => {});
  // Hand gestures start only if Settings says so (Windows: the hand is then
  // the mouse whenever Scorpion is open); otherwise the camera stays off.
  G.wanted = S.settings.handsAlwaysOn === true;
  if (handIsMouse() && G.wanted) startGestures();
}
// Room for Scorpion's taskbar while Scorpion is full screen: at the bottom
// for the bar, on the right for the edge rail.
const setInset = (inset) => {
  const { top = 0, right = 0, bottom = 0, left = 0 } = typeof inset === 'number' ? { bottom: inset } : inset || {};
  const root = document.documentElement.style;
  root.setProperty('--tb-t', `${top}px`);
  root.setProperty('--tb-w', `${right}px`);
  root.setProperty('--tb-h', `${bottom}px`);
  root.setProperty('--tb-l', `${left}px`);
};
setInset(S.taskbarInset);
api.onTaskbarInset?.(setInset);
if (!PAGE && S.voice?.installed && S.settings.voiceSpeak) api.warmVoice();
// Mods: the changes kept in the data folder (mods.js). Their style is added here; their renderer.js is loaded as a script from Scorpion's own
// address (it turns itself off if it throws). Nothing loads in safe mode.
for (const m of await api.modsPayload().catch(() => [])) {
  if (m.css) { const el = document.createElement('style'); el.dataset.mod = m.name; el.textContent = m.css; document.head.appendChild(el); }
  if (m.js) await new Promise((done) => { const s = document.createElement('script'); s.dataset.mod = m.name; s.src = `mods/${encodeURIComponent(m.name)}.js?t=${Date.now()}`; s.onload = s.onerror = done; document.head.appendChild(s); });
}
