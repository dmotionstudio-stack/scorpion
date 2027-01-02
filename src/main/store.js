// Persistence for settings and chat threads. Everything lives in the OS app-data
// folder (Electron's userData), so Scorpion never needs a server or an account.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DEFAULT_SETTINGS = {
  dashboardOpen: true, // Scorpion OS's side menu: out or slid away (its handle)
  sidemenu: null, // and how it looks (renderer/sidemenu-core.js)
  chatModel: null, // absolute path to a .gguf
  chatSource: 'local', // 'local' (the .gguf above) or the id of one of the providers below
  providers: [], // other model sources: { id, kind, name, baseUrl, model, contextSize } (keys live in secrets.json)
  remoteControl: { enabled: false, lan: false, port: 8443, devices: [] }, // see and work this computer from another device (remote-control.js); changed only through its own settings, never the generic update
  telegram: { enabled: false, allowed: [], pending: [] }, // phone chats: allowed { chatId, name, threadId }, pending { chatId, name, code }
  mcpServers: [], // MCP tool servers: { id, name, transport: 'stdio'|'http'|'sse', command, args, url, enabled, trusted }
  fallbackSource: null, // used when the chosen source fails before answering: 'local', a provider id, or null
  embedModel: null, // absolute path to an embedding .gguf (for documents)
  modelFiles: [], // models found on this computer and used where they are: { path, name? } (Models → Scan this computer)
  workspace: null, // the active workspace: the folder new chats start in
  workspaces: [], // saved workspaces: { id, name, path, addedAt, lastUsed }
  allowedFolders: [], // other folders the user chose "Always allow" for
  trustedFolders: [], // folders Scorpion may build in without asking: file changes and commands inside them run by themselves (Build mode); never system folders
  online: false, // Online mode: web search and page reading for the agent
  browserEnabled: true, // in Online mode, the agent may also use Scorpion's browser (the panel beside the chat, in the orb its tile)
  // 'full' = every file on the computer (the default on Windows and macOS: changes and commands still ask first);
  // 'ask' = the workspace and folders you allowed (the default on Scorpion OS).
  fileAccess: process.platform === 'win32' || process.platform === 'darwin' ? 'full' : 'ask',
  contextSize: 8192,
  parallelChats: 2, // how many chats the model may answer at the same time (each needs its own working memory; fewer when the memory is short)
  idleUnloadMinutes: 0, // free the model's memory after this many idle minutes (0 = never); the next message loads it again
  gpuLayers: 'auto', // 'auto' or how many model layers to run on the GPU (0 = CPU only)
  temperature: 0.6,
  preciseAnswers: true, // questions of fact are answered with low randomness (temperature 0.2)
  thinking: 'auto', // how long a model thinks before answering: 'auto' (none where the model is slow, short for conversation, more for Plan/Build), 'off', 'low', 'medium', 'high'
  modelAuto: true, // Scorpion picks the chat model that suits this computer's speed; off once one is chosen by hand
  voiceModel: 'auto', // model for spoken turns: 'auto' (a fast one when the chat model is slow here), 'same', or a .gguf path
  lastChatMode: 'build',
  faceInsightsLive: true, // Interact's face camera shows expression, age and gender (when installed)
  lockLiveness: true, // face lock refuses photos and screens (when liveness is installed) // mode of the newest chat, used to warm the model up for the next one
  autoApprove: false, // run write/exec tools without asking
  predictText: true, // prediction text in the chat box (renderer/predict.js)
  autoContinue: true, // Build keeps going, step after step, until its plan is done (plan-runner.js)
  unrestricted: false, // Unrestricted mode (Settings → Privacy): the internet is on, Scorpion downloads models, agents and apps and runs commands without asking, and every one is written to the activity log. Only in chats you start yourself
  commandAllowlist: [], // exact commands the user chose "Always allow" for
  decepticon: false, // Settings → General → Security tools: show the Decepticon red-team tab. Off by default; Scorpion never runs Decepticon itself
  decepticonAck: false, // the user ticked the risk warning; the switch above stays disabled until this is true
  decepticonUrl: '', // address of the local Decepticon server the user runs themselves (blank means the default http://127.0.0.1:2024)
  autoStopMin: 0, // Scorpion Voice: the orb stops listening by itself after this many minutes without being talked to (shared/auto-stop.js); 0: never
  listenGlow: true, // Scorpion Voice: the edges of the screen glow while it listens to you (listen-glow.js)
  sshHostsText: '', // Scorpion Voice, Settings → Voice → Other computers: "name = user@host[:port]", one per line (as typed)
  sshHosts: [], // ...and the valid ones from it (remote.js parseHosts): the only computers Voice can run a command on
  memoryEnabled: true, // saved memories + remember/forget tools
  recallEnabled: true, // bring back relevant snippets from other chats
  dreamingEnabled: true, // once a day, when idle, turn recent chats into lasting memories
  systemPrompt: '',
  heartbeatEnabled: false, // check-ins: review HEARTBEAT.md on a timer
  heartbeatMinutes: 60,
  heartbeatHours: '08:00-22:00', // active hours; outside them no check-ins
  heartbeatThreadId: null, // the "Check-ins" chat
  // control | classic | hellfire | bloodmoon | smoke | molten | bone | clean. A fresh install starts in the Control room; an existing one
  // keeps the look it has. Scorpion OS's own surfaces (window frames, lock, sign-in, boot) have their own matte-black "obsidian" identity, made by make-os-theme.mjs; the app it runs still starts in classic here.
  theme: process.platform === 'linux' ? 'classic' : 'control',
  themeBefore: '', // the look to go back to from the Control room ("Switch to the original look"); empty: classic
  homeLayout: null, // the Control room's Home: { left, right, shortcuts, scorpion, title, motion } (shared/home-layout.js); null: calm, no panels
  glass: 'auto', // 'auto' (native glass where the OS supports it) or 'off'
  voiceSpeak: false, // read replies aloud
  voiceName: 'af_heart', // Kokoro voice id (English)
  wakeSounds: true, // two claps or a finger snap wake it, like saying its name (clap-detector.js); the microphone is open while the orb is
  listenQuality: 'base', // 'base' (Whisper Base, built in) or 'small' (Whisper Small: fewer mistakes, about three times slower; a download)
  languageVoices: {}, // the voice chosen for each other language that has several: { es: 'em_alex' } (voice.js, g2p/index.js)
  voiceSpeed: 1, // 0.5–2
  voiceLanguage: 'en', // the language you speak and Scorpion replies in (see voice.js LANGUAGES)
  backgrounds: [], // pictures added for the desktop background (paths)
  background: null, // the one chosen, or null for the system's own
  fullWallpaper: 'system', // full mode's desktop background: 'system' (the desktop's picture), 'theme' (the theme's colours), 'none', or a picture's path
  uiScale: 'auto', // the size of Scorpion's screens: "auto" or 1 to 2.5 (ui-scale.js)
  fullModeAtStart: true, // Scorpion starts in full mode: the whole screen, over every window (Ctrl+Esc or Esc twice to leave, F11 back)
  orbShortcut: 'Super+Space', // brings up the launcher (falls back to Win+Alt+Space)
  // Scorpion's taskbar: pinned apps ({ id, name }: a Start menu app or a program path), the
  // person's own groups of them ({ id, name, apps: [pinned ids] }: one icon that drops down
  // its apps), an app's open windows combined under one icon, app
  // names or icons only, centered, size, look, hiding by itself until the pointer reaches
  // its edge, and which items show.
  taskbar: { pinned: [], links: [], groups: [], combine: true, groupTray: false, labels: true, center: false, size: 'normal', style: 'holo', autoHide: false, show: { home: true, apps: true, settings: true, power: true, network: true, battery: true, volume: true, clock: true, notifications: true, mail: true, chat: true } },
  fonts: { title: 'Chakra Petch', body: 'Inter' }, // Scorpion OS (fonts-core.js)
  taskbarAlwaysOn: true, // Windows: the holographic taskbar in place of the Windows one whenever Scorpion runs
  orbDesktop: true, // as the Windows desktop, show the orb (false: the Home page)
  orbGreet: true, // at sign-in, the orb greets the person it recognizes (face recognition installed)
  orbSpeakEvents: false, // the orb says PC events out loud (battery, downloads, schedules, check-ins)
  orbApps: true, // while the orb is open, apps open inside it (framed in its panel)
  orbBubbles: null, // the bubbles around the orb (orb-bubbles.js; null: the usual ones)
  orbPet: true, // Scorpion as the Windows desktop: the orb stays on the screen, in the free space, while apps are open (orb-pet.js)
  orbFloat: true, // while Scorpion is minimized, in the tray or (Scorpion OS) covered by apps, a small orb floats over them to talk to (orb-float.js)
  orbFloatPlace: null, // where it was left, and its size: { x, y, size }
  talkPauseSec: 2.5, // talking with Scorpion (the orb, the Talk button): it answers after this many seconds of quiet once you stop; 0: it decides (voice.js endPause)
  trackingShown: true, // hand gestures and face tracking show their camera view and status on the screen; off: they work, nothing of them shows
  blockNoise: true, // listening focuses on a human voice and ignores background noise (voice-focus.js)
  orbStyle: 'hologram', // the humanoid's look: 'hologram', 'glass' or 'wireframe'
  orbColor: '', // Scorpion Voice: the orb's colour as #rrggbb (empty: the theme's own gold)
  orbSize: 220, // Scorpion Voice: the small orb's width in pixels (the wheel over it, or Settings → Voice)
  orbGlow: 'normal', // how strongly it glows: 'soft', 'normal' or 'bright'
  orbSounds: true, // soft sounds on the orb: a cue when it starts listening, a chime when it finishes thinking
  orbLines: 'subtle', // the humanoid's background lines: 'full', 'subtle' or 'off'
  orbLook: 'classic', // the orb's screen: 'classic' (the 3D sphere) or 'humanoid' (a hologram figure with the orb as its heart)
  performance: 'full', // 'full' | 'balanced' | 'light' (Settings → General → Performance)
  performanceOnBattery: false, // Light while running on battery
  welcomeDone: false, // the spoken first start was shown (welcome.js)
  access: { bigText: false, screenReader: false, keyboard: false, contrast: false, stillness: false }, // accessibility (main.js applyAccess; the last two: Scorpion OS, looks-core.js)
  railAway: true, // Windows: Scorpion's rail (open windows, clock, notifications) floats on the desktop while its window is away
  appsFull: false, // an app's window fills the screen when it opens (Windows; Scorpion OS); off: apps open windowed and Scorpion's own windows reopen at the size you last left them (winBounds)
  winBounds: {}, // Scorpion OS: last size and place of Scorpion's own windows, by key ('ai', 'folder'): { x, y, width, height }
  notifyTimeout: 5000, // how long a notification card stays on screen before it fades, in ms (0: until you dismiss it); cards with buttons and urgent ones always stay
  startRecent: true, // Scorpion OS start menu: show the Recent apps section (off: pinned apps only)
  updatesAnnounced: '', // Scorpion OS: the set of updates last announced (updates.js), so each is said once
  appUpdates: true, // Windows and macOS: look for new versions of Scorpion on GitHub by itself (app-updates.js)
  appUpdateEvery: 1, // ...every this many days, weeks or months (appUpdateUnit)
  appUpdateUnit: 'days',
  appUpdateChecked: 0, // when it last looked (epoch ms), so a restart does not start the wait again
  appUpdateNotify: true, // a notification when a new version is available and when it needs a restart
  handsAlwaysOn: false, // hand gestures turn on by themselves when Scorpion starts (camera); off: only when asked for (G in the orb, the Gestures button)
  talkAtStart: false, // the orb starts listening (microphone) as soon as it opens; off: only when asked for (the Talk button, the wake word)
  orbTileClip: {}, // per app (its program path): how much of the app's own title bar is cut off inside the orb, in points
  orbCaptionsFade: 120, // the orb's conversation text fades away after this many quiet seconds (0: it stays); caption-fade.js
  orbCaptions: 'below', // the orb's screen: what is said shows 'below' the orb, 'above' it or is 'hidden'
  orbTitle: 'left', // the title and status line: 'left', 'center', 'right' or 'hidden'
  orbThinking: 'off', // how long the orb thinks before it answers: 'off' (fastest), 'low' or 'medium'
  orbThread: null, // the orb's own conversation (a hidden chat): voice and typing in the orb never mix with the chats
  orbTiles: 'auto', // how the tiles are laid out: 'auto', 'columns', 'rows' or 'grid' (shared/tiles.js)
  showControl: true, // a glowing edge, a label and click ripples on screen whenever the PC is controlled (control-overlay.js)
  orbVoiceOnly: true, // the orb is a voice chat: say "Scorpion" and ask, the answer is spoken; no typing, shortcuts, apps or camera on its screen (needs the voice installed)
  wakeWord: false, // saying "Scorpion" starts listening while the orb is open
  assistantMode: false, // Settings → Voice: Scorpion as a voice assistant: opens its orb at sign-in, listens for "Scorpion" and answers aloud
  settingsVersion: 0, // which of the steps below these settings have been through
};

// Settings carry a version. Each step brings settings written by an older
// Scorpion up to date, once, the first time they're read (and the file is
// saved at the new version). Add a step at the end when the meaning of a
// setting changes; never edit or reorder the ones already shipped.
const MIGRATIONS = [
  // 1. The stones-on-a-horizon taskbar ("gravity") was removed: the edge rail instead.
  (s) => { if (s.taskbar?.layout === 'gravity') s.taskbar = { ...s.taskbar, layout: 'orbit' }; },
  // 2. The summon wheel's settings gained keys: an older, partial one gets the rest.
  (s) => { if (s.wheel && typeof s.wheel === 'object') s.wheel = { ...DEFAULT_SETTINGS.wheel, ...s.wheel }; },
  // 3. The taskbar's settings gained keys (notifications, mail and chat among
  //    what it shows): fill in what an older one is missing, keep what it has.
  (s) => {
    if (!s.taskbar || typeof s.taskbar !== 'object') return;
    s.taskbar = { ...DEFAULT_SETTINGS.taskbar, ...s.taskbar, show: { ...DEFAULT_SETTINGS.taskbar.show, ...(s.taskbar.show || {}) } };
  },
  // 4. Hand gestures and voice no longer start by themselves: the camera and
  //    the microphone stay off at start until asked for (or switched back on
  //    in Settings → General → Voice and hands).
  //    Also: Stage and the summon dot are gone, with their settings.
  (s) => {
    // The model someone chose stays the model: only a fresh install picks by speed.
    if (s.chatModel) s.modelAuto = false;
    s.handsAlwaysOn = false; s.talkAtStart = false; s.wakeWord = false;
    for (const k of ['stage', 'minimizeToStage', 'summonDot', 'dotAt']) delete s[k];
    if (s.wheel && typeof s.wheel === 'object') delete s.wheel.button;
  },
  // 5. The intent wheel is gone, with its settings and the programs chosen for its intents.
  (s) => {
    delete s.wheel;
    if (s.taskbar && typeof s.taskbar === 'object') delete s.taskbar.intents;
  },
  // 6. The constellation map is gone: its look becomes the orb humanoid, its shortcut is the orb's, its options go.
  (s) => {
    if (s.orbLook === 'constellation') s.orbLook = 'humanoid';
    if (s.constellationShortcut !== undefined) s.orbShortcut = s.constellationShortcut;
    delete s.constellationShortcut;
    delete s.constellation;
  },
];
export const SETTINGS_VERSION = MIGRATIONS.length;
// Settings as read from disk, brought up to the current version (a copy).
// Settings from a newer Scorpion are left as they are.
export function migrateSettings(raw) {
  const s = { ...(raw || {}) };
  let v = Math.max(0, Number(s.settingsVersion) || 0);
  if (v >= SETTINGS_VERSION) return s;
  for (; v < SETTINGS_VERSION; v++) MIGRATIONS[v](s);
  s.settingsVersion = SETTINGS_VERSION;
  return s;
}

let dataDir = null;

export function initStore(dir) {
  dataDir = dir;
  fs.mkdirSync(path.join(dataDir, 'threads'), { recursive: true });
}

export const paths = {
  get data() { return dataDir; },
  get models() { return path.join(dataDir, 'models'); },
  get rag() { return path.join(dataDir, 'rag'); },
  get settings() { return path.join(dataDir, 'settings.json'); },
  get contacts() { return path.join(dataDir, 'contacts.json'); }, // the Contacts app's address book
  thread(id) { return path.join(dataDir, 'threads', `${safeId(id)}.json`); },
};

function safeId(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid id');
  return id;
}

// Tolerates a UTF-8 byte-order mark (Notepad and PowerShell like to add one).
export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

// Write to a temp file then rename, so a crash mid-write never corrupts data.
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}

export function getSettings() {
  const raw = readJson(paths.settings, null);
  // A first start: nothing to bring up to date.
  if (!raw) return { ...DEFAULT_SETTINGS, settingsVersion: SETTINGS_VERSION };
  const s = migrateSettings(raw);
  if (s.settingsVersion !== raw.settingsVersion) writeJson(paths.settings, s);
  return { ...DEFAULT_SETTINGS, ...s };
}

export function updateSettings(patch) {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  const next = getSettings();
  for (const [k, v] of Object.entries(patch || {})) if (allowed.includes(k)) next[k] = k === 'access' ? { ...next[k], ...v } : v; // accessibility is set from several places: the choices not named stay
  writeJson(paths.settings, next);
  return next;
}

export function newId() {
  return Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

export function createThread() {
  const now = Date.now();
  const thread = { id: newId(), title: 'New chat', createdAt: now, updatedAt: now, messages: [], history: null };
  writeJson(paths.thread(thread.id), thread);
  return thread;
}

export function getThread(id) {
  return readJson(paths.thread(id), null);
}

export function saveThread(thread) {
  thread.updatedAt = Date.now();
  writeJson(paths.thread(thread.id), thread);
}

export function deleteThread(id) {
  fs.rmSync(paths.thread(id), { force: true });
}

// What the person typed lately, newest first (the chat box's prediction text learns from it): their messages in the most recent chats.
export function recentUserMessages({ chats = 60, max = 600 } = {}) {
  const out = [];
  for (const { id } of listThreads().slice(0, chats)) {
    const t = getThread(id);
    for (const m of [...(t?.messages || [])].reverse()) if (m.role === 'user' && typeof m.text === 'string' && m.text.trim()) out.push(m.text);
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

export function listThreads() {
  const dir = path.join(dataDir, 'threads');
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(dir, f), null))
    .filter(Boolean)
    .map(({ id, title, updatedAt, orb }) => ({ id, title, updatedAt, orb: Boolean(orb) }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// The app used to be called Kenzo. On first start under the new name, move the
// old data folder over (chats, memory, settings, models) and repoint settings
// that hold absolute paths into it. Never deletes anything.
export function migrateFromKenzo(newDir, oldDir) {
  if (fs.existsSync(path.join(newDir, 'settings.json')) || !fs.existsSync(path.join(oldDir, 'settings.json'))) return false;
  let moved = false;
  if (!fs.existsSync(newDir)) {
    // Same drive, so a rename is instant even with gigabytes of models.
    try { fs.renameSync(oldDir, newDir); moved = true; } catch { /* in use: copy below */ }
  }
  if (!moved) fs.cpSync(oldDir, newDir, { recursive: true, force: false, errorOnExist: false });
  const file = path.join(newDir, 'settings.json');
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    for (const key of ['chatModel', 'embedModel']) {
      if (typeof s[key] === 'string' && s[key].toLowerCase().startsWith(oldDir.toLowerCase())) s[key] = newDir + s[key].slice(oldDir.length);
    }
    fs.writeFileSync(file, JSON.stringify(s, null, 1));
  } catch { /* unreadable settings: defaults apply */ }
  return true;
}
